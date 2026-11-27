import { collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, where } from 'firebase/firestore'
import { getFirebaseDb } from '../firebase/init.js'
import { ApiError, conflict, notFound, validationFailed } from './errors.js'
import { CLOUD_FOOD_ITEM_LIMIT, validateFoodRecord } from '../utils/foodValidation.js'
import { browserTimeZone, isCalendarDate, todayInTimeZone } from '../utils/dates.js'
import { SCHEMA_VERSION } from './migrateV1.js'
import { FORMULA_VERSION } from '../config/calcSpecV1.js'
import { createUuid } from '../utils/id.js'

const PAGE_SIZE = 100
const iso = (value) => value?.toDate().toISOString() ?? null

const checkFields = ['quantity', 'energyKcal', 'proteinG']

// Keep the public item shape. Packing the fixed enums with the ID lets Rules
// validate them together within the evaluation budget for a ten-item document.
function decodeItem(item) {
    const { name, quantity, energyKcal, proteinG } = item
    const [id, unit, source, mask] = typeof item.details === 'string' ? item.details.split(':') : []
    return {
        name, quantity, energyKcal, proteinG,
        id: id ?? item.id, unit: unit ?? item.unit,
        valueSource: source ? (source === 'd' ? 'demo_estimate' : 'manual') : item.valueSource,
        confirmedChecks: mask === undefined ? (item.confirmedChecks ?? [])
            : checkFields.filter((_, index) => Number(mask) & (1 << index)),
        needsCheck: null, photoIds: [],
    }
}

function record(id, data) {
    const { date, method, items, version, createdAt, updatedAt } = data
    return {
        id, date, method, version, createdAt: iso(createdAt), updatedAt: iso(updatedAt),
        items: items.map(decodeItem),
        photos: [],
    }
}

async function fingerprint(payload) {
    if (!globalThis.crypto?.subtle) {
        throw new ApiError({ status: 503, code: 'UNAVAILABLE', message: 'Open the app over HTTPS or localhost to save cloud food records.' })
    }
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)))
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function assertVersion(version) {
    if (!Number.isSafeInteger(version) || version < 1) throw conflict('The saved food record has an invalid version.')
}

