import { test } from 'node:test'
import assert from 'node:assert/strict'
import { migrateV1ToV2, emptyStore, V1_KEY } from '../src/api/migrateV1.js'
import { createMockApi, MOCK_STORE_KEY } from '../src/api/mockApi.js'
import { memoryStorage, sequenceIds, fixedNow, V1_SAMPLE, V1_REAL_2026_11_18 } from './helpers.js'

const deps = { now: '2026-11-18T10:00:00.000Z', createId: sequenceIds('m') }

test('profile fields renamed; sex is new and empty', () => {
    const store = migrateV1ToV2(V1_SAMPLE, deps)
    assert.deepEqual(store.profile, {
        heightCm: 159, weightKg: 60, age: 62, sex: null, ckdStage: 'G3b', dialysis: 'no',
        otherConditions: 'Hypertension (fictional)', updatedAt: null,
    })
    assert.equal(store.dietaryNeeds.allergies.status, 'unanswered')
})

test('undated care team record kept as legacy (D-034)', () => {
    const [record] = migrateV1ToV2(V1_SAMPLE, deps).careTeamRecommendations
    assert.equal(record.recommendedOn, null)
    assert.equal(record.legacy, true)
    assert.equal(record.energyKcal, 1800)
    assert.equal(record.proteinG, 45)
})

test('history kept in order with values, dates and per-nutrient sources; current stays current (D-039)', () => {
    const store = migrateV1ToV2(V1_SAMPLE, deps)
    assert.deepEqual(store.goalPlans.map((p) => p.id), ['goal-2', 'goal-1'])
    const [current] = store.goalPlans
    assert.equal(store.activePlanId, 'goal-2')
    assert.equal(current.sourceType, 'legacy')
    assert.deepEqual(current.energy, { kind: 'value', value: 1800 })
    assert.deepEqual(current.protein, { kind: 'value', value: 48 })
    assert.deepEqual(current.nutrientSources, { energy: 'care_team', protein: 'calculated' })
    assert.deepEqual(current.legacySources, { energy: 'care-team', protein: 'reference' })
    assert.equal(current.effectiveAt, '2026-11-18T06:00:00.000Z')
})

test('invalid history entries are skipped and counted, not converted', () => {
    const v1 = { ...V1_SAMPLE, history: [{ id: 'bad', energy: { value: 'x' } }, ...V1_SAMPLE.history] }
    const store = migrateV1ToV2(v1, deps)
    assert.equal(store.goalPlans.length, 2)
    assert.equal(store.migration.skippedHistoryEntries, 1)
    assert.equal(store.activePlanId, null) // the v1 current entry was invalid, so nothing is active
})

test('empty or garbage v1 gives an empty store', () => {
    for (const input of [null, undefined, 'text', 42, {}]) {
        const store = migrateV1ToV2(input, deps)
        assert.deepEqual({ ...store, migration: null }, emptyStore())
    }
})

test('through the mock API: v1 is never modified, migration runs once', async () => {
    const v1Raw = JSON.stringify(V1_SAMPLE)
    const storage = memoryStorage({ [V1_KEY]: v1Raw })
    const api = createMockApi({ storage, now: fixedNow(), createId: sequenceIds() })

    const first = await api.listGoalPlans()
    assert.equal(first.data.items.length, 2)
    assert.equal(storage.getItem(V1_KEY), v1Raw)

    const savedV2 = storage.getItem(MOCK_STORE_KEY)
    await api.listGoalPlans()
    assert.equal(storage.getItem(MOCK_STORE_KEY), savedV2) // no second migration
    assert.equal(storage.getItem(V1_KEY), v1Raw)
})

test('corrupt v1 JSON: app starts empty and v1 stays as it was', async () => {
    const storage = memoryStorage({ [V1_KEY]: '{broken' })
    const api = createMockApi({ storage, now: fixedNow(), createId: sequenceIds() })
    const { data } = await api.listGoalPlans()
    assert.equal(data.items.length, 0)
    assert.equal(storage.getItem(V1_KEY), '{broken')
})

test('real exported v1 data (2026-11-18): empty profile, two care team goals, undated record', async () => {
    const v1Raw = JSON.stringify(V1_REAL_2026_11_18)
    const storage = memoryStorage({ [V1_KEY]: v1Raw })
    const api = createMockApi({ storage, now: fixedNow(), createId: sequenceIds() })

    const { data: profile } = await api.getProfile()
    assert.equal(profile.ckdStage, null) // '' is not a stage
    assert.equal(profile.dialysis, null)

    const { data: plans } = await api.listGoalPlans()
    assert.deepEqual(plans.items.map((p) => [p.energy.value, p.protein.value]), [[1539, 30], [1500, 30]])
    assert.equal(plans.activePlanId, '939a77e9-0b5a-49e4-8d56-05bf5ca2fa9d')
    assert.deepEqual(plans.items[0].nutrientSources, { energy: 'care_team', protein: 'care_team' })

    const { data: care } = await api.listCareTeamRecommendations({ limit: 3 })
    assert.equal(care.total, 1)
    assert.equal(care.items[0].recommendedOn, null)
    assert.equal(care.items[0].note, 'ˇˇˇˇ') // kept as entered, not cleaned
    await assert.rejects(
        api.createGoalPlan({ sourceType: 'care_team', sourceRef: { careTeamRecommendationId: care.items[0].id } }),
        (e) => e.code === 'VALIDATION_FAILED',
    )
    assert.equal(storage.getItem(V1_KEY), v1Raw)
})
