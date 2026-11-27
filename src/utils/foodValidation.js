/**
 * Food record validation (plan v2 C-4, D-061, D-066, D-067, D-068).
 *
 * Errors block only invalid input. Large numbers are not errors: they come back as
 * `checks` so the UI can ask "Is this right?" (catching an extra zero). These numbers are
 * typing-mistake guards, not health limits, and are never shown as advice.
 * Error keys: 'date', 'items', `items-${i}-${field}`, `photos`.
 * No Vue imports.
 */
import { FOOD_UNIT_CODES, unitKind } from '../config/foodUnits.js'
import { isCalendarDate, isFutureDate } from './dates.js'
import { formatGrams, formatKcal } from './format.js'

export const CLOUD_FOOD_ITEM_LIMIT = 10

export const FOOD_LIMITS = Object.freeze({
    nameMax: 80,
    // prompts, not limits (D-061)
    checkQuantity: { measure: 2000, count: 20 },
    checkEnergyKcal: 3000,
    checkProteinG: 200,
    // demo photo defaults (D-067)
    maxPhotos: 6,
    maxPhotoBytes: 10 * 1024 * 1024,
    photoTypes: ['image/jpeg', 'image/png', 'image/webp'],
    // device thumbnail for the mock phase (D-082): a small JPEG data URL, never the original
    maxThumbnailChars: 120000,
})

const THUMBNAIL_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/

/** A valid thumbnail data URL, or null (an invalid one is dropped, it never blocks saving). */
export function cleanThumbnail(raw) {
    if (typeof raw !== 'string' || raw.length > FOOD_LIMITS.maxThumbnailChars) return null
    return THUMBNAIL_PATTERN.test(raw) ? raw : null
}

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places

/** '' or null -> null (Not provided); a number string -> number; anything else -> error. */
function parseOptionalAmount(raw, label) {
    const text = String(raw ?? '').trim()
    if (text === '') return { value: null }
    const n = Number(text)
    if (!Number.isFinite(n)) return { error: `Enter ${label} as a number, or leave it empty.` }
    if (n < 0) return { error: `${label[0].toUpperCase()}${label.slice(1)} cannot be negative.` }
    const value = round(n, 1)
    return Number.isFinite(value) ? { value } : { error: `Enter a smaller ${label} value.` }
}

function parseQuantity(raw) {
    const text = String(raw ?? '').trim()
    if (text === '') return { error: 'Enter an amount.' }
    const n = Number(text)
    if (!Number.isFinite(n)) return { error: 'Enter the amount as a number.' }
    if (n <= 0) return { error: 'The amount must be more than 0.' }
    const value = round(n, 2)
    if (!Number.isFinite(value) || value <= 0) return { error: 'Enter an amount that rounds to more than 0.' }
    return { value }
}

/**
 * @param {object} raw  item as edited in the UI
 * @param {number} index
 * @returns {{ value: object, errors: object, checks: object }}
 */
