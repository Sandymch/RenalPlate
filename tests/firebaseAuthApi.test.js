import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFirebaseAuthApi } from '../src/api/firebaseAuthApi.js'
import { DISPLAY_NAME_MAX } from '../src/prototype/localProfile.js'

function fixture(writeProfile = async (user, values) => Object.assign(user, values)) {
    const auth = { currentUser: null, authStateReady: async () => {} }
    let observer
    let registrations = 0
    let subscriptions = 0
    const select = (user) => {
        auth.currentUser = user
        observer?.(user)
        return user
    }
    const api = createFirebaseAuthApi({
        auth,
        observe(_auth, listener) {
            subscriptions++
            observer = listener
            return () => { observer = null }
        },
        createUser: async () => {
            registrations++
            return { user: select({ uid: 'new', email: 'new@example.test', displayName: null }) }
        },
        writeProfile,
    })
    return { api, select, registrations: () => registrations, subscriptions: () => subscriptions }
}

test('register requires a valid name before creating a Firebase account', async () => {
    const { api, registrations } = fixture()
    for (const name of [undefined, '', '   ', 'x'.repeat(DISPLAY_NAME_MAX + 1)]) {
        await assert.rejects(api.register({ displayName: name }), (error) =>
            error.code === 'VALIDATION_FAILED' && Boolean(error.fieldErrors.displayName))
    }
    assert.equal(registrations(), 0)
    const response = await api.register({ displayName: '  New   Name  ' })
    assert.equal(response.data.displayName, 'New Name')
    assert.equal(api.account.value.displayName, 'New Name')
    assert.equal(registrations(), 1)
})

test('name failure after creation returns the account, and retry only writes the name', async () => {
    let attempts = 0
    const { api, registrations } = fixture(async (user, values) => {
        if (++attempts === 1) throw new Error('offline')
        Object.assign(user, values)
    })
    const response = await api.register({ displayName: 'New Name' })
    assert.equal(response.meta.displayNamePending, true)
    assert.equal(api.account.value.uid, response.data.uid)
    assert.equal(api.account.value.displayName, null)
    await api.setDisplayName('New Name', response.data.uid)
    assert.equal(api.account.value.displayName, 'New Name')
    assert.equal(registrations(), 1)
    assert.equal(attempts, 2)
})

test('account switches and edits are isolated, including a stale write completion', async () => {
    let release
    let markStarted
    const started = new Promise((resolve) => { markStarted = resolve })
    const waiting = new Promise((resolve) => { release = resolve })
    const { api, select, subscriptions } = fixture(async (user, values) => {
        if (values.displayName === 'Slow A') {
            markStarted()
            await waiting
        }
        Object.assign(user, values)
    })
    const a = { uid: 'a', displayName: 'Name A' }
    const b = { uid: 'b', displayName: 'Name B' }
    const uids = []
    const stop = api.subscribeToUser((uid) => uids.push(uid))
    select(a)
    const pending = api.setDisplayName('Slow A', a.uid)
    const rejected = assert.rejects(pending, { code: 'ACCOUNT_CHANGED' })
    await started
    select(b)
    assert.equal(api.account.value.displayName, 'Name B')
    await assert.rejects(api.setDisplayName('Wrong account', a.uid), { code: 'ACCOUNT_CHANGED' })
    release()
    await rejected
    assert.equal(api.account.value.displayName, 'Name B')
    select(a)
    await api.setDisplayName('Updated A', a.uid)
    assert.equal(api.account.value.displayName, 'Updated A')
    select(b)
    assert.equal(api.account.value.displayName, 'Name B')
    select(null)
    assert.equal(api.account.value, null)
    assert.deepEqual(uids, [null, 'a', 'b', 'a', 'b', null])
    assert.equal(subscriptions(), 1)
    stop()
    api.dispose()
})

test('failed edit preserves the published Auth name', async () => {
    const { api, select } = fixture(async () => { throw new Error('offline') })
    select({ uid: 'a', displayName: 'Original' })
    await assert.rejects(api.setDisplayName('Unsaved', 'a'), { code: 'DISPLAY_NAME_SAVE_FAILED' })
    assert.equal(api.account.value.displayName, 'Original')
})

test('captured goal session checks Auth identity across asynchronous token acquisition', async () => {
    const { api, select } = fixture()
    let release
    const getIdToken = () => new Promise((resolve) => { release = resolve })
    const userA = select({ uid: 'a', getIdToken })
    const session = api.captureSession('a')
    const pending = assert.rejects(session.getIdToken(), { code: 'ACCOUNT_CHANGED' })
    select({ uid: 'b' })
    select(userA)
    release('fixture')
    await pending
    assert.equal(session.isCurrent(), false)
    api.dispose()
})

test('dietary session observation invalidates a same-UID session and ignores profile updates', async () => {
    const { api, select } = fixture()
    const calls = []
    const stop = api.subscribeToSession((uid) => calls.push(uid))
    select({ uid: 'a', displayName: 'First' })
    const previous = api.captureSession('a')
    await api.setDisplayName('Updated', 'a')
    assert.equal(previous.isCurrent(), true)
    select({ uid: 'a', displayName: 'Next session' })
    assert.equal(previous.isCurrent(), false)
    assert.deepEqual(calls, [null, 'a', 'a'])
    stop()
    api.dispose()
})