export function createFirestoreFoodApi({ auth, getDb = getFirebaseDb, readDocument = getDocFromServer }) {
    function capture(expectedUid = auth.account.value?.uid) {
        return { uid: expectedUid, session: auth.captureSession(expectedUid) }
    }

    function assertCurrent(binding) {
        if (!binding?.session.isCurrent()) {
            throw new ApiError({ status: 409, code: 'ACCOUNT_CHANGED', message: 'The signed-in account changed.' })
        }
    }

    function records(binding) {
        assertCurrent(binding)
        return collection(getDb(), 'users', binding.uid, 'foodRecords')
    }

    const response = (data, extra = {}) => ({ data, meta: { schemaVersion: SCHEMA_VERSION, rulesVersion: FORMULA_VERSION, computedBy: 'client', ...extra } })

    async function prepare(body, { original, binding = capture() } = {}) {
        assertCurrent(binding)
        if (original) assertVersion(original.version)
        let today
        try {
            if (body.date !== original?.date) today = todayInTimeZone(browserTimeZone())
        } catch {
            throw validationFailed({ date: 'A supported time zone is required to save this date.' })
        }
        if (!Array.isArray(body.items) || body.items.length > CLOUD_FOOD_ITEM_LIMIT) {
            throw validationFailed({ items: `Add up to ${CLOUD_FOOD_ITEM_LIMIT} foods per cloud record.` })
        }
        const { value, errors, checks } = validateFoodRecord({ ...body, photos: [] }, { today })
        if (Object.keys(errors).length || Object.keys(checks).length) throw validationFailed({ ...checks, ...errors })
        const kept = new Set(original?.items.map(({ id }) => id))
        const items = value.items.map((item) => {
            const id = kept.delete(item.id) ? item.id : createUuid()
            const mask = checkFields.reduce((bits, field, index) =>
                bits | (item.confirmedChecks.includes(field) ? 1 << index : 0), 0)
            const source = item.valueSource === 'demo_estimate' ? 'd' : 'm'
            return Object.freeze({
                details: `${id}:${item.unit}:${source}:${mask}`,
                name: item.name, quantity: item.quantity, energyKcal: item.energyKcal, proteinG: item.proteinG,
            })
        })
        const payload = Object.freeze({ date: value.date, method: value.method, items: Object.freeze(items) })
        const hash = await fingerprint(payload)
        assertCurrent(binding)
        return Object.freeze({ binding, id: original?.id ?? createUuid(), operationId: createUuid(), version: original?.version ?? 0, payload, hash })
    }

    async function save(operation, creating) {
        const { binding, id, version, operationId, payload, hash } = operation
        assertCurrent(binding)
        if (await fingerprint(payload) !== hash) throw conflict('A retry must use the original food record details.')
        const ref = doc(records(binding), id)
        const committed = await runTransaction(ref.firestore, async (tx) => {
            const snap = await tx.get(ref)
            assertCurrent(binding)
            const before = snap.data()
            if (before && creating) {
                if (before.createOperationId !== operationId || before.createHash !== hash) throw conflict('This food record ID is already in use.')
                return before
            }
            if (!creating) {
                if (!before) throw notFound('That food record was not found.')
                assertVersion(before.version)
                if (before.lastOperationId === operationId && before.lastHash === hash) return before
                if (before.version !== version || version === Number.MAX_SAFE_INTEGER) throw conflict('This record changed since you opened it.')
            }
            const next = {
                ...payload, version: version + 1, updatedAt: serverTimestamp(),
                lastOperationId: operationId, lastHash: hash,
                createdAt: creating ? serverTimestamp() : before.createdAt,
                createOperationId: creating ? operationId : before.createOperationId,
                createHash: creating ? hash : before.createHash,
            }
            tx.set(ref, next)
            return { ...before, ...next, createdAt: before?.createdAt ?? null, updatedAt: null }
        })
        assertCurrent(binding)
        try {
            const latest = await readDocument(ref)
            assertCurrent(binding)
            if (latest.exists()) return response(record(id, latest.data()))
        } catch {
            assertCurrent(binding)
        }
        return response(record(id, committed), { refreshPending: true })
    }

    return {
        capture,
        subscribeToUser: auth.subscribeToUser,
        currentUid: () => {
            const uid = auth.account.value?.uid
            return auth.isCurrentAccount?.(uid) ? uid : null
        },
        prepare,

        async listFoodRecords({ date, from, to, recentItems, signal } = {}) {
            if ([date, from, to].some((day) => day != null && !isCalendarDate(day))) throw validationFailed({ date: 'Choose a valid date.' })
            const binding = capture()
            const source = records(binding)
            const filters = [
                ...(date ? [where('date', '==', date)] : []),
                ...(from ? [where('date', '>=', from)] : []),
                ...(to ? [where('date', '<=', to)] : []),
            ]
            const order = [orderBy('date', 'desc'), orderBy('createdAt', recentItems ? 'desc' : 'asc'), orderBy(documentId())]
            const items = []
            let cursor
            let itemCount = 0
            do {
                signal?.throwIfAborted()
                assertCurrent(binding)
                const page = await getDocsFromServer(query(source, ...filters, ...order, ...(cursor ? [startAfter(cursor)] : []),
                    limit(recentItems ? Math.min(recentItems, 20) : PAGE_SIZE)))
                signal?.throwIfAborted()
                assertCurrent(binding)
                for (const snap of page.docs) {
                    const entry = record(snap.id, snap.data())
                    items.push(entry)
                    itemCount += entry.items.length
                    if (recentItems && itemCount >= recentItems) return response({ items, total: items.length })
                }
                if (page.size < (recentItems ? Math.min(recentItems, 20) : PAGE_SIZE)) break
                cursor = page.docs.at(-1)
            } while (cursor)
            return response({ items, total: items.length })
        },

        async getFoodRecord(id, { binding = capture() } = {}) {
            const snap = await readDocument(doc(records(binding), id))
            assertCurrent(binding)
            if (!snap.exists()) throw notFound('That food record was not found.')
            return response(record(snap.id, snap.data()))
        },

        createFoodRecord: (body, { operation } = {}) => operation ? save(operation, true) : prepare(body).then((op) => save(op, true)),
        updateFoodRecord: (id, _body, { operation }) => {
            if (operation.id !== id || operation.version < 1) throw conflict('Open the record again before saving.')
            return save(operation, false)
        },

        async deleteFoodRecord(id, { binding, expectedVersion, date, allowMissing = false }) {
            assertVersion(expectedVersion)
            const ref = doc(records(binding), id)
            const removedDate = await runTransaction(ref.firestore, async (tx) => {
                const snap = await tx.get(ref)
                assertCurrent(binding)
                if (!snap.exists()) {
                    if (allowMissing) return date
                    throw notFound('That food record was not found.')
                }
                if (snap.data().version !== expectedVersion) throw conflict('This record changed since you opened it.')
                tx.delete(ref)
                return snap.data().date
            })
            assertCurrent(binding)
            return response({ id, date: removedDate })
        },
    }
}
