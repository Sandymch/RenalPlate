/**
 * Health Details helpers (DH-NG-004, D-105). Pure: no Vue, no browser APIs.
 *
 * - Answers come from two places (profile = API contract, context = prototype store) and are
 *   shown as one set. CKD stage "I'm not sure" is kept as profile.ckdStage = null plus
 *   context.ckdStageUnknown = true, so no unapproved enum value reaches the API (Q1 B, C4).
 * - Input format is validated per section; being unanswered is never an error (Q2). Whether a
 *   reference can be calculated is decided elsewhere.
 * - Follow-ups hidden by their parent answer are cleared on save, so they never count as
 *   submitted answers.
 */
import { HEALTH_FIELDS, HEALTH_SECTIONS } from '../config/healthQuestions.js'
import { LIMITS, parseNumber, parseDate, parseText } from './goalValidation.js'
import { formatDate } from './format.js'

export const sectionByKey = (key) => HEALTH_SECTIONS.find((s) => s.key === key)

const blank = (v) => v === null || v === undefined || v === '' || v === false

/** One flat set of answers from the profile and the prototype context. */
export function answersFrom(profile = {}, context = {}) {
    const answers = {}
    for (const [key, def] of Object.entries(HEALTH_FIELDS)) {
        answers[key] = (def.store === 'profile' ? profile?.[key] : context?.[key]) ?? null
    }
    if (!answers.ckdStage && context?.ckdStageUnknown) answers.ckdStage = 'unknown'
    answers.previousWeightUnknown = context?.previousWeightUnknown === true
    return answers
}

export const isVisible = (key, answers) => {
    const def = HEALTH_FIELDS[key]
    return !def.parent || answers[def.parent] === def.when
}

/**
 * Answered counts for a section: core questions (fixed denominator, Q4) and, separately, the
 * follow-ups that are currently shown. "I'm not sure" counts as answered; unanswered does not.
 * The "I don't know these details" flag answers the follow-ups it belongs to.
 */
export function sectionCounts(sectionKey, answers) {
    const section = sectionByKey(sectionKey)
    const answered = section.core.filter((k) => !blank(answers[k])).length
    const shown = (section.followUps ?? []).filter((k) => isVisible(k, answers) && HEALTH_FIELDS[k].kind !== 'flag')
    let followUps = null
    if (shown.length) {
        const flag = (section.followUps ?? []).find((k) => HEALTH_FIELDS[k].kind === 'flag' && isVisible(k, answers))
        const covered = flag && answers[flag] === true
        followUps = { answered: covered ? shown.length : shown.filter((k) => !blank(answers[k])).length, total: shown.length }
    }
    return { answered, total: section.core.length, followUps }
}

const sectionFields = (section) => [...section.core, ...(section.optional ?? []), ...(section.followUps ?? [])]

/** Text values for the edit form of one section. */
export function draftFrom(sectionKey, answers) {
    const draft = {}
    for (const key of sectionFields(sectionByKey(sectionKey))) {
        const v = answers[key]
        draft[key] = HEALTH_FIELDS[key].kind === 'flag' ? v === true : v === null || v === undefined ? '' : String(v)
    }
    return draft
}

const NUMBER_LIMITS = {
    age: LIMITS.age,
    heightCm: LIMITS.heightCm,
    weightKg: LIMITS.weightKg,
    previousWeightKg: { ...LIMITS.weightKg, label: 'the previous weight' },
}

/**
 * Validate one section's draft. Returns `{ values, errors }`; values hold null for unanswered.
 * Hidden follow-ups are cleared; the "don't know" flag clears the details it replaces.
 */
export function validateSection(sectionKey, draft, { today } = {}) {
    const section = sectionByKey(sectionKey)
    const values = {}
    const errors = {}
    for (const key of sectionFields(section)) {
        const def = HEALTH_FIELDS[key]
        const raw = draft[key]
        if (def.kind === 'flag') {
            values[key] = raw === true
            continue
        }
        const text = String(raw ?? '').trim()
        if (!text) {
            values[key] = null
            continue
        }
        let r
        if (def.kind === 'number' || def.kind === 'integer') r = parseNumber(text, NUMBER_LIMITS[key])
        else if (def.kind === 'date') r = parseDate(text, { today, label: 'a date' })
        else if (def.kind === 'text') r = parseText(text, def.max)
        else r = def.options.some((o) => o.value === text) ? { value: text } : { value: null, error: 'Select one of the options.' }
        values[key] = r.value ?? null
        if (r.error) errors[key] = r.error
    }
    for (const key of section.followUps ?? []) {
        if (!isVisible(key, values)) {
            values[key] = HEALTH_FIELDS[key].kind === 'flag' ? false : null
            delete errors[key]
        }
    }
    if (values.previousWeightUnknown === true) {
        values.previousWeightKg = null
        values.previousWeightOn = null
        delete errors.previousWeightKg
        delete errors.previousWeightOn
    }
    return { values, errors }
}

