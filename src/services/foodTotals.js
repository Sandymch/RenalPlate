/**
 * Food totals (plan v2 C-2, D-060, D-068, A-8, A-10).
 *
 * Each nutrient keeps its own completeness: a missing protein value never makes the energy
 * total partial. Missing values are skipped, never counted as 0; an explicit 0 counts.
 * Editing replaces a record's contribution (day total − old record + new record), it never
 * adds a second meal. No Vue imports, so the backend can reuse this module.
 */

import { shownKcal, shownGrams } from '../utils/format.js'

const NUTRIENTS = ['energyKcal', 'proteinG']

const round1 = (n) => Math.round(n * 10) / 10

/** { sum, knownItems, missingItems, complete } for one nutrient over a list of items. */
export function sumNutrient(items, key) {
    let sum = 0
    let knownItems = 0
    let missingItems = 0
    for (const item of items) {
        const v = item?.[key]
        if (typeof v === 'number' && Number.isFinite(v)) {
            sum += v
            knownItems += 1
        } else {
            missingItems += 1
        }
    }
    return { sum: round1(sum), knownItems, missingItems, complete: missingItems === 0 }
}

/** Totals for a list of items: { energyKcal: {...}, proteinG: {...}, itemCount }. */
export function itemTotals(items = []) {
    const out = { itemCount: items.length }
    for (const key of NUTRIENTS) out[key] = sumNutrient(items, key)
    return out
}

export const recordTotals = (record) => itemTotals(record?.items ?? [])

/** All items logged on a calendar date. */
export function dayItems(records, date) {
    return records.filter((r) => r.date === date).flatMap((r) => r.items)
}

export function dayTotals(records, date) {
    const totals = itemTotals(dayItems(records, date))
    return { ...totals, recordCount: records.filter((r) => r.date === date).length }
}

/**
 * Projection shown in Nutrition Review.
 * @param {object[]} records  saved records
 * @param {object} draft      { date, items }
 * @param {string|null} editingId  id of the record being edited, or null for a new record
 * @returns {{ date, before, record, original, after }[]}  one entry per affected date;
 *   a date change while editing (D-066) affects the old date as well
 */
export function projectTotals(records, draft, editingId = null) {
    const original = editingId ? records.find((r) => r.id === editingId) ?? null : null
    const others = records.filter((r) => r.id !== editingId)
    const projected = [...others, { id: '__draft__', date: draft.date, items: draft.items }]

    const dates = [draft.date]
    if (original && original.date !== draft.date) dates.push(original.date)

    return dates.map((date) => ({
        date,
        before: dayTotals(records, date),
        record: date === draft.date ? itemTotals(draft.items) : null,
        original: original && original.date === date ? recordTotals(original) : null,
        after: dayTotals(projected, date),
    }))
}

/**
 * Neutral comparison with the current goal (D-056). No colours or advice here: the UI shows
 * "X of Y" and, if above, plain "Above your goal".
 * @param {number} sum
 * @param {{ kind: 'value', value: number } | { kind: 'range', min: number, max: number } | null} goal
 * @param {'energyKcal'|'proteinG'} key
 * @returns {null | { target: object, above: boolean }}
 */
export function compareWithGoal(sum, goal, key) {
    const shown = key === 'energyKcal' ? shownKcal : shownGrams
    if (!goal) return null
    if (goal.kind === 'value' && Number.isFinite(goal.value)) return { target: goal, above: shown(sum) > shown(goal.value) }
    if (goal.kind === 'range' && Number.isFinite(goal.max)) return { target: goal, above: shown(sum) > shown(goal.max) }
    return null
}

/**
 * Gentle Notice trigger (DH-FL-004, D-078 to D-080). Compares a projected nutrient total with
 * the goal and returns how far it is ABOVE it, or null.
 * - single value: above the value; range: above the top (never a midpoint); below never counts
 * - no tolerance: any difference above 0 after rounding to the shown precision (D-079)
 * - no known value, no goal, `none` or `pending`: null
 * - `partial` tells the UI to say "at least", since missing values may add more
 * No clinical meaning is inferred from the numbers (D-081).
 * @param {{ sum: number, knownItems: number, missingItems: number, complete: boolean }} total
 * @param {object|null} goal  GoalPlan nutrient
 * @param {'energyKcal'|'proteinG'} key
 */
export function goalDifference(total, goal, key) {
    if (!goal || !total || total.knownItems === 0) return null
    let against
    let reference
    if (goal.kind === 'value' && Number.isFinite(goal.value)) {
        against = 'value'
        reference = goal.value
    } else if (goal.kind === 'range' && Number.isFinite(goal.max)) {
        against = 'range_top'
        reference = goal.max
    } else {
        return null
    }
    const shown = key === 'energyKcal' ? shownKcal : shownGrams
    const amount = shown(shown(total.sum) - shown(reference))
    if (!(amount > 0)) return null
    return { amount, against, goal, partial: !total.complete, missingItems: total.missingItems }
}
