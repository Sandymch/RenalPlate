import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockApi, MOCK_STORE_KEY } from '../src/api/mockApi.js'
import { ApiError, unavailable } from '../src/api/errors.js'
import { FORMULA_VERSION } from '../src/config/calcSpecV1.js'
import { assessReference } from '../src/services/referenceAssessment.js'
import { answersFrom } from '../src/utils/healthDetails.js'
import { memoryStorage, sequenceIds, fixedNow } from './helpers.js'

const newApi = () => createMockApi({ storage: memoryStorage(), now: fixedNow(), createId: sequenceIds() })
const profile = { heightCm: '159', weightKg: '60', age: '62', ckdStage: 'G3a', dialysis: 'no', sex: 'female' }

async function rejects(promise, code) {
    await assert.rejects(promise, (error) => error instanceof ApiError && error.code === code)
}

test('envelope: data + meta with versions', async () => {
    const res = await newApi().getProfile()
    const { profileVersion, ...rest } = res.meta
    assert.deepEqual(rest, { schemaVersion: 2, rulesVersion: FORMULA_VERSION, computedBy: 'client' })
    assert.ok(Number.isInteger(profileVersion) && profileVersion >= 1) // what a calculated confirmation quotes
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
    assert.equal((await api.getDietaryNeeds()).data.allergies.status, 'unanswered')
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

// spec v1 needs the browser-only health answers too (D-105); the mock reads them through loadContext
const CONTEXT = {
    weightMeasuredOn: '2026-11-15', transplant: 'no', pregnantOrBreastfeeding: 'no', weightLoss: 'no',
    appetiteReduced: 'no', swellingOrFluid: 'no', frailtyTold: 'no', recentIllness: 'no', diabetes: 'no',
}
function calcApi(context = CONTEXT) {
    const box = { context: { ...context } }
    const api = createMockApi({ storage: memoryStorage(), now: fixedNow(), createId: sequenceIds(), loadContext: () => box.context })
    return { api, box }
}
const previewOf = async (api) => api.previewReferencePlan()
const RID = '3f0c6a52-6d1e-4a49-9d6b-0f8c2f6f1a01'
const confirm = (api, version, patch = {}) => api.createGoalPlan({
    requestId: RID, sourceType: 'calculated', expectedActivePlanId: null,
    rulesVersion: FORMULA_VERSION, expectedProfileVersion: version, ...patch,
})

test('opening a v1.2 plan and previewing v1.3 leaves the saved calculation intact', async () => {
    const storage = memoryStorage()
    const api = createMockApi({ storage, now: fixedNow(), loadContext: () => CONTEXT })
    await api.putProfile(profile)
    const store = JSON.parse(storage.getItem(MOCK_STORE_KEY))
    const saved = {
        id: RID, sourceType: 'calculated',
        energy: { kind: 'range', min: 1500, max: 2100 },
        protein: { kind: 'value', value: 48 },
        calculation: {
            formulaVersion: 'renalplate-reference-v1.2',
            calculationWeight: { valueKg: 60, basis: 'current-weight', measurementDate: '2026-11-15' },
        },
    }
    storage.setItem(MOCK_STORE_KEY, JSON.stringify({ ...store, goalPlans: [saved], activePlanId: RID }))
    assert.equal((await previewOf(api)).data.calculationWeight.valueKg, 55.6182)
    assert.deepEqual((await api.listGoalPlans()).data, { items: [saved], activePlanId: RID })
})

test('goal plan, calculated (D-129): backend request shape, recalculated, plan like build_goal_plan', async () => {
    const { api } = calcApi()
    await api.putProfile(profile)
    const { data: preview, meta } = await previewOf(api)
    assert.equal(preview.status, 'reference-available')
    assert.equal(typeof meta.profileVersion, 'number')
    const { data: plan } = await confirm(api, meta.profileVersion, { energy: 99999 })
    assert.equal(plan.id, RID)
    assert.deepEqual(plan.energy, { kind: 'range', min: 1390.455, max: 1946.637 })
    assert.ok(Math.abs(plan.protein.value - 44.49456) < 1e-9)
    assert.deepEqual(plan.nutrientSources, { energy: 'calculated', protein: 'calculated' })
    assert.equal(plan.calculation.formulaVersion, FORMULA_VERSION)
    assert.deepEqual(plan.calculation.calculationWeight, { valueKg: 55.6182, basis: 'bmi-22', measurementDate: null })
    assert.equal(plan.sourceVersion, meta.profileVersion)
    assert.equal((await api.listGoalPlans()).data.activePlanId, RID)
    // a retry with the same requestId returns the same plan, never a second one
    const again = await confirm(api, meta.profileVersion, { expectedActivePlanId: RID })
    assert.equal(again.data.id, RID)
    assert.equal((await api.listGoalPlans()).data.items.length, 1)
})

test('goal plan, calculated: G2 saves energy only, protein none', async () => {
    const { api } = calcApi()
    await api.putProfile({ ...profile, ckdStage: 'G2' })
    const { meta } = await previewOf(api)
    const { data: plan } = await confirm(api, meta.profileVersion)
    assert.deepEqual(plan.protein, { kind: 'none' })
    assert.deepEqual(plan.nutrientSources, { energy: 'calculated', protein: null })
})

test('goal plan, calculated: changed details, rules or current goal give 409; nothing is saved', async () => {
    const { api, box } = calcApi()
    await api.putProfile(profile)
    const { meta } = await previewOf(api)
    await api.putProfile({ ...profile, weightKg: '62' })
    await assert.rejects(confirm(api, meta.profileVersion), (e) => e.code === 'CONFLICT' && e.status === 409)
    const second = (await previewOf(api)).meta.profileVersion
    assert.notEqual(second, meta.profileVersion)
    box.context.weightMeasuredOn = '2026-11-16'
    await assert.rejects(confirm(api, second), (e) => e.code === 'CONFLICT')
    const third = (await previewOf(api)).meta.profileVersion
    await assert.rejects(confirm(api, third, { rulesVersion: 'renalplate-reference-v1.2' }), (e) => e.code === 'CONFLICT' && /rules have changed/.test(e.message))
    await assert.rejects(confirm(api, third, { expectedActivePlanId: 'gp-other' }), (e) => e.code === 'CONFLICT' && /current goal has changed/.test(e.message))
    assert.equal((await api.listGoalPlans()).data.items.length, 0)
})

test('goal plan, calculated: only reference-available can be saved (422 REFERENCE_UNAVAILABLE)', async () => {
    const { api, box } = calcApi()
    await api.putProfile({ ...profile, dialysis: 'yes' })
    let { data, meta } = await previewOf(api)
    assert.equal(data.status, 'outside-v1-scope')
    await rejects(confirm(api, meta.profileVersion), 'REFERENCE_UNAVAILABLE')
    await api.putProfile(profile)
    box.context.swellingOrFluid = 'yes';
    ({ data, meta } = await previewOf(api))
    assert.equal(data.status, 'review-needed')
    await rejects(confirm(api, meta.profileVersion), 'REFERENCE_UNAVAILABLE')
    assert.equal((await api.listGoalPlans()).data.items.length, 0)
})

test('goal plan, calculated: the mock uses the same assessment as the live preview', async () => {
    const { api } = calcApi()
    const { data: saved } = await api.putProfile(profile)
    const local = assessReference(answersFrom(saved, CONTEXT), { today: '2026-11-18' })
    assert.deepEqual((await previewOf(api)).data, JSON.parse(JSON.stringify(local)))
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

test('goal plan, care team and custom (D-129): source versions, requestId, current goal check', async () => {
    const { api } = calcApi()
    const { data: rec } = await api.createCareTeamRecommendation({ energyKcal: '1800', proteinG: '', recommendedOn: '2026-11-10', note: '' })
    assert.equal(rec.version, 1)
    const { data: edited } = await api.updateCareTeamRecommendation(rec.id, { energyKcal: '1750', proteinG: '45', recommendedOn: '2026-11-10', note: '' })
    assert.equal(edited.version, 2)
    const care = (patch = {}) => api.createGoalPlan({
        requestId: '0b7e7f1e-1d2c-4b6a-9f3e-2a1b0c9d8e71', sourceType: 'care_team', sourceRef: { careTeamRecommendationId: rec.id },
        expectedActivePlanId: null, expectedSourceVersion: 2, ...patch,
    })
    await assert.rejects(care({ expectedSourceVersion: 1 }), (e) => e.code === 'CONFLICT')
    const { data: plan } = await care()
    assert.equal(plan.sourceVersion, 2)
    assert.equal(plan.energy.value, 1750)
    const { data: goal } = await api.putCustomGoal({ energyKcal: '1600', proteinG: '40', note: '' })
    assert.equal(goal.version, 1)
    assert.equal((await api.putCustomGoal({ energyKcal: '1650', proteinG: '40', note: '' })).data.version, 2)
    const custom = (patch) => api.createGoalPlan({ requestId: '5c9a1d3e-7b2f-4e8a-a1c4-6d3e2f1a0b9c', sourceType: 'custom', expectedSourceVersion: 2, ...patch })
    await assert.rejects(custom({ expectedActivePlanId: null }), (e) => e.code === 'CONFLICT' && /current goal has changed/.test(e.message))
    const { data: own } = await custom({ expectedActivePlanId: plan.id })
    assert.equal(own.sourceVersion, 2)
    assert.equal((await api.listGoalPlans()).data.activePlanId, own.id)
})

test('createUuid: version 4 UUIDs, also without randomUUID', async () => {
    const { createUuid } = await import('../src/utils/id.js')
    const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    assert.match(createUuid(), re)
    const original = globalThis.crypto.randomUUID
    try {
        globalThis.crypto.randomUUID = undefined
        assert.match(createUuid(), re)
    } finally {
        globalThis.crypto.randomUUID = original
    }
})