/** Keep Firestore section answers in their canonical form. */
export function buildProfileSectionPatch(sectionKey, values) {
    return Object.fromEntries(sectionFields(sectionByKey(sectionKey)).map((key) => [
        key, HEALTH_FIELDS[key].kind === 'flag' ? values[key] === true : (values[key] ?? null),
    ]))
}

/** Split validated section values into the profile patch (API) and the context patch (prototype). */
export function splitPatches(sectionKey, values) {
    const profilePatch = {}
    const contextPatch = {}
    for (const key of sectionFields(sectionByKey(sectionKey))) {
        if (key === 'ckdStage') {
            profilePatch.ckdStage = values.ckdStage === 'unknown' ? null : values.ckdStage
            contextPatch.ckdStageUnknown = values.ckdStage === 'unknown'
        } else if (HEALTH_FIELDS[key].store === 'profile') profilePatch[key] = values[key]
        else contextPatch[key] = values[key]
    }
    return { profilePatch, contextPatch }
}

/** True when the validated values differ from the saved answers for this section. */
export function sectionChanged(sectionKey, values, answers) {
    return sectionFields(sectionByKey(sectionKey)).some((key) => {
        const a = answers[key]
        const b = values[key]
        if (HEALTH_FIELDS[key].kind === 'flag') return (a === true) !== (b === true)
        return (a ?? null) !== (b ?? null)
    })
}

/** Most recent of two ISO timestamps, or null when neither exists (never invented). */
export function latestTimestamp(...stamps) {
    const valid = stamps.filter((s) => typeof s === 'string' && !Number.isNaN(Date.parse(s)))
    return valid.length ? valid.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b)) : null
}

/** Display text for a saved answer; null when unanswered. Dates are formatted by the caller. */
export function answerText(key, value) {
    const def = HEALTH_FIELDS[key]
    if (blank(value)) return null
    if (def.options) return def.options.find((o) => o.value === value)?.label ?? String(value)
    if (def.unit && def.unit !== 'years') return `${value} ${def.unit}`
    return String(value)
}

/**
 * One short line for a section's summary card (DH-NG-006 §5), from saved answers only;
 * null when nothing is answered. Neutral wording: it lists answers, it never interprets them.
 */
export function sectionSummary(sectionKey, answers) {
    const a = answers
    const parts = []
    const choice = (key) => {
        const text = answerText(key, a[key])
        if (text) parts.push(`${HEALTH_FIELDS[key].short}: ${text}`)
    }
    if (sectionKey === 'measurements') {
        if (a.age !== null && a.age !== undefined) parts.push(`${a.age} years`)
        if (a.heightCm !== null && a.heightCm !== undefined) parts.push(`${a.heightCm} cm`)
        if (a.weightKg !== null && a.weightKg !== undefined) {
            parts.push(a.weightMeasuredOn ? `${a.weightKg} kg (measured ${formatDate(a.weightMeasuredOn)})` : `${a.weightKg} kg`)
        } else if (a.weightMeasuredOn) parts.push(`Weight measured ${formatDate(a.weightMeasuredOn)}`)
        if (a.sex) parts.push(answerText('sex', a.sex))
    } else {
        const section = sectionByKey(sectionKey)
        for (const key of section.core) {
            choice(key)
            for (const f of section.followUps ?? []) {
                if (HEALTH_FIELDS[f].parent === key && HEALTH_FIELDS[f].kind === 'choice' && isVisible(f, a)) choice(f)
            }
        }
        if (sectionKey === 'other' && a.otherConditions) parts.push(`Other conditions: ${a.otherConditions}`)
    }
    return parts.length ? parts.join(' · ') : null
}
