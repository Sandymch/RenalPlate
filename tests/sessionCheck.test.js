import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkSession, endSession, takeSessionEndedNote, SESSION_ENDED_FLAG } from '../src/auth/sessionCheck.js'
import { saveAccountSession, loadAccountSession } from '../src/auth/session.js'
import { createHttpApi } from '../src/api/httpApi.js'
import { ApiError } from '../src/api/errors.js'
import { memoryStorage } from './helpers.js'

const authWith = (me) => ({ available: true, me })
const err = (status) => new ApiError({ code: 'X', status, message: 'x' })

test('start-up: 200 with an email signs in, even without a saved marker', async () => {
    const s = memoryStorage()
    assert.equal(await checkSession({ auth: authWith(async () => ({ data: { email: 'ana@example.com' } })), storage: s }), 'signed-in')
    assert.equal(loadAccountSession(s).email, 'ana@example.com')
})

test('start-up: 401 ends a saved session and leaves the note once', async () => {
    const s = memoryStorage(); const notes = memoryStorage()
    saveAccountSession(s, { email: 'ana@example.com' })
    assert.equal(await checkSession({ auth: authWith(async () => { throw err(401) }), storage: s, notes }), 'signed-out')
    assert.equal(loadAccountSession(s), null)
    assert.equal(notes.getItem(SESSION_ENDED_FLAG), '1')
    assert.equal(takeSessionEndedNote(notes), true)
    assert.equal(takeSessionEndedNote(notes), false)
})

test('start-up: 401 without a saved session leaves no note', async () => {
    const notes = memoryStorage()
    assert.equal(await checkSession({ auth: authWith(async () => { throw err(401) }), storage: memoryStorage(), notes }), 'signed-out')
    assert.equal(notes.getItem(SESSION_ENDED_FLAG), null)
})

test('start-up: offline, server errors, odd replies and slow servers change nothing', async () => {
    for (const me of [async () => { throw err(503) }, async () => { throw err(500) }, async () => ({ data: {} }), () => new Promise(() => {})]) {
        const s = memoryStorage(); saveAccountSession(s, { email: 'ana@example.com' }, { now: () => 't' })
        assert.equal(await checkSession({ auth: authWith(me), storage: s, timeoutMs: 30 }), 'unknown')
        assert.deepEqual(loadAccountSession(s), { email: 'ana@example.com', signedInAt: 't' })
    }
    assert.equal(await checkSession({ auth: { available: false }, storage: memoryStorage() }), 'unknown')
})

test('right after a session ended, start-up waits for a manual log in', async () => {
    const notes = memoryStorage({ [SESSION_ENDED_FLAG]: '1' })
    let asked = false
    assert.equal(await checkSession({ auth: authWith(async () => { asked = true; return { data: { email: 'a@b.co' } } }), storage: memoryStorage(), notes }), 'signed-out')
    assert.equal(asked, false)
})

test('endSession clears only the marker', () => {
    const s = memoryStorage({ 'renalplate:mock-api:v2': 'keep' }); const notes = memoryStorage()
    saveAccountSession(s, { email: 'a@b.co' })
    assert.equal(endSession(s, { notes }), true)
    assert.equal(s.getItem('renalplate:mock-api:v2'), 'keep')
    assert.equal(endSession(s, { notes: memoryStorage() }), false)
})

test('data requests: attach a Bearer token and notify only on 401', async () => {
    let unauthorizedCalls = 0
    let tokenCalls = 0

    const replies = [
        {
            status: 401,
            body: {
                error: {
                    code: 'UNAUTHORIZED',
                    message: 'Log in again.',
                },
            },
        },
        { status: 500, body: null },
        { status: 200, body: { data: { ok: 1 } } },
    ]

    const api = createHttpApi({
        baseUrl: '',
        onUnauthorized: () => {
            unauthorizedCalls++
        },
        getIdToken: async () => {
            tokenCalls++
            return `test-token-${tokenCalls}`
        },
        fetchImpl: async (url, init) => {
            assert.equal(url, '/profile')
            assert.equal(init.credentials, 'omit')
            assert.equal(
                init.headers.Authorization,
                `Bearer test-token-${tokenCalls}`,
            )

            const reply = replies.shift()

            return {
                ok: reply.status < 400,
                status: reply.status,
                json: async () => reply.body,
            }
        },
    })

    await assert.rejects(api.getProfile(), (e) => e.status === 401)
    await assert.rejects(api.getProfile(), (e) => e.status === 500)
    assert.deepEqual((await api.getProfile()).data, { ok: 1 })

    assert.equal(unauthorizedCalls, 1)
    assert.equal(tokenCalls, 3)
})

test('data requests: token failure prevents the HTTP request', async () => {
    const tokenError = new ApiError({
        code: 'UNAUTHORIZED',
        status: 401,
        message: 'Log in to continue.',
    })

    let fetchCalls = 0

    const api = createHttpApi({
        baseUrl: '',
        getIdToken: async () => {
            throw tokenError
        },
        fetchImpl: async () => {
            fetchCalls++
            throw new Error('This request must not be sent.')
        },
    })

    await assert.rejects(
        api.getProfile(),
        (error) => error === tokenError,
    )

    assert.equal(fetchCalls, 0)
})

test('data requests: 204 returns null without parsing JSON', async () => {
    let jsonCalls = 0

    const api = createHttpApi({
        baseUrl: '',
        getIdToken: async () => 'test-token',
        fetchImpl: async () => ({
            ok: true,
            status: 204,
            json: async () => {
                jsonCalls++
                throw new Error('A 204 response has no JSON body.')
            },
        }),
    })

    const result = await api.deleteFoodRecord('record-1')

    assert.equal(result, null)
    assert.equal(jsonCalls, 0)
})