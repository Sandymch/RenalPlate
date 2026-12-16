import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { env } from 'node:process'
import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDocs, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore'
import { createFirestoreExploreSavedApi } from '../src/api/firestoreExploreSavedApi.js'
import { SAVED_LIMIT_MESSAGE } from '../src/services/explore/savedLimit.js'

const skip = env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8085'
const path = (uid) => 'users/' + uid + '/settings/savedExploreItems'
const data = (...itemIds) => ({ itemIds, updatedAt: serverTimestamp() })
let emulator
before(async () => {
    if (skip) return
    emulator = await initializeTestEnvironment({
        projectId: 'demo-renalplate-explore',
        firestore: { host: '127.0.0.1', port: 8085, rules: await readFile('firestore.rules', 'utf8') },
    })
    await emulator.clearFirestore()
})
after(() => emulator?.cleanup())

test('only the owner can read and write a single constrained Explore list', { skip }, async () => {
    const db = emulator.authenticatedContext('alice').firestore()
    const ref = doc(db, path('alice'))
    await assertFails(setDoc(ref, data('a', 'b')))
    await setDoc(ref, data('a'))
    for (const other of [emulator.unauthenticatedContext(), emulator.authenticatedContext('bob')]) {
        const foreign = doc(other.firestore(), path('alice'))
        await assertFails(getDocFromServer(foreign))
        await assertFails(setDoc(foreign, data('b', 'a')))
        await assertFails(deleteDoc(foreign))
    }
    await assertFails(getDocs(collection(db, 'users/alice/settings')))
    await assertFails(deleteDoc(ref))
    for (const invalid of [data('a', 'a'), data('b'), data('b/c', 'a'), data(42, 'a'),
        data('', 'a'), data('x'.repeat(129), 'a'), { ...data('b', 'a'), owner: 'alice' },
        { ...data('b', 'a'), updatedAt: new Date(0) }]) {
        await assertFails(setDoc(ref, invalid))
    }
    const ids = ['a']
    for (const id of ['b', 'c', 'd', 'e']) {
        ids.unshift(id)
        await setDoc(ref, data(...ids))
    }
    // Another UID has five independent slots, even for the exact same items.
    const bob = emulator.authenticatedContext('bob').firestore()
    const own = doc(bob, path('bob'))
    for (let n = 1; n <= 5; n++) await setDoc(own, data(...ids.slice(-n)))
    assert.deepEqual((await getDocFromServer(own)).data().itemIds, ids)
    await assertFails(setDoc(own, data('f', ...ids)))
    await assertFails(setDoc(ref, data('f', ...ids)))
    await assertFails(setDoc(ref, data('f', ...ids.slice(0, 4))))
    assert.deepEqual((await getDocFromServer(ref)).data().itemIds, ids)
    await setDoc(ref, data('e', 'd', 'b', 'a'))
    await setDoc(ref, data('f', 'e', 'd', 'b', 'a'))
})

test('independent devices race for slot five, sync, remove, and re-add without duplicates', { skip }, async (t) => {
    const uid = 'shared'
    function device() {
        const db = emulator.authenticatedContext(uid).firestore()
        const auth = { captureSession: () => ({ isCurrent: () => true }) }
        let seen
        const connection = createFirestoreExploreSavedApi({ db, auth }).connect(uid,
            (items) => { seen = items?.map((e) => e.itemId) }, () => assert.fail('listener failed'))
        t.after(connection.stop)
        return { change: connection.change, seen: () => seen,
            read: async () => (await getDocFromServer(doc(db, path(uid)))).data().itemIds }
    }
    const a = device()
    const b = device()
    await Promise.all([a.change('one', false), b.change('one', false)])
    assert.deepEqual(await b.read(), ['one'])
    for (const id of ['two', 'three', 'four']) await a.change(id, false)
    const race = await Promise.allSettled([a.change('five', false), b.change('six', false)])
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1)
    assert.equal(race.find((r) => r.status === 'rejected').reason.message, SAVED_LIMIT_MESSAGE)
    const full = await a.read()
    assert.equal(full.length, 5)
    assert.deepEqual(full.slice(1), ['four', 'three', 'two', 'one'])
    await b.change(full[0], false)
    await assert.rejects(a.change('extra', false), { message: SAVED_LIMIT_MESSAGE })
    assert.deepEqual(await b.read(), full)
    await b.change('three', true)
    await a.change('extra', false)
    const final = ['extra', full[0], 'four', 'two', 'one']
    for (let i = 0; i < 100 && b.seen()?.[0] !== 'extra'; i++) await wait(30)
    assert.deepEqual(b.seen(), final)
    assert.deepEqual(await device().read(), final)
    for (const id of final) await b.change(id, true)
    assert.deepEqual(await a.read(), [])
})
