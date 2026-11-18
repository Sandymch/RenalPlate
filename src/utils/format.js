/**
 * Display formatting (D-035, D-036): rounding happens only here, never in calculations or storage.
 * Pure: no Vue.
 */
import { nutritionRules } from '../config/nutritionRules.js'

const oneDecimal = (n) => String(Number(n.toFixed(1)))

export const formatKcal = (n) => String(Math.round(n))
export const formatGrams = (n) => oneDecimal(n)
export const formatKg = (n) => oneDecimal(n)
export const formatExchanges = (grams) => oneDecimal(grams / nutritionRules.protein.gramsPerExchange)

/** Energy as shown to people: "1557–1669" or "1800", or null when there is no value. */
export function energyText(energy) {
    if (!energy) return null
    if (energy.kind === 'range') return `${formatKcal(energy.min)}–${formatKcal(energy.max)}`
    if (energy.kind === 'value') return formatKcal(energy.value)
    return null
}

/** Protein as shown to people: "44.5" or "33.4–44.5", or null for none/pending. */
export function proteinText(protein) {
    if (!protein) return null
    if (protein.kind === 'range') return `${formatGrams(protein.min)}–${formatGrams(protein.max)}`
    if (protein.kind === 'value') return formatGrams(protein.value)
    return null
}

export const SOURCE_LABELS = Object.freeze({
    calculated: 'Calculated reference',
    care_team: 'Care team',
    custom: 'User-defined',
    legacy: 'Earlier goal',
})

/** Label for one nutrient of a saved plan, e.g. "Care team" or "Not provided by care team". */
export function nutrientStatusText(plan, nutrient) {
    const value = plan?.[nutrient]
    if (!value) return null
    if (value.kind === 'pending') return 'Pending confirmation'
    if (value.kind === 'none') {
        if (plan.sourceType === 'care_team') return 'Not provided by care team'
        return 'Not available'
    }
    const source = plan.nutrientSources?.[nutrient]
    return SOURCE_LABELS[source] ?? SOURCE_LABELS[plan.sourceType] ?? null
}

export function formatDate(isoDate) {
    if (!isoDate) return null
    const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
}

export const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString() : null)
