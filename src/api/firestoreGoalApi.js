import { collection, doc, getCountFromServer, getDocFromServer, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore'
import { getFirebaseDb } from '../firebase/init.js'
import { conflict, notFound, unavailable, validationFailed } from './errors.js'
import { validateCareTeamRecommendation, validateCustomGoal } from '../utils/goalValidation.js'
import { requireGoalVersion } from '../utils/goalReview.js'
import { todayInTimeZone } from '../utils/dates.js'

function isoTimestamp(value) {
    if (value?.toDate) return value.toDate().toISOString()
    const millis = typeof value === 'string' ? Date.parse(value) : NaN
    return Number.isFinite(millis) ? new Date(millis).toISOString() : null
}

function record(snapshot) {
    const { requestFingerprint: _private, ...data } = snapshot.data()
    for (const field of ['createdAt', 'updatedAt', 'effectiveAt']) {
        if (field in data) data[field] = isoTimestamp(data[field])
    }
    return { ...data, id: snapshot.id }
}

export function createFirestoreGoalApi({ auth, getDb = getFirebaseDb }) {
    function scope(expectedUid = auth.account.value?.uid) {
        const session = auth.captureSession(expectedUid)
        const user = doc(getDb(), 'users', expectedUid)
        const assertCurrent = () => {
            if (!session.isCurrent()) throw conflict('The signed-in account has changed.')
        }
        return { user, assertCurrent }
    }

    function sourceRef(user, kind, id) {
        if (kind === 'custom') return doc(user, 'settings', 'customGoal')
        const sources = collection(user, 'careTeamRecommendations')
        return id == null ? doc(sources) : doc(sources, id)
    }

    async function readSource(kind, id, uid) {
        const { user, assertCurrent } = scope(uid)
        const snapshot = await getDocFromServer(sourceRef(user, kind, id))
        assertCurrent()
        return { data: snapshot.exists() ? record(snapshot) : null }
    }

    async function saveSource(kind, id, input, { uid, version, timeZone }) {
        const { user, assertCurrent } = scope(uid)
        if (!Number.isSafeInteger(version) || version < 0) throw conflict('Review the latest goal source before editing.')
        let today
        try {
            today = todayInTimeZone(timeZone)
        } catch {
            throw validationFailed({ recommendedOn: 'A supported time zone is required.' })
        }
        const allowed = ['energyKcal', 'proteinG', 'note', ...(kind === 'custom' ? [] : ['recommendedOn'])]
        if (Object.keys(input).some((field) => !allowed.includes(field))) {
            throw validationFailed({ source: 'Remove unsupported goal source fields.' })
        }
        const { value, errors } = kind === 'custom'
            ? validateCustomGoal(input)
            : validateCareTeamRecommendation(input, { today })
        if (Object.keys(errors).length) throw validationFailed(errors)
        const ref = sourceRef(user, kind, id)
        const saved = await runTransaction(user.firestore, async (transaction) => {
            const before = await transaction.get(ref)
            assertCurrent()
            const current = before.exists() ? requireGoalVersion(before.data().version) : 0
            if (current !== version || current >= Number.MAX_SAFE_INTEGER) {
                throw conflict('The goal source changed. Reload and review your edits.')
            }
            const next = current + 1
            transaction.set(ref, {
                ...value,
                version: next,
                updatedAt: serverTimestamp(),
                ...(before.exists() ? {} : { createdAt: serverTimestamp() }),
            }, { merge: true })
            return { ...value, id: ref.id, version: next, createdAt: isoTimestamp(before.data()?.createdAt), updatedAt: null }
        })
        assertCurrent()
        try {
            const snapshot = await getDocFromServer(ref)
            assertCurrent()
            if (snapshot.exists() && snapshot.data().version === saved.version) return { data: record(snapshot) }
        } catch {
            assertCurrent()
        }
        return { data: saved, meta: { refreshPending: true } }
    }

    return {
        async getActivePlanId(uid) {
            const { user, assertCurrent } = scope(uid)
            const snapshot = await getDocFromServer(user)
            assertCurrent()
            const id = snapshot.data()?.activePlanId ?? null
            if (id !== null && (typeof id !== 'string' || !id || id.includes('/'))) {
                throw unavailable('The current goal pointer is invalid.')
            }
            return id
        },

        async getGoalPlan(id, uid) {
            const { user, assertCurrent } = scope(uid)
            const snapshot = await getDocFromServer(doc(user, 'goalPlans', id))
            assertCurrent()
            if (!snapshot.exists()) throw notFound('The current goal could not be loaded.')
            return record(snapshot)
        },

        async listGoalPlans(uid) {
            const { user, assertCurrent } = scope(uid)
            const plans = collection(user, 'goalPlans')
            const [activePlanId, history] = await Promise.all([
                this.getActivePlanId(uid),
                getDocsFromServer(query(plans, orderBy('effectiveAt', 'desc'))),
            ])
            const items = history.docs.map(record)
            if (activePlanId && !items.some(({ id }) => id === activePlanId)) {
                const active = await getDocFromServer(doc(plans, activePlanId))
                if (!active.exists()) throw notFound('The current goal could not be loaded.')
                items.unshift(record(active))
            }
            items.sort((a, b) => (Date.parse(b.effectiveAt) || 0) - (Date.parse(a.effectiveAt) || 0))
            assertCurrent()
            return { data: { items, activePlanId } }
        },

        async listCareTeamRecommendations({ limit: count } = {}) {
            const { user, assertCurrent } = scope()
            const sources = collection(user, 'careTeamRecommendations')
            const sort = [orderBy('recommendedOn', 'desc'), orderBy('createdAt', 'desc')]
            const [snapshot, aggregate] = await Promise.all([
                getDocsFromServer(query(sources, ...sort, ...(count ? [limit(count)] : []))),
                count ? getCountFromServer(sources) : null,
            ])
            assertCurrent()
            return { data: { items: snapshot.docs.map(record), total: aggregate?.data().count ?? snapshot.size } }
        },

        getCareTeamRecommendation: (id, uid) => readSource('care_team', id, uid),
        getCustomGoal: (uid) => readSource('custom', null, uid),
        createCareTeamRecommendation: (body, expected) => saveSource('care_team', null, body, expected),
        updateCareTeamRecommendation: (id, body, expected) => saveSource('care_team', id, body, expected),
        putCustomGoal: (body, expected) => saveSource('custom', null, body, expected),
    }
}
