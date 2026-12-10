import assert from 'node:assert/strict'
import {
    after,
    before,
    beforeEach,
    test,
} from 'node:test'

import { readFile } from 'node:fs/promises'

import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
} from '@firebase/rules-unit-testing'

import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    getDocFromServer,
    serverTimestamp,
    setDoc,
    Timestamp,
    writeBatch,
    updateDoc,
} from 'firebase/firestore'

import { selectHistory, weeklyRecap } from '../src/services/foodHistory.js'
import { dayTotals } from '../src/services/foodTotals.js'
import { createMockApi } from '../src/api/mockApi.js'
import { memoryStorage } from './helpers.js'
import { createFirestoreFoodApi } from '../src/api/firestoreFoodApi.js'
import { createFirestoreGoalApi } from '../src/api/firestoreGoalApi.js'
import { createFirestoreProfileApi } from '../src/api/firestoreProfileApi.js'

let environment

const profilePath = (uid) =>
    `users/${uid}/settings/profile`

function databaseFor(uid) {
    return uid
        ? environment.authenticatedContext(uid).firestore()
        : environment.unauthenticatedContext().firestore()
}

function newProfile(overrides = {}) {
    return {
        age: 35,
        weightKg: 60,
        previousWeightUnknown: false,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        ...overrides,
    }
}

async function seedProfile(uid = 'user-a') {
    await environment.withSecurityRulesDisabled(async (context) => {
        const timestamp = Timestamp.fromMillis(1700000000000)

        await setDoc(
            doc(context.firestore(), profilePath(uid)),
            {
                age: 35,
                weightKg: 60,
                previousWeightUnknown: false,
                version: 1,
                createdAt: timestamp,
                updatedAt: timestamp,
            },
        )
    })
}

before(async () => {
    environment = await initializeTestEnvironment({
        projectId: 'demo-renalplate',
        firestore: {
            host: '127.0.0.1',
            port: 8085,
            rules: await readFile(
                new URL('../firestore.rules', import.meta.url),
                'utf8',
            ),
        },
    })
})

beforeEach(async () => {
    await environment.clearFirestore()
})

after(async () => {
    await environment?.cleanup()
})

test('owner can read their profile', async () => {
    await seedProfile()

    await assertSucceeds(
        getDoc(doc(databaseFor('user-a'), profilePath('user-a'))),
    )
})

test('signed-out user cannot read a profile', async () => {
    await seedProfile()

    await assertFails(
        getDoc(doc(databaseFor(null), profilePath('user-a'))),
    )
})

test('another user cannot read a profile', async () => {
    await seedProfile()

    await assertFails(
        getDoc(doc(databaseFor('user-b'), profilePath('user-a'))),
    )
})

test('owner can create a profile at version 1', async () => {
    await assertSucceeds(
        setDoc(
            doc(databaseFor('user-a'), profilePath('user-a')),
            newProfile(),
        ),
    )
})

test('another user cannot create the owner’s profile', async () => {
    await assertFails(
        setDoc(
            doc(databaseFor('user-b'), profilePath('user-a')),
            newProfile(),
        ),
    )
})

test('creation cannot start at version 2', async () => {
    await assertFails(
        setDoc(
            doc(databaseFor('user-a'), profilePath('user-a')),
            newProfile({ version: 2 }),
        ),
    )
})

test('owner can update with the next version', async () => {
    await seedProfile()

    await assertSucceeds(
        updateDoc(
            doc(databaseFor('user-a'), profilePath('user-a')),
            {
                weightKg: 61,
                version: 2,
                updatedAt: serverTimestamp(),
            },
        ),
    )
})

test('update without increasing the version is rejected', async () => {
    await seedProfile()

    await assertFails(
        updateDoc(
            doc(databaseFor('user-a'), profilePath('user-a')),
            {
                weightKg: 61,
                updatedAt: serverTimestamp(),
            },
        ),
    )
})

