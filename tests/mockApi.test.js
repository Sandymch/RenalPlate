import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockApi } from '../src/api/mockApi.js'
import { ApiError, unavailable } from '../src/api/errors.js'
import { RULES_VERSION } from '../src/config/nutritionRules.js'
import { memoryStorage, sequenceIds, fixedNow } from './helpers.js'

const newApi = () => createMockApi({ storage: memoryStorage(), now: fixedNow(), createId: sequenceIds() })
const profile = { heightCm: '159', weightKg: '60', age: '62', ckdStage: 'G3a', dialysis: 'no', sex: 'female' }

async function rejects(promise, code) {
    await assert.rejects(promise, (error) => error instanceof ApiError && error.code === code)
}

test('envelope: data + meta with versions', async () => {
    const res = await newApi().getProfile()
    assert.deepEqual(res.meta, { schemaVersion: 2, rulesVersion: RULES_VERSION, computedBy: 'client' })
})

test('profile: validation errors come back as 422 field errors', async () => {
    const api = newApi()
    await assert.rejects(api.putProfile({ ...profile, heightCm: '70kg', sex: 'x' }), (e) =>
        Boolean(e.status === 422 && e.fieldErrors.heightCm && e.fieldErrors.sex))
    // sex may be left out (DH-NG-004 Q3)
    assert.equal((await api.putProfile({ ...profile, sex: undefined })).data.sex, null)
    const saved = await api.putProfile(profile)
    assert.equal(saved.data.heightCm, 159)
})

test('allergen categories: 11 items (D-043)', async () => {
    assert.equal((await newApi().getAllergenCategories()).data.length, 11)
})

test('dietary needs: three allergy states; unknown by default', async () => {
    const api = newApi()
    assert.equal((await api.getDietaryNeeds()).data.allergies.status, 'unknown')
    await api.putDietaryNeeds({ allergies: { status: 'specified', items: [{ code: 'peanuts', label: 'Peanuts' }] }, avoidFoods: [{ label: 'Bitter melon' }] })
    assert.equal((await api.getDietaryNeeds()).data.allergies.items[0].code, 'peanuts')
    await rejects(api.putDietaryNeeds({ allergies: { status: 'specified', items: [] } }), 'VALIDATION_FAILED')
})

test('care team: list newest first, limit 3, total (D-032)', async () => {
    const api = newApi()
    for (const date of ['2026-08-01', '2026-11-01', '2026-09-01', '2026-10-01']) {
        await api.createCareTeamRecommendation({ recommendedOn: date, energyKcal: '1800' })
    }
    const { data } = await api.listCareTeamRecommendations({ limit: 3 })
    assert.deepEqual(data.items.map((r) => r.recommendedOn), ['2026-11-01', '2026-10-01', '2026-09-01'])
    assert.equal(data.total, 4)
    await rejects(api.createCareTeamRecommendation({ recommendedOn: '2026-12-01', energyKcal: '1800' }), 'VALIDATION_FAILED')
})

test('goal plan, calculated: values recomputed on the server side, G3a ok', async () => {
    const api = newApi()
    await api.putProfile(profile)
    const { data: plan } = await api.createGoalPlan({ sourceType: 'calculated', rulesVersion: RULES_VERSION, energy: 99999 })
    assert.equal(plan.sourceType, 'calculated')
    assert.equal(plan.energy.kind, 'range')
    assert.ok(Math.abs(plan.energy.min - 1557.3096) < 1e-6) // client-sent "energy: 99999" ignored
    assert.equal(plan.protein.kind, 'value')
    assert.equal(plan.calculation.version, RULES_VERSION)
    assert.deepEqual(plan.nutrientSources, { energy: 'calculated', protein: 'calculated' })
    assert.equal((await api.listGoalPlans()).data.activePlanId, plan.id)
})

test('goal plan, calculated: G3b saves with protein pending; dialysis is refused', async () => {
    const api = newApi()
    await api.putProfile({ ...profile, ckdStage: 'G3b' })
    const { data: plan } = await api.createGoalPlan({ sourceType: 'calculated', rulesVersion: RULES_VERSION })
    assert.equal(plan.protein.kind, 'pending')
    assert.equal(plan.nutrientSources.protein, null)
    await api.putProfile({ ...profile, dialysis: 'yes' })
    await rejects(api.createGoalPlan({ sourceType: 'calculated', rulesVersion: RULES_VERSION }), 'VALIDATION_FAILED')
})

