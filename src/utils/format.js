/**
 * Display formatting (D-035, D-036): rounding happens only here, never in calculations or storage.
 * Pure: no Vue.
 */
import { nutritionRules } from '../config/nutritionRules.js'
import { localToday } from './dates.js'

// D-133 (DH-SPEC-002 §6): thousands separators for display only ("1,500"). The app is in
// English (lang="en"), so the en-AU conventions apply. Stored values never change.
const LOCALE = 'en-AU'
const whole = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 })
const upToOneDecimal = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 })
// round first (D-036), then group: 1499.96 → "1,500", 44.49 → "44.5", 48 → "48"
const oneDecimal = (n) => upToOneDecimal.format(Number(n.toFixed(1)))

export const formatKcal = (n) => whole.format(Math.round(n))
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
        // G1, G2: the calculated reference sets no protein target (D-129)
        if (plan.sourceType === 'calculated' && nutrient === 'protein') return 'Calculated reference'
        return 'Not available'
    }
    const source = plan.nutrientSources?.[nutrient]
    return SOURCE_LABELS[source] ?? SOURCE_LABELS[plan.sourceType] ?? null
}

/** A calendar date ('YYYY-MM-DD'), e.g. "Nov 19, 2026". For timestamps use formatTimestampDate. */
export function formatDate(isoDate) {
    if (!isoDate) return null
    const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
}

export const formatDateTime = (iso) => (iso ? new Date(iso).toLocaleString() : null)

/**
 * The local calendar date of a timestamp such as createdAt or effectiveAt (D-073).
 * Never slice an ISO timestamp for this: that gives the UTC day.
 */
export const formatTimestampDate = (iso) => (iso ? formatDate(localToday(new Date(iso))) : null)

/** Long calendar date for headings, e.g. "Thursday, 19 November 2026". Never shifted by time zone. */
export function formatLongDate(date) {
    if (!date) return null
    const [y, m, d] = date.slice(0, 10).split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
        timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    })
}

/** Short calendar date for narrow screens, e.g. "Fri, Nov 20". */
export function formatShortDate(date) {
    if (!date) return null
    const [y, m, d] = date.slice(0, 10).split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
        timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
    })
}

/**
 * Calendar date range for labels, in the reader's locale: "Nov 16 – 22" (en-US) or
 * "16–22 Nov" (en-AU). The year is added when the range crosses a year or is not in `currentYear`;
 * pass `currentYear` as null to always show it ("16–22 Nov 2026").
 */
export function formatDateRange(from, to, currentYear) {
    if (!from || !to) return null
    const toUtc = (date) => {
        const [y, m, d] = date.slice(0, 10).split('-').map(Number)
        return new Date(Date.UTC(y, m - 1, d))
    }
    const a = toUtc(from)
    const b = toUtc(to)
    const withYear = currentYear == null || a.getUTCFullYear() !== b.getUTCFullYear() ||
        a.getUTCFullYear() !== Number(currentYear)
    const fmt = new Intl.DateTimeFormat(undefined, {
        timeZone: 'UTC', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}),
    })
    return fmt.formatRange(a, b)
}

/** "1 item" / "3 items" */
export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`
