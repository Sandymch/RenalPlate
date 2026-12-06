/**
 * Draft items for the Food Log entry flow (v0.1 §3, plan v2 C-3, C-4, D-061, D-064).
 *
 * A draft item keeps the text the user typed (so "0" and "" stay different) plus:
 * - `key`: a stable id for the UI list
 * - `basis`: the quantity and unit the nutrition values belong to. It is set when the item
 *   is checked (Continue, or loaded from a saved record or a demo suggestion). If the
 *   portion changes later while values exist, the item needs a "Check values" (D-064).
 * - `energyUnit`, `energyText`: the energy box (DQ-FL-005 O1, D-093, D-094). `energyKcal` stays
 *   the one energy amount, always in kcal, so validation, review, saving and totals are
 *   unchanged. Typing in kJ converts without rounding;
 *   switching the unit only redraws the box and never changes the amount. Both fields are UI
 *   only and are not sent to the API.
 * No Vue imports.
 */
import { validateFoodItem } from './foodValidation.js'
import { isEnergyUnit, kjToKcal, parseEnergyNumber, formatEnergyInput } from './energyUnits.js'

const round1 = (n) => Math.round(n * 10) / 10

let counter = 0
const nextKey = () => `draft-${Date.now().toString(36)}-${(counter += 1)}`

const text = (v) => (v === null || v === undefined ? '' : String(v))

/** A new empty item. `energyUnit` lets a food added in the same entry keep the unit above it (D-094). */
export function blankItem(energyUnit = 'kcal') {
    return {
        key: nextKey(), id: null, name: '', quantity: '', unit: '', energyKcal: '', proteinG: '',
        energyUnit: isEnergyUnit(energyUnit) ? energyUnit : 'kcal', energyText: '',
        valueSource: 'manual', needsCheck: null, photoIds: [], confirmedChecks: [], basis: null,
    }
}

/** A saved or suggested item turned into an editable draft item (numbers become text). */
export function draftFromItem(item) {
    const draft = {
        ...blankItem(),
        id: item.id ?? null,
        name: text(item.name),
        quantity: text(item.quantity),
        unit: text(item.unit),
        energyKcal: text(item.energyKcal),
        energyText: text(item.energyKcal), // saved and suggested values open in kcal, never converted again
        proteinG: text(item.proteinG),
        valueSource: item.valueSource === 'demo_estimate' ? 'demo_estimate' : 'manual',
        needsCheck: item.needsCheck ?? null,
        photoIds: Array.isArray(item.photoIds) ? [...item.photoIds] : [],
        confirmedChecks: Array.isArray(item.confirmedChecks) ? [...item.confirmedChecks] : [],
    }
    return markBasis(draft)
}

export function draftFromTfda({ name, edibleGrams, nutrition }) {
    return draftFromItem({
        name, quantity: edibleGrams, unit: 'g',
        energyKcal: nutrition.energyKcal, proteinG: nutrition.crudeProteinG,
    })
}

/**
 * A food from Explore (DH-REC-001 §12; D-134). One documented serving is prefilled with its
 * verified per-serving values. `explore` keeps those values for the serving maths and is UI only:
 * it is never sent to the API (toRecordItem), so the saved record holds the values as a snapshot.
 *   explore.changes: null (not answered) | 'no' | 'yes'
 *   explore.valuesEdited: the user typed their own energy or protein, so nothing is recalculated
 */
export function exploreDraftItem(source) {
    const draft = {
        ...blankItem(),
        name: source.title,
        quantity: '1',
        unit: 'serving',
        energyKcal: String(source.energyKcal),
        energyText: String(source.energyKcal),
        proteinG: String(source.proteinG),
        explore: {
            id: source.id, version: source.version ?? null, type: source.type, title: source.title,
            servingDescription: source.servingDescription, energyKcal: source.energyKcal, proteinG: source.proteinG,
            sample: source.status === 'sample', changes: null, valuesEdited: false,
        },
    }
    return markBasis(draft)
}

/**
 * Verified per-serving values times the servings the user typed (§12.2, §12.3): plain
 * multiplication, one decimal as stored. Only while the unit is "serving", the amount is a
 * number above 0, the food was not changed and the user has not typed their own values.
 * Otherwise nothing is calculated and the usual "Check values" flag applies.
 */
export function applyServings(item) {
    const ex = item.explore
    if (!ex || ex.changes === 'yes' || ex.valuesEdited || item.unit !== 'serving') return item
    const raw = text(item.quantity).trim()
    const servings = Number(raw)
    if (raw === '' || !Number.isFinite(servings) || servings <= 0) return item
    const kcal = round1(ex.energyKcal * servings)
    item.energyKcal = String(kcal)
    item.energyText = item.energyUnit === 'kJ' ? formatEnergyInput(kcal, 'kJ') : String(kcal)
    item.proteinG = String(round1(ex.proteinG * servings))
    item.needsCheck = null
    return markBasis(item)
}