test('another user cannot update a profile', async () => {
    await seedProfile()

    await assertFails(
        updateDoc(
            doc(databaseFor('user-b'), profilePath('user-a')),
            {
                weightKg: 61,
                version: 2,
                updatedAt: serverTimestamp(),
            },
        ),
    )
})

test('invalid field values are rejected', async () => {
    const reference = doc(
        databaseFor('user-a'),
        profilePath('user-a'),
    )

    for (const invalidFields of [
        { age: '35' },
        { age: 0 },
        { weightKg: 701 },
        { ckdStage: 'G6' },
        { previousWeightUnknown: 'yes' },
        { otherConditions: 'x'.repeat(501) },
    ]) {
        await assertFails(
            setDoc(reference, newProfile(invalidFields)),
        )
    }
})

test('extra fields cannot be inserted into a profile', async () => {
    await assertFails(
        setDoc(
            doc(databaseFor('user-a'), profilePath('user-a')),
            newProfile({ activePlanId: 'fake-plan' }),
        ),
    )
})

test('createdAt cannot be changed', async () => {
    await seedProfile()

    await assertFails(
        updateDoc(
            doc(databaseFor('user-a'), profilePath('user-a')),
            {
                version: 2,
                createdAt: Timestamp.fromMillis(0),
                updatedAt: serverTimestamp(),
            },
        ),
    )
})

test('client-provided update time is rejected', async () => {
    await seedProfile()

    await assertFails(
        updateDoc(
            doc(databaseFor('user-a'), profilePath('user-a')),
            {
                version: 2,
                updatedAt: Timestamp.fromMillis(0),
            },
        ),
    )
})

test('owner cannot delete the profile', async () => {
    await seedProfile()

    await assertFails(
        deleteDoc(doc(databaseFor('user-a'), profilePath('user-a'))),
    )
})

test('client cannot change activePlanId on the user document', async () => {
    await assertFails(
        setDoc(
            doc(databaseFor('user-a'), 'users/user-a'),
            { activePlanId: 'fake-plan' },
        ),
    )
})

test('client cannot create a confirmed goal plan', async () => {
    await assertFails(
        setDoc(
            doc(databaseFor('user-a'), 'users/user-a/goalPlans/fake-plan'),
            { sourceType: 'calculated' },
        ),
    )
})
function adapterFor(uid, options = {}) {
    const auth = { currentUser: { uid }, authStateReady: async () => {} }
    const db = databaseFor(uid)
    return createFirestoreProfileApi({ getAuth: () => auth, getDb: () => db, ...options })
}

test('adapter creates version 1 and patches only submitted section fields', async () => {
    const api = adapterFor('user-a')
    const profile = await api.getProfile()
    assert.deepEqual(profile.meta, { uid: 'user-a', profileVersion: 0 })
    assert.equal(profile.data.updatedAt, null)
    const created = await api.patchProfile({ weightKg: 60 }, { expectedUid: 'user-a', expectedVersion: 0 })
    assert.equal(created.meta.profileVersion, 1)
    const ref = doc(databaseFor('user-a'), profilePath('user-a'))
    const before = (await getDocFromServer(ref)).data()
    const changed = await api.patchProfile(
        { ckdStage: 'unknown', dialysis: null },
        { expectedUid: 'user-a', expectedVersion: 1 },
    )
    const after = (await getDocFromServer(ref)).data()
    assert.equal(changed.meta.profileVersion, 2)
    assert.equal(changed.data.ckdStage, 'unknown')
    assert.equal(changed.data.updatedAt, after.updatedAt.toDate().toISOString())
    assert.deepEqual(after, {
        ...before, ckdStage: 'unknown', dialysis: null, version: 2, updatedAt: after.updatedAt,
    })
    assert.equal(Object.hasOwn(after, 'previousWeightUnknown'), false)
})

