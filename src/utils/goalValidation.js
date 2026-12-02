/**
 * Validation for Phase 1B records (profile, care team recommendation, custom goal, dietary needs).
 *
 * Pure functions: no Vue, no browser APIs, so the backend can reuse them (D-029).
 * Limits and messages mirror the existing NutritionGoalsView rules; no new clinical thresholds.
 * Each validator returns { value, errors } where errors maps field name to a message.
 */

import { CKD_STAGES, DIALYSIS_OPTIONS, SEX_OPTIONS } from '../config/nutritionRules.js'

export const LIMITS = Object.freeze({
    heightCm: { label: 'your height', min: 1, max: 300, decimal: true },
    weightKg: { label: 'your weight', min: 1, max: 700, decimal: true },
    age: { label: 'your age', min: 1, max: 130 },
    energyKcal: { label: 'energy', min: 1 },
    proteinG: { label: 'protein', min: 0.1, decimal: true },
    otherConditions: 500,
    note: 1000,
    label: 60,
    unit: 12,
    threshold: { label: 'an amount', min: 0.1, decimal: true },
})

/** Number from text or number input. Returns { value, error }. Empty optional → value null. */
export function parseNumber(raw, { label, min, max, decimal = false, optional = false }) {
    const text = String(raw ?? '').trim()
    if (!text) return optional ? { value: null } : { value: null, error: `Enter ${label}.` }

    const format = decimal ? /^\d+(?:\.\d)?$/ : /^\d+$/
    if (!format.test(text)) {
        return { value: null, error: decimal ? 'Enter a number with up to one decimal place.' : 'Enter a whole number.' }
    }
    const value = Number(text)
    if (!Number.isFinite(value) || value < min || (max !== undefined && value > max)) {
        return {
            value: null,
            error: max === undefined ? `Enter a value of at least ${min}.` : `Enter a value from ${min} to ${max}.`,
        }
    }
    return { value }
}

export function parseText(raw, limit) {
    const text = String(raw ?? '').trim()
    if (text.length > limit) return { value: text, error: `Use ${limit} characters or fewer.` }
    return { value: text || null }
}

/** Calendar date 'YYYY-MM-DD', not after `today` (also 'YYYY-MM-DD', passed in for testability). */
export function parseDate(raw, { today, label = 'a date' } = {}) {
    const text = String(raw ?? '').trim()
    if (!text) return { value: null, error: `Enter ${label}.` }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
    if (!match) return { value: null, error: 'Enter a date as YYYY-MM-DD.' }
    const [, y, m, d] = match.map(Number)
    const date = new Date(Date.UTC(y, m - 1, d))
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
        return { value: null, error: 'Enter a real calendar date.' }
    }
    if (today && text > today) return { value: null, error: 'The date cannot be in the future.' }
    return { value: text }
}

function collect(fields) {
    const value = {}
    const errors = {}
    for (const [name, result] of Object.entries(fields)) {
        value[name] = result.value
        if (result.error) errors[name] = result.error
    }
    return { value, errors }
}

/**
 * Profile format check (DH-NG-004 Q2, Q3; D-105). Every field may be unanswered (null): being
 * unanswered is not an input error, and whether a reference can be calculated is decided by
 * the calculator. Sex is optional. Only values that are present must be valid.
 */
export function validateProfile(input = {}) {
    const optional = (limits) => ({ ...limits, optional: true })
    const result = collect({
        heightCm: parseNumber(input.heightCm, optional(LIMITS.heightCm)),
        weightKg: parseNumber(input.weightKg, optional(LIMITS.weightKg)),
        age: parseNumber(input.age, optional(LIMITS.age)),
        otherConditions: parseText(input.otherConditions, LIMITS.otherConditions),
    })
    const choice = (value) => (value === undefined || value === '' ? null : value)
    result.value.ckdStage = choice(input.ckdStage)
    result.value.dialysis = choice(input.dialysis)
    result.value.sex = choice(input.sex)
    if (result.value.ckdStage !== null && !CKD_STAGES.includes(result.value.ckdStage)) result.errors.ckdStage = 'Select a valid CKD stage.'
    if (result.value.dialysis !== null && !DIALYSIS_OPTIONS.includes(result.value.dialysis)) result.errors.dialysis = 'Select your dialysis status.'
    if (result.value.sex !== null && !SEX_OPTIONS.includes(result.value.sex)) result.errors.sex = 'Select an option.'
    return result
}

/** D-032, D-034: dated record with at least one value. */
export function validateCareTeamRecommendation(input = {}, { today } = {}) {
    const result = collect({
        recommendedOn: parseDate(input.recommendedOn, { today, label: 'the recommendation date' }),
        energyKcal: parseNumber(input.energyKcal, { ...LIMITS.energyKcal, optional: true }),
        proteinG: parseNumber(input.proteinG, { ...LIMITS.proteinG, optional: true }),
        note: parseText(input.note, LIMITS.note),
    })
    const hasValue = result.value.energyKcal !== null || result.value.proteinG !== null
    if (!hasValue && !result.errors.energyKcal && !result.errors.proteinG) {
        result.errors.values = 'Enter at least one value: energy or protein.'
    }
    return result
}

