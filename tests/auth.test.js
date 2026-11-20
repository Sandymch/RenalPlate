import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateEmail, validatePassword, validateCredentials, PASSWORD_MIN } from '../src/auth/validation.js'
import { loadAccountSession, saveAccountSession, clearAccountSession } from '../src/auth/session.js'
import { createAuthApi, unavailableAuth } from '../src/api/authApi.js'
import { ApiError } from '../src/api/errors.js'
import { ACCOUNT_SESSION_KEY, PERSONAL_DATA_KEYS } from '../src/prototype/dataScope.js'
import { entryDecision } from '../src/router/entryGuard.js'
import { memoryStorage } from './helpers.js'

test('email: trimmed, lower-cased, basic shape', () => {
    assert.deepEqual(validateEmail('  Ana@Example.COM '), { value: 'ana@example.com', error: null })
    assert.equal(validateEmail('').error, 'Enter your email address.')
    for (const bad of ['ana', 'ana@', '@example.com', 'ana@example', 'a b@example.com']) assert.ok(validateEmail(bad).error, bad)
})

test('password: required; creating needs the minimum length; never trimmed', () => {
    assert.equal(validatePassword('').error, 'Enter your password.')
    assert.equal(validatePassword('', { creating: true }).error, 'Create a password.')
    assert.equal(validatePassword('short', { creating: true }).error, `Use at least ${PASSWORD_MIN} characters.`)
    assert.equal(validatePassword('short').error, null, 'logging in leaves length rules to the server')
    assert.equal(validatePassword(' spaced pass ').value, ' spaced pass ')
    assert.deepEqual(validateCredentials({ email: 'x', password: '' }).errors, { email: 'Enter an email address like name@example.com.', password: 'Enter your password.' })
})

test('account session keeps the email only and is part of local data deletion', () => {
    const s = memoryStorage()
    assert.equal(loadAccountSession(s), null)
    saveAccountSession(s, { email: 'ana@example.com', password: 'nope' }, { now: () => 't' })
    assert.deepEqual(JSON.parse(s.getItem(ACCOUNT_SESSION_KEY)), { email: 'ana@example.com', signedInAt: 't' })
    assert.ok(PERSONAL_DATA_KEYS.includes(ACCOUNT_SESSION_KEY))
    clearAccountSession(s)
    assert.equal(loadAccountSession(s), null)
    assert.equal(loadAccountSession(memoryStorage({ [ACCOUNT_SESSION_KEY]: '{oops' })), null)
})

function fakeFetch(responses) {
    const calls = []
    const fn = async (url, init) => {
        calls.push({ url, ...init, body: init.body ? JSON.parse(init.body) : undefined })
        const r = responses.shift()
        if (r === 'offline') throw new TypeError('network')
        return { ok: r.status < 400, status: r.status, json: async () => r.body }
    }
    return { fn, calls }
}

test('auth api: draft paths, JSON body, cookie credentials, error mapping', async () => {
    const { fn, calls } = fakeFetch([
        { status: 201, body: { data: { email: 'ana@example.com' } } },
        { status: 401, body: { error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } } },
        { status: 409, body: { error: { code: 'EMAIL_TAKEN', message: 'An account already uses this email.', fieldErrors: { email: 'Already in use.' } } } },
        { status: 204 },
        'offline',
    ])
    const api = createAuthApi({ baseUrl: 'https://api.test', fetchImpl: fn })
    assert.equal(api.available, true)
    assert.deepEqual((await api.register({ email: 'ana@example.com', password: 'longenough' })).data, { email: 'ana@example.com' })
    assert.deepEqual(calls[0], { url: 'https://api.test/auth/register', method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: { email: 'ana@example.com', password: 'longenough' } })
    await assert.rejects(api.login({ email: 'ana@example.com', password: 'x' }), (e) => e instanceof ApiError && e.status === 401 && e.message === 'Email or password is incorrect.')
    await assert.rejects(api.register({ email: 'ana@example.com', password: 'longenough' }), (e) => e.code === 'EMAIL_TAKEN' && e.fieldErrors.email === 'Already in use.')
    assert.equal(await api.logout(), null)
    assert.equal(calls[3].url, 'https://api.test/auth/logout')
    await assert.rejects(api.me(), (e) => e.code === 'UNAVAILABLE')
    assert.equal(unavailableAuth.available, false)
})

test('guard with accounts on: sign in first, then the profile rules', () => {
    const to = (name, fullPath = '/x', query = {}) => ({ name, fullPath, query })
    const go = (route, { signedIn, profile = null }) => entryDecision({ to: route, mode: 'personal', profile, accountsOn: true, signedIn })
    const active = { displayName: 'A', acknowledgedAt: 't', exitedAt: null }
    assert.equal(go(to('welcome'), { signedIn: false }), null)
    assert.equal(go(to('welcome-login'), { signedIn: false }), null)
    assert.equal(go(to('welcome-register'), { signedIn: false }), null)
    assert.deepEqual(go(to('welcome-profile'), { signedIn: false }), { name: 'welcome', query: {} }, 'no local profile without an account')
    assert.deepEqual(go(to('home', '/home'), { signedIn: false, profile: active }), { name: 'welcome', query: {} }, 'a local profile alone does not open the app')
    assert.deepEqual(go(to('account', '/account'), { signedIn: true }), { name: 'welcome-profile', query: { redirect: '/account' } })
    assert.equal(go(to('account', '/account'), { signedIn: true, profile: active }), null)
    assert.deepEqual(go(to('welcome-login'), { signedIn: true, profile: active }), { path: '/home' })
})

test('guard in mock mode: Log in and Create account pages open only before a profile exists', () => {
    const to = (name) => ({ name, fullPath: '/w', query: {} })
    assert.equal(entryDecision({ to: to('welcome-login'), mode: 'personal', profile: null }), null)
    assert.equal(entryDecision({ to: to('welcome-register'), mode: 'personal', profile: null }), null)
    const exited = { displayName: 'A', acknowledgedAt: 't', exitedAt: 'e' }
    assert.deepEqual(entryDecision({ to: to('welcome-login'), mode: 'personal', profile: exited }), { name: 'welcome', query: {} })
})
