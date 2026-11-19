/**
 * Mock backend implementing API contract v0 (PHASE-1B_feasibility_v2.md §4, D-047).
 *
 * Behaves like the future backend: validates input, recomputes goal values on save
 * (the client sends the choice, not the numbers), returns { data, meta } or throws ApiError.
 * Storage is injected (localStorage in the browser, an in-memory object in tests).
 * No Vue imports.
 */

import { nutritionRules, RULES_VERSION } from '../config/nutritionRules.js'
import { ALLERGEN_CATEGORIES, ALLERGEN_CODES } from '../config/allergenCategories.js'
import { calculateReferencePlan } from '../services/nutritionCalculator.js'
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
 */
export function createMockApi({ storage, now = () => new Date(), createId = defaultCreateId, latencyMs = 0 } = {}) {
    let failNextWith = null

    const nowIso = () => now().toISOString()
    const today = () => localToday(now()) // local calendar day, not the UTC day (D-073)
    const meta = () => ({ schemaVersion: SCHEMA_VERSION, rulesVersion: RULES_VERSION, computedBy: 'client' })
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
            raw = storage.getItem(MOCK_STORE_KEY)
        } catch {
            throw unavailable()
        }
        if (raw) {
            try {
                const store = JSON.parse(raw)
                if (store?.schemaVersion === SCHEMA_VERSION) {
                    if (!Array.isArray(store.foodRecords)) store.foodRecords = [] // added with the Food Log
                    return store
                }
            } catch {
                // fall through: corrupt v2 is rebuilt from v1 below; v1 itself is never modified
            }
        }
        let v1
        try {
            v1 = JSON.parse(storage.getItem(V1_KEY))
        } catch {
            v1 = null
        }
        const store = v1 ? migrateV1ToV2(v1, { now: nowIso(), createId }) : emptyStore()
        save(store)
        return store
    }

    function save(store) {
        try {
            storage.setItem(MOCK_STORE_KEY, JSON.stringify(store))
        } catch {
            throw unavailable()
        }
    }

    function profileInputs(profile) {
        const { heightCm, age, sex, ckdStage, dialysis } = profile
        return { heightCm, age, sex, ckdStage, dialysis }
    }

    function buildPlan(store, { sourceType, sourceRef, rulesVersion }) {
        const stamp = nowIso()
        const base = {
            id: createId(), sourceType, sourceRef: null, calculation: null, computedBy: 'client',
            legacySources: null, note: null, effectiveAt: stamp, createdAt: stamp, updatedAt: stamp,
        }

        if (sourceType === 'calculated') {
            if (rulesVersion !== RULES_VERSION) {
                throw conflict('The calculation rules have changed. Review the reference again before saving.')
            }
            const result = calculateReferencePlan(profileInputs(store.profile), nutritionRules)
            if (result.status === 'missing' || result.status === 'unsupported') {
                throw validationFailed({ sourceType: result.reasons.join(', ') }, 'The calculated reference is not available.')
            }
            if (!result.energy && result.protein?.kind !== 'value') {
                throw validationFailed({ sourceType: result.reasons.join(', ') }, 'The calculated reference has no usable values yet.')
            }
            return {
                ...base,
                energy: result.energy ? { kind: 'range', min: result.energy.min, max: result.energy.max } : { kind: 'none' },
                protein: result.protein ?? { kind: 'none' },
                nutrientSources: {
                    energy: result.energy ? 'calculated' : null,
                    protein: result.protein?.kind === 'value' || result.protein?.kind === 'range' ? 'calculated' : null,
                },
                calculation: {
                    version: result.version,
                    inputsSnapshot: result.inputsSnapshot,
                    ibwKg: result.ibwKg,
                    energyCoefficients: result.energy?.coefficients ?? null,
                    proteinFactor: result.protein?.factor ?? null,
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
            const items = load().foodRecords
                .filter((r) => !date || r.date === date)
                .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            return respond({ items, total: items.length })
        }),

        getFoodRecord: (id) => call(() => {
            const record = load().foodRecords.find((r) => r.id === id)
            if (!record) throw notFound('That food record was not found.')
            return respond(record)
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
                version: 1,
                createdAt: stamp,
                updatedAt: stamp,
            }
            store.foodRecords.push(record)
            save(store)
            return respond(record)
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
            const record = {
                ...existing,
                ...value,
                items: value.items.map((item) => ({ ...item, id: item.id && keptIds.has(item.id) ? item.id : createId() })),
                version: existing.version + 1,
                updatedAt: nowIso(),
            }
            store.foodRecords[index] = record
            save(store)
            return respond(record)
        }),

        deleteFoodRecord: (id) => call(() => {
            const store = load()
            const index = store.foodRecords.findIndex((r) => r.id === id)
            if (index === -1) throw notFound('That food record was not found.')
            const [removed] = store.foodRecords.splice(index, 1)
            save(store)
            return respond({ id: removed.id, date: removed.date })
        }),

        /** Demo only (D-055): fixed samples, never based on the photos. `null` = demo failure. */
        recognizeDemo: ({ scenario = 'normal' } = {}) => call(() => {
            const items = demoSuggestions(scenario)
            if (items === null) throw unavailable('Demo recognition failed. Try again or add foods yourself.')
            return respond({ items, demo: true })
        }),

        previewReferencePlan: (inputs) => call(() => respond(calculateReferencePlan(inputs, nutritionRules))),

        listGoalPlans: () => call(() => {
            const store = load()
            return respond({ items: store.goalPlans, activePlanId: store.activePlanId })
        }),

        /** Sends the choice only; values are recomputed here, never taken from the client (D-047). */
        createGoalPlan: ({ sourceType, sourceRef = null, rulesVersion = null } = {}) => call(() => {
            const store = load()
            const plan = buildPlan(store, { sourceType, sourceRef, rulesVersion })
            store.goalPlans.unshift(plan)
            store.activePlanId = plan.id
            save(store)
            return respond(plan)
        }),
    }
}
