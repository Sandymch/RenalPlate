/**
 * Explore Food search and filters (DH-REC-001 §4.4, §5; D-134). User-controlled only: nothing is
 * set from a goal, CKD stage or health details, and nothing is ranked by nutrient. Filters use the
 * item's documented serving. Pure: no Vue.
 */
import { EXPLORE_CATEGORIES } from '../services/explore/catalog.js'

export const TYPE_FILTERS = Object.freeze([
    { key: 'all', label: 'All foods' },
    { key: 'recipe', label: 'Recipes' },
    { key: 'packaged-snack', label: 'Convenience snacks' },
])

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim()

/** Name (English or original) and structured ingredient names; no synonyms, no hidden ingredients. */
export function matchesSearch(item, query) {
    const q = fold(query)
    if (!q) return true
    const fields = [item.title, item.originalName, ...(item.ingredients ?? []).map((i) => i.name)]
    return q.split(/\s+/).every((word) => fields.some((f) => fold(f).includes(word)))
}

/** '' means no limit. Returns { value: number | null, error }. */
export function parseLimit(text) {
    const t = String(text ?? '').trim()
    if (t === '') return { value: null, error: '' }
    const n = Number(t)
    if (!Number.isFinite(n)) return { value: null, error: 'Enter a number.' }
    if (n < 0) return { value: null, error: 'Enter 0 or more.' }
    return { value: n, error: '' }
}

/** Min and max for one nutrient, with a message when they cannot both hold. */
export function parseRange(minText, maxText) {
    const min = parseLimit(minText)
    const max = parseLimit(maxText)
    const crossed = !min.error && !max.error && min.value !== null && max.value !== null && min.value > max.value
    return {
        min: min.value, max: max.value,
        minError: min.error,
        maxError: max.error || (crossed ? 'Maximum must be the same as or more than minimum.' : ''),
        valid: !min.error && !max.error && !crossed,
    }
}

const inRange = (n, { min, max }) => (min === null || n >= min) && (max === null || n <= max)

/**
 * @param {Array} items  visible items (already through the publication gate)
 * @param {{ type, category, query, protein: { min, max }, energy: { min, max } }} f
 * Order is the catalog's order; filters never reorder.
 */
export function filterItems(items, f = {}) {
    const protein = f.protein ?? { min: null, max: null }
    const energy = f.energy ?? { min: null, max: null }
    return items.filter((item) =>
        (!f.type || f.type === 'all' || item.type === f.type)
        && (!f.category || f.category === 'all' || item.category === f.category)
        && matchesSearch(item, f.query)
        && inRange(item.proteinG, protein)
        && inRange(item.energyKcal, energy))
}

/** Meal categories that actually contain visible items (no empty choices). */
export const availableCategories = (items) => Object.entries(EXPLORE_CATEGORIES)
    .filter(([key]) => items.some((i) => i.category === key)).map(([key, label]) => ({ key, label }))

export const typeLabel = (type) => (type === 'recipe' ? 'Recipe' : 'Convenience snack')
