import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assessReference, profileSnapshot, sameSnapshot } from '../src/services/referenceAssessment.js'
import { calcSpecV1, FORMULA_VERSION } from '../src/config/calcSpecV1.js'
import { describeAssessment } from '../src/utils/referenceDisplay.js'

// fictional answers for an adult, known G3a, not on dialysis, nothing reported (spec v1 §7)
const ELIGIBLE = {
    age: 62, heightCm: 160, weightKg: 60, weightMeasuredOn: '2026-11-15', sex: 'female',
    ckdStage: 'G3a', dialysis: 'no', transplant: 'no', pregnantOrBreastfeeding: 'no',
    weightLoss: 'no', appetiteReduced: 'no', swellingOrFluid: 'no', frailtyTold: 'no', recentIllness: 'no',
    diabetes: 'no',
}
const TODAY = '2026-11-20'
const assess = (patch = {}) => assessReference({ ...ELIGIBLE, ...patch }, { today: TODAY })
const codes = (r) => r.reasons.map((x) => x.code)
const close = (a, b) => Math.abs(a - b) < 1e-9

test('eligible, W = 60 kg: 1500–2100 kcal range and 48 g protein, with weight and sources', () => {
    const r = assess()
    assert.equal(r.status, 'reference-available')
    assert.deepEqual(r.energy, { kind: 'range', min: 1500, max: 2100, unit: 'kcal/day' })
    assert.ok(close(r.protein.value, 48))
    assert.equal(r.protein.kind, 'value')
    assert.deepEqual(r.weight, { valueKg: 60, basis: 'current-weight', measurementDate: '2026-11-15' })
    assert.equal(r.formulaVersion, FORMULA_VERSION)
    assert.deepEqual(r.guidance.map((g) => `${g.short} ${g.year} ${g.section}`), ['KDOQI 2020 Statement 3.1.1', 'KDIGO 2024 Recommendation 3.3.1.1'])
    assert.ok(close(Number(r.bmi.toFixed(1)), 23.4)) // spec §7: 160 cm, 60 kg → BMI 23.4, information only
})

test('no BMI 22 ideal weight, no age-65 switch, sex and diabetes do not change the result', () => {
    const base = assess()
    for (const patch of [{ age: 64 }, { age: 65 }, { age: 80 }, { sex: 'male' }, { sex: null }, { sex: 'prefer_not_to_say' },
        { ckdStage: 'G4', diabetes: 'type2' }, { heightCm: 190 }, { diabetes: 'unknown' }, { diabetes: null }]) {
        const r = assess(patch)
        assert.equal(r.status, 'reference-available', JSON.stringify(patch))
        assert.deepEqual(r.energy, base.energy)
        assert.ok(close(r.protein.value, base.protein.value))
    }
})

test('outside v1 scope: under 18, G1/G2, dialysis, transplant, pregnant or breastfeeding', () => {
    const cases = [
        [{ age: 17 }, 'outside:age-under-18'], [{ ckdStage: 'G1' }, 'outside:ckd-stage'], [{ ckdStage: 'G2' }, 'outside:ckd-stage'],
        [{ dialysis: 'yes' }, 'outside:dialysis'], [{ transplant: 'yes' }, 'outside:transplant'],
        [{ pregnantOrBreastfeeding: 'yes' }, 'outside:pregnantOrBreastfeeding'],
    ]
    for (const [patch, code] of cases) {
        const r = assess(patch)
        assert.equal(r.status, 'outside-v1-scope', code)
        assert.ok(codes(r).includes(code), code)
        assert.equal(r.energy, null)
        assert.equal(r.protein, null)
    }
    assert.equal(assess({ age: 18 }).status, 'reference-available')
})