/** The answer to "Did you make any changes…?" (§12.4). */
export function setExploreChanges(item, answer) {
    if (!item.explore || !['no', 'yes'].includes(answer)) return item
    item.explore.changes = answer
    if (answer === 'yes') {
        // the published values no longer count as verified for this meal: the user checks them
        item.needsCheck = hasValues(item) ? 'modified' : null
        return item
    }
    item.explore.valuesEdited = false
    if (item.needsCheck === 'modified') item.needsCheck = null
    return applyServings(item)
}

export const hasValues = (item) => text(item.energyKcal).trim() !== '' || text(item.proteinG).trim() !== ''

export const portionChanged = (item) => Boolean(item.basis) &&
    (text(item.quantity).trim() !== item.basis.quantity || item.unit !== item.basis.unit)

/** Records the current portion as the one the values belong to. Returns the same item. */
export function markBasis(item) {
    item.basis = { quantity: text(item.quantity).trim(), unit: item.unit }
    return item
}

/**
 * Recomputes the "Check values" flag after an edit. A demo "Check portion" flag stays until
 * the user confirms the portion.
 */
export function refreshValuesCheck(item) {
    if (item.needsCheck === 'portion' || item.needsCheck === 'modified') return item
    item.needsCheck = hasValues(item) && portionChanged(item) ? 'values' : null
    return item
}

/** The user confirms the flagged portion or values: clear the flag and accept the portion. */
export function confirmItemCheck(item) {
    item.needsCheck = null
    return markBasis(item)
}

/**
 * The user typed in the energy box. In kJ a valid number becomes kcal (unrounded); anything
 * else (empty, "abc", "-5") is passed on as typed so "Not provided" and the usual errors stay.
 * Call `onFieldEdited(item, 'energyKcal')` afterwards, as for any value edit.
 */
export function setEnergyText(item, value) {
    item.energyText = text(value)
    if (item.energyUnit !== 'kJ') {
        item.energyKcal = item.energyText
        return item
    }
    const kj = parseEnergyNumber(item.energyText)
    item.energyKcal = kj === null ? item.energyText : String(kjToKcal(kj))
    return item
}

/**
 * The user switched the energy unit. Only the box changes, redrawn from the kcal amount, so
 * switching back and forth cannot drift. Not an edit: checks, confirmations and the unsaved
 * changes signature stay as they were.
 */
export function setEnergyUnit(item, unit) {
    if (!isEnergyUnit(unit) || unit === item.energyUnit) return item
    item.energyUnit = unit
    const kcal = parseEnergyNumber(item.energyKcal)
    if (kcal !== null) item.energyText = unit === 'kcal' ? String(kcal) : formatEnergyInput(kcal, unit)
    return item
}

/** The user changed one field: a confirmation given for that field no longer applies. */
export function onFieldEdited(item, field) {
    item.confirmedChecks = item.confirmedChecks.filter((f) => f !== field)
    if (field === 'energyKcal' || field === 'proteinG') {
        // new values are entered for the current portion (only tracked once the item was checked)
        if (item.needsCheck === 'values' || item.needsCheck === 'modified') item.needsCheck = null
        if (item.explore) item.explore.valuesEdited = true // the user's own numbers: never recalculated
        if (item.basis) markBasis(item)
    } else if (field === 'quantity' || field === 'unit') {
        refreshValuesCheck(item)
        applyServings(item)
    }
    return item
}

/** Validates all draft items; keys are `items-${index}-${field}` like the API. */
export function validateDraftItems(items) {
    const errors = {}
    const checks = {}
    items.forEach((item, i) => {
        const r = validateFoodItem(item, i)
        Object.assign(errors, r.errors)
        Object.assign(checks, r.checks)
    })
    if (items.length === 0) errors.items = 'Add at least one food item.'
    return { errors, checks }
}

/** The item as sent to the API (no UI-only fields). */
export function toRecordItem(item) {
    const { id, name, quantity, unit, energyKcal, proteinG, valueSource, needsCheck, photoIds, confirmedChecks } = item
    return { id, name, quantity, unit, energyKcal, proteinG, valueSource, needsCheck, photoIds, confirmedChecks }
}

/** Snapshot used to tell whether the draft has unsaved changes (D-070). */
export const draftSignature = (items) => JSON.stringify(items.map(toRecordItem))