export function validateFoodItem(raw = {}, index = 0) {
    const errors = {}
    const checks = {}
    const key = (field) => `items-${index}-${field}`

    const name = String(raw.name ?? '').trim()
    if (!name) errors[key('name')] = 'Enter a food name.'
    else if (name.length > FOOD_LIMITS.nameMax) errors[key('name')] = `Use ${FOOD_LIMITS.nameMax} characters or fewer.`

    const quantity = parseQuantity(raw.quantity)
    if (quantity.error) errors[key('quantity')] = quantity.error

    const unit = String(raw.unit ?? '')
    if (!FOOD_UNIT_CODES.includes(unit)) errors[key('unit')] = 'Choose a unit.'

    const energy = parseOptionalAmount(raw.energyKcal, 'energy')
    if (energy.error) errors[key('energyKcal')] = energy.error
    const protein = parseOptionalAmount(raw.proteinG, 'protein')
    if (protein.error) errors[key('proteinG')] = protein.error

    // typing-mistake prompts (D-061); `confirmedChecks` lists fields the user already confirmed
    const confirmed = new Set(Array.isArray(raw.confirmedChecks) ? raw.confirmedChecks : [])
    const unitLabel = unit || 'units'
    if (quantity.value != null && !errors[key('unit')] &&
        quantity.value > FOOD_LIMITS.checkQuantity[unitKind(unit)] && !confirmed.has('quantity')) {
        checks[key('quantity')] = `${quantity.value} ${unitLabel} is a large amount. Is this right?`
    }
    if (energy.value != null && energy.value > FOOD_LIMITS.checkEnergyKcal && !confirmed.has('energyKcal')) {
        checks[key('energyKcal')] = `${formatKcal(energy.value)} kcal for one item is high. Is this right?`
    }
    if (protein.value != null && protein.value > FOOD_LIMITS.checkProteinG && !confirmed.has('proteinG')) {
        checks[key('proteinG')] = `${formatGrams(protein.value)} g of protein for one item is high. Is this right?`
    }

    // items flagged by demo recognition or a portion change must be looked at first (v0.1 §3)
    if (raw.needsCheck) {
        errors[key('needsCheck')] = raw.needsCheck === 'values'
            ? 'The amount changed. Check the energy and protein values.'
            : raw.needsCheck === 'modified'
                ? 'You changed the ingredients. Check the energy and protein values.'
                : 'Check this portion.'
    }
    // a food from Explore needs the ingredient-changes answer (DH-REC-001 §12.4); never saved
    if (raw.explore && !raw.explore.changes) errors[key('exploreChanges')] = 'Choose an answer.'

    const value = {
        id: raw.id ?? null,
        name,
        quantity: quantity.value ?? null,
        unit,
        energyKcal: energy.value ?? null,
        proteinG: protein.value ?? null,
        valueSource: raw.valueSource === 'demo_estimate' ? 'demo_estimate' : 'manual',
        needsCheck: null,
        photoIds: Array.isArray(raw.photoIds) ? raw.photoIds.map(String) : [],
        confirmedChecks: [...confirmed].filter((f) => ['quantity', 'energyKcal', 'proteinG'].includes(f)),
    }
    return { value, errors, checks }
}

/**
 * Photo references (D-062, D-075, D-082): metadata plus an optional `thumbnail` the client
 * sends when saving. The original image is never accepted. Whether a reference is really
 * stored is decided by the API, not by the client.
 */
export function validatePhotoRefs(list = []) {
    if (!Array.isArray(list)) return { value: [], error: 'Photos are not in the right format.' }
    if (list.length > FOOD_LIMITS.maxPhotos) return { value: [], error: `Add up to ${FOOD_LIMITS.maxPhotos} photos.` }
    for (const p of list) {
        if (!FOOD_LIMITS.photoTypes.includes(p?.mimeType)) return { value: [], error: 'Use JPEG, PNG or WebP photos.' }
        if (!(Number(p?.sizeBytes) > 0) || p.sizeBytes > FOOD_LIMITS.maxPhotoBytes) {
            return { value: [], error: 'Each photo must be 10 MB or smaller.' }
        }
    }
    const value = list.map((p) => ({
        id: String(p.id),
        status: p.status === 'stored' ? 'stored' : 'preview_only',
        storageRef: p.status === 'stored' && p.storageRef ? String(p.storageRef) : null,
        mimeType: p.mimeType,
        sizeBytes: Number(p.sizeBytes),
        width: Number.isFinite(Number(p.width)) ? Number(p.width) : null,
        height: Number.isFinite(Number(p.height)) ? Number(p.height) : null,
        addedAt: p.addedAt ? String(p.addedAt) : null,
        thumbnail: cleanThumbnail(p.thumbnail),
    }))
    return { value }
}

/**
 * @param {object} input  { date, method, items, photos }
 * @param {{ today: string }} options  local calendar today (D-073)
 * @returns {{ value: object, errors: object, checks: object }}
 */
export function validateFoodRecord(input = {}, { today } = {}) {
    const errors = {}
    let checks = {}

    const date = String(input.date ?? '')
    if (!isCalendarDate(date)) errors.date = 'Choose a date.'
    else if (today && isFutureDate(date, today)) errors.date = 'The date cannot be in the future.'

    const method = input.method === 'photo' ? 'photo' : 'manual'

    const rawItems = Array.isArray(input.items) ? input.items : []
    const items = rawItems.map((raw, i) => {
        const r = validateFoodItem(raw, i)
        Object.assign(errors, r.errors)
        checks = { ...checks, ...r.checks }
        return r.value
    })
    if (items.length === 0) errors.items = 'Add at least one food item.'

    const photos = validatePhotoRefs(input.photos ?? [])
    if (photos.error) errors.photos = photos.error

    return { value: { date, method, items, photos: photos.value }, errors, checks }
}
