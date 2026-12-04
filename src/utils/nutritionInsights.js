/**
 * Nutrition Insights for Explore Food (UX-REC-TAGS-001 Layer A; D-140). Turns the values a food
 * record already has into short factual tags. Selection is by data availability in a fixed order,
 * never by risk: no "high", "low", "safe" or condition labels, no inferred values. A missing value
 * is never shown as 0 and a declared 0 is shown as 0. Pure: no Vue.
 */
import { ALLERGENS } from '../services/explore/catalog.js'

const oneDecimal = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 1 })
const whole = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 0 })

// order = tag priority (§3.1: carbohydrate, sodium, saturated fat first); also the full-table order of extras
export const NUTRIENT_FIELDS = Object.freeze([
    { key: 'carbohydratesG', short: 'Carbs', long: 'Carbohydrates', unit: 'g' },
    { key: 'sodiumMg', short: 'Sodium', long: 'Sodium', unit: 'mg', core: true },
    { key: 'saturatedFatG', short: 'Sat. fat', long: 'Saturated fat', unit: 'g' },
    { key: 'totalSugarsG', short: 'Sugars', long: 'Total sugars', unit: 'g' },
    { key: 'addedSugarsG', short: 'Added sugars', long: 'Added sugars', unit: 'g' },
    { key: 'potassiumMg', short: 'Potassium', long: 'Potassium', unit: 'mg', core: true },
    { key: 'phosphorusMg', short: 'Phosphorus', long: 'Phosphorus', unit: 'mg', core: true },
    { key: 'transFatG', short: 'Trans fat', long: 'Trans fat', unit: 'g' },
])
// full nutrition table order (label-like); sodium, potassium and phosphorus always appear
const TABLE_ORDER = ['carbohydratesG', 'totalSugarsG', 'addedSugarsG', 'saturatedFatG', 'transFatG', 'sodiumMg', 'potassiumMg', 'phosphorusMg']

const known = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
export const formatAmount = (value, unit) => `${unit === 'mg' ? whole.format(value) : oneDecimal.format(value)} ${unit}`

/** @returns {{ tags: [{ key, text, label }], moreCount }} at most `limit` tags, in priority order */
export function nutritionTags(item, { limit = 3 } = {}) {
    const n = item?.nutrients ?? {}
    const available = NUTRIENT_FIELDS.filter((f) => known(n[f.key])).map((f) => ({
        key: f.key,
        text: `${f.short} · ${formatAmount(n[f.key], f.unit)}`,
        label: `${f.long} ${formatAmount(n[f.key], f.unit)} per serving`,
    }))
    return { tags: available.slice(0, limit), moreCount: Math.max(0, available.length - limit) }
}

/** Rows for the full table: extras only when known; sodium, potassium, phosphorus always (Not available when unknown). */
export function nutrientRows(item) {
    const n = item?.nutrients ?? {}
    return TABLE_ORDER.map((key) => NUTRIENT_FIELDS.find((f) => f.key === key))
        .filter((f) => f.core || known(n[f.key]))
        .map((f) => ({ key: f.key, label: f.long, value: known(n[f.key]) ? formatAmount(n[f.key], f.unit) : null }))
}

/**
 * Declared allergens: { state: 'listed', labels } | { state: 'none' } (declared none) | { state: 'unknown' }.
 * Facts from the record only; never matched with the user's own allergies (REC-D5).
 */
export function allergenDeclaration(item) {
    const list = item?.allergens
    if (!Array.isArray(list)) return { state: 'unknown' }
    const labels = list.filter((a) => a in ALLERGENS).map((a) => ALLERGENS[a])
    return labels.length ? { state: 'listed', labels } : { state: 'none' }
}

export const allergenText = (decl) => (decl.state === 'listed' ? `Contains ${decl.labels.join(', ').toLowerCase()}`
    : decl.state === 'none' ? 'No allergens declared' : 'Allergens not listed')
