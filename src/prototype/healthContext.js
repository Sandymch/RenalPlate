/**
 * Prototype health-context store (DH-NG-004, Q1 B, D-105).
 *
 * Holds the new Health Details answers that are not part of the approved data contract
 * (weight date, transplant, recent changes, diabetes, pregnancy, dialysis type, optional notes).
 * Kept in this browser only, under its own key, apart from the mock API store. It is never sent
 * through the HTTP API and never presented as saved by the backend. When the team confirms the
 * contract, these fields move into the real profile; until then this module is the boundary.
 *
 * `storage` is injectable (localStorage-like) so Node tests can run without a browser.
 */
export const HEALTH_CONTEXT_KEY = 'renalplate:prototype:health-context:v1'

const FIELDS = Object.freeze([
    'weightMeasuredOn', 'ckdStageUnknown', 'dialysisType', 'transplant',
    'weightLoss', 'previousWeightKg', 'previousWeightOn', 'previousWeightUnknown',
    'appetiteReduced', 'swellingOrFluid', 'frailtyTold', 'recentIllness',
    'diabetes', 'pregnantOrBreastfeeding', 'activityNote', 'weightIntentionNote',
])
export const HEALTH_CONTEXT_FIELDS = FIELDS

export function emptyHealthContext() {
    const value = Object.fromEntries(FIELDS.map((f) => [f, null]))
    value.ckdStageUnknown = false
    value.previousWeightUnknown = false
    return { ...value, updatedAt: null }
}

const defaultStorage = () => (typeof localStorage === 'undefined' ? null : localStorage)

/** The saved context, with any missing field defaulted; unreadable data falls back to empty. */
export function loadHealthContext(storage = defaultStorage()) {
    const base = emptyHealthContext()
    if (!storage) return base
    try {
        const raw = JSON.parse(storage.getItem(HEALTH_CONTEXT_KEY) ?? 'null')
        if (!raw || typeof raw !== 'object') return base
        for (const f of [...FIELDS, 'updatedAt']) if (f in raw) base[f] = raw[f]
        return base
    } catch {
        return base
    }
}

/**
 * Merge `patch` into the latest saved context (read again now, so a newer save is not lost)
 * and stamp `updatedAt`. Unknown keys are ignored. Returns the saved context.
 */
export function saveHealthContext(patch, { storage = defaultStorage(), now = () => new Date().toISOString() } = {}) {
    const latest = loadHealthContext(storage)
    const next = { ...latest }
    for (const [k, v] of Object.entries(patch ?? {})) if (FIELDS.includes(k)) next[k] = v
    next.updatedAt = now()
    if (storage) storage.setItem(HEALTH_CONTEXT_KEY, JSON.stringify(next))
    return next
}
