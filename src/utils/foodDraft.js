/**
 * Draft items for the Food Log entry flow (v0.1 §3, plan v2 C-3, C-4, D-061, D-064).
 *
 * A draft item keeps the text the user typed (so "0" and "" stay different) plus:
 * - `key`: a stable id for the UI list
 * - `basis`: the quantity and unit the nutrition values belong to. It is set when the item
 *   is checked (Continue, or loaded from a saved record or a demo suggestion). If the
 *   portion changes later while values exist, the item needs a "Check values" (D-064).
 * No Vue imports.
 */
import { validateFoodItem } from './foodValidation.js'

let counter = 0
const nextKey = () => `draft-${Date.now().toString(36)}-${(counter += 1)}`

const text = (v) => (v === null || v === undefined ? '' : String(v))

export function blankItem() {
    return {
        key: nextKey(), id: null, name: '', quantity: '', unit: '', energyKcal: '', proteinG: '',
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
        proteinG: text(item.proteinG),
        valueSource: item.valueSource === 'demo_estimate' ? 'demo_estimate' : 'manual',
        needsCheck: item.needsCheck ?? null,
        photoIds: Array.isArray(item.photoIds) ? [...item.photoIds] : [],
        confirmedChecks: Array.isArray(item.confirmedChecks) ? [...item.confirmedChecks] : [],
    }
    return markBasis(draft)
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
    if (item.needsCheck === 'portion') return item
    item.needsCheck = hasValues(item) && portionChanged(item) ? 'values' : null
    return item
}

/** The user confirms the flagged portion or values: clear the flag and accept the portion. */
export function confirmItemCheck(item) {
    item.needsCheck = null
    return markBasis(item)
}

/** The user changed one field: a confirmation given for that field no longer applies. */
export function onFieldEdited(item, field) {
    item.confirmedChecks = item.confirmedChecks.filter((f) => f !== field)
    if (field === 'energyKcal' || field === 'proteinG') {
        // new values are entered for the current portion (only tracked once the item was checked)
        if (item.needsCheck === 'values') item.needsCheck = null
        if (item.basis) markBasis(item)
    } else if (field === 'quantity' || field === 'unit') {
        refreshValuesCheck(item)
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
