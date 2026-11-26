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
    updateDoc,
} from 'firebase/firestore'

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
