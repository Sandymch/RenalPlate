import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { env as processEnv } from 'node:process'
import { readFile } from 'node:fs/promises'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, inMemoryPersistence, initializeAuth } from 'firebase/auth'
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocs, getFirestore, setDoc, updateDoc } from 'firebase/firestore'
import { createFirestoreDietaryNeedsApi } from '../src/api/firestoreDietaryNeedsApi.js'
import { createHttpApi } from '../src/api/httpApi.js'
import { ALLERGEN_CODES } from '../src/config/allergenCategories.js'
import { createUuid } from '../src/utils/id.js'

const firestoreEnabled = processEnv.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8085'
const integrationEnabled = firestoreEnabled && processEnv.DIETARY_EMULATOR_E2E === '1'
const rules = await readFile('firestore.rules', 'utf8')
const localFirestore = { host: '127.0.0.1', port: 8085 }
const apiUrl = 'http://127.0.0.1:8000'
const origin = 'http://localhost:5173'
const pathFor = (uid) => `users/${uid}/settings/dietaryNeeds`
const data = {
    allergies: { status: 'unanswered', items: [] },
    avoidFoods: [{ label: 'Okra' }],
    restrictions: [],
}
const restriction = {
    item: 'Sodium', type: 'limit', threshold: 1200, unit: 'mg/day',
    source: 'other', confirmed: false, effectiveDate: '2020-01-01',
}

let env
before(async () => {
    if (firestoreEnabled) env = await initializeTestEnvironment({
        projectId: 'demo-renalplate-dietary', firestore: { ...localFirestore, rules },
    })
})
after(async () => env?.cleanup())

test('working-tree Rules allow only the owner to get the document and deny owner client writes', { skip: !firestoreEnabled }, async () => {
    await env.clearFirestore()
    const path = pathFor('dietary-owner')
    const owner = env.authenticatedContext('dietary-owner').firestore()
    const target = doc(owner, path)
    assert.equal((await assertSucceeds(getDocFromServer(target))).exists(), false)
    await assertFails(setDoc(target, data))
    await env.withSecurityRulesDisabled((admin) => setDoc(doc(admin.firestore(), path), data))
    assert.equal((await assertSucceeds(getDocFromServer(target))).exists(), true)
    await assertFails(getDocFromServer(doc(env.authenticatedContext('other').firestore(), path)))
    await assertFails(getDocFromServer(doc(env.unauthenticatedContext().firestore(), path)))
    await assertFails(getDocs(collection(owner, 'users/dietary-owner/settings')))
    await assertFails(updateDoc(target, { version: 2 }))
    await assertFails(deleteDoc(target))
})

async function emulatorAccount(t) {
    const suffix = createUuid()
    const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-renalplate' }, suffix)
    t.after(() => deleteApp(app))
    const auth = initializeAuth(app, { persistence: inMemoryPersistence })
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    const { user } = await createUserWithEmailAndPassword(auth, `dietary-${suffix}@example.test`, createUuid())
    const db = getFirestore(app)
    connectFirestoreEmulator(db, localFirestore.host, localFirestore.port)
    const session = { isCurrent: () => auth.currentUser === user, getIdToken: () => user.getIdToken() }
    const http = createHttpApi({
        baseUrl: apiUrl,
        fetchImpl: (url, init) => fetch(url, { ...init, headers: { ...init.headers, Origin: origin } }),
    })
    const binding = { expectedUid: user.uid, timeZone: 'Asia/Taipei', session }
    const api = createFirestoreDietaryNeedsApi({
        getAuth: () => auth, getDb: () => db, save: http.putDietaryNeeds,
    })
    return { api, auth, db, http, session, binding, uid: user.uid }
}

