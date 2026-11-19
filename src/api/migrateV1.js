/**
 * v1 → v2 migration (D-046). Pure: takes v1 data, returns a v2 store. Never writes v1.
 *
 * v1 key: renalplate:nutrition-goals:v1  { profile, careTeam, history }
 * Rules: values copied, not recalculated; legacy records labelled; invalid entries skipped
 * from v2 but left untouched in v1; the active goal stays active (D-039).
 */

export const V1_KEY = 'renalplate:nutrition-goals:v1'
export const SCHEMA_VERSION = 2

const finite = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const v1Source = { 'care-team': 'care_team', reference: 'calculated' }

export function emptyStore() {
    return {
        schemaVersion: SCHEMA_VERSION,
        profile: {
            heightCm: null, weightKg: null, age: null, sex: null,
            ckdStage: null, dialysis: null, otherConditions: null, updatedAt: null,
        },
        dietaryNeeds: {
            allergies: { status: 'unknown', items: [] },
            avoidFoods: [],
            restrictions: [],
            updatedAt: null,
        },
        careTeamRecommendations: [],
        customGoal: null,
        goalPlans: [],
        activePlanId: null,
        migration: null,
        foodRecords: [], // Food Log (plan v2 C-1); stores created before it get [] on load
        photoThumbs: {}, // device thumbnails by photo id (D-082)
    }
}

function migrateProfile(p = {}) {
    return {
        heightCm: finite(p.height),
        weightKg: finite(p.weight),
        age: finite(p.age),
        sex: null, // new field (D-037); user is asked before a calculated plan is offered
        ckdStage: text(p.stage),
        dialysis: text(p.dialysis),
        otherConditions: text(p.conditions),
        updatedAt: null,
    }
}

function migrateHistoryEntry(entry) {
    const energy = finite(entry?.energy?.value)
    const protein = finite(entry?.protein?.value)
    if (!text(entry?.id) || !text(entry?.effectiveAt) || energy === null || protein === null) return null
    return {
        id: entry.id,
        sourceType: 'legacy',
        energy: { kind: 'value', value: energy },
        protein: { kind: 'value', value: protein },
        nutrientSources: {
            energy: v1Source[entry.energy.source] ?? null,
            protein: v1Source[entry.protein.source] ?? null,
        },
        sourceRef: null,
        calculation: entry.reference
            ? { version: 'legacy-v1', inputsSnapshot: migrateProfile(entry.profile), reference: entry.reference }
            : null,
        computedBy: 'client',
        legacySources: { energy: entry.energy.source ?? null, protein: entry.protein.source ?? null },
        note: text(entry.careTeamRecommendation?.note),
        effectiveAt: entry.effectiveAt,
        createdAt: entry.effectiveAt,
        updatedAt: entry.effectiveAt,
    }
}

/**
 * @param {unknown} v1 parsed v1 object (or anything; invalid input gives an empty store)
 * @param {{ now: string, createId: () => string }} deps
 */
export function migrateV1ToV2(v1, { now, createId }) {
    const store = emptyStore()
    const source = v1 && typeof v1 === 'object' ? v1 : {}
    store.profile = migrateProfile(source.profile)

    const care = source.careTeam
    if (care && (finite(care.energy) !== null || finite(care.protein) !== null || text(care.note))) {
        store.careTeamRecommendations.push({
            id: createId(),
            recommendedOn: null, // undated: must get a date before activation (D-034)
            energyKcal: finite(care.energy),
            proteinG: finite(care.protein),
            note: text(care.note),
            legacy: true,
            createdAt: now,
            updatedAt: now,
        })
    }

    const history = Array.isArray(source.history) ? source.history : []
    const plans = history.map(migrateHistoryEntry)
    store.goalPlans = plans.filter(Boolean)
    store.activePlanId = plans[0] ? plans[0].id : null // v1 current = history[0]

    store.migration = { fromVersion: 1, migratedAt: now, skippedHistoryEntries: plans.length - store.goalPlans.length }
    return store
}