test('incomplete: "I\'m not sure" and unanswered stay apart, each with its section', () => {
    const unsure = assess({ ckdStage: 'unknown' })
    assert.equal(unsure.status, 'incomplete')
    assert.deepEqual(unsure.reasons, [{ code: 'unknown:ckdStage', field: 'ckdStage', section: 'kidney' }])
    for (const field of ['dialysis', 'transplant', 'pregnantOrBreastfeeding', 'swellingOrFluid']) {
        assert.equal(assess({ [field]: 'unknown' }).status, 'incomplete', field)
    }
    const blank = assess({ weightMeasuredOn: null, swellingOrFluid: null })
    assert.equal(blank.status, 'incomplete')
    assert.deepEqual(codes(blank), ['unanswered:weightMeasuredOn', 'unanswered:swellingOrFluid'])
    assert.deepEqual(blank.reasons.map((r) => r.section), ['measurements', 'recent'])
    assert.equal(assessReference({}, { today: TODAY }).status, 'incomplete')
})

test('review needed: weight, nutrition or acute-illness concerns, listed without a diagnosis', () => {
    for (const field of calcSpecV1.reviewWhenYes) {
        const r = assess({ [field]: 'yes' })
        assert.equal(r.status, 'review-needed', field)
        assert.deepEqual(codes(r), [`review:${field}`])
        assert.equal(r.energy, null)
    }
    const text = describeAssessment(assess({ weightLoss: 'yes' })).reasons[0].text
    assert.equal(text, 'You mentioned recent unplanned weight loss.')
})

test('invalid input: bad saved values give field errors; age under 18 is not a format error', () => {
    for (const patch of [{ weightKg: 0 }, { weightKg: -1 }, { weightKg: Number.NaN }, { weightKg: 60.25 }, { heightCm: '70kg' },
        { age: 62.5 }, { weightMeasuredOn: '2026-02-30' }, { ckdStage: 'G6' }, { swellingOrFluid: 'maybe' }]) {
        const r = assess(patch)
        assert.equal(r.status, 'invalid-input', JSON.stringify(patch))
        assert.equal(r.fieldErrors.length, 1)
        assert.equal(r.energy, null)
    }
    assert.deepEqual(assess({ weightMeasuredOn: '2026-11-21' }).fieldErrors, [{ field: 'weightMeasuredOn', section: 'measurements', code: 'future-date' }])
    assert.equal(assess({ age: 17 }).fieldErrors.length, 0)
})

test('several states at once: the pending order picks the main one; every reason is kept', () => {
    const r = assess({ dialysis: 'yes', ckdStage: 'unknown', weightLoss: 'yes' })
    assert.equal(r.status, 'outside-v1-scope')
    assert.deepEqual(codes(r), ['outside:dialysis', 'unknown:ckdStage', 'review:weightLoss'])
    const shown = describeAssessment(r)
    assert.deepEqual(shown.reasons.map((x) => x.group), ['outside-v1-scope', 'incomplete', 'review-needed'])
    assert.equal(assess({ ckdStage: 'unknown', weightLoss: 'yes' }).status, 'incomplete')
    assert.equal(assess({ weightKg: 0, dialysis: 'yes' }).status, 'invalid-input')
})

test('snapshot: the answers the calculation depends on; sex and notes are not part of it', () => {
    const snap = profileSnapshot(ELIGIBLE)
    assert.deepEqual(Object.keys(snap), calcSpecV1.required)
    assert.ok(sameSnapshot(snap, profileSnapshot({ ...ELIGIBLE, sex: 'male', diabetes: 'type1' })))
    assert.ok(!sameSnapshot(snap, profileSnapshot({ ...ELIGIBLE, weightKg: 61 })))
    assert.ok(!sameSnapshot(snap, null))
})

test('display: reference values only when available, "unavailable" instead of invented metadata', () => {
    const shown = describeAssessment(assess())
    assert.equal(shown.reference.weight.basis, 'Current weight')
    assert.equal(shown.reference.guidance[1].label, 'KDIGO 2024 · Recommendation 3.3.1.1')
    assert.equal(describeAssessment(assess({ ckdStage: 'G2' })).reference, null)
    assert.equal(describeAssessment(assess({ weightKg: 0 })).fieldErrors[0].field, 'Current weight')
})

test('spec values are frozen', () => {
    assert.throws(() => { calcSpecV1.energyKcalPerKg.min = 30 })
    assert.throws(() => { calcSpecV1.scope.stages.push('G2') })
})