test('real FastAPI saves with Auth Emulator tokens and Firestore clients read back under working-tree Rules', { skip: !integrationEnabled }, async (t) => {
    const verifiedRules = await initializeTestEnvironment({
        projectId: 'demo-renalplate', firestore: { ...localFirestore, rules },
    })
    t.after(() => verifiedRules.cleanup())
    const preflight = await fetch(apiUrl + '/dietary-needs', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization, content-type' },
    })
    assert.equal(preflight.status, 200)
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
    const missingAuth = await fetch(apiUrl + '/dietary-needs', { method: 'PUT', headers: { Origin: origin }, body: '{}' })
    assert.equal(missingAuth.status, 401)
    assert.equal(missingAuth.headers.get('access-control-allow-origin'), origin)

    const owner = await emulatorAccount(t)
    const other = await emulatorAccount(t)
    const ref = doc(owner.db, pathFor(owner.uid))
    const read = () => owner.api.getDietaryNeeds(owner.binding)
    assert.equal((await read()).meta.dietaryNeedsVersion, 0)
    assert.equal((await getDocFromServer(ref)).exists(), false)
    await assertFails(setDoc(ref, data))

    let stableId
    let stableRowCreatedAt
    let createdAt
    for (const [expectedVersion, status] of ['unanswered', 'unknown', 'none_known', 'specified'].entries()) {
        const items = status === 'specified' ? [
            ...ALLERGEN_CODES.map((code) => ({ code, label: code })),
            ...Array.from({ length: 10 }, (_, i) => ({ code: 'other', label: 'Custom ' + i, custom: true })),
        ] : []
        const payload = {
            ...data, allergies: { status, items },
            avoidFoods: status === 'specified' ? Array.from({ length: 24 }, (_, i) => ({ label: 'Food ' + i })) : data.avoidFoods,
            restrictions: expectedVersion === 0 ? [] : [
                { ...restriction, id: stableId ?? null },
                ...Array.from({ length: status === 'specified' ? 12 : 0 }, (_, i) => ({ ...restriction, item: 'Limit ' + i })),
            ],
        }
        const saved = await owner.api.putDietaryNeeds(payload, { ...owner.binding, expectedVersion })
        assert.equal(saved.meta.dietaryNeedsVersion, expectedVersion + 1)
        const confirmed = await read()
        assert.equal(confirmed.data.allergies.status, status)
        assert.equal(confirmed.data.allergies.items.length, items.length)
        assert.equal(confirmed.data.avoidFoods.length, payload.avoidFoods.length)
        assert.equal(confirmed.data.restrictions.length, payload.restrictions.length)
        assert.match(confirmed.data.updatedAt, /Z$/)
        if (stableId) {
            assert.equal(confirmed.data.restrictions[0].id, stableId)
            assert.equal(confirmed.data.restrictions[0].createdAt, stableRowCreatedAt)
        }
        stableId = confirmed.data.restrictions[0]?.id
        stableRowCreatedAt = confirmed.data.restrictions[0]?.createdAt
        const docCreatedAt = (await getDocFromServer(ref)).data().createdAt
        if (createdAt) assert.equal(docCreatedAt.isEqual(createdAt), true)
        createdAt = docCreatedAt
    }

    const send = (body) => owner.http.putDietaryNeeds({
        ...data, timeZone: owner.binding.timeZone, requestId: createUuid(), expectedVersion: 4, ...body,
    }, owner.session)
    assert.equal((await other.api.getDietaryNeeds(other.binding)).meta.dietaryNeedsVersion, 0)
    await assertFails(getDocFromServer(doc(other.db, pathFor(owner.uid))))
    await assertFails(updateDoc(ref, { version: 5 }))
    await assert.rejects(other.http.putDietaryNeeds({
        ...data, uid: owner.uid, expectedVersion: 0, timeZone: owner.binding.timeZone, requestId: createUuid(),
    }, other.session), (error) => error.status === 422 && Boolean(error.fieldErrors.uid))
    for (const [input, field] of [
        [{ allergies: { status: 'specified', items: [{ code: 'other', custom: 'true', label: 'Kiwi' }] } }, 'allergies.items.0.custom'],
        [{ avoidFoods: [{ label: 'Okra', private: true }] }, 'avoidFoods.0.private'],
        [{ restrictions: [{ ...restriction, id: 'forged-id' }] }, 'restrictions.0.id'],
        [{ restrictions: [{ ...restriction, threshold: 0.12 }] }, 'restrictions.0.threshold'],
        [{ restrictions: [{ ...restriction, effectiveDate: '2099-01-01' }] }, 'restrictions.0.effectiveDate'],
        [{ timeZone: 'Invalid/City' }, 'timeZone'],
    ]) await assert.rejects(send(input), (error) => error.status === 422 && Boolean(error.fieldErrors[field]))
    await assert.rejects(send({ expectedVersion: 1 }), { status: 409, code: 'CONFLICT' })
    assert.equal((await read()).meta.dietaryNeedsVersion, 4)

    const requests = []
    const flakyApi = createFirestoreDietaryNeedsApi({
        getAuth: () => owner.auth, getDb: () => owner.db,
        readDocument: async () => { throw new Error('Post-save Firestore refresh unavailable') },
        async save(request, session) {
            requests.push(request)
            const response = await owner.http.putDietaryNeeds(request, session)
            if (requests.length === 1) throw new Error('Response lost after real commit')
            return response
        },
    })
    const binding = { ...owner.binding, expectedVersion: 4 }
    await assert.rejects(flakyApi.putDietaryNeeds(data, binding), { code: 'OUTCOME_UNKNOWN' })
    assert.equal((await read()).meta.dietaryNeedsVersion, 5)
    const replay = await flakyApi.putDietaryNeeds(data, binding)
    assert.deepEqual(requests[1], requests[0])
    assert.equal(replay.meta.replayed, true)
    assert.equal(replay.meta.refreshPending, true)
    assert.equal(replay.meta.dietaryNeedsVersion, 5)
    assert.equal((await read()).meta.dietaryNeedsVersion, 5)
    await assert.rejects(send({ requestId: requests[0].requestId, avoidFoods: [] }), { status: 409 })
    await send({ expectedVersion: 5 })
    await assert.rejects(owner.http.putDietaryNeeds(requests[0], owner.session), { status: 409 })
    assert.equal((await read()).meta.dietaryNeedsVersion, 6)

    const simultaneous = { ...data, expectedVersion: 6, timeZone: owner.binding.timeZone, requestId: createUuid() }
    const firstAndReplay = await Promise.all([
        owner.http.putDietaryNeeds(simultaneous, owner.session),
        owner.http.putDietaryNeeds(simultaneous, owner.session),
    ])
    assert.deepEqual(firstAndReplay.map((result) => result.meta.dietaryNeedsVersion), [7, 7])
    assert.deepEqual(firstAndReplay.map((result) => result.meta.replayed).sort(), [false, true])
    assert.equal((await read()).meta.dietaryNeedsVersion, 7)
})
