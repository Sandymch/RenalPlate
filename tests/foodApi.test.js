import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockApi, MOCK_STORE_KEY } from '../src/api/mockApi.js'
import { memoryStorage, sequenceIds, fixedNow } from './helpers.js'

const item = (o = {}) => ({ name: 'Rice', quantity: '1', unit: 'bowl', energyKcal: '200', proteinG: '4', ...o })
// 2026-11-19 10:00 UTC; the local date depends on TZ, so tests pass a date that is never in the future
const make = (storage = memoryStorage()) =>
    createMockApi({ storage, now: fixedNow('2026-11-19T10:00:00.000Z'), createId: sequenceIds('f') })

test('create, list by date, get', async () => {
    const api = make()
    const a = await api.createFoodRecord({ date: '2026-11-18', method: 'manual', items: [item()] })
    await api.createFoodRecord({ date: '2026-11-17', method: 'manual', items: [item({ name: 'Tofu' })] })
    assert.equal(a.data.version, 1)
    assert.equal(a.data.items[0].energyKcal, 200)
    const list = await api.listFoodRecords({ date: '2026-11-18' })
    assert.equal(list.data.total, 1)
    assert.equal((await api.getFoodRecord(a.data.id)).data.items[0].name, 'Rice')
})

test('update replaces in place, keeps item ids, bumps version (A-8)', async () => {
    const api = make()
    const a = (await api.createFoodRecord({ date: '2026-11-18', method: 'manual', items: [item()] })).data
    const keptId = a.items[0].id
    const b = (await api.updateFoodRecord(a.id, {
        date: '2026-11-18', method: 'manual',
        items: [{ ...item({ quantity: '2', energyKcal: '400' }), id: keptId }, item({ name: 'Egg', id: 'not-mine' })],
    }, { expectedVersion: 1 })).data
    assert.equal(b.id, a.id)
    assert.equal(b.version, 2)
    assert.equal(b.items[0].id, keptId)
    assert.notEqual(b.items[1].id, 'not-mine') // unknown ids get new ones
    assert.equal(b.createdAt, a.createdAt)
    assert.equal((await api.listFoodRecords()).data.total, 1) // no second meal
})

test('update with a stale version is a conflict; the saved record stays as it was', async () => {
    const api = make()
    const a = (await api.createFoodRecord({ date: '2026-11-18', method: 'manual', items: [item()] })).data
    await api.updateFoodRecord(a.id, { date: '2026-11-18', items: [item({ energyKcal: '300' })] }, { expectedVersion: 1 })
    await assert.rejects(
        api.updateFoodRecord(a.id, { date: '2026-11-18', items: [item({ energyKcal: '999' })] }, { expectedVersion: 1 }),
        (e) => e.status === 409)
    assert.equal((await api.getFoodRecord(a.id)).data.items[0].energyKcal, 300)
})

test('an invalid update keeps the saved record unchanged', async () => {
    const api = make()
    const a = (await api.createFoodRecord({ date: '2026-11-18', method: 'manual', items: [item()] })).data
    await assert.rejects(api.updateFoodRecord(a.id, { date: '2026-11-18', items: [] }), (e) => e.status === 422)
    assert.equal((await api.getFoodRecord(a.id)).data.version, 1)
})

test('future dates are rejected; past dates have no limit (D-066)', async () => {
    const api = make()
    await assert.rejects(api.createFoodRecord({ date: '2026-11-21', items: [item()] }), (e) => Boolean(e.fieldErrors?.date))
    assert.equal((await api.createFoodRecord({ date: '2020-01-01', items: [item()] })).data.date, '2020-01-01')
})

test('delete removes only that record', async () => {
    const api = make()
    const a = (await api.createFoodRecord({ date: '2026-11-18', items: [item()] })).data
    await api.createFoodRecord({ date: '2026-11-18', items: [item()] })
    await api.deleteFoodRecord(a.id)
    assert.equal((await api.listFoodRecords({ date: '2026-11-18' })).data.total, 1)
    await assert.rejects(api.getFoodRecord(a.id), (e) => e.status === 404)
})

test('demo recognition returns labelled samples or fails on request', async () => {
    const api = make()
    const r = await api.recognizeDemo({ scenario: 'normal' })
    assert.equal(r.data.demo, true)
    assert.ok(r.data.items.every((i) => i.valueSource === 'demo_estimate'))
    assert.equal((await api.recognizeDemo({ scenario: 'empty' })).data.items.length, 0)
    await assert.rejects(api.recognizeDemo({ scenario: 'error' }), (e) => e.status === 503)
})

test('a store saved before the Food Log existed gets an empty food list', async () => {
    const storage = memoryStorage()
    const api = make(storage)
    await api.getProfile()
    const store = JSON.parse(storage.getItem(MOCK_STORE_KEY))
    delete store.foodRecords
    storage.setItem(MOCK_STORE_KEY, JSON.stringify(store))
    assert.equal((await make(storage).listFoodRecords()).data.total, 0)
})