test('adapter rejects a different UID, a stale version, and a null boolean without writing', async () => {
    await seedProfile()
    const api = adapterFor('user-a')
    const patch = { weightKg: 70 }
    await assert.rejects(api.patchProfile(patch, { expectedUid: 'user-b', expectedVersion: 1 }), { code: 'CONFLICT' })
    await assert.rejects(api.patchProfile(patch, { expectedUid: 'user-a', expectedVersion: 0 }), { code: 'CONFLICT' })
    await assert.rejects(api.patchProfile(
        { previousWeightUnknown: null },
        { expectedUid: 'user-a', expectedVersion: 1 },
    ), { code: 'VALIDATION_FAILED' })
    const profile = await api.getProfile()
    assert.equal(profile.data.weightKg, 60)
    assert.equal(profile.meta.profileVersion, 1)
})

test('adapter reports committed data when refreshing the timestamp fails', async () => {
    const api = adapterFor('user-a', {
        readDocument: async () => { throw new Error('Read unavailable') },
    })
    const result = await api.patchProfile(
        { previousWeightUnknown: false },
        { expectedUid: 'user-a', expectedVersion: 0 },
    )
    assert.deepEqual(result.meta, { uid: 'user-a', profileVersion: 1, refreshPending: true })
    assert.equal(result.data.updatedAt, null)
    const saved = await adapterFor('user-a').getProfile()
    assert.equal(saved.meta.profileVersion, 1)
    assert.equal(saved.data.previousWeightUnknown, false)
    assert.ok(saved.data.updatedAt)
})

test('official goal pointers and history are owner-readable and backend-write-only', async () => {
    const a = databaseFor('user-a')
    const b = databaseFor('user-b')
    const absent = await assertSucceeds(getDoc(doc(a, 'users/user-a')))
    assert.equal(absent.exists(), false)
    await environment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'users/user-a'), { activePlanId: 'older', version: 2 })
        await setDoc(doc(db, 'users/user-b'), { unapproved: 'private' })
        await setDoc(doc(db, 'users/user-a/goalPlans/older'), { effectiveAt: '2026-01-01T00:00:00Z', requestFingerprint: 'private' })
        await setDoc(doc(db, 'users/user-a/goalPlans/newer'), { effectiveAt: '2026-01-02T00:00:00Z' })
    })
    await assertFails(getDoc(doc(b, 'users/user-a')))
    await assertFails(getDoc(doc(b, 'users/user-b')))
    await assertFails(getDocs(collection(b, 'users/user-a/goalPlans')))
    await assertFails(updateDoc(doc(a, 'users/user-a'), { activePlanId: 'newer' }))
    await assertFails(deleteDoc(doc(a, 'users/user-a/goalPlans/older')))
    const adapter = createFirestoreGoalApi({
        auth: { account: { value: { uid: 'user-a' } }, captureSession: () => ({ isCurrent: () => true }) },
        getDb: () => a,
    })
    const { data } = await adapter.listGoalPlans()
    assert.equal(data.activePlanId, 'older')
    assert.deepEqual(data.items.map(({ id }) => id), ['newer', 'older'])
    assert.ok(!('requestFingerprint' in data.items[1]))
})

