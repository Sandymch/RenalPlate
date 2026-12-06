/**
 * Browser-local profile and Getting Started progress (DH-ACC-002, ACC-D1, ACC-D2, D-111).
 *
 * A local profile is a display name on this device. It is not an account: no email, no password,
 * no identity check, and anyone using this browser profile can open it.
 * Onboarding progress records only what the person saw or chose ("started", "later"),
 * never whether optional health questions were answered.
 * Pure module: `storage` is injected (localStorage-like).
 */
import { LOCAL_PROFILE_KEY, ONBOARDING_KEY } from './dataScope.js'

export const DISPLAY_NAME_MAX = 40
export const GUIDE_STEPS = Object.freeze(['health', 'dietary', 'goals'])
const STEP_CHOICES = ['started', 'later']

const nowIso = () => new Date().toISOString()

function readJson(storage, key) {
    try {
        const value = JSON.parse(storage?.getItem(key) ?? 'null')
        return value && typeof value === 'object' ? value : null
    } catch {
        return null
    }
}

export function validateDisplayName(input) {
    const value = String(input ?? '').trim().replace(/\s+/g, ' ')
    if (!value) return { value: null, error: 'Enter a name.' }
    if (value.length > DISPLAY_NAME_MAX) return { value: null, error: `Use ${DISPLAY_NAME_MAX} characters or fewer.` }
    return { value, error: null }
}

/** The saved profile, or null when there is none (or it is unreadable). */
export function loadLocalProfile(storage) {
    const raw = readJson(storage, LOCAL_PROFILE_KEY)
    const name = validateDisplayName(raw?.displayName)
    if (!raw || name.error) return null
    return {
        displayName: name.value,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : null,
        acknowledgedAt: typeof raw.acknowledgedAt === 'string' ? raw.acknowledgedAt : null,
        exitedAt: typeof raw.exitedAt === 'string' ? raw.exitedAt : null,
    }
}

function writeProfile(storage, profile) {
    storage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile))
    return profile
}

/** Creates the profile. Existing RenalPlate data in this browser is left as it is (ACC-D7). */
export function createLocalProfile(storage, displayName, { now = nowIso } = {}) {
    if (loadLocalProfile(storage)) throw new Error('A local profile already exists in this browser.')
    const name = validateDisplayName(displayName)
    if (name.error) return { profile: null, error: name.error }
    return { profile: writeProfile(storage, { displayName: name.value, createdAt: now(), acknowledgedAt: null, exitedAt: null }), error: null }
}

export function renameLocalProfile(storage, displayName) {
    const profile = loadLocalProfile(storage)
    if (!profile) throw new Error('There is no local profile to rename.')
    const name = validateDisplayName(displayName)
    if (name.error) return { profile, error: name.error }
    return { profile: writeProfile(storage, { ...profile, displayName: name.value }), error: null }
}

/** "Before you begin" was confirmed. */
export function acknowledgeLocalProfile(storage, { now = nowIso } = {}) {
    const profile = loadLocalProfile(storage)
    if (!profile) throw new Error('There is no local profile to confirm.')
    return writeProfile(storage, { ...profile, acknowledgedAt: profile.acknowledgedAt ?? now() })
}

/** Ready to use the app: a profile that has confirmed the prototype information. */
export const profileReady = (profile) => Boolean(profile?.acknowledgedAt)

/**
 * Exit profile: the app returns to Welcome. Nothing is deleted or locked; anyone using this
 * browser can continue the profile (ACC-D3, DH-ACC-002 §4).
 */
export function exitLocalProfile(storage, { now = nowIso } = {}) {
    const profile = loadLocalProfile(storage)
    if (!profile) return null
    return writeProfile(storage, { ...profile, exitedAt: now() })
}

/** Continue with your local profile. */
export function continueLocalProfile(storage) {
    const profile = loadLocalProfile(storage)
    if (!profile) throw new Error('There is no local profile to continue.')
    return profile.exitedAt ? writeProfile(storage, { ...profile, exitedAt: null }) : profile
}

/** 'none' | 'unconfirmed' (Before you begin not confirmed yet) | 'exited' | 'active' */
export function profileState(profile) {
    if (!profile) return 'none'
    if (!profile.acknowledgedAt) return 'unconfirmed'
    return profile.exitedAt ? 'exited' : 'active'
}

export function emptyOnboarding() {
    return { guideShownAt: null, guideFinishedAt: null, steps: { health: null, dietary: null, goals: null }, setupCardDismissedAt: null }
}

export function loadOnboarding(storage) {
    const base = emptyOnboarding()
    const raw = readJson(storage, ONBOARDING_KEY)
    if (!raw) return base
    for (const k of ['guideShownAt', 'guideFinishedAt', 'setupCardDismissedAt']) if (typeof raw[k] === 'string') base[k] = raw[k]
    if (typeof raw.accountAcknowledgedAt === 'string') base.accountAcknowledgedAt = raw.accountAcknowledgedAt
    for (const step of GUIDE_STEPS) if (STEP_CHOICES.includes(raw.steps?.[step])) base.steps[step] = raw.steps[step]
    return base
}

/** Merges into the latest saved progress; unknown keys and values are ignored. */
export function updateOnboarding(storage, patch = {}) {
    const next = loadOnboarding(storage)
    for (const k of ['guideShownAt', 'guideFinishedAt', 'setupCardDismissedAt']) {
        if (k in patch && (patch[k] === null || typeof patch[k] === 'string')) next[k] = patch[k]
    }
    for (const step of GUIDE_STEPS) {
        const choice = patch.steps?.[step]
        if (choice === null || STEP_CHOICES.includes(choice)) next.steps[step] = choice
    }
    if (typeof patch.accountAcknowledgedAt === 'string') next.accountAcknowledgedAt = patch.accountAcknowledgedAt
    storage.setItem(ONBOARDING_KEY, JSON.stringify(next))
    return next
}

// The existing browser-wide acknowledgment also applies to Firebase accounts.
export function accountAcknowledged(storage) {
    return Boolean(loadOnboarding(storage).accountAcknowledgedAt ?? loadLocalProfile(storage)?.acknowledgedAt)
}

export function acknowledgeAccount(storage) {
    updateOnboarding(storage, { accountAcknowledgedAt: nowIso() })
}

/** The guide opens by itself only once, for a new profile (ACC-D2). */
export const guideDue = (onboarding) => !onboarding?.guideShownAt

/**
 * Whether this browser can keep data at all (private windows or a full quota may refuse).
 * Writes and removes a RenalPlate-owned probe key only.
 */
export function storageWorks(storage) {
    const probe = 'renalplate:probe'
    try {
        storage.setItem(probe, '1')
        const ok = storage.getItem(probe) === '1'
        storage.removeItem(probe)
        return ok
    } catch {
        return false
    }
}
