/**
 * Nutrition reference calculator (spec: NUTRITION_FORMULA_SPEC_v0.md).
 *
 * Pure functions only: no Vue, no browser APIs, no rounding (rounding is a UI concern, D-036).
 * The same file can be imported by a Node backend to recompute saved results (D-029).
 */

import { nutritionRules as defaultRules } from '../config/nutritionRules.js'

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

/** F1: ideal body weight in kg = BMI × height(m)². Returns null when height is missing or invalid. */
export function idealBodyWeight(heightCm, rules = defaultRules) {
    if (!isNumber(heightCm) || heightCm <= 0) return null
    const heightM = heightCm / 100
    return rules.idealBodyWeight.bmi * heightM * heightM
}

/** F2: energy range in kcal/day, or null when sex is not male/female or inputs are missing. */
export function energyRange({ ibwKg, age, sex }, rules = defaultRules) {
    if (!isNumber(ibwKg) || !isNumber(age)) return null
    const bySex = rules.energy.coefficients[sex]
    if (!bySex) return null
    const band = age >= rules.energy.olderAdultFromAge ? 'olderAge' : 'underOlderAge'
    const [low, high] = bySex[band]
    return { kind: 'range', min: ibwKg * low, max: ibwKg * high, coefficients: [low, high], band }
}

/** F3 + F4 for one factor. */
export function proteinFromFactor(ibwKg, factor, rules = defaultRules) {
    const grams = ibwKg * factor
    return { factor, grams, exchanges: grams / rules.protein.gramsPerExchange }
}

function tableEntry(ibwKg, entry, rules) {
    if (entry === null) return { kind: 'none' }
    if (Array.isArray(entry)) {
        return { kind: 'multiple', options: entry.map((factor) => proteinFromFactor(ibwKg, factor, rules)) }
    }
    return { kind: 'value', ...proteinFromFactor(ibwKg, entry, rules) }
}

/** Protein results for both workbook tables (A: reduce, B: no abnormality). */
export function proteinOptions({ ibwKg, ckdStage }, rules = defaultRules) {
    if (!isNumber(ibwKg)) return null
    const { tableA, tableB } = rules.protein
    if (!(ckdStage in tableA)) return null
    return {
        tableA: tableEntry(ibwKg, tableA[ckdStage], rules),
        tableB: tableEntry(ibwKg, tableB[ckdStage], rules),
    }
}

function resolveTable(entry, rules) {
    if (entry.kind === 'multiple') {
        if (rules.protein.tableBMultipleValues !== 'range') return { kind: 'pending' }
        const grams = entry.options.map((option) => option.grams)
        return { kind: 'range', min: Math.min(...grams), max: Math.max(...grams) }
    }
    if (entry.kind === 'value') return { kind: 'value', value: entry.grams, factor: entry.factor }
    return { kind: 'none' }
}

/**
 * The protein value to show. While the table choice is pending (C3), a value is shown only
 * when both tables give the same single factor (G3a); otherwise 'pending'.
 */
export function resolveProtein(options, rules = defaultRules) {
    if (!options) return null
    const selection = rules.protein.tableSelection
    if (selection === 'A') return resolveTable(options.tableA, rules)
    if (selection === 'B') return resolveTable(options.tableB, rules)

    const { tableA, tableB } = options
    if (tableA.kind === 'value' && tableB.kind === 'value' && tableA.factor === tableB.factor) {
        return { kind: 'value', value: tableA.grams, factor: tableA.factor }
    }
    return { kind: 'pending' }
}

/**
 * Full reference plan.
 *
 * status:
 *   'unsupported' – an applicability rule fails (age under minimum, dialysis not supported)
 *   'missing'     – required inputs are missing, nothing can be calculated
 *   'partial'     – some values are missing, unsupported or pending
 *   'ok'          – energy range and protein value are both available
 */
export function calculateReferencePlan(inputs = {}, rules = defaultRules) {
    const { heightCm = null, age = null, sex = null, ckdStage = null, dialysis = null } = inputs
    const inputsSnapshot = { heightCm, age, sex, ckdStage, dialysis }
    const base = { version: rules.version, inputsSnapshot }
    const reasons = []

    if (!isNumber(heightCm) || heightCm <= 0) reasons.push('missing:heightCm')
    if (!isNumber(age)) reasons.push('missing:age')
    if (!ckdStage) reasons.push('missing:ckdStage')
    if (!dialysis) reasons.push('missing:dialysis')

    // Applicability checks first: they decide whether anything may be shown at all.
    const unsupported = []
    if (isNumber(age) && age < rules.applicability.minAge) unsupported.push('unsupported:age')
    if (dialysis && !rules.applicability.supportedDialysis.includes(dialysis)) {
        unsupported.push(dialysis === 'unknown' ? 'unsupported:dialysis-unknown' : 'unsupported:dialysis')
    }
    if (unsupported.length) {
        return { ...base, status: 'unsupported', reasons: [...unsupported, ...reasons], ibwKg: null, energy: null, protein: null, proteinOptions: null }
    }
    if (reasons.length) {
        if (!sex) reasons.push('missing:sex')
        return { ...base, status: 'missing', reasons, ibwKg: null, energy: null, protein: null, proteinOptions: null }
    }

    const ibwKg = idealBodyWeight(heightCm, rules)

    let energy = null
    if (!sex) reasons.push('missing:sex')
    else if (!(sex in rules.energy.coefficients)) reasons.push('unsupported:sex')
    else energy = energyRange({ ibwKg, age, sex }, rules)

    const options = proteinOptions({ ibwKg, ckdStage }, rules)
    if (!options) reasons.push('unsupported:ckdStage')
    const protein = resolveProtein(options, rules)
    if (protein?.kind === 'pending') reasons.push('pending:protein-table')

    const complete = energy && protein && protein.kind !== 'pending'
    return {
        ...base,
        status: complete ? 'ok' : 'partial',
        reasons,
        ibwKg,
        energy,
        protein,
        proteinOptions: options,
    }
}
