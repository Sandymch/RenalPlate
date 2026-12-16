import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scopeKeys } from '../src/prototype/dataScope.js'
import { localSavedApi, loadSavedFoods } from '../src/prototype/savedFoods.js'
import { createSavedState } from '../src/services/explore/savedState.js'

const limit = 'You can save up to 5 items. Remove one to save another.'
for (const mode of ['personal', 'demo']) {
    test(mode + ': fifth succeeds, sixth leaves storage intact, removal frees a slot', async () => {
        const data = new Map()
        const storage = { getItem: (k) => data.get(k), setItem: (k, value) => data.set(k, value) }
        const key = scopeKeys(mode).savedFoods
        const state = createSavedState(localSavedApi(storage, key))
        state.start()
        for (const id of ['a', 'b', 'c', 'd', 'e']) await state.toggleSaved(id)
        const original = data.get(key)
        await state.toggleSaved('e', false)
        await state.toggleSaved('f')
        assert.equal(state.feedback.value, limit)
        assert.equal(data.get(key), original)
        assert.deepEqual(loadSavedFoods(storage, { key }).map((x) => x.itemId), ['e', 'd', 'c', 'b', 'a'])
        await state.toggleSaved('b')
        await state.toggleSaved('f')
        assert.deepEqual(state.savedEntries.value.map((x) => x.itemId), ['f', 'e', 'd', 'c', 'a'])
        state.stop()
        const legacy = JSON.stringify({ version: 1, items: 'abcdef'.split('').map((itemId) => ({ itemId })) })
        data.set(key, legacy)
        state.start()
        await state.toggleSaved('g')
        assert.equal(data.get(key), legacy)
        await state.toggleSaved('a')
        assert.equal(state.savedEntries.value.length, 5)
        state.stop()
    })
}

test('changing accounts, sign-out and same-UID re-login discard late reads, errors and writes', async () => {
    let signIn
    const connections = []
    const state = createSavedState({
        subscribe(fn) { signIn = fn; fn('a'); return () => {} },
        connect(uid, receive, failed) {
            const c = { uid, receive, failed, stop() { c.stopped = true }, isCurrent: () => true,
                change() { return new Promise((resolve, reject) => { c.resolve = resolve; c.reject = reject }) } }
            connections.push(c)
            return c
        },
    })
    state.start()
    const [a] = connections
    assert.equal(state.ready.value, false)
    a.receive([{ itemId: 'a' }])
    const old = state.toggleSaved('b')
    assert.equal(state.busy('b'), true)
    signIn(null)
    assert.equal(a.stopped, true)
    assert.deepEqual(state.savedEntries.value, [])
    signIn('b')
    a.receive([{ itemId: 'a' }])
    a.failed()
    a.resolve()
    await old
    assert.equal(state.phase.value, 'loading')
    assert.equal(state.isSaved('a'), false)
    const b = connections[1]
    b.receive([])
    const write = state.toggleSaved('b')
    signIn('b')
    connections[2].receive([])
    b.reject(new Error('late'))
    await write
    assert.equal(state.feedback.value, '')
    assert.equal(state.busy('b'), false)
    connections[2].failed()
    assert.equal(state.phase.value, 'failed')
    state.stop()
})
