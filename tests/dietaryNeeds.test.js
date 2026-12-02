import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initializeApp, deleteApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'
import { createFirestoreDietaryNeedsApi } from '../src/api/firestoreDietaryNeedsApi.js'
import { createHttpApi } from '../src/api/httpApi.js'
import { createMockApi, MOCK_STORE_KEY } from '../src/api/mockApi.js'
import { ALLERGEN_CODES } from '../src/config/allergenCategories.js'
import { validateDietaryNeeds } from '../src/utils/goalValidation.js'
import { emptyStore } from '../src/api/migrateV1.js'
import { memoryStorage } from './helpers.js'

test('dietary payloads rebuild nested fields and require a strict custom allergen', () => {
    const validate = (input) => validateDietaryNeeds(input, { allowedCodes: ALLERGEN_CODES, today: '2026-11-29' })
    const item = { code: 'other', custom: true, label: '  Kiwi ', privateData: 'discard' }
    const { value, errors } = validate({
        allergies: { status: 'specified', items: [item], extra: true },
        avoidFoods: [{ label: '  Okra ', extra: true }],
        restrictions: [{
            item: 'Sodium', type: 'limit', threshold: '1.5', unit: 'g/day',
            source: 'other', confirmed: false, effectiveDate: '2026-11-29', createdAt: 'client', extra: true,
        }],
        version: 99,
    })
    assert.deepEqual(errors, {})
    assert.deepEqual(value.allergies, { status: 'specified', items: [{ code: 'other', custom: true, label: 'Kiwi' }] })
    assert.deepEqual(value.avoidFoods, [{ label: 'Okra' }])
    assert.deepEqual(value.restrictions[0], {
        id: null, item: 'Sodium', type: 'limit', threshold: 1.5, unit: 'g/day',
        source: 'other', confirmed: false, effectiveDate: '2026-11-29', note: null,
    })
    assert.equal(value.version, undefined)
    for (const changed of [{ custom: 'true' }, { custom: 1 }, { custom: undefined }, { custom: false }, { code: 'peanuts' }]) {
        assert.ok(validate({ allergies: { status: 'specified', items: [{ ...item, ...changed }] } }).errors.allergies)
    }
    for (const status of ['unanswered', 'unknown', 'none_known']) {
        assert.ok(validate({ allergies: { status, items: [item] } }).errors.allergies)
    }
    assert.ok(validate({ allergies: { status: 'specified', items: [] } }).errors.allergies)
})

test('older mock data is interpreted without rewriting it, and separately scoped Demo can record uncertainty', async () => {
    const storage = memoryStorage()
    const old = emptyStore()
    old.dietaryNeeds.allergies.status = 'unknown'
    old.dietaryNeeds.updatedAt = 'old-time'
    old.dietaryNeeds.avoidFoods = [{ label: 'Old food' }]
    const raw = JSON.stringify(old)
    storage.setItem(MOCK_STORE_KEY, raw)
    const mock = createMockApi({ storage })
    const demo = createMockApi({ storage, storeKey: 'test-demo', legacyKey: null })
    assert.equal((await mock.getDietaryNeeds()).data.allergies.status, 'unanswered')
    assert.equal(storage.getItem(MOCK_STORE_KEY), raw)
    const saved = await demo.putDietaryNeeds({ avoidFoods: [{ label: 'Demo food' }] })
    assert.equal(saved.data.allergies.status, 'unanswered')
    await demo.putDietaryNeeds({ allergies: { status: 'unknown', items: [] } })
    assert.equal((await demo.getDietaryNeeds()).data.allergies.status, 'unknown')
    assert.deepEqual((await mock.getDietaryNeeds()).data.avoidFoods, [{ label: 'Old food' }])
    assert.equal(storage.getItem(MOCK_STORE_KEY), raw)
})

