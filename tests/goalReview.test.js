import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readGoalReview, submitGoalReview } from '../src/utils/goalReview.js'
import { todayInTimeZone } from '../src/utils/dates.js'
import { createHttpApi } from '../src/api/httpApi.js'

const requestId = 'fe091644-fd1b-4cb8-875d-d927c6d49703'

test('each Review freezes the Firestore source, pointer, version and time zone', async () => {
    const inputs = {
        goals: {
            getActivePlanId: async () => 'unloaded-active',
            getGoalPlan: async (id) => ({ id }),
            getCareTeamRecommendation: async (id, uid) => ({ data: { id, uid, version: 2 } }),
            getCustomGoal: async () => ({ data: { version: 3 } }),
        },
        readProfile: async () => ({ meta: { uid: 'a', profileVersion: 4 }, data: {} }),
        uid: 'a', careId: 'c1', rulesVersion: 'v1', requestId, timeZone: 'Australia/Melbourne',
    }
    for (const [sourceType, extra] of [
        ['calculated', { rulesVersion: 'v1', expectedProfileVersion: 4 }],
        ['care_team', { sourceRef: { careTeamRecommendationId: 'c1' }, expectedSourceVersion: 2 }],
        ['custom', { expectedSourceVersion: 3 }],
    ]) {
        const { body } = await readGoalReview({ ...inputs, sourceType })
        assert.deepEqual(body, { requestId, sourceType, expectedActivePlanId: 'unloaded-active', timeZone: inputs.timeZone, ...extra })
        assert.ok(Object.isFrozen(body))
    }
    await assert.rejects(readGoalReview({
        ...inputs, sourceType: 'custom', goals: { ...inputs.goals, getCustomGoal: async () => ({ data: {} }) },
    }), { code: 'CONFLICT' })
})

test('date-only boundaries use the selected IANA zone, including Melbourne daylight saving', () => {
    const instant = new Date('2026-01-01T14:00:00Z')
    assert.equal(todayInTimeZone('Asia/Taipei', instant), '2026-01-01')
    assert.equal(todayInTimeZone('Australia/Melbourne', instant), '2026-01-02')
    assert.equal(todayInTimeZone('Australia/Melbourne', new Date('2026-07-01T13:30:00Z')), '2026-07-01')
    assert.equal(todayInTimeZone('America/Los_Angeles', new Date('2026-01-01T01:00:00Z')), '2025-12-31')
    assert.throws(() => todayInTimeZone('Invalid/City'), RangeError)
    assert.throws(() => todayInTimeZone(undefined), RangeError)
})

test('commit precedes refresh; refreshing after failure does not replay POST', async () => {
    const events = []
    const refresh = async () => { events.push('read'); if (events.length === 3) throw Error('offline') }
    const review = { body: { requestId, timeZone: 'Asia/Taipei' }, session: { isCurrent: () => true } }
    await assert.rejects(submitGoalReview({
        review, confirm: async () => { events.push('post'); return { meta: { replayed: true } } },
        onCommitted: () => events.push('saved'), refresh,
    }), /offline/)
    await refresh()
    assert.deepEqual(events, ['post', 'saved', 'read', 'read'])
})

test('scoped POST ignores a late 401 and preserves the original request on retry', async () => {
    let current = true
    let unauthorized = 0
    const payload = { requestId, sourceType: 'custom', expectedActivePlanId: null, expectedSourceVersion: 2, timeZone: 'Asia/Taipei' }
    const session = { isCurrent: () => current, getIdToken: async () => 'fixture' }
    const sent = []
    const api = createHttpApi({
        baseUrl: 'http://127.0.0.1:8000',
        onUnauthorized: () => unauthorized++,
        async fetchImpl(url, options) {
            sent.push([url, options.method, options.body])
            if (sent.length === 1) return new Response('{}', { status: 201 })
            if (sent.length === 2) return Response.json({ data: { id: requestId, sourceType: 'custom' }, meta: { replayed: true } })
            current = false
            return new Response('{}', { status: 401 })
        },
    })
    await assert.rejects(api.createGoalPlan(payload, session), { code: 'OUTCOME_UNKNOWN' })
    assert.equal((await api.createGoalPlan(payload, session)).meta.replayed, true)
    await assert.rejects(api.createGoalPlan(payload, session), { code: 'ACCOUNT_CHANGED' })
    assert.equal(unauthorized, 0)
    assert.deepEqual(sent, Array(3).fill(['http://127.0.0.1:8000/goal-plans', 'POST', JSON.stringify(payload)]))
})

test('scoped HTTP preserves structured field and calculation errors', async () => {
    const error = { code: 'REFERENCE_UNAVAILABLE', message: 'Unavailable', fieldErrors: { age: ['Required'] }, calculation: { status: 'missing' } }
    const api = createHttpApi({ fetchImpl: async () => Response.json({ error }, { status: 422 }) })
    await assert.rejects(api.createGoalPlan({}, { isCurrent: () => true, getIdToken: async () => 'fixture' }), error)
})
