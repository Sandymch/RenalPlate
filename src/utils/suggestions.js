/**
 * AI suggestions in the food draft (DH-SPEC-001 §10, DH-SPEC-002 §3, §4; D-133).
 *
 * A suggestion becomes an ordinary draft item with an extra `ai` block that is never saved
 * (toRecordItem ignores it): the saved record has no field for AI provenance yet, so the app
 * does not claim to keep it. Amount, unit, energy and protein start empty: the model gives no
 * nutrients, and the estimated weight range is shown, never turned into an amount.
 * Pure: no Vue.
 */
import { blankItem } from './foodDraft.js'

/** A draft item from one recognised food on a given photo (1-based photoNumber for people). */
export function draftFromSuggestion(suggestion, photo, photoNumber) {
    return {
        ...blankItem(),
        name: suggestion.name,
        photoIds: photo ? [photo.id] : [],
        ai: {
            name: suggestion.name,
            foodCandidates: [...suggestion.foodCandidates],
            portionDescription: suggestion.portionDescription,
            estimatedGrams: suggestion.estimatedGrams ? { ...suggestion.estimatedGrams } : null,
            portionUncertainty: suggestion.portionUncertainty,
            uncertainIngredients: [...suggestion.uncertainIngredients],
            photoId: photo?.id ?? null,
            photoNumber,
        },
        nameConfirmed: false,
    }
}

/** Confirmed when the user said so, or replaced the suggested name with their own. */
export const nameConfirmed = (item) => !item.ai || item.nameConfirmed === true ||
    String(item.name ?? '').trim() !== item.ai.name

/**
 * What still needs the user (DH-SPEC-002 §4.2), grey and never a risk:
 * 'name' (AI name not confirmed), 'portion' (no amount yet), or null.
 * Missing grams, energy or protein are not part of this.
 */
export function reviewState(item) {
    if (!item.ai) return null
    if (!nameConfirmed(item)) return 'name'
    if (String(item.quantity ?? '').trim() === '') return 'portion'
    return null
}

// conservative name match: case, spaces, punctuation and a plural "s" do not matter
const normalise = (name) => String(name ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ')

/**
 * Groups of AI items from different photos whose names match after normalising (DH-SPEC-002 §3.2).
 * Each group lists item keys in list order. Items stay separate; this only feeds the hint.
 */
export function findRepeatGroups(items) {
    const byName = new Map()
    for (const item of items) {
        if (!item.ai) continue
        const key = normalise(item.name)
        if (!key) continue
        if (!byName.has(key)) byName.set(key, [])
        byName.get(key).push(item)
    }
    return [...byName.values()]
        .filter((group) => group.length > 1 && new Set(group.map((i) => i.ai.photoId)).size > 1)
        .map((group) => ({ keys: group.map((i) => i.key), signature: group.map((i) => `${i.key}:${String(i.name).trim()}`).join('|') }))
}
