import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockApi, MOCK_STORE_KEY } from '../src/api/mockApi.js'
import { memoryStorage, sequenceIds, fixedNow } from './helpers.js'
import { draftFromItem, draftFromTfda, onFieldEdited, toRecordItem } from '../src/utils/foodDraft.js'

const item = (o = {}) => ({ name: 'Rice', quantity: '1', unit: 'bowl', energyKcal: '200', proteinG: '4', ...o })
// 2026-11-19 10:00 UTC; the local date depends on TZ, so tests pass a date that is never in the future
const make = (storage = memoryStorage()) =>
    createMockApi({ storage, now: fixedNow('2026-11-19T10:00:00.000Z'), createId: sequenceIds('f') })

test('TFDA draft keeps precision and a manual override without saving source details', async () => {
    const storage = memoryStorage()
    const api = make(storage)
    const version = 'a'.repeat(64)
    const draft = draftFromTfda({
        foodId: 'A0550601', version: `sha256:${version}`, name: 'White rice', quantity: 150, unit: 'g',
        nutrition: { energyKcal: 274.5, crudeProteinG: 4.65 },
    })
    const body = { date: '2026-11-18', method: 'manual' }
    const { data: saved } = await api.createFoodRecord({ ...body, items: [toRecordItem(draft)] })
    const legacyStore = JSON.parse(storage.getItem(MOCK_STORE_KEY))
    legacyStore.foodRecords[0].items[0].tfdaCatalogRef = `A0550601@${version}`
    storage.setItem(MOCK_STORE_KEY, JSON.stringify(legacyStore))
    const { data: reopenedRecord } = await make(storage).getFoodRecord(saved.id)
    assert.equal(Object.hasOwn(reopenedRecord.items[0], 'tfdaCatalogRef'), false)
    const reopened = draftFromItem(reopenedRecord.items[0])
    assert.equal(reopened.proteinG, '4.65')
    reopened.proteinG = '5.25'
    onFieldEdited(reopened, 'proteinG')
    await api.updateFoodRecord(saved.id, { ...body, items: [toRecordItem(reopened)] }, { expectedVersion: 1 })
    const [item] = (await make(storage).getFoodRecord(saved.id)).data.items
    assert.equal(item.energyKcal, 274.5)
    assert.equal(item.proteinG, 5.25)
    assert.equal(item.name, 'White rice')
    assert.equal(item.quantity, 150)
    assert.equal(item.unit, 'g')
    assert.equal(storage.getItem(MOCK_STORE_KEY).includes('tfdaCatalogRef'), false)
    for (const key of ['foodId', 'version', 'tfdaCatalogRef']) {
        assert.equal(Object.hasOwn(saved.items[0], key), false)
        assert.equal(Object.hasOwn(item, key), false)
    }
})

test('TFDA bowl conversion saves and reopens the chosen count and unit', async () => {
    const api = make()
    const draft = draftFromTfda({
        name: 'White rice', quantity: 0.5, unit: 'bowl', edibleGrams: 100,
        nutrition: { energyKcal: 183, crudeProteinG: 3.1 },
    })
    const { data } = await api.createFoodRecord({ date: '2026-11-18', method: 'manual', items: [toRecordItem(draft)] })
    const [saved] = (await api.getFoodRecord(data.id)).data.items
    assert.deepEqual(
        [saved.quantity, saved.unit, saved.energyKcal, saved.proteinG],
        [0.5, 'bowl', 183, 3.1],
    )
    assert.equal(Object.hasOwn(saved, 'edibleGrams'), false)
})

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

// ---- device thumbnails (D-082) ----
const THUMB = `data:image/jpeg;base64,${'A'.repeat(400)}`
const photo = (id, extra = {}) => ({ id, status: 'preview_only', storageRef: null, mimeType: 'image/jpeg', sizeBytes: 2000, width: 640, height: 480, ...extra })

test('thumbnails are stored apart from the record and returned as a url', async () => {
    const storage = memoryStorage()
    const api = make(storage)
    const r = await api.createFoodRecord({ date: '2026-11-18', method: 'photo', items: [item()], photos: [photo('p1', { thumbnail: THUMB }), photo('p2')] })
    assert.equal(r.thumbnailsSkipped, false)
    assert.equal(r.data.photos[0].status, 'stored')
    assert.equal(r.data.photos[0].storageRef, 'device-thumb:p1')
    assert.equal(r.data.photos[0].url, THUMB)
    assert.equal(r.data.photos[1].url, null) // no thumbnail sent
    const store = JSON.parse(storage.getItem(MOCK_STORE_KEY))
    const saved = store.foodRecords[0].photos[0]
    assert.equal('thumbnail' in saved, false) // the record keeps only the reference
    assert.equal('url' in saved, false)
    assert.equal(store.photoThumbs.p1, THUMB)
    assert.equal((await api.listFoodRecords({ date: '2026-11-18' })).data.items[0].photos[0].url, THUMB)
})

test('an invalid thumbnail is dropped and never blocks saving', async () => {
    const api = make()
    const r = await api.createFoodRecord({ date: '2026-11-18', items: [item()], photos: [photo('p1', { thumbnail: 'data:image/png;base64,AAAA' })] })
    assert.equal(r.data.photos[0].status, 'preview_only')
    const big = `data:image/jpeg;base64,${'A'.repeat(130000)}`
    const r2 = await api.createFoodRecord({ date: '2026-11-18', items: [item()], photos: [photo('p2', { thumbnail: big })] })
    assert.equal(r2.data.photos[0].url, null)
})

test('a client cannot claim a stored reference the device does not hold', async () => {
    const api = make()
    const r = await api.createFoodRecord({ date: '2026-11-18', items: [item()],
        photos: [photo('p9', { status: 'stored', storageRef: 'device-thumb:p9' })] })
    assert.equal(r.data.photos[0].status, 'preview_only')
    assert.equal(r.data.photos[0].storageRef, null)
})

test('editing keeps stored thumbnails; deleting the record removes them', async () => {
    const storage = memoryStorage()
    const api = make(storage)
    const a = (await api.createFoodRecord({ date: '2026-11-18', items: [item()], photos: [photo('p1', { thumbnail: THUMB })] })).data
    // the edit flow sends back the references it received (with url), no new thumbnail
    const b = (await api.updateFoodRecord(a.id, { date: '2026-11-18', items: [item({ name: 'Rice bowl' })], photos: a.photos },
        { expectedVersion: 1 })).data
    assert.equal(b.photos[0].url, THUMB)
    await api.deleteFoodRecord(a.id)
    assert.deepEqual(JSON.parse(storage.getItem(MOCK_STORE_KEY)).photoThumbs, {})
})

test('when the device is full the record is still saved, without thumbnails', async () => {
    const storage = memoryStorage()
    const api = make(storage)
    await api.getProfile()
    const limit = storage.getItem(MOCK_STORE_KEY).length + 1500 // room for the record, not the thumbnail
    const tight = { getItem: storage.getItem, setItem: (k, v) => { if (String(v).length > limit) throw new Error('QuotaExceededError'); storage.setItem(k, v) } }
    const small = make(tight)
    const r = await small.createFoodRecord({ date: '2026-11-18', method: 'photo', items: [item()], photos: [photo('p1', { thumbnail: `data:image/jpeg;base64,${'B'.repeat(5000)}` })] })
    assert.equal(r.thumbnailsSkipped, true)
    assert.equal(r.data.photos[0].status, 'preview_only')
    const store = JSON.parse(storage.getItem(MOCK_STORE_KEY))
    assert.equal(store.foodRecords.length, 1)
    assert.deepEqual(store.photoThumbs, {})
})
