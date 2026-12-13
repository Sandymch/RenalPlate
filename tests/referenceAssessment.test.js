import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assessReference } from '../src/services/referenceAssessment.js'
import { calcSpecV1, FORMULA_VERSION } from '../src/config/calcSpecV1.js'
import { describeAssessment } from '../src/utils/referenceDisplay.js'

// fictional answers for an adult, known G3a, not on dialysis, nothing reported
const ELIGIBLE = {
    age: 62, heightCm: 160, weightKg: 60, weightMeasuredOn: '2026-11-15', sex: 'female',
    ckdStage: 'G3a', dialysis: 'no', dialysisType: null, transplant: 'no', pregnantOrBreastfeeding: 'no',
    weightLoss: 'no', previousWeightKg: null, previousWeightOn: null, previousWeightUnknown: false,
    appetiteReduced: 'no', swellingOrFluid: 'no', frailtyTold: 'no', recentIllness: 'no', diabetes: 'no',
}
const TODAY = '2026-11-20'
const assess = (patch = {}) => assessReference({ ...ELIGIBLE, ...patch }, { today: TODAY })
const codes = (r) => r.messages.map((m) => `${m.code}:${m.field}`)
const close = (a, b) => Math.abs(a - b) < 1e-9

test('the backend formula version and status order (D-129)', () => {
    assert.equal(FORMULA_VERSION, 'renalplate-reference-v1.3')
    assert.deepEqual(calcSpecV1.statusOrder, ['invalid-input', 'outside-v1-scope', 'review-needed', 'incomplete'])
})

test('eligible at 160 cm: BMI 22 reference weight and measured BMI', () => {
    const r = assess()
    assert.equal(r.status, 'reference-available')
    assert.equal(r.formulaVersion, FORMULA_VERSION)
    assert.deepEqual(r.energyReference, { min: 1408, max: 1971.2, unit: 'kcal/day' })
    assert.ok(close(r.proteinReference.value, 45.056))
    assert.equal(r.proteinReference.unit, 'g/day')
    assert.deepEqual(r.calculationWeight, { valueKg: 56.32, basis: 'bmi-22', measurementDate: null })
    assert.deepEqual(r.sources, {
        energy: { guidelineId: 'KDOQI', guidelineYear: 2020, section: '3.1.1' },
        protein: { guidelineId: 'KDIGO', guidelineYear: 2024, section: '3.3.1.1' },
    })
    assert.equal(Number(r.bmi.toFixed(1)), 23.4)
    assert.deepEqual(r.messages, [])
    assert.deepEqual(r.fieldErrors, {})
    assert.deepEqual(r.profileSnapshot, ELIGIBLE)
})

test('fractional cm keeps full precision for every protein stage; only BMI follows measured kg', () => {
    for (const ckdStage of ['G3a', 'G3b', 'G4', 'G5']) {
        for (const weightKg of [60, 83.5]) {
            const r = assess({ heightCm: 165.5, weightKg, ckdStage, age: 18 })
            assert.equal(r.calculationWeight.valueKg, 60.25855)
            assert.deepEqual(r.energyReference, { min: 1506.46375, max: 2109.04925, unit: 'kcal/day' })
            assert.equal(r.proteinReference.value, 48.20684)
            assert.ok(close(r.bmi, weightKg / 1.655 ** 2))
            assert.equal(describeAssessment(r).reference.weight.measuredOn, null)
        }
    }
})

test('G1 and G2: energy range, no protein reference, an information message (D-129)', () => {
    for (const ckdStage of ['G1', 'G2']) {
        const r = assess({ ckdStage })
        assert.equal(r.status, 'reference-available', ckdStage)
        assert.deepEqual(r.energyReference, { min: 1408, max: 1971.2, unit: 'kcal/day' })
        assert.equal(r.proteinReference, null)
        assert.equal(r.sources.protein, null)
        assert.deepEqual(codes(r), ['protein-reference-not-set:ckdStage'])
    }
    const shown = describeAssessment(assess({ ckdStage: 'G2' }))
    assert.equal(shown.reference.protein, null)
    assert.deepEqual(shown.reference.guidance.map((g) => g.label), ['KDOQI 2020 · Statement 3.1.1'])
    assert.ok(shown.reference.notes[0].startsWith('This tool does not set an additional protein restriction for CKD G1 or G2.'))
    assert.deepEqual(shown.reasons, [])
})

test('measured weight, no age-65 switch, sex and diabetes type do not change the result', () => {
    const base = assess()
    for (const patch of [{ age: 64 }, { age: 65 }, { age: 80 }, { sex: 'male' }, { sex: null }, { ckdStage: 'G4', diabetes: 'type2' }, { weightKg: 85 }, { diabetes: 'unknown' }]) {
        const r = assess(patch)
        assert.equal(r.status, 'reference-available', JSON.stringify(patch))
        assert.deepEqual(r.energyReference, base.energyReference)
        assert.ok(close(r.proteinReference.value, base.proteinReference.value))
    }
})

