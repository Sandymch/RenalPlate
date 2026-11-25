/**
 * Calculated reference assessment, spec v1 (DH-SPEC-001 §3, §6; config/calcSpecV1.js).
 *
 * Takes the flat Health Details answers (utils/healthDetails.js `answersFrom`, where an
 * "I'm not sure" CKD stage is already 'unknown') and returns one of five product states:
 *
 *   invalid-input        a saved value has a bad format (field errors, nothing calculated)
 *   outside-v1-scope     the v1 automatic rules don't cover this situation
 *   incomplete           a required answer is "I'm not sure" or not answered yet
 *   review-needed        a weight, nutrition or acute-illness concern was reported
 *   reference-available  the v1 reference can be shown, waiting for the user's confirmation
 *
 * These are product states, not a clinical risk scale. Every applicable reason is returned,
 * each with the Health Details section it belongs to. Reference values only appear when the
 * status is reference-available. No rounding here (display concern). Pure: no Vue, no browser
 * APIs, so the mock backend and a real backend can run the same function.
 */
import { calcSpecV1 as defaultSpec } from '../config/calcSpecV1.js'
import { HEALTH_SECTIONS } from '../config/healthQuestions.js'
import { LIMITS } from '../utils/goalValidation.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const YES_NO_UNKNOWN = ['yes', 'no', 'unknown']
const blank = (v) => v === null || v === undefined || v === ''
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v)
const oneDecimalOrLess = (n) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9

export const sectionOf = (field) => HEALTH_SECTIONS.find((s) =>
    [...s.core, ...(s.optional ?? []), ...(s.followUps ?? [])].includes(field))?.key ?? 'other'

function validDate(value) {
    if (typeof value !== 'string' || !DATE.test(value)) return false
    const [y, m, d] = value.split('-').map(Number)
    const date = new Date(Date.UTC(y, m - 1, d))
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** Format checks for saved values. Being unanswered is not a format error (DH-NG-004 Q2). */
function formatErrors(answers, today, spec) {
    const errors = []
    const add = (field, code) => errors.push({ field, section: sectionOf(field), code })
    const numberField = (field, { integer = false } = {}) => {
        const v = answers[field]
        if (blank(v)) return
        const limit = LIMITS[field]
        if (!isNumber(v) || v <= 0 || (integer ? !Number.isInteger(v) : !oneDecimalOrLess(v)) ||
            (limit && (v < limit.min || v > limit.max))) add(field, 'invalid')
    }
    numberField('age', { integer: true })
    numberField('heightCm')
    numberField('weightKg')

    const date = answers.weightMeasuredOn
    if (!blank(date)) {
        if (!validDate(date)) add('weightMeasuredOn', 'invalid')
        else if (today && date > today) add('weightMeasuredOn', 'future-date')
    }

    const stage = answers.ckdStage
    if (!blank(stage) && ![...spec.scope.stages, ...spec.scope.outsideStages, 'unknown'].includes(stage)) add('ckdStage', 'invalid')
    for (const field of [...spec.scope.outsideWhenYes, ...spec.reviewWhenYes]) {
        if (!blank(answers[field]) && !YES_NO_UNKNOWN.includes(answers[field])) add(field, 'invalid')
    }
    return errors
}

/** The answers the calculation depends on, kept with a saved goal and used to spot changes. */
export function profileSnapshot(answers = {}, spec = defaultSpec) {
    return Object.fromEntries(spec.required.map((field) => [field, answers[field] ?? null]))
}

/** True when two snapshots hold the same answers. */
export function sameSnapshot(a, b) {
    if (!a || !b) return false
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...keys].every((k) => (a[k] ?? null) === (b[k] ?? null))
}

/**
 * @param {object} answers  flat Health Details answers
 * @param {{ today?: string, spec?: object }} [options]  today = local 'YYYY-MM-DD', for the date check
 */
export function assessReference(answers = {}, { today = null, spec = defaultSpec } = {}) {
    const snapshot = profileSnapshot(answers, spec)
    const base = {
        formulaVersion: spec.version,
        profileSnapshot: snapshot,
        fieldErrors: [],
        reasons: [],
        weight: null,
        bmi: null,
        energy: null,
        protein: null,
        guidance: spec.guidance,
    }
    const reasons = []
    const reason = (code, field) => reasons.push({ code, field, section: sectionOf(field) })

    const fieldErrors = formatErrors(answers, today, spec)
    const invalid = new Set(fieldErrors.map((e) => e.field))

    // outside the v1 automatic rules (only from answers that are valid and known)
    if (!invalid.has('age') && isNumber(answers.age) && answers.age < spec.scope.minAge) reason('outside:age-under-18', 'age')
    if (!invalid.has('ckdStage') && spec.scope.outsideStages.includes(answers.ckdStage)) reason('outside:ckd-stage', 'ckdStage')
    for (const field of spec.scope.outsideWhenYes) {
        if (answers[field] === 'yes') reason(`outside:${field}`, field)
    }

    // "I'm not sure" and not answered stay apart (DH-SPEC-001 §6.2)
    for (const field of spec.required) {
        if (invalid.has(field)) continue
        if (answers[field] === 'unknown') reason(`unknown:${field}`, field)
        else if (blank(answers[field])) reason(`unanswered:${field}`, field)
    }
    if (spec.pending.diabetesBlocks) {
        if (answers.diabetes === 'unknown') reason('unknown:diabetes', 'diabetes')
        else if (blank(answers.diabetes)) reason('unanswered:diabetes', 'diabetes')
    }

    for (const field of spec.reviewWhenYes) {
        if (answers[field] === 'yes') reason(`review:${field}`, field)
    }

    const present = new Set()
    if (fieldErrors.length) present.add('invalid-input')
    if (reasons.some((r) => r.code.startsWith('outside:'))) present.add('outside-v1-scope')
    if (reasons.some((r) => r.code.startsWith('unknown:'))) present.add('incomplete')
    if (reasons.some((r) => r.code.startsWith('unanswered:'))) present.add(spec.pending.unansweredStatus)
    if (reasons.some((r) => r.code.startsWith('review:'))) present.add('review-needed')
    const status = spec.pending.statusOrder.find((s) => present.has(s)) ?? 'reference-available'

    if (status !== 'reference-available') return { ...base, status, fieldErrors, reasons }

    const W = answers.weightKg
    const heightM = answers.heightCm / 100
    return {
        ...base,
        status,
        weight: { valueKg: W, basis: spec.weightBasis, measurementDate: answers.weightMeasuredOn },
        bmi: W / (heightM * heightM), // general information only, never picks the weight (spec §2.1)
        energy: { kind: 'range', min: W * spec.energyKcalPerKg.min, max: W * spec.energyKcalPerKg.max, unit: 'kcal/day' },
        protein: { kind: 'value', value: W * spec.proteinGPerKg, unit: 'g/day' },
    }
}
