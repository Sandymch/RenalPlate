import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockApi, MOCK_STORE_KEY } from '../src/api/mockApi.js'
import { V1_KEY } from '../src/api/migrateV1.js'
import {
    MODE_KEY, ACCOUNT_SESSION_KEY, PERSONAL_STORE_KEY, LEGACY_STORE_KEY, HEALTH_CONTEXT_KEY, LOCAL_PROFILE_KEY, ONBOARDING_KEY,
    DEMO_STORE_KEY, DEMO_HEALTH_CONTEXT_KEY, PERSONAL_DATA_KEYS, DEMO_DATA_KEYS,
    scopeKeys, readMode, writeMode, removeKeys, deletePersonalData, clearDemoData, findPersonalData,
} from '../src/prototype/dataScope.js'
import { HEALTH_CONTEXT_KEY as HC_EXPORT, saveHealthContext, loadHealthContext } from '../src/prototype/healthContext.js'
import { memoryStorage, sequenceIds, fixedNow, V1_SAMPLE } from './helpers.js'

const now = fixedNow('2026-11-18T10:00:00.000Z')
const apiFor = (storage, mode) => {
    const k = scopeKeys(mode)
    return createMockApi({ storage, now, createId: sequenceIds(mode), storeKey: k.store, legacyKey: k.legacy })
}
const profile = { heightCm: '159', weightKg: '60', age: '62', ckdStage: 'G3a', dialysis: 'no' }

test('key constants match the modules that use them', () => {
    assert.equal(PERSONAL_STORE_KEY, MOCK_STORE_KEY)
    assert.equal(LEGACY_STORE_KEY, V1_KEY)
    assert.equal(HEALTH_CONTEXT_KEY, HC_EXPORT)
    assert.deepEqual(scopeKeys('personal'), { store: MOCK_STORE_KEY, legacy: V1_KEY, healthContext: HEALTH_CONTEXT_KEY, savedFoods: 'renalplate:explore-saved:v1' })
    assert.deepEqual(scopeKeys('demo'), { store: DEMO_STORE_KEY, legacy: null, healthContext: DEMO_HEALTH_CONTEXT_KEY, savedFoods: 'renalplate:demo:explore-saved:v1' })
    // personal and demo never share a key
    assert.equal(PERSONAL_DATA_KEYS.filter((k) => DEMO_DATA_KEYS.includes(k)).length, 0)
    assert.ok(PERSONAL_DATA_KEYS.every((k) => k.startsWith('renalplate:')) && DEMO_DATA_KEYS.every((k) => k.startsWith('renalplate:demo:')))
})

test('mode: defaults to personal, ignores unknown values, rejects unknown modes', () => {
    const s = memoryStorage()
    assert.equal(readMode(s), 'personal')
    s.setItem(MODE_KEY, 'admin')
    assert.equal(readMode(s), 'personal')
    writeMode(s, 'demo')
    assert.equal(readMode(s), 'demo')
    assert.throws(() => writeMode(s, 'admin'))
    assert.equal(readMode({ getItem() { throw new Error('blocked') } }), 'personal')
})

test('default mock keys are unchanged, so existing data needs no migration', async () => {
    const s = memoryStorage()
    await createMockApi({ storage: s, now }).putProfile(profile)
    assert.ok(s.getItem(MOCK_STORE_KEY))
    assert.equal(s.getItem(DEMO_STORE_KEY), null)
})

test('personal and demo datasets are isolated in storage', async () => {
    const s = memoryStorage()
    await apiFor(s, 'personal').putProfile(profile)
    saveHealthContext({ transplant: 'no' }, { storage: s, now: () => 'p' })
    const personalBefore = PERSONAL_DATA_KEYS.map((k) => s.getItem(k))
    const demo = apiFor(s, 'demo')
    assert.equal((await demo.getProfile()).data.age, null, 'demo starts without personal data')
    await demo.putProfile({ ...profile, age: '70' })
    writeMode(s, 'demo')
    saveHealthContext({ transplant: 'yes' }, { storage: s, now: () => 'd' }) // default key follows the mode
    assert.equal(JSON.parse(s.getItem(DEMO_HEALTH_CONTEXT_KEY)).transplant, 'yes')
    assert.equal(loadHealthContext(s).transplant, 'yes')
    clearDemoData(s)
    writeMode(s, 'personal')
    assert.deepEqual(PERSONAL_DATA_KEYS.map((k) => s.getItem(k)), personalBefore, 'personal keys byte-for-byte unchanged')
    assert.equal(loadHealthContext(s).transplant, 'no')
    assert.equal((await apiFor(s, 'personal').getProfile()).data.age, 62)
})

