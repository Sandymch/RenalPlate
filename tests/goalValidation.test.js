import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    parseNumber,
    parseDate,
    validateProfile,
    validateCareTeamRecommendation,
    validateCustomGoal,
    validateDietaryNeeds,
    validateRestrictions,
    LIMITS,
} from '../src/utils/goalValidation.js'

test('numbers: same rules and messages as the existing form', () => {
    assert.equal(parseNumber('70kg', LIMITS.weightKg).error, 'Enter a number with up to one decimal place.')
    assert.equal(parseNumber('1e2', LIMITS.weightKg).error, 'Enter a number with up to one decimal place.')
    assert.equal(parseNumber('-5', LIMITS.weightKg).error, 'Enter a number with up to one decimal place.')
    assert.equal(parseNumber('', LIMITS.heightCm).error, 'Enter your height.')
    assert.equal(parseNumber('301', LIMITS.heightCm).error, 'Enter a value from 1 to 300.')
    assert.equal(parseNumber('62.5', LIMITS.age).error, 'Enter a whole number.')
    assert.equal(parseNumber('165.5', LIMITS.heightCm).value, 165.5)
    assert.equal(parseNumber('', { ...LIMITS.energyKcal, optional: true }).value, null)
})

test('dates: format, real calendar date, not in the future', () => {
    const today = '2026-11-18'
    assert.equal(parseDate('2026-11-18', { today }).value, '2026-11-18')
    assert.equal(parseDate('18/11/2026', { today }).error, 'Enter a date as YYYY-MM-DD.')
    assert.equal(parseDate('2026-02-30', { today }).error, 'Enter a real calendar date.')
    assert.equal(parseDate('2026-11-19', { today }).error, 'The date cannot be in the future.')
    assert.match(parseDate('', { today, label: 'the recommendation date' }).error, /recommendation date/)
})

test('profile: present values must be valid (format rules unchanged)', () => {
    const ok = validateProfile({ heightCm: '159', weightKg: '60', age: '62', ckdStage: 'G3a', dialysis: 'no', sex: 'female' })
    assert.deepEqual(ok.errors, {})
    const bad = validateProfile({ heightCm: '159', weightKg: '70kg', age: '62.5', ckdStage: 'G9', dialysis: 'maybe', sex: 'x' })
    assert.deepEqual(Object.keys(bad.errors).sort(), ['age', 'ckdStage', 'dialysis', 'sex', 'weightKg'])
})

test('profile: unanswered is not an error, sex optional (DH-NG-004 Q2, Q3)', () => {
    const empty = validateProfile({})
    assert.deepEqual(empty.errors, {})
    assert.deepEqual(empty.value, { heightCm: null, weightKg: null, age: null, otherConditions: null, ckdStage: null, dialysis: null, sex: null })
    const partial = validateProfile({ heightCm: '165', ckdStage: '', dialysis: 'unknown', sex: '' })
    assert.deepEqual(partial.errors, {})
    assert.equal(partial.value.sex, null)
    assert.equal(partial.value.dialysis, 'unknown')
    assert.equal(validateProfile({ ckdStage: 'unknown' }).errors.ckdStage, 'Select a valid CKD stage.') // "not sure" stays out of the API (C4)
})

test('care team: date required, at least one value (D-032, D-034, D-041)', () => {
    const today = '2026-11-18'
    assert.deepEqual(validateCareTeamRecommendation({ recommendedOn: '2026-11-10', energyKcal: '1800' }, { today }).errors, {})
    const none = validateCareTeamRecommendation({ recommendedOn: '2026-11-10' }, { today })
    assert.equal(none.errors.values, 'Enter at least one value: energy or protein.')
    assert.ok(validateCareTeamRecommendation({ energyKcal: '1800' }, { today }).errors.recommendedOn)
})

test('custom goal: both values required (D-033)', () => {
    assert.deepEqual(validateCustomGoal({ energyKcal: '1800', proteinG: '45' }).errors, {})
    assert.ok(validateCustomGoal({ energyKcal: '1800' }).errors.proteinG)
})

test('dietary needs: unknown is not none_known; chips must match the state', () => {
    const allowedCodes = ['peanut', 'mango']
    assert.deepEqual(validateDietaryNeeds({ allergies: { status: 'unknown', items: [] } }, { allowedCodes }).errors, {})
    assert.deepEqual(validateDietaryNeeds({ allergies: { status: 'none_known', items: [] } }, { allowedCodes }).errors, {})
    assert.ok(validateDietaryNeeds({ allergies: { status: 'specified', items: [] } }, { allowedCodes }).errors.allergies)
    assert.ok(validateDietaryNeeds({ allergies: { status: 'none_known', items: [{ code: 'peanut', label: 'Peanuts' }] } }, { allowedCodes }).errors.allergies)
    assert.deepEqual(validateDietaryNeeds({ allergies: { status: 'specified', items: [{ code: 'peanut', label: 'Peanuts' }, { code: 'other', label: 'Kiwi', custom: true }] } }, { allowedCodes }).errors, {})
    assert.ok(validateDietaryNeeds({ allergies: { status: 'specified', items: [{ code: 'shark', label: 'Shark' }] } }, { allowedCodes }).errors.allergies)
    assert.ok(validateDietaryNeeds({ avoidFoods: [{ label: '' }] }, { allowedCodes }).errors.avoidFoods)
})

test('restrictions: item, type, source, date required; amount needs a unit; nothing inferred', () => {
    const today = '2026-11-18'
    const good = { item: 'Potassium', type: 'limit', threshold: '2000', unit: 'mg/day', source: 'care_team', effectiveDate: '2026-11-10', confirmed: true }
    assert.deepEqual(validateRestrictions([good], { today }).errors, {})
    assert.deepEqual(validateRestrictions([{ ...good, threshold: '', unit: '' }], { today }).errors, {})
    const bad = validateRestrictions([{ item: '', type: 'x', threshold: '20', unit: '', source: '', effectiveDate: '2026-12-01' }], { today }).errors
    assert.deepEqual(Object.keys(bad).sort(), ['restriction-0-effectiveDate', 'restriction-0-item', 'restriction-0-source', 'restriction-0-type', 'restriction-0-unit'])
    assert.equal(validateRestrictions([{ ...good, threshold: 'lots' }], { today }).errors['restriction-0-threshold'], 'Enter a number with up to one decimal place.')
})
