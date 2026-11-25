/**
 * Mock backend implementing API contract v0 (PHASE-1B_feasibility_v2.md §4, D-047).
 *
 * Behaves like the future backend: validates input, recomputes goal values on save
 * (the client sends the choice, not the numbers), returns { data, meta } or throws ApiError.
 * Storage is injected (localStorage in the browser, an in-memory object in tests).
 * No Vue imports.
 */

import { calcSpecV1, FORMULA_VERSION } from '../config/calcSpecV1.js'
import { ALLERGEN_CATEGORIES, ALLERGEN_CODES } from '../config/allergenCategories.js'
import { assessReference, sameSnapshot } from '../services/referenceAssessment.js'
import { answersFrom } from '../utils/healthDetails.js'
import {
    validateProfile,
    validateCareTeamRecommendation,
    validateCustomGoal,
    validateDietaryNeeds,
} from '../utils/goalValidation.js'
import { createId as defaultCreateId } from '../utils/id.js'
import { localToday } from '../utils/dates.js'
import { V1_KEY, SCHEMA_VERSION, emptyStore, migrateV1ToV2 } from './migrateV1.js'
import { validationFailed, notFound, conflict, unavailable } from './errors.js'
import { validateFoodRecord } from '../utils/foodValidation.js'
import { demoSuggestions } from '../config/demoFoods.js'

export const MOCK_STORE_KEY = 'renalplate:mock-api:v2'

const clone = (value) => JSON.parse(JSON.stringify(value))
const hasErrors = (errors) => Object.keys(errors).length > 0

/**
 * @param {object} options
 * @param {{ getItem(k): string|null, setItem(k, v): void }} options.storage
 * @param {() => Date} [options.now]
 * @param {() => string} [options.createId]
 * @param {number} [options.latencyMs]  simulated network delay
 * @param {string} [options.storeKey]  where the store lives (the demo uses its own key, DH-ACC-002)
 * @param {string|null} [options.legacyKey]  v1 data to migrate from when the store is missing; null for none
 * @param {() => object} [options.loadContext]  browser-only health answers (prototype store, D-105)
 */