test('the demo never migrates the personal legacy store', async () => {
    const s = memoryStorage({ [V1_KEY]: JSON.stringify(V1_SAMPLE) })
    assert.equal((await apiFor(s, 'demo').listGoalPlans()).data.items.length, 0)
    assert.ok((await apiFor(s, 'personal').listGoalPlans()).data.items.length > 0)
})

test('deleting only v2 would bring v1 back, which is why v1 is in the deletion list', async () => {
    const s = memoryStorage({ [V1_KEY]: JSON.stringify(V1_SAMPLE) })
    await apiFor(s, 'personal').getProfile()
    s.removeItem(MOCK_STORE_KEY)
    assert.ok((await apiFor(s, 'personal').listGoalPlans()).data.items.length > 0, 'v1 re-migrated')
    assert.ok(PERSONAL_DATA_KEYS.includes(V1_KEY))
})

test('Delete my local data removes the listed keys only', async () => {
    const s = memoryStorage({ [V1_KEY]: JSON.stringify(V1_SAMPLE), 'other-app:x': 'keep', 'renalplate-unrelated': 'keep' })
    await apiFor(s, 'personal').putProfile(profile)
    saveHealthContext({ transplant: 'no' }, { storage: s })
    s.setItem(LOCAL_PROFILE_KEY, '{"displayName":"Ana"}')
    s.setItem(ONBOARDING_KEY, '{}')
    s.setItem(ACCOUNT_SESSION_KEY, '{"email":"ana@example.com"}')
    s.setItem('renalplate:explore-saved:v1', '{"version":1,"items":[{"itemId":"a","savedAt":"2026-11-26T00:00:00.000Z"}]}')
    await apiFor(s, 'demo').putProfile(profile)
    writeMode(s, 'personal')
    const { removed, failed } = deletePersonalData(s)
    assert.deepEqual(failed, [])
    assert.deepEqual(removed.sort(), [...PERSONAL_DATA_KEYS].sort())
    for (const k of PERSONAL_DATA_KEYS) assert.equal(s.getItem(k), null)
    assert.equal(s.getItem('other-app:x'), 'keep')
    assert.equal(s.getItem('renalplate-unrelated'), 'keep')
    assert.ok(s.getItem(DEMO_STORE_KEY), 'demo data untouched')
    assert.equal(s.getItem(MODE_KEY), 'personal')
    // nothing comes back after a reload
    const fresh = apiFor(s, 'personal')
    assert.equal((await fresh.listGoalPlans()).data.items.length, 0)
    assert.equal((await fresh.getProfile()).data.age, null)
    assert.deepEqual(findPersonalData(s), [])
})

test('removeKeys reports what it could not remove', () => {
    const data = new Map([['a', '1'], ['b', '2']])
    const stuck = {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => data.set(k, v),
        removeItem: (k) => { if (k === 'b') throw new Error('locked'); data.delete(k) },
    }
    assert.deepEqual(removeKeys(stuck, ['a', 'b', 'c']), { removed: ['a'], failed: ['b'] })
    assert.throws(() => removeKeys({ getItem: () => null }, ['a']), /cannot delete/)
})

test('findPersonalData: an empty store is not data; real answers are', async () => {
    const s = memoryStorage()
    await apiFor(s, 'personal').getProfile() // opening a page creates an empty store
    assert.deepEqual(findPersonalData(s), [])
    saveHealthContext({ ckdStageUnknown: false }, { storage: s })
    assert.deepEqual(findPersonalData(s), [], 'defaults only')
    const api = apiFor(s, 'personal')
    await api.putProfile(profile)
    await api.createFoodRecord({ date: '2026-11-17', method: 'manual', items: [{ name: 'Rice', quantity: '1', unit: 'bowl', energyKcal: '200', proteinG: '4' }] })
    await api.putCustomGoal({ energyKcal: '1600', proteinG: '40' })
    await api.putDietaryNeeds({ allergies: { status: 'none_known', items: [] } })
    assert.deepEqual(findPersonalData(s).sort(), ['dietary needs', 'food records', 'health details', 'nutrition goals'])
    const legacyOnly = memoryStorage({ [V1_KEY]: JSON.stringify(V1_SAMPLE) })
    assert.deepEqual(findPersonalData(legacyOnly), ['older RenalPlate data'])
    assert.deepEqual(findPersonalData(memoryStorage({ [MOCK_STORE_KEY]: '{broken' })), [])
})