test('old responses are rejected after switching UID or signing in again with the same UID', async () => {
    const app = initializeApp({ projectId: 'demo-renalplate-unit' }, 'dietary-unit')
    try {
        for (const nextUid of ['account-b', 'account-a']) {
            const firebase = { currentUser: { uid: 'account-a' }, authStateReady: async () => {} }
            const originalUser = firebase.currentUser
            const session = { isCurrent: () => firebase.currentUser === originalUser }
            let readStarted
            let finishRead
            const started = new Promise((resolve) => { readStarted = resolve })
            const result = new Promise((resolve) => { finishRead = resolve })
            const api = createFirestoreDietaryNeedsApi({
                getAuth: () => firebase, getDb: () => getFirestore(app),
                async readDocument(ref) {
                    assert.equal(ref.path, 'users/account-a/settings/dietaryNeeds')
                    readStarted()
                    return result
                },
                save() { assert.fail('An old session must not reach FastAPI') },
            })
            const binding = { expectedUid: 'account-a', session, expectedVersion: 0, timeZone: 'Asia/Taipei' }
            const pending = assert.rejects(api.getDietaryNeeds(binding), { code: 'CONFLICT' })
            await started
            firebase.currentUser = { uid: nextUid }
            finishRead({ exists: () => false })
            await pending
            await assert.rejects(api.putDietaryNeeds({}, binding), { code: 'CONFLICT' })
        }
    } finally {
        await deleteApp(app)
    }
})

test('restriction dates use the submitted IANA zone before a save is sent', async () => {
    const day = '2026-11-29'
    const app = initializeApp({ projectId: 'demo-renalplate-unit' }, 'dietary-date-test')
    const input = { restrictions: [{ item: 'Sodium', source: 'care_team', type: 'limit', effectiveDate: day }] }
    const requests = []
    const api = createFirestoreDietaryNeedsApi({
        getAuth: () => ({ currentUser: { uid: 'date-uid' }, authStateReady: async () => {} }),
        getDb: () => getFirestore(app),
        now: () => new Date('2026-11-28T18:00:00Z'),
        async save(request) { requests.push(request); throw new Error('offline') },
    })
    const binding = { expectedUid: 'date-uid', expectedVersion: 0, session: { isCurrent: () => true } }
    try {
        await assert.rejects(api.putDietaryNeeds(input, { ...binding, timeZone: 'America/Los_Angeles' }), {
            code: 'VALIDATION_FAILED', fieldErrors: { 'restriction-0-effectiveDate': 'The date cannot be in the future.' },
        })
        assert.equal(requests.length, 0)
        await assert.rejects(api.putDietaryNeeds(input, { ...binding, timeZone: 'Asia/Taipei' }), { code: 'OUTCOME_UNKNOWN' })
        assert.equal(requests[0].timeZone, 'Asia/Taipei')
        assert.equal(requests[0].restrictions[0].effectiveDate, day)
    } finally {
        await deleteApp(app)
    }
})

test('stale Dietary Needs 401 cannot trigger the current account unauthorized callback', async () => {
    let current = true
    let unauthorizedCalls = 0
    let readResponse
    let markSent
    const sent = new Promise((resolve) => { markSent = resolve })
    const http = createHttpApi({
        baseUrl: 'http://127.0.0.1:8000',
        onUnauthorized() { unauthorizedCalls++ },
        fetchImpl(url, init) {
            assert.equal(url, 'http://127.0.0.1:8000/dietary-needs')
            assert.equal(init.method, 'PUT')
            assert.equal(init.headers.Authorization, 'Bearer fixture')
            markSent()
            return new Promise((resolve) => { readResponse = resolve })
        },
    })
    const settled = assert.rejects(http.putDietaryNeeds({}, {
        isCurrent: () => current,
        getIdToken: async () => 'fixture',
    }), { code: 'ACCOUNT_CHANGED' })
    await sent
    current = false
    readResponse(new Response(null, { status: 401 }))
    await settled
    assert.equal(unauthorizedCalls, 0)
})
