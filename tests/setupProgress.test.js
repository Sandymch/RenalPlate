import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setupItems } from '../src/utils/setupProgress.js'
import { GUIDE, GUIDE_KEYS, guideStep, nextGuideStep } from '../src/config/gettingStarted.js'
import { emptyHealthContext } from '../src/prototype/healthContext.js'

const keys = (o) => setupItems(o).map((i) => i.key)
const emptyProfile = { heightCm: null, weightKg: null, age: null, sex: null, ckdStage: null, dialysis: null, otherConditions: null, updatedAt: null }
const fullProfile = { ...emptyProfile, heightCm: 165, weightKg: 60, age: 62, ckdStage: 'G3a', dialysis: 'no' }
const context = (o = {}) => ({ ...emptyHealthContext(), weightMeasuredOn: '2026-11-15', transplant: 'no', ...o })

test('a new profile is offered all three', () => {
    assert.deepEqual(keys({ profile: emptyProfile, healthContext: emptyHealthContext(), dietaryNeeds: { updatedAt: null }, activePlanId: null }), ['health', 'dietary', 'goal'])
})

test('finished tasks never show as missing', () => {
    assert.deepEqual(keys({ profile: fullProfile, healthContext: context(), dietaryNeeds: { updatedAt: 't' }, activePlanId: 'p1' }), [])
})

test('"I\'m not sure" counts as an answer; optional sections do not matter', () => {
    const notSure = { ...fullProfile, ckdStage: null, dialysis: 'unknown' }
    assert.deepEqual(keys({ profile: notSure, healthContext: context({ ckdStageUnknown: true, transplant: 'unknown' }), dietaryNeeds: { updatedAt: 't' }, activePlanId: 'p1' }), [])
    // recent changes and other health information left empty: still complete
    assert.deepEqual(keys({ profile: fullProfile, healthContext: context({ diabetes: null, weightLoss: null }), dietaryNeeds: { updatedAt: 't' }, activePlanId: 'p1' }), [])
})

test('one unanswered core question in measurements or kidney care keeps health open', () => {
    assert.deepEqual(keys({ profile: { ...fullProfile, age: null }, healthContext: context(), dietaryNeeds: { updatedAt: 't' }, activePlanId: 'p1' }), ['health'])
    assert.deepEqual(keys({ profile: fullProfile, healthContext: context({ transplant: null }), dietaryNeeds: { updatedAt: 't' }, activePlanId: 'p1' }), ['health'])
})

test('guide order and navigation', () => {
    assert.deepEqual(GUIDE_KEYS, ['intro', 'health', 'dietary', 'goals'])
    assert.equal(guideStep('nope').key, 'intro')
    assert.equal(nextGuideStep('dietary'), 'goals')
    assert.equal(nextGuideStep('goals'), null)
    assert.deepEqual(GUIDE.filter((s) => s.tab).map((s) => s.tab), ['health', 'dietary', 'plans'])
    assert.ok(GUIDE.find((s) => s.key === 'goals').body.includes('Nothing becomes your current goal unless you review and confirm it.'))
})

test('an unanswered allergy remains on the existing Home setup list after saving preferences', () => {
    const base = { profile: fullProfile, healthContext: context(), activePlanId: 'p1' }
    assert.deepEqual(keys({ ...base, dietaryNeeds: { updatedAt: 't', allergies: { status: 'unanswered' } } }), ['dietary'])
    assert.deepEqual(keys({ ...base, dietaryNeeds: { updatedAt: 't', allergies: { status: 'unknown' } } }), [])
})