/** D-033: both values required. */
export function validateCustomGoal(input = {}) {
    return collect({
        energyKcal: parseNumber(input.energyKcal, LIMITS.energyKcal),
        proteinG: parseNumber(input.proteinG, LIMITS.proteinG),
        note: parseText(input.note, LIMITS.note),
    })
}

const ALLERGY_STATUSES = ['unanswered', 'unknown', 'none_known', 'specified']

const RESTRICTION_TYPES = ['limit', 'avoid']
const RESTRICTION_SOURCES = ['care_team', 'other']

/**
 * Confirmed dietary restrictions entered by the person (scope update §3C). Nothing is inferred
 * from CKD stage; no thresholds are suggested. Errors use keys like "restriction-0-item".
 */
export function validateRestrictions(list = [], { today } = {}) {
    const errors = {}
    const ids = new Set()
    const value = list.map((row, i) => {
        const key = (field) => `restriction-${i}-${field}`
        const id = row?.id ?? null
        if (id !== null) {
            if (typeof id !== 'string' || !id || ids.has(id)) errors[key('id')] = 'Reload the saved restrictions.'
            ids.add(id)
        }
        if (row?.confirmed !== undefined && typeof row.confirmed !== 'boolean') {
            errors[key('confirmed')] = 'Use a valid confirmation value.'
        }
        const item = parseText(typeof row?.item === 'string' ? row.item : null, LIMITS.label)
        if (!item.value) errors[key('item')] = 'Enter what is restricted.'
        else if (item.error) errors[key('item')] = item.error
        if (!RESTRICTION_TYPES.includes(row?.type)) errors[key('type')] = 'Select a type.'
        const threshold = parseNumber(row?.threshold, { ...LIMITS.threshold, optional: true })
        if (row?.threshold != null && typeof row.threshold !== 'number' && typeof row.threshold !== 'string') {
            errors[key('threshold')] = 'Enter a valid amount.'
        } else if (threshold.error) errors[key('threshold')] = threshold.error
        const unit = parseText(row?.unit, LIMITS.unit)
        if (row?.unit != null && typeof row.unit !== 'string') errors[key('unit')] = 'Enter a valid unit.'
        else if (unit.error) errors[key('unit')] = unit.error
        else if (threshold.value !== null && !unit.value) errors[key('unit')] = 'Enter a unit for the amount.'
        if (!RESTRICTION_SOURCES.includes(row?.source)) errors[key('source')] = 'Select who confirmed it.'
        const date = parseDate(row?.effectiveDate, { today, label: 'the date' })
        if (typeof row?.effectiveDate !== 'string' || date.error) errors[key('effectiveDate')] = date.error ?? 'Enter a date as YYYY-MM-DD.'
        return {
            id,
            item: item.value,
            type: row?.type,
            threshold: threshold.value,
            unit: threshold.value !== null ? unit.value : null,
            source: row?.source,
            confirmed: row?.confirmed === true,
            effectiveDate: date.value,
            note: null,
        }
    })
    return { value, errors }
}

/** D-015, D-042, D-043. Rebuild each saved entry from supported fields. */
export function validateDietaryNeeds(input = {}, { allowedCodes = [], today } = {}) {
    const errors = {}
    const allergies = input?.allergies ?? { status: 'unanswered', items: [] }
    const items = Array.isArray(allergies.items) ? allergies.items : []
    if (!ALLERGY_STATUSES.includes(allergies.status)) errors.allergies = 'Select an option.'
    else if (allergies.status === 'specified' && items.length === 0) {
        errors.allergies = 'Add at least one allergy, or choose another option.'
    } else if (allergies.status !== 'specified' && items.length > 0) {
        errors.allergies = 'Remove the listed allergies, or choose "I have food allergies".'
    }

    function labelFor(item, field) {
        const label = typeof item?.label === 'string' ? item.label.trim() : ''
        if (!label) errors[field] = 'Each item needs a name.'
        else if (label.length > LIMITS.label) errors[field] = `Use ${LIMITS.label} characters or fewer.`
        return label
    }
    const allergens = items.map((item) => {
        const label = labelFor(item, 'allergies')
        const { code, custom } = item ?? {}
        const hasCustom = item != null && Object.hasOwn(item, 'custom')
        if ((hasCustom && typeof custom !== 'boolean') ||
            (custom === true ? code !== 'other' : !allowedCodes.includes(code) || code === 'other')) {
            errors.allergies = 'Select a listed item or add your own.'
        }
        return { code, label, ...(custom === undefined ? {} : { custom }) }
    })
    const avoidFoods = (Array.isArray(input?.avoidFoods) ? input.avoidFoods : [])
        .map((food) => ({ label: labelFor(food, 'avoidFoods') }))
    const restrictions = validateRestrictions(Array.isArray(input?.restrictions) ? input.restrictions : [], { today })
    Object.assign(errors, restrictions.errors)
    for (const [key, value] of [['allergies', allergies.items], ['avoidFoods', input?.avoidFoods], ['restrictions', input?.restrictions]]) {
        if (value !== undefined && !Array.isArray(value)) errors[key] = 'Provide a valid list.'
    }
    return { value: { allergies: { status: allergies.status, items: allergens }, avoidFoods, restrictions: restrictions.value }, errors }
}