test('goal source rules restrict UID, versions, fields, timestamps and deletion', async () => {
    const a = databaseFor('user-a')
    const b = databaseFor('user-b')
    const path = 'users/user-a/careTeamRecommendations/one'
    const data = { recommendedOn: '2026-01-01', proteinG: 40.5, version: 1, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
    await assertFails(setDoc(doc(b, path), data))
    await assertFails(setDoc(doc(a, path), { ...data, legacy: false }))
    await assertFails(setDoc(doc(a, path), { ...data, version: 2 }))
    await assertFails(setDoc(doc(a, path), { ...data, proteinG: null }))
    await assertSucceeds(setDoc(doc(a, path), data))
    await assertFails(getDoc(doc(b, path)))
    await assertSucceeds(getDocs(collection(a, 'users/user-a/careTeamRecommendations')))
    await assertFails(updateDoc(doc(a, path), { updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(a, path), { version: 2, createdAt: Timestamp.fromMillis(1), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(a, path), { version: 2, updatedAt: Timestamp.fromMillis(1) }))
    await assertSucceeds(updateDoc(doc(a, path), { version: 2, note: 'Updated', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(doc(a, path)))
    const custom = 'users/user-a/settings/customGoal'
    const { recommendedOn, ...targets } = data
    await assertFails(setDoc(doc(a, custom), targets))
    await assertSucceeds(setDoc(doc(a, custom), { ...targets, energyKcal: 1500 }))
    await assertFails(getDoc(doc(b, custom)))
    await assertFails(deleteDoc(doc(a, custom)))
})

test('goal adapter saves only validated fields and rejects stale edits', async () => {
    const db = databaseFor('user-a')
    const adapter = createFirestoreGoalApi({
        auth: {
            account: { value: { uid: 'user-a' } },
            captureSession(uid) {
                assert.equal(uid, 'user-a')
                return { isCurrent: () => true }
            },
        },
        getDb: () => db,
    })
    const edit = { uid: 'user-a', version: 0, timeZone: 'Asia/Taipei' }
    await assert.rejects(adapter.putCustomGoal({ proteinG: '40' }, edit), { code: 'VALIDATION_FAILED' })
    const body = { energyKcal: '1500', proteinG: '42.5' }
    await assert.rejects(adapter.putCustomGoal({ ...body, legacy: true }, edit), { code: 'VALIDATION_FAILED' })
    const { data: saved } = await adapter.putCustomGoal(body, edit)
    assert.equal(saved.version, 1)
    assert.ok(saved.updatedAt.endsWith('Z'))
    assert.ok(!('legacy' in saved))
    await assert.rejects(adapter.putCustomGoal(body, edit), { code: 'CONFLICT' })
    const { data: changed } = await adapter.putCustomGoal({ ...body, note: 'new' }, { ...edit, version: 1 })
    assert.equal(changed.version, 2)
    assert.equal(changed.createdAt, saved.createdAt)
    const { data: recommendation } = await adapter.createCareTeamRecommendation({
        recommendedOn: '2026-01-01', proteinG: '40',
    }, edit)
    assert.equal(recommendation.recommendedOn, '2026-01-01')
    const list = await adapter.listCareTeamRecommendations({ limit: 3 })
    assert.equal(list.data.items[0].id, recommendation.id)
})

const foodPath = (id) => `users/user-a/foodRecords/${id}`
const foodDate = '2025-01-12'
const foodInput = (changes = {}) => ({
    date: foodDate, method: 'photo',
    items: [{ name: '?', quantity: 1, unit: 'bowl', energyKcal: 0, proteinG: null, photoIds: ['photo-a'] }],
    photos: [{ id: 'photo-a', thumbnail: 'data:image/jpeg;base64,AAAA', url: 'blob:temporary', storageRef: 'local' }],
    ...changes,
})

function foodAdapter(uid = 'user-a', options = {}) {
    return createFirestoreFoodApi({
        auth: {
            account: { value: { uid } },
            captureSession(expected) {
                assert.equal(expected, uid)
                return { isCurrent: () => true }
            },
        },
        getDb: () => databaseFor(uid),
        ...options,
    })
}

function foodWrite(operation) {
    return { ...operation.payload, version: 1, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        createOperationId: operation.operationId, createHash: operation.hash,
        lastOperationId: operation.operationId, lastHash: operation.hash }
}

test('cloud food records keep precise values and reject a fifth details segment', async () => {
    const api = foodAdapter()
    const tfdaCatalogRef = `A0550601@${'a'.repeat(64)}`
    const item = { name: 'White rice', quantity: 150, unit: 'g', energyKcal: 274.5, proteinG: 4.65 }
    const input = foodInput({ method: 'manual', items: [item] })
    const operation = await api.prepare(input)
    const ref = doc(databaseFor('user-a'), foodPath(operation.id))
    const data = foodWrite(operation)
    await assertFails(setDoc(ref, { ...data, items: [{ ...data.items[0], details: `${data.items[0].details}:${tfdaCatalogRef}` }] }))
    await assertSucceeds(setDoc(ref, data))
    const { data: original } = await api.getFoodRecord(operation.id)
    assert.equal(original.items[0].proteinG, 4.65)
    const override = { ...original.items[0], proteinG: 5.25 }
    const changes = { ...input, items: [override] }
    const edit = await api.prepare(changes, { original })
    await api.updateFoodRecord(operation.id, changes, { operation: edit })
    const reopened = (await api.getFoodRecord(operation.id)).data.items[0]
    assert.equal(reopened.proteinG, 5.25)
    assert.equal(reopened.energyKcal, item.energyKcal)
    assert.equal(Object.hasOwn(reopened, 'tfdaCatalogRef'), false)
})

test('food rules allow ten complete items and reject nested photo fields', async () => {
    const api = foodAdapter()
    const input = foodInput()
    const op = await api.prepare(input)
    const data = foodWrite(op)
    const a = databaseFor('user-a')
    const b = databaseFor('user-b')
    const guest = databaseFor(null)
    const ref = doc(a, foodPath(op.id))
    await assertFails(setDoc(doc(b, foodPath(op.id)), data))
    await assertFails(setDoc(ref, { ...data, photos: [{ id: 'photo-a', thumbnail: 'data:image/jpeg;base64,AAAA' }] }))
    await assertFails(setDoc(ref, { ...data, items: [{ ...data.items[0], url: 'blob:bad' }] }))
    await assertFails(setDoc(ref, { ...data, items: [{ ...data.items[0], quantity: '1' }] }))
    await assertFails(setDoc(ref, { ...data, items: [{ ...data.items[0], photoIds: ['unlisted'] }] }))
    await assertFails(setDoc(ref, { ...data, version: 2 }))
    await assertFails(setDoc(ref, { ...data, updatedAt: Timestamp.fromMillis(1000) }))
    const many = Array.from({ length: 10 }, (_, i) => ({
        ...data.items[0], details: `item-${i}:bowl:m:7`, proteinG: 3.1,
    }))
    await assertFails(setDoc(ref, { ...data, items: [...many, data.items[0]] }))
    await assertFails(setDoc(ref, { ...data, items: [...many.slice(0, -1), { ...many.at(-1), storageRef: 'bad' }] }))
    await assertFails(setDoc(ref, { ...data, items: [...many.slice(0, -1), { ...many.at(-1), details: 'id:invalid:m:7' }] }))
    await assertFails(setDoc(ref, { ...data, items: [...many.slice(0, -1), { ...many.at(-1), energyKcal: Infinity }] }))
    await assertSucceeds(setDoc(ref, { ...data, items: many }))
    await assertSucceeds(getDoc(ref))
    await assertSucceeds(getDocs(collection(a, 'users/user-a/foodRecords')))
    await assertFails(getDoc(doc(guest, foodPath(op.id))))
    await assertFails(getDocs(collection(b, 'users/user-a/foodRecords')))
    await assertFails(updateDoc(doc(b, foodPath(op.id)), { version: 2, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ref, { updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ref, { version: 2, createdAt: Timestamp.fromMillis(20), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ref, { version: 2, updatedAt: serverTimestamp(),
        items: [...many.slice(0, -1), { ...many.at(-1), thumbnail: 'data:image/jpeg;base64,AAAA' }] }))
    await assertSucceeds(updateDoc(ref, { version: 2, updatedAt: serverTimestamp(),
        items: many.map((item) => ({ ...item, proteinG: 4.1 })) }))
    await assertFails(deleteDoc(doc(b, foodPath(op.id))))
    await assertSucceeds(deleteDoc(ref))
})

test('food create retries do not duplicate records or undo later edits', async () => {
    const api = foodAdapter()
    const input = foodInput()
    const operation = await api.prepare(input)
    const { data: saved } = await api.createFoodRecord(input, { operation })
    assert.equal(saved.items[0].energyKcal, 0)
    assert.equal(saved.items[0].proteinG, null)
    assert.deepEqual(saved.photos, [])
    assert.deepEqual(saved.items[0].photoIds, [])
    const snapshot = (await getDoc(doc(databaseFor('user-a'), foodPath(saved.id)))).data()
    assert.ok(!('photos' in snapshot))
    assert.ok(!('photoIds' in snapshot.items[0]))
    assert.ok(saved.updatedAt.endsWith('Z'))
    const again = await api.createFoodRecord(input, { operation })
    assert.equal(again.data.id, saved.id)
    const changes = { ...input, date: '2025-01-13', items: [{ ...saved.items[0], name: '??' }, { ...input.items[0], name: 'Tea' }] }
    const edit = await api.prepare(changes, { original: saved })
    const { data: updated } = await api.updateFoodRecord(saved.id, changes, { operation: edit })
    assert.equal(updated.version, 2)
    assert.equal(updated.createdAt, saved.createdAt)
    assert.equal(updated.items[0].id, saved.items[0].id)
    assert.notEqual(updated.items[1].id, saved.items[0].id)
    assert.deepEqual((await api.createFoodRecord(input, { operation })).data, updated)
    const originalDay = (await api.listFoodRecords({ date: foodDate })).data.items
    const newDay = (await api.listFoodRecords({ date: updated.date })).data.items
    assert.equal(dayTotals(originalDay, foodDate).recordCount, 0)
    assert.equal(dayTotals(newDay, updated.date).itemCount, 2)
    await assert.rejects(api.createFoodRecord(input, { operation: { ...operation, hash: 'f'.repeat(64) } }), { code: 'CONFLICT' })
    const stale = await api.prepare(changes, { original: saved })
    await assert.rejects(api.updateFoodRecord(saved.id, changes, { operation: stale }), { code: 'CONFLICT' })
    const deletion = { binding: api.capture(), date: updated.date, expectedVersion: 1 }
    await assert.rejects(api.deleteFoodRecord(saved.id, deletion), { code: 'CONFLICT' })
    await api.deleteFoodRecord(saved.id, { ...deletion, expectedVersion: 2 })
    assert.deepEqual((await api.deleteFoodRecord(saved.id, { ...deletion, expectedVersion: 2, allowMissing: true })).data,
        { id: saved.id, date: updated.date })
    assert.equal((await api.listFoodRecords()).data.total, 0)
})

test('committed food save remains successful when the follow-up read fails', async () => {
    const api = foodAdapter('user-a', { readDocument: async () => { throw Error('offline') } })
    const { data, meta } = await api.createFoodRecord(foodInput())
    assert.equal(meta.refreshPending, true)
    assert.equal(data.version, 1)
    assert.equal((await foodAdapter().listFoodRecords()).data.total, 1)
})

test('food queries read past the cursor at equal timestamps and retain complete weekly totals', async () => {
    const op = await foodAdapter().prepare(foodInput())
    await environment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        const batch = writeBatch(db)
        for (let i = 0; i < 105; i++) {
            const data = foodWrite(op)
            batch.set(doc(db, foodPath(`record-${String(i).padStart(3, '0')}`)), {
                ...data, items: [{ ...data.items[0], name: i === 104 ? '\u7092\u98ef' : 'Rice' }],
            })
        }
        await batch.commit()
    })
    const api = foodAdapter()
    const { data } = await api.listFoodRecords({ from: '2025-01-01', to: '2025-01-31' })
    assert.equal(data.total, 105)
    assert.equal(new Set(data.items.map(({ id }) => id)).size, 105)
    assert.equal(selectHistory(data.items, { query: '\u7092', missingOnly: true }).length, 1)
    assert.equal(weeklyRecap(data.items, 'this-week', foodDate).recordsWithMissing, 105)
    assert.equal((await api.listFoodRecords({ date: foodDate })).data.total, 105)
    assert.equal((await api.listFoodRecords({ recentItems: 3 })).data.total, 3)
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(api.listFoodRecords({ signal: controller.signal }), { name: 'AbortError' })
})

test('a late food read and a prepared write are rejected after the captured session ends', async () => {
    let current = true
    let release
    const delayed = new Promise((resolve) => { release = resolve })
    const auth = {
        account: { value: { uid: 'user-a' } },
        captureSession: () => ({ isCurrent: () => current }),
    }
    const adapter = foodAdapter('user-a', { auth, readDocument: () => delayed })
    const operation = await adapter.prepare(foodInput())
    const pending = assert.rejects(adapter.getFoodRecord(operation.id), { code: 'ACCOUNT_CHANGED' })
    current = false
    release({ exists: () => false })
    await pending
    await assert.rejects(adapter.createFoodRecord(foodInput(), { operation }), { code: 'ACCOUNT_CHANGED' })
})

test('personal mock food and thumbnails stay local when cloud food is used', async () => {
    const storage = memoryStorage()
    const mock = createMockApi({ storage, today: () => foodDate, latencyMs: 0 })
    const thumb = 'data:image/jpeg;base64,AAAA'
    await mock.createFoodRecord({
        ...foodInput(), photos: [{ id: 'photo-a', mimeType: 'image/jpeg', sizeBytes: 4, thumbnail: thumb }],
    })
    const cloud = foodAdapter()
    assert.equal((await cloud.listFoodRecords()).data.total, 0)
    await cloud.createFoodRecord(foodInput({ items: [{ ...foodInput().items[0], name: 'Cloud rice' }] }))
    const { items } = (await mock.listFoodRecords()).data
    assert.equal(items.length, 1)
    assert.equal(items[0].photos[0].url, thumb)
    assert.notEqual(items[0].items[0].name, 'Cloud rice')
})

test('food adapter creates and updates ten items without storing any photo references', async () => {
    const api = foodAdapter()
    const items = Array.from({ length: 10 }, (_, index) => ({
        name: `Food ${index + 1}`, quantity: index + 1, unit: 'bowl',
        energyKcal: index * 10, proteinG: 2.1,
        confirmedChecks: ['quantity', 'energyKcal', 'proteinG'],
        valueSource: index === 0 ? 'demo_estimate' : 'manual',
        photoIds: ['photo-a'], thumbnail: 'data:image/jpeg;base64,AAAA', storageRef: 'local',
    }))
    const input = foodInput({ items })
    const { data: created } = await api.createFoodRecord(input)
    const next = { ...input, items: created.items.map((item) => ({ ...item, proteinG: 3.2 })) }
    const operation = await api.prepare(next, { original: created })
    const { data: updated } = await api.updateFoodRecord(created.id, next, { operation })
    assert.equal(updated.method, 'photo')
    assert.equal(updated.version, 2)
    assert.equal(updated.items.length, 10)
    assert.deepEqual(updated.items.map(({ id }) => id), created.items.map(({ id }) => id))
    assert.equal(updated.items[0].valueSource, 'demo_estimate')
    assert.deepEqual(updated.items[0].confirmedChecks, items[0].confirmedChecks)
    assert.equal(updated.items[0].energyKcal, 0)
    assert.deepEqual(updated.photos, [])
    const stored = (await getDoc(doc(databaseFor('user-a'), foodPath(created.id)))).data()
    assert.ok(!('photos' in stored))
    for (const item of stored.items) {
        assert.deepEqual(Object.keys(item).sort(), ['details', 'energyKcal', 'name', 'proteinG', 'quantity'])
    }
})
