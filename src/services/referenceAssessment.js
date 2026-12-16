/**
 * Calculated reference assessment (D-128, D-129).
 *
 * A JavaScript copy of the teammate's `calculate_reference` (backend/functions/
 * nutrition_calculator.py, main a71559f), returning the same shape so the live preview, the mock
 * and the real API look alike:
 *
 *   { status, formulaVersion, fieldErrors: { field: [message] }, messages: [{ code, field,
 *     section, message }], calculationWeight, bmi, energyReference, proteinReference,
 *     sources: { energy, protein }, profileSnapshot }
 *
 * Status is one of invalid-input, outside-v1-scope, review-needed, incomplete,
 * reference-available (product states, not a clinical risk scale). Every message is kept, with
 * the backend's section key. The backend recalculates on save; this copy never decides alone.
 *
 * One addition: the backend checks value formats in its ProfileInput model before calculating.
 * Here saved answers are not re-validated by a model, so the same format rules give
 * invalid-input with the codes `invalid-value` and `future-date`.
 * Pure: no Vue, no browser APIs. No rounding (display concern).
 */
import { calcSpecV1 as defaultSpec } from '../config/calcSpecV1.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const YES_NO_UNKNOWN = ['yes', 'no', 'unknown']
const STAGES = ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5', 'unknown']
const DIABETES = ['no', 'type1', 'type2', 'other', 'unknown']
const DIALYSIS_TYPES = ['haemodialysis', 'peritoneal', 'unknown']
// backend ProfileInput bounds (schemas.py)
const BOUNDS = { age: [1, 130], heightCm: [1, 300], weightKg: [1, 700], previousWeightKg: [1, 700] }

const REVIEW = ['weightLoss', 'appetiteReduced', 'swellingOrFluid', 'frailtyTold', 'recentIllness']
export const FIELD_SECTIONS = Object.freeze({
    ...Object.fromEntries(['age', 'heightCm', 'weightKg', 'weightMeasuredOn'].map((f) => [f, 'measurements'])),
    ...Object.fromEntries(['ckdStage', 'dialysis', 'dialysisType', 'transplant'].map((f) => [f, 'kidneyCare'])),
    ...Object.fromEntries([...REVIEW, 'previousWeightKg', 'previousWeightOn', 'previousWeightUnknown'].map((f) => [f, 'recentChanges'])),
    diabetes: 'otherInformation',
    pregnantOrBreastfeeding: 'otherInformation',
})

const blank = (v) => v === null || v === undefined || v === ''
const oneDecimalOrLess = (n) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9

