/**
 * Which account is signed in on this browser (D-123). Holds the email and when sign-in happened,
 * never a password or token: the backend keeps the session (draft: an HTTP-only cookie).
 * Only used when the app talks to the RenalPlate server (VITE_API_MODE=http).
 */
import { ACCOUNT_SESSION_KEY } from '../prototype/dataScope.js'

export function loadAccountSession(storage) {
    try {
        const raw = JSON.parse(storage?.getItem(ACCOUNT_SESSION_KEY) ?? 'null')
        return raw && typeof raw.email === 'string' && raw.email ? { email: raw.email, signedInAt: raw.signedInAt ?? null } : null
    } catch {
        return null
    }
}

export function saveAccountSession(storage, { email }, { now = () => new Date().toISOString() } = {}) {
    const session = { email, signedInAt: now() }
    storage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify(session))
    return session
}

export function clearAccountSession(storage) {
    storage.removeItem(ACCOUNT_SESSION_KEY)
}