test('goal plan, calculated: stale rules version gives 409', async () => {
    const api = newApi()
    await api.putProfile(profile)
    await rejects(api.createGoalPlan({ sourceType: 'calculated', rulesVersion: 'old' }), 'CONFLICT')
})

test('goal plan, care team: single value allowed, missing stays missing (D-041)', async () => {
    const api = newApi()
    const { data: rec } = await api.createCareTeamRecommendation({ recommendedOn: '2026-11-10', energyKcal: '1800' })
    const { data: plan } = await api.createGoalPlan({ sourceType: 'care_team', sourceRef: { careTeamRecommendationId: rec.id } })
    assert.deepEqual(plan.energy, { kind: 'value', value: 1800 })
    assert.deepEqual(plan.protein, { kind: 'none' })
    assert.deepEqual(plan.nutrientSources, { energy: 'care_team', protein: null })
    assert.equal(plan.sourceRef.recommendedOn, '2026-11-10')
})

test('goal plan, care team: unknown id is 404', async () => {
    await rejects(newApi().createGoalPlan({ sourceType: 'care_team', sourceRef: { careTeamRecommendationId: 'nope' } }), 'NOT_FOUND')
})

test('goal plan, custom: needs a saved custom goal with both values (D-033)', async () => {
    const api = newApi()
    await rejects(api.createGoalPlan({ sourceType: 'custom' }), 'VALIDATION_FAILED')
    await rejects(api.putCustomGoal({ energyKcal: '1800' }), 'VALIDATION_FAILED')
    await api.putCustomGoal({ energyKcal: '1800', proteinG: '45' })
    const { data: plan } = await api.createGoalPlan({ sourceType: 'custom' })
    assert.deepEqual(plan.nutrientSources, { energy: 'custom', protein: 'custom' })
})

test('history: newest first; saved plans keep their values when sources change later', async () => {
    const api = newApi()
    await api.putCustomGoal({ energyKcal: '1800', proteinG: '45' })
    const { data: first } = await api.createGoalPlan({ sourceType: 'custom' })
    await api.putCustomGoal({ energyKcal: '2000', proteinG: '50' })
    const { data: second } = await api.createGoalPlan({ sourceType: 'custom' })
    const { data } = await api.listGoalPlans()
    assert.deepEqual(data.items.map((p) => p.id), [second.id, first.id])
    assert.equal(data.items[1].energy.value, 1800)
})

test('simulated failure surfaces as an ApiError for UI error states', async () => {
    const api = newApi()
    api.failNext(unavailable())
    await rejects(api.getProfile(), 'UNAVAILABLE')
    assert.ok((await api.getProfile()).data)
})

test('storage that throws (private mode) gives UNAVAILABLE, not a crash', async () => {
    const api = createMockApi({ storage: { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } } })
    await rejects(api.getProfile(), 'UNAVAILABLE')
})

test('dietary needs: restrictions get ids, keep them on update, and can be removed', async () => {
    const api = newApi()
    const row = { item: 'Potassium', type: 'limit', threshold: '2000', unit: 'mg/day', source: 'care_team', effectiveDate: '2026-11-10', confirmed: true }
    const first = (await api.putDietaryNeeds({ allergies: { status: 'none_known', items: [] }, restrictions: [row] })).data
    const id = first.restrictions[0].id
    assert.ok(id)
    const second = (await api.putDietaryNeeds({ allergies: { status: 'none_known', items: [] }, restrictions: [{ ...row, id, threshold: '1800' }] })).data
    assert.equal(second.restrictions[0].id, id)
    assert.equal(second.restrictions[0].threshold, 1800)
    const third = (await api.putDietaryNeeds({ allergies: { status: 'none_known', items: [] }, restrictions: [] })).data
    assert.equal(third.restrictions.length, 0)
    await rejects(api.putDietaryNeeds({ allergies: { status: 'none_known', items: [] }, restrictions: [{ ...row, source: '' }] }), 'VALIDATION_FAILED')
})
