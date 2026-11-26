import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    validateDisplayName, loadLocalProfile, createLocalProfile, renameLocalProfile, acknowledgeLocalProfile,
    profileReady, loadOnboarding, updateOnboarding, emptyOnboarding, guideDue, storageWorks, DISPLAY_NAME_MAX, accountAcknowledged, acknowledgeAccount,
} from '../src/prototype/localProfile.js'
import { LOCAL_PROFILE_KEY, ONBOARDING_KEY } from '../src/prototype/dataScope.js'
import { memoryStorage } from './helpers.js'

test('display name: trimmed, required, limited', () => {
    assert.deepEqual(validateDisplayName('  Ana   Lee '), { value: 'Ana Lee', error: null })
    assert.equal(validateDisplayName('   ').error, 'Enter a name.')
    assert.equal(validateDisplayName(undefined).error, 'Enter a name.')
    assert.equal(validateDisplayName('x'.repeat(DISPLAY_NAME_MAX)).error, null)
    assert.match(validateDisplayName('x'.repeat(DISPLAY_NAME_MAX + 1)).error, /40 characters/)
})

test('create, acknowledge, rename; one profile per browser; no email or password stored', () => {
    const s = memoryStorage({ 'renalplate:mock-api:v2': '{"keep":true}' })
    assert.equal(loadLocalProfile(s), null)
    assert.equal(createLocalProfile(s, ' ').error, 'Enter a name.')
    assert.equal(s.getItem(LOCAL_PROFILE_KEY), null)
    const { profile } = createLocalProfile(s, 'Ana', { now: () => 't1' })
    assert.deepEqual(profile, { displayName: 'Ana', createdAt: 't1', acknowledgedAt: null, exitedAt: null })
    assert.deepEqual(Object.keys(JSON.parse(s.getItem(LOCAL_PROFILE_KEY))).sort(), ['acknowledgedAt', 'createdAt', 'displayName', 'exitedAt'])
    assert.equal(s.getItem('renalplate:mock-api:v2'), '{"keep":true}', 'existing data left as it is')
    assert.throws(() => createLocalProfile(s, 'Bo'), /already exists/)
    assert.equal(profileReady(loadLocalProfile(s)), false)
    acknowledgeLocalProfile(s, { now: () => 't2' })
    acknowledgeLocalProfile(s, { now: () => 't3' })
    assert.equal(loadLocalProfile(s).acknowledgedAt, 't2', 'first confirmation kept')
    assert.equal(profileReady(loadLocalProfile(s)), true)
    assert.equal(renameLocalProfile(s, '').error, 'Enter a name.')
    assert.equal(loadLocalProfile(s).displayName, 'Ana')
    assert.equal(renameLocalProfile(s, 'Ana Lee').profile.displayName, 'Ana Lee')
    assert.equal(loadLocalProfile(s).createdAt, 't1')
})

test('unreadable or invalid profile reads as none', () => {
    assert.equal(loadLocalProfile(memoryStorage({ [LOCAL_PROFILE_KEY]: '{oops' })), null)
    assert.equal(loadLocalProfile(memoryStorage({ [LOCAL_PROFILE_KEY]: '{"displayName":"  "}' })), null)
})

test('onboarding progress: merges, ignores unknown values, never stores answers', () => {
    const s = memoryStorage()
    assert.deepEqual(loadOnboarding(s), emptyOnboarding())
    assert.equal(guideDue(loadOnboarding(s)), true)
    updateOnboarding(s, { guideShownAt: 't1', steps: { health: 'later' } })
    updateOnboarding(s, { steps: { dietary: 'started', goals: 'done', other: 'x' }, extra: 'nope', guideFinishedAt: 5 })
    const o = loadOnboarding(s)
    assert.deepEqual(o.steps, { health: 'later', dietary: 'started', goals: null })
    assert.equal(o.guideFinishedAt, null)
    assert.equal(guideDue(o), false)
    assert.deepEqual(Object.keys(JSON.parse(s.getItem(ONBOARDING_KEY))).sort(), ['guideFinishedAt', 'guideShownAt', 'setupCardDismissedAt', 'steps'])
    updateOnboarding(s, { steps: { health: null } })
    assert.equal(loadOnboarding(s).steps.health, null)
})

test('storageWorks: true for working storage, false when writes fail, and leaves nothing behind', () => {
    const s = memoryStorage()
    assert.equal(storageWorks(s), true)
    assert.equal(s.raw.size, 0)
    assert.equal(storageWorks({ setItem() { throw new Error('quota') }, getItem: () => null, removeItem() {} }), false)
})

test('Firebase acknowledgment remains browser-wide without creating a local name', () => {
    const fresh = memoryStorage()
    assert.equal(accountAcknowledged(fresh), false)
    acknowledgeAccount(fresh)
    assert.equal(accountAcknowledged(fresh), true)
    assert.equal(loadLocalProfile(fresh), null)
    updateOnboarding(fresh, { setupCardDismissedAt: 'date' })
    assert.equal(accountAcknowledged(fresh), true)

    const legacy = memoryStorage()
    createLocalProfile(legacy, 'Old Local Name')
    acknowledgeLocalProfile(legacy)
    assert.equal(accountAcknowledged(legacy), true)
    assert.equal(loadLocalProfile(legacy).displayName, 'Old Local Name')
})
