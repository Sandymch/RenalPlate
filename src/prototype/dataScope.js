/**
 * Which browser storage keys RenalPlate owns, and which mode is using them (DH-ACC-002 Phase A).
 *
 * Two datasets never share a key:
 * - personal: the keys the app has always used, so existing data needs no migration (ACC-D7)
 * - demo: separate keys holding fictional sample data only (ACC-D5, D-113)
 *
 * Deletion removes listed keys one by one; it never clears the whole browser storage (ACC-D8).
 * The git history of the project has only ever used the three data keys below (checked 2026-11-20).
 * Pure module: `storage` is injected (localStorage-like), so Node tests run without a browser.
 */

export const MODE_KEY = 'renalplate:mode:v1'
export const PERSONAL_STORE_KEY = 'renalplate:mock-api:v2' // same value as MOCK_STORE_KEY
export const LEGACY_STORE_KEY = 'renalplate:nutrition-goals:v1' // same value as V1_KEY
export const HEALTH_CONTEXT_KEY = 'renalplate:prototype:health-context:v1'
export const LOCAL_PROFILE_KEY = 'renalplate:local-profile:v1'
export const ONBOARDING_KEY = 'renalplate:onboarding:v1'
export const ACCOUNT_SESSION_KEY = 'renalplate:account-session:v1' // email only, http mode (D-123)
export const DEMO_STORE_KEY = 'renalplate:demo:mock-api:v2'
export const DEMO_HEALTH_CONTEXT_KEY = 'renalplate:demo:health-context:v1'
// Explore Food saved items, kept in this browser in every mode until the teammate's contract exists (D-135)
export const SAVED_FOODS_KEY = 'renalplate:explore-saved:v1'
export const DEMO_SAVED_FOODS_KEY = 'renalplate:demo:explore-saved:v1'

export const MODES = Object.freeze(['personal', 'demo'])

/** Everything that belongs to the local profile, current and legacy (ACC-D8). */
export const PERSONAL_DATA_KEYS = Object.freeze([
    PERSONAL_STORE_KEY, LEGACY_STORE_KEY, HEALTH_CONTEXT_KEY, LOCAL_PROFILE_KEY, ONBOARDING_KEY, ACCOUNT_SESSION_KEY, SAVED_FOODS_KEY,
])
/** Everything the demo writes. */
export const DEMO_DATA_KEYS = Object.freeze([DEMO_STORE_KEY, DEMO_HEALTH_CONTEXT_KEY, DEMO_SAVED_FOODS_KEY])

/** Data keys each mode reads and writes. The demo has no legacy store to migrate from. */
export function scopeKeys(mode) {
    return mode === 'demo'
        ? { store: DEMO_STORE_KEY, legacy: null, healthContext: DEMO_HEALTH_CONTEXT_KEY, savedFoods: DEMO_SAVED_FOODS_KEY }
        : { store: PERSONAL_STORE_KEY, legacy: LEGACY_STORE_KEY, healthContext: HEALTH_CONTEXT_KEY, savedFoods: SAVED_FOODS_KEY }
}

/** The active mode; anything unreadable or unknown means personal. */
export function readMode(storage) {
    try {
        return storage?.getItem(MODE_KEY) === 'demo' ? 'demo' : 'personal'
    } catch {
        return 'personal'
    }
}

export function writeMode(storage, mode) {
    if (!MODES.includes(mode)) throw new Error(`Unknown mode: ${mode}`)
    storage.setItem(MODE_KEY, mode)
}

/**
 * Removes exactly these keys. Returns what was removed (keys that held something) and what
 * could not be removed, so the UI can report a failure instead of claiming success.
 */
export function removeKeys(storage, keys) {
    if (typeof storage?.removeItem !== 'function') throw new Error('This storage cannot delete items.')
    const removed = []
    const failed = []
    for (const key of keys) {
        try {
            const held = storage.getItem(key) !== null
            storage.removeItem(key)
            if (storage.getItem(key) !== null) failed.push(key)
            else if (held) removed.push(key)
        } catch {
            failed.push(key)
        }
    }
    return { removed, failed }
}

/** Delete my local data: the profile's current and legacy keys. Demo data and the mode are untouched. */
export const deletePersonalData = (storage) => removeKeys(storage, PERSONAL_DATA_KEYS)

/** Demo data only; personal keys are untouched. */
export const clearDemoData = (storage) => removeKeys(storage, DEMO_DATA_KEYS)

function readJson(storage, key) {
    try {
        return JSON.parse(storage.getItem(key) ?? 'null')
    } catch {
        return null
    }
}

const hasValue = (v) => v !== null && v !== undefined && v !== '' && v !== false

/**
 * What personal information this browser already holds, before any profile exists (ACC-D7).
 * Opening a page creates an empty store, so presence of a key alone is not "data".
 * Returns the kinds found, e.g. ['health details', 'food records'].
 */
export function findPersonalData(storage) {
    const found = new Set()
    const store = readJson(storage, PERSONAL_STORE_KEY)
    if (store && typeof store === 'object') {
        const { updatedAt: _p, ...profile } = store.profile ?? {}
        if (Object.values(profile).some(hasValue)) found.add('health details')
        if (store.dietaryNeeds?.updatedAt) found.add('dietary needs')
        if (store.careTeamRecommendations?.length || store.customGoal || store.goalPlans?.length) found.add('nutrition goals')
        if (store.foodRecords?.length) found.add('food records')
    }
    const context = readJson(storage, HEALTH_CONTEXT_KEY)
    if (context && typeof context === 'object') {
        const { updatedAt: _c, ...answers } = context
        if (Object.values(answers).some(hasValue)) found.add('health details')
    }
    const saved = readJson(storage, SAVED_FOODS_KEY)
    if (Array.isArray(saved?.items) && saved.items.length) found.add('saved foods')
    const legacy = readJson(storage, LEGACY_STORE_KEY)
    if (legacy && typeof legacy === 'object' && (legacy.profile || legacy.careTeam || legacy.history?.length)) {
        found.add('older RenalPlate data')
    }
    return [...found]
}
