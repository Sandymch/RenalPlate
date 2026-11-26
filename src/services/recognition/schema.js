/**
 * Checks a recognition response against the teammate's schema (model-service/recognition_schemas.py,
 * strict, extra fields forbidden). Anything else is "invalid-output": a broken result is never
 * shown as suggestions. Pure: no Vue.
 */
import { RecognitionError } from './errors.js'

const isText = (v, max) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= max
const isPositive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0
const ITEM_KEYS = ['name', 'foodCandidates', 'portionDescription', 'estimatedGrams', 'portionUncertainty', 'uncertainIngredients', 'photoIndex']

function validItem(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false
    if (Object.keys(item).some((k) => !ITEM_KEYS.includes(k))) return false
    if (!isText(item.name, 100) || !isText(item.portionDescription, 1000) || !isText(item.portionUncertainty, 1000)) return false
    if (!Array.isArray(item.foodCandidates) || item.foodCandidates.length > 2 || !item.foodCandidates.every((c) => isText(c, 200))) return false
    if (!Array.isArray(item.uncertainIngredients) || item.uncertainIngredients.length > 20 ||
        !item.uncertainIngredients.every((c) => isText(c, 200))) return false
    if (!Number.isInteger(item.photoIndex) || item.photoIndex < 0) return false
    const g = item.estimatedGrams
    if (g !== null) {
        if (!g || typeof g !== 'object' || Object.keys(g).some((k) => k !== 'min' && k !== 'max')) return false
        if (!isPositive(g.min) || !isPositive(g.max) || g.min > g.max) return false
    }
    return true
}

/** @returns {Array} the items, trimmed; throws RecognitionError('invalid-output') otherwise */
export function parseRecognition(data) {
    if (!data || typeof data !== 'object' || Object.keys(data).some((k) => k !== 'items')) throw new RecognitionError('invalid-output')
    const items = data.items
    if (!Array.isArray(items) || items.length < 1 || items.length > 30 || !items.every(validItem)) throw new RecognitionError('invalid-output')
    return items.map((item) => ({
        name: item.name.trim(),
        foodCandidates: item.foodCandidates.map((c) => c.trim()),
        portionDescription: item.portionDescription.trim(),
        estimatedGrams: item.estimatedGrams ? { min: item.estimatedGrams.min, max: item.estimatedGrams.max } : null,
        portionUncertainty: item.portionUncertainty.trim(),
        uncertainIngredients: item.uncertainIngredients.map((c) => c.trim()),
        photoIndex: item.photoIndex,
    }))
}