export function createMockApi({
    storage, now = () => new Date(), createId = defaultCreateId, latencyMs = 0,
    storeKey = MOCK_STORE_KEY, legacyKey = V1_KEY, loadContext = () => ({}),
} = {}) {
    let failNextWith = null

    const nowIso = () => now().toISOString()
    const today = () => localToday(now()) // local calendar day, not the UTC day (D-073)
    const meta = () => ({ schemaVersion: SCHEMA_VERSION, rulesVersion: FORMULA_VERSION, computedBy: 'client' })
    const respond = (data) => ({ data: clone(data), meta: meta() })

    async function call(handler) {
        if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs))
        if (failNextWith) {
            const error = failNextWith
            failNextWith = null
            throw error
        }
        return handler()
    }

    function load() {
        let raw
        try {
            raw = storage.getItem(storeKey)
        } catch {
            throw unavailable()
        }
        if (raw) {
            try {
                const store = JSON.parse(raw)
                if (store?.schemaVersion === SCHEMA_VERSION) {
                    if (!Array.isArray(store.foodRecords)) store.foodRecords = [] // added with the Food Log
                    if (!store.photoThumbs || typeof store.photoThumbs !== 'object') store.photoThumbs = {} // D-082
                    return store
                }
            } catch {
                // fall through: corrupt v2 is rebuilt from v1 below; v1 itself is never modified
            }
        }
        let v1
        try {
            v1 = legacyKey ? JSON.parse(storage.getItem(legacyKey)) : null
        } catch {
            v1 = null
        }
        const store = v1 ? migrateV1ToV2(v1, { now: nowIso(), createId }) : emptyStore()
        save(store)
        return store
    }

    function save(store) {
        try {
            storage.setItem(storeKey, JSON.stringify(store))
        } catch {
            throw unavailable()
        }
    }

    // ---- device thumbnails (D-082): kept apart from the record, referenced by storageRef ----
    const thumbRef = (photoId) => `device-thumb:${photoId}`

    /** Stores the thumbnails sent with a record; returns the record's photo refs without them. */
    function storeThumbnails(store, photos) {
        return photos.map(({ thumbnail, ...photo }) => {
            if (thumbnail) {
                store.photoThumbs[photo.id] = thumbnail
                return { ...photo, status: 'stored', storageRef: thumbRef(photo.id) }
            }
            // a reference is kept only if this store really holds it
            const held = photo.storageRef === thumbRef(photo.id) && store.photoThumbs[photo.id]
            return held ? photo : { ...photo, status: 'preview_only', storageRef: null }
        })
    }

    function dropThumbnails(store, photos) {
        for (const p of photos) delete store.photoThumbs[p.id]
    }

    /** Saves; if the device is full, saves again without the new thumbnails (D-082). */
    function saveWithThumbnails(store, record, newThumbIds) {
        try {
            storage.setItem(storeKey, JSON.stringify(store))
            return false
        } catch {
            if (!newThumbIds.length) throw unavailable()
            for (const id of newThumbIds) delete store.photoThumbs[id]
            record.photos = record.photos.map((p) => (newThumbIds.includes(p.id)
                ? { ...p, status: 'preview_only', storageRef: null } : p))
            save(store)
            return true
        }
    }

    /** Response copy with a displayable `url` for stored thumbnails. */
    const withPhotoUrls = (store, record) => ({
        ...record,
        photos: (record.photos ?? []).map((p) => ({
            ...p,
            url: p.storageRef === thumbRef(p.id) ? store.photoThumbs[p.id] ?? null : null,
        })),
    })

    // the reference answers: profile (API contract) plus the browser-only health context (D-105)
    const referenceAnswers = (store) => answersFrom(store.profile ?? {}, loadContext() ?? {})

    function assessmentSummary(result) {
        return {
            status: result.status,
            energy: result.energy ? { min: result.energy.min, max: result.energy.max } : null,
            protein: result.protein ? { value: result.protein.value } : null,
        }
    }

    function buildPlan(store, { sourceType, sourceRef, formulaVersion, previewSnapshot }) {
        const stamp = nowIso()
        const base = {
            id: createId(), sourceType, sourceRef: null, calculation: null, computedBy: 'client',
            legacySources: null, note: null, effectiveAt: stamp, createdAt: stamp, updatedAt: stamp,
        }

        if (sourceType === 'calculated') {
            // spec v1 §5: recalculated here from the saved details; previewed numbers are never trusted
            const result = assessReference(referenceAnswers(store), { today: today() })
            if (formulaVersion !== FORMULA_VERSION) {
                throw conflict('The calculation method has changed since your preview.',
                    { reason: 'formula-version', current: assessmentSummary(result) })
            }
            if (!sameSnapshot(previewSnapshot, result.profileSnapshot)) {
                throw conflict('The information used for this calculation has changed since your preview.',
                    { reason: 'inputs-changed', current: assessmentSummary(result) })
            }
            if (result.status !== 'reference-available') {
                throw validationFailed({ sourceType: result.status }, 'The calculated reference is not available.')
            }
            return {
                ...base,
                energy: { kind: 'range', min: result.energy.min, max: result.energy.max },
                protein: { kind: 'value', value: result.protein.value },
                nutrientSources: { energy: 'calculated', protein: 'calculated' },
                calculation: {
                    version: result.formulaVersion,
                    method: 'calc-spec-v1',
                    inputsSnapshot: result.profileSnapshot,
                    weight: { ...result.weight },
                    energyKcalPerKg: [calcSpecV1.energyKcalPerKg.min, calcSpecV1.energyKcalPerKg.max],
                    proteinGPerKg: calcSpecV1.proteinGPerKg,
                    guidance: result.guidance.map((g) => ({ ...g })),
                },
            }
        }

        if (sourceType === 'care_team') {
            const record = store.careTeamRecommendations.find((r) => r.id === sourceRef?.careTeamRecommendationId)
            if (!record) throw notFound('That care team recommendation was not found.')
            if (!record.recommendedOn) {
                throw validationFailed({ recommendedOn: 'Add the recommendation date first.' }) // D-034
            }
            if (record.energyKcal === null && record.proteinG === null) {
                throw validationFailed({ values: 'This recommendation has no energy or protein value.' })
            }
            return {
                ...base,
                // D-041: a missing value stays missing; never filled from another source
                energy: record.energyKcal !== null ? { kind: 'value', value: record.energyKcal } : { kind: 'none' },
                protein: record.proteinG !== null ? { kind: 'value', value: record.proteinG } : { kind: 'none' },
                nutrientSources: {
                    energy: record.energyKcal !== null ? 'care_team' : null,
                    protein: record.proteinG !== null ? 'care_team' : null,
                },
                sourceRef: { careTeamRecommendationId: record.id, recommendedOn: record.recommendedOn },
                note: record.note,
            }
        }

        if (sourceType === 'custom') {
            const goal = store.customGoal
            if (!goal) throw validationFailed({ customGoal: 'Add your custom goal first.' })
            return {
                ...base,
                energy: { kind: 'value', value: goal.energyKcal },
                protein: { kind: 'value', value: goal.proteinG },
                nutrientSources: { energy: 'custom', protein: 'custom' },
                note: goal.note,
            }
        }

        throw validationFailed({ sourceType: 'Choose a goal method.' })
    }

    return {
        /** Test helper: the next call fails with this ApiError (for UI error states). */
        failNext(error) {
            failNextWith = error
        },

        getProfile: () => call(() => respond(load().profile)),

        putProfile: (body) => call(() => {
            const { value, errors } = validateProfile(body)
            if (hasErrors(errors)) throw validationFailed(errors)
            const store = load()
            store.profile = { ...value, updatedAt: nowIso() }
            save(store)
            return respond(store.profile)
        }),

        getDietaryNeeds: () => call(() => respond(load().dietaryNeeds)),

        putDietaryNeeds: (body) => call(() => {
            const { value, errors } = validateDietaryNeeds(body, { allowedCodes: ALLERGEN_CODES, today: today() })
            if (hasErrors(errors)) throw validationFailed(errors)
            const store = load()
            const stamp = nowIso()
            const previous = new Map(store.dietaryNeeds.restrictions.map((r) => [r.id, r]))
            const restrictions = value.restrictions.map((r) => {
                const existing = r.id ? previous.get(r.id) : null
                return existing
                    ? { ...existing, ...r, updatedAt: stamp }
                    : { ...r, id: createId(), createdAt: stamp, updatedAt: stamp }
            })
            store.dietaryNeeds = { ...value, restrictions, updatedAt: stamp }
            save(store)
            return respond(store.dietaryNeeds)
        }),

        getAllergenCategories: () => call(() => respond(ALLERGEN_CATEGORIES)),

        listCareTeamRecommendations: ({ limit } = {}) => call(() => {
            const sorted = [...load().careTeamRecommendations].sort((a, b) => {
                // dated records newest first; undated legacy records last
                if (a.recommendedOn === b.recommendedOn) return b.createdAt.localeCompare(a.createdAt)
                if (!a.recommendedOn) return 1
                if (!b.recommendedOn) return -1
                return b.recommendedOn.localeCompare(a.recommendedOn)
            })
            return respond({ items: limit ? sorted.slice(0, limit) : sorted, total: sorted.length })
        }),

        createCareTeamRecommendation: (body) => call(() => {
            const { value, errors } = validateCareTeamRecommendation(body, { today: today() })
            if (hasErrors(errors)) throw validationFailed(errors)
            const store = load()
            const stamp = nowIso()
            const record = { id: createId(), ...value, legacy: false, createdAt: stamp, updatedAt: stamp }
            store.careTeamRecommendations.push(record)
            save(store)
            return respond(record)
        }),

        updateCareTeamRecommendation: (id, body) => call(() => {
            const store = load()
            const index = store.careTeamRecommendations.findIndex((r) => r.id === id)
            if (index === -1) throw notFound('That care team recommendation was not found.')
            const { value, errors } = validateCareTeamRecommendation(body, { today: today() })
            if (hasErrors(errors)) throw validationFailed(errors)
            const record = { ...store.careTeamRecommendations[index], ...value, updatedAt: nowIso() }
            store.careTeamRecommendations[index] = record
            save(store)
            return respond(record)
        }),

        getCustomGoal: () => call(() => respond(load().customGoal)),

        putCustomGoal: (body) => call(() => {
            const { value, errors } = validateCustomGoal(body)
            if (hasErrors(errors)) throw validationFailed(errors)
            const store = load()
            store.customGoal = { ...value, updatedAt: nowIso() }
            save(store)
            return respond(store.customGoal)
        }),

        // ---- Food Log (plan v2 C-9). Records are keyed by local calendar date (D-073). ----

        listFoodRecords: ({ date } = {}) => call(() => {
            const store = load()
            const items = store.foodRecords
                .filter((r) => !date || r.date === date)
                .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
                .map((r) => withPhotoUrls(store, r))
            return respond({ items, total: items.length })
        }),

        getFoodRecord: (id) => call(() => {
            const store = load()
            const record = store.foodRecords.find((r) => r.id === id)
            if (!record) throw notFound('That food record was not found.')
            return respond(withPhotoUrls(store, record))
        }),

        createFoodRecord: (body) => call(() => {
            const { value, errors } = validateFoodRecord(body, { today: today() })
            if (hasErrors(errors)) throw validationFailed(errors)
            const store = load()
            const stamp = nowIso()
            const record = {
                id: createId(),
                ...value,
                items: value.items.map((item) => ({ ...item, id: createId() })),
                photos: storeThumbnails(store, value.photos),
                version: 1,
                createdAt: stamp,
                updatedAt: stamp,
            }
            store.foodRecords.push(record)
            const newThumbIds = value.photos.filter((p) => p.thumbnail).map((p) => p.id)
            const thumbnailsSkipped = saveWithThumbnails(store, record, newThumbIds)
            return { ...respond(withPhotoUrls(store, record)), thumbnailsSkipped }
        }),

        /** Replaces the record in place (A-8): same id, version + 1, never a second meal. */
        updateFoodRecord: (id, body, { expectedVersion } = {}) => call(() => {
            const store = load()
            const index = store.foodRecords.findIndex((r) => r.id === id)
            if (index === -1) throw notFound('That food record was not found.')
            const existing = store.foodRecords[index]
            if (expectedVersion != null && existing.version !== expectedVersion) {
                throw conflict('This record changed since you opened it. Reload it and try again.')
            }
            const { value, errors } = validateFoodRecord(body, { today: today() })
            if (hasErrors(errors)) throw validationFailed(errors)
            const keptIds = new Set(existing.items.map((item) => item.id))
            const photos = storeThumbnails(store, value.photos)
            // thumbnails of photos no longer on the record are removed
            dropThumbnails(store, existing.photos.filter((p) => !photos.some((n) => n.id === p.id)))
            const record = {
                ...existing,
                ...value,
                items: value.items.map((item) => ({ ...item, id: item.id && keptIds.has(item.id) ? item.id : createId() })),
                photos,
                version: existing.version + 1,
                updatedAt: nowIso(),
            }
            store.foodRecords[index] = record
            const newThumbIds = value.photos.filter((p) => p.thumbnail).map((p) => p.id)
            const thumbnailsSkipped = saveWithThumbnails(store, record, newThumbIds)
            return { ...respond(withPhotoUrls(store, record)), thumbnailsSkipped }
        }),

        deleteFoodRecord: (id) => call(() => {
            const store = load()
            const index = store.foodRecords.findIndex((r) => r.id === id)
            if (index === -1) throw notFound('That food record was not found.')
            const [removed] = store.foodRecords.splice(index, 1)
            dropThumbnails(store, removed.photos ?? [])
            save(store)
            return respond({ id: removed.id, date: removed.date })
        }),

        /** Demo only (D-055): fixed samples, never based on the photos. `null` = demo failure. */
        recognizeDemo: ({ scenario = 'normal' } = {}) => call(() => {
            const items = demoSuggestions(scenario)
            if (items === null) throw unavailable('Demo recognition failed. Try again or add foods yourself.')
            return respond({ items, demo: true })
        }),

        /** The current assessment from the saved details (spec v1 §5 preview). */
        previewReferencePlan: () => call(() => respond(assessReference(referenceAnswers(load()), { today: today() }))),

        listGoalPlans: () => call(() => {
            const store = load()
            return respond({ items: store.goalPlans, activePlanId: store.activePlanId })
        }),

        /** Sends the choice only; values are recomputed here, never taken from the client (D-047). */
        createGoalPlan: ({ sourceType, sourceRef = null, formulaVersion = null, previewSnapshot = null } = {}) => call(() => {
            const store = load()
            const plan = buildPlan(store, { sourceType, sourceRef, formulaVersion, previewSnapshot })
            store.goalPlans.unshift(plan)
            store.activePlanId = plan.id
            save(store)
            return respond(plan)
        }),
    }
}
