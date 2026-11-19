/**
 * Energy units for input (DQ-FL-005 O1, D-093, D-094).
 *
 * Energy is always stored and calculated in kcal. kJ exists only so users can type the
 * number printed on a nutrition label. The factor is the Australia New Zealand Food
 * Standards Code convention (Schedule 11: kcal = kJ / 4.18), so a label's kJ converts to
 * the Cal printed beside it. Plain arithmetic, not a clinical value.
 * No Vue and no browser-only APIs, so the backend can use the same helpers.
 */
export const KJ_PER_KCAL = 4.18
export const ENERGY_UNITS = Object.freeze(['kcal', 'kJ'])
export const isEnergyUnit = (u) => ENERGY_UNITS.includes(u)

/** Unrounded conversions; rounding happens once, when the value is validated for saving. */
export const kjToKcal = (kj) => kj / KJ_PER_KCAL
export const kcalToKj = (kcal) => kcal * KJ_PER_KCAL

/** A plain, non-negative number written as text ("12", "0.5"), or null for anything else. */
export function parseEnergyNumber(text) {
    const t = String(text ?? '').trim()
    if (t === '') return null
    const n = Number(t)
    return Number.isFinite(n) && n >= 0 ? n : null
}

/** Text for the input box: whole kJ, kcal with at most one decimal ("478.5", "120"). */
export function formatEnergyInput(kcal, unit) {
    if (unit === 'kJ') return String(Math.round(kcalToKj(kcal)))
    return String(Math.round(kcal * 10) / 10)
}
