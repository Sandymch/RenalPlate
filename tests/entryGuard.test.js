import { test } from 'node:test'
import assert from 'node:assert/strict'
import { entryDecision, safeRedirect } from '../src/router/entryGuard.js'
import { profileState, exitLocalProfile, continueLocalProfile, createLocalProfile, acknowledgeLocalProfile, loadLocalProfile } from '../src/prototype/localProfile.js'
import { memoryStorage } from './helpers.js'

const to = (name, fullPath = '/x', query = {}) => ({ name, fullPath, query })
const P = { none: null, unconfirmed: { displayName: 'A', acknowledgedAt: null, exitedAt: null },
    active: { displayName: 'A', acknowledgedAt: 't', exitedAt: null }, exited: { displayName: 'A', acknowledgedAt: 't', exitedAt: 't2' } }
const go = (route, profile, mode = 'personal') => entryDecision({ to: route, mode, profile })

test('safeRedirect accepts in-app paths only', () => {
    assert.equal(safeRedirect('/meal-records?focus=r1'), '/meal-records?focus=r1')
    assert.equal(safeRedirect(['/home']), '/home')
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil', 'home', '', null, '/welcome', '/welcome/profile', '/welcome?x=1']) {
        assert.equal(safeRedirect(bad), null, String(bad))
    }
})

test('no profile: only Welcome and the profile step; the address waits in ?redirect', () => {
    assert.equal(go(to('welcome'), P.none), null)
    assert.equal(go(to('welcome-profile'), P.none), null)
    assert.deepEqual(go(to('welcome-acknowledge'), P.none), { name: 'welcome', query: {} })
    assert.deepEqual(go(to('meal-records', '/meal-records?focus=r1'), P.none), { name: 'welcome', query: { redirect: '/meal-records?focus=r1' } })
    assert.deepEqual(go(to('home', '/home'), P.none), { name: 'welcome', query: {} }, 'Home is the default, no redirect needed')
    assert.deepEqual(go(to('not-found', '/nope'), P.none), { name: 'welcome', query: { redirect: '/nope' } })
})

test('profile not confirmed or exited: Welcome (Continue); Before you begin only while unconfirmed', () => {
    assert.equal(go(to('welcome'), P.unconfirmed), null)
    assert.equal(go(to('welcome-acknowledge'), P.unconfirmed), null)
    assert.deepEqual(go(to('welcome-profile'), P.unconfirmed), { name: 'welcome', query: {} })
    assert.deepEqual(go(to('account', '/account'), P.unconfirmed), { name: 'welcome', query: { redirect: '/account' } })
    assert.equal(go(to('welcome'), P.exited), null)
    assert.deepEqual(go(to('welcome-acknowledge'), P.exited), { name: 'welcome', query: {} })
    assert.deepEqual(go(to('nutrition-goals', '/nutrition-goals?tab=health'), P.exited), { name: 'welcome', query: { redirect: '/nutrition-goals?tab=health' } })
})

test('active profile: the app is open; Welcome sends you on', () => {
    assert.equal(go(to('meal-records', '/meal-records?focus=r1'), P.active), null)
    assert.deepEqual(go(to('welcome'), P.active), { path: '/home' })
    assert.deepEqual(go(to('welcome-acknowledge', '/w', { redirect: '/account' }), P.active), { path: '/account' })
    assert.deepEqual(go(to('welcome', '/w', { redirect: 'https://evil.example' }), P.active), { path: '/home' })
})

test('demo: the app is open without a profile; Welcome is not', () => {
    assert.equal(go(to('home', '/home'), P.none, 'demo'), null)
    assert.deepEqual(go(to('welcome'), P.none, 'demo'), { path: '/home' })
})

test('exit and continue keep the profile and its data', () => {
    const s = memoryStorage({ 'renalplate:mock-api:v2': 'data' })
    createLocalProfile(s, 'Ana')
    assert.equal(profileState(loadLocalProfile(s)), 'unconfirmed')
    acknowledgeLocalProfile(s)
    assert.equal(profileState(loadLocalProfile(s)), 'active')
    exitLocalProfile(s, { now: () => 'e' })
    assert.equal(profileState(loadLocalProfile(s)), 'exited')
    assert.equal(s.getItem('renalplate:mock-api:v2'), 'data')
    continueLocalProfile(s)
    assert.equal(profileState(loadLocalProfile(s)), 'active')
    assert.equal(loadLocalProfile(s).displayName, 'Ana')
    assert.equal(exitLocalProfile(memoryStorage()), null)
})
test('Firebase routing uses the signed-in account name even with an old local profile', () => {
    const go = (route, account, accountAcknowledged = true) => entryDecision({
        to: route, mode: 'personal', profile: P.active, accountsOn: true,
        account, accountAcknowledged,
    })
    assert.deepEqual(go(to('account', '/account'), { uid: 'b', displayName: null }), {
        name: 'welcome-profile', query: { redirect: '/account' },
    })
    assert.equal(go(to('welcome-profile'), { uid: 'b', displayName: '   ' }), null)
    assert.deepEqual(go(to('welcome-profile', '/welcome/profile', { redirect: '/account' }), { uid: 'b', displayName: 'B' }), {
        path: '/account',
    })
    assert.deepEqual(go(to('welcome-register'), { uid: 'b', displayName: 'B' }, false), {
        name: 'welcome-acknowledge', query: {},
    })
    assert.equal(go(to('welcome-acknowledge'), { uid: 'b', displayName: 'B' }, false), null)
    assert.deepEqual(go(to('account', '/account'), null), { name: 'welcome', query: { redirect: '/account' } })
})