function validDate(value) {
    if (typeof value !== 'string' || !DATE.test(value)) return false
    const [y, m, d] = value.split('-').map(Number)
    const date = new Date(Date.UTC(y, m - 1, d))
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** Format checks the backend's ProfileInput model does before calculating. */
function formatIssues(answers, today) {
    const issues = []
    const add = (field, code, message) => issues.push({ field, code, message })
    for (const [field, [min, max]] of Object.entries(BOUNDS)) {
        const v = answers[field]
        if (blank(v)) continue
        const integer = field === 'age'
        if (typeof v !== 'number' || !Number.isFinite(v)) add(field, 'invalid-value', 'Enter a number.')
        else if (v < min || v > max) add(field, 'invalid-value', `Enter a value from ${min} to ${max}.`)
        else if (integer ? !Number.isInteger(v) : !oneDecimalOrLess(v)) {
            add(field, 'invalid-value', integer ? 'Enter a whole number.' : 'Use a number with at most one decimal place.')
        }
    }
    for (const field of ['weightMeasuredOn', 'previousWeightOn']) {
        const v = answers[field]
        if (blank(v)) continue
        if (!validDate(v)) add(field, 'invalid-value', 'Enter a valid date in YYYY-MM-DD format.')
        else if (today && v > today) add(field, 'future-date', 'The date cannot be in the future.')
    }
    const choice = (field, allowed) => {
        if (!blank(answers[field]) && !allowed.includes(answers[field])) add(field, 'invalid-value', 'Choose one of the options.')
    }
    choice('ckdStage', STAGES)
    choice('diabetes', DIABETES)
    choice('dialysisType', DIALYSIS_TYPES)
    for (const f of ['dialysis', 'transplant', 'pregnantOrBreastfeeding', ...REVIEW]) choice(f, YES_NO_UNKNOWN)
    return issues
}

/**
 * @param {object} answers  flat Health Details answers (utils/healthDetails.js `answersFrom`)
 * @param {{ today?: string, spec?: object }} [options]  today = local 'YYYY-MM-DD' (the backend uses UTC)
 */
export function assessReference(answers = {}, { today = null, spec = defaultSpec } = {}) {
    const statuses = new Set()
    const messages = []
    const fieldErrors = {}
    const issue = (status, field, code, message) => {
        statuses.add(status)
        messages.push({ code, field, section: FIELD_SECTIONS[field], message })
        if (status === 'invalid-input') (fieldErrors[field] ??= []).push(message)
    }

    // 0. formats (backend: ProfileInput)
    for (const { field, code, message } of formatIssues(answers, today)) issue('invalid-input', field, code, message)

    // 1. cross-field consistency
    if (answers.dialysis !== 'yes' && !blank(answers.dialysisType)) {
        issue('invalid-input', 'dialysisType', 'inconsistent-dialysis-type', 'Clear the dialysis type unless dialysis is Yes.')
    }
    const previous = { previousWeightKg: answers.previousWeightKg, previousWeightOn: answers.previousWeightOn }
    if (answers.previousWeightUnknown === true) {
        for (const [field, value] of Object.entries(previous)) {
            if (!blank(value)) issue('invalid-input', field, 'previous-weight-marked-unknown', 'Clear this field when previous weight is unknown.')
        }
    }
    if (answers.weightLoss === 'no') {
        for (const [field, value] of Object.entries(previous)) {
            if (!blank(value)) issue('invalid-input', field, 'previous-weight-not-applicable', 'Clear this field when recent weight loss is No.')
        }
        if (answers.previousWeightUnknown === true) {
            issue('invalid-input', 'previousWeightUnknown', 'previous-weight-not-applicable', 'Clear this option when recent weight loss is No.')
        }
    }
    if (blank(previous.previousWeightKg) !== blank(previous.previousWeightOn)) {
        issue('invalid-input', blank(previous.previousWeightOn) ? 'previousWeightOn' : 'previousWeightKg',
            'previous-weight-pair-required', 'Provide both the previous weight and its measurement date.')
    }
    if (!blank(previous.previousWeightOn) && !blank(answers.weightMeasuredOn) && previous.previousWeightOn > answers.weightMeasuredOn) {
        issue('invalid-input', 'previousWeightOn', 'previous-date-after-current', 'The previous measurement date cannot be after the current date.')
    }

    // 2. outside the automatic reference scope
    if (typeof answers.age === 'number' && answers.age < spec.minAge) {
        issue('outside-v1-scope', 'age', 'adult-reference-only', 'Automatic references are available for adults aged 18 or older.')
    }
    for (const field of spec.outsideWhenYes) {
        if (answers[field] === 'yes') {
            issue('outside-v1-scope', field, 'outside-reference-scope',
                'This answer is outside the automatic reference scope. You can enter a care team recommendation or your own goal.')
        }
    }

    // 3. recent health changes that need a review
    for (const field of spec.reviewWhenYes) {
        if (answers[field] === 'yes') {
            issue('review-needed', field, 'health-change-needs-review',
                'Discuss this health change with your care team before using an automatic reference.')
        }
    }

    // 4. missing or uncertain answers
    for (const field of spec.required) {
        const value = answers[field]
        if (blank(value)) issue('incomplete', field, 'required-for-reference', 'Answer this question to calculate a reference.')
        else if (value === 'unknown' && !spec.unknownAllowed.includes(field)) {
            issue('incomplete', field, 'answer-needs-confirmation', 'Confirm this answer before calculating a reference.')
        }
    }

    // 5. the main status; every message is kept
    const status = spec.statusOrder.find((s) => statuses.has(s)) ?? 'reference-available'
    const result = {
        status,
        formulaVersion: spec.version,
        fieldErrors,
        messages,
        calculationWeight: null,
        bmi: null,
        energyReference: null,
        proteinReference: null,
        sources: { energy: null, protein: null },
        profileSnapshot: null,
    }
    if (status === 'invalid-input') return result

    result.profileSnapshot = { ...answers }

    if (typeof answers.heightCm !== 'number' || typeof answers.weightKg !== 'number') return result

    // Validated heights have at most one decimal cm. Keep integer mm until
    // the final division so decimal boundaries match the backend's Decimal.
    const squareMm = Math.round(answers.heightCm * 10) ** 2
    result.bmi = Math.round(answers.weightKg * 10) * 100000 / squareMm
    const weightMicroKg = spec.referenceBmi * squareMm
    if (!blank(answers.weightMeasuredOn)) {
        result.calculationWeight = { valueKg: weightMicroKg / 1e6, basis: spec.weightBasis, measurementDate: null }
    }
    if (status !== 'reference-available') return result

    result.energyReference = {
        min: weightMicroKg * spec.energyKcalPerKg.min / 1e6,
        max: weightMicroKg * spec.energyKcalPerKg.max / 1e6,
        unit: 'kcal/day',
    }
    let proteinSource = null
    if (spec.proteinStages.includes(answers.ckdStage)) {
        result.proteinReference = { value: weightMicroKg * (spec.proteinGPerKg * 10) / 1e7, unit: 'g/day' }
        proteinSource = { ...spec.sources.protein }
    } else if (answers.ckdStage === 'G1' || answers.ckdStage === 'G2') {
        messages.push({
            code: 'protein-reference-not-set',
            field: 'ckdStage',
            section: 'kidneyCare',
            message: 'This tool does not set an additional protein restriction for CKD G1 or G2. Follow your care team\'s advice if provided.',
        })
    }
    result.sources = { energy: { ...spec.sources.energy }, protein: proteinSource }
    return result
}