test('outside the automatic scope: under 18, dialysis, transplant, pregnant or breastfeeding', () => {
    const cases = [[{ age: 17 }, 'adult-reference-only:age'], [{ dialysis: 'yes', dialysisType: 'peritoneal' }, 'outside-reference-scope:dialysis'],
        [{ transplant: 'yes' }, 'outside-reference-scope:transplant'], [{ pregnantOrBreastfeeding: 'yes' }, 'outside-reference-scope:pregnantOrBreastfeeding']]
    for (const [patch, code] of cases) {
        const r = assess(patch)
        assert.equal(r.status, 'outside-v1-scope', code)
        assert.deepEqual(codes(r), [code])
        assert.equal(r.energyReference, null)
        assert.equal(r.proteinReference, null)
        assert.deepEqual(r.calculationWeight.valueKg, 56.32) // weight is information, as in the backend
    }
    assert.equal(assess({ age: 18 }).status, 'reference-available')
})

test('incomplete: unanswered and "unknown" (except diabetes "unknown"), each with its section', () => {
    const unsure = assess({ ckdStage: 'unknown' })
    assert.equal(unsure.status, 'incomplete')
    assert.deepEqual(unsure.messages, [{ code: 'answer-needs-confirmation', field: 'ckdStage', section: 'kidneyCare', message: 'Confirm this answer before calculating a reference.' }])
    assert.equal(assess({ diabetes: null }).status, 'incomplete')
    assert.equal(assess({ diabetes: 'unknown' }).status, 'reference-available')
    const blank = assess({ weightMeasuredOn: null, swellingOrFluid: null })
    assert.deepEqual(codes(blank), ['required-for-reference:weightMeasuredOn', 'required-for-reference:swellingOrFluid'])
    assert.deepEqual(blank.messages.map((m) => m.section), ['measurements', 'recentChanges'])
    assert.equal(assessReference({}, { today: TODAY }).status, 'incomplete')
    const shown = describeAssessment(unsure)
    assert.equal(shown.reasons[0].text, 'You selected “I’m not sure” for your CKD stage. A confirmed stage is needed for this calculation.')
    assert.equal(shown.reasons[0].section, 'kidney')
})

test('review needed comes before incomplete; every message is kept', () => {
    for (const field of calcSpecV1.reviewWhenYes) {
        const r = assess({ [field]: 'yes', ...(field === 'weightLoss' ? { previousWeightUnknown: true } : {}) })
        assert.equal(r.status, 'review-needed', field)
        assert.deepEqual(codes(r), [`health-change-needs-review:${field}`])
    }
    const both = assess({ swellingOrFluid: 'yes', ckdStage: 'unknown' })
    assert.equal(both.status, 'review-needed')
    assert.deepEqual(codes(both), ['health-change-needs-review:swellingOrFluid', 'answer-needs-confirmation:ckdStage'])
    const all = assess({ dialysis: 'yes', ckdStage: 'unknown', swellingOrFluid: 'yes' })
    assert.equal(all.status, 'outside-v1-scope')
    assert.deepEqual(describeAssessment(all).reasons.map((r) => r.group), ['outside-v1-scope', 'review-needed', 'incomplete'])
})

test('invalid input: formats and the backend cross-field checks; nothing calculated', () => {
    for (const patch of [{ weightKg: 0 }, { weightKg: -1 }, { weightKg: Number.NaN }, { weightKg: 60.25 }, { heightCm: '70kg' },
        { age: 62.5 }, { weightMeasuredOn: '2026-02-30' }, { weightMeasuredOn: '2026-11-21' }, { ckdStage: 'G6' }, { swellingOrFluid: 'maybe' },
        { dialysisType: 'peritoneal' }, { weightLoss: 'no', previousWeightKg: 64, previousWeightOn: '2026-10-01' },
        { weightLoss: 'yes', previousWeightKg: 64 }, { weightLoss: 'yes', previousWeightKg: 64, previousWeightOn: '2026-11-18' },
        { weightLoss: 'yes', previousWeightUnknown: true, previousWeightKg: 64, previousWeightOn: '2026-10-01' }]) {
        const r = assess(patch)
        assert.equal(r.status, 'invalid-input', JSON.stringify(patch))
        assert.ok(Object.keys(r.fieldErrors).length >= 1)
        assert.equal(r.profileSnapshot, null)
        assert.equal(r.energyReference, null)
    }
    assert.deepEqual(assess({ weightMeasuredOn: '2026-11-21' }).fieldErrors, { weightMeasuredOn: ['The date cannot be in the future.'] })
    assert.deepEqual(codes(assess({ weightLoss: 'yes', previousWeightKg: 64 })), ['previous-weight-pair-required:previousWeightOn', 'health-change-needs-review:weightLoss'])
    assert.equal(assess({ age: 17 }).status, 'outside-v1-scope')
    const shown = describeAssessment(assess({ weightKg: 0 }))
    assert.deepEqual(shown.fieldErrors, [{ field: 'Current weight', section: 'measurements', message: 'Enter a value from 1 to 700.' }])
})

test('spec values are frozen', () => {
    assert.throws(() => { calcSpecV1.energyKcalPerKg.min = 30 })
    assert.throws(() => { calcSpecV1.proteinStages.push('G2') })
})
