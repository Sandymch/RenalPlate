/**
 * Keeping the browser's sign-in state in step with the server (D-124).
 *
 * - On start-up (http mode only) the app asks GET /auth/me once:
 *   200 with an email → signed in (the email is saved, so a valid cookie works even after storage was cleared)
 *   401 → signed out; if the browser thought it was signed in, the session has ended
 *   anything else (offline, server error, slow) → unknown: nothing changes, so a short outage
 *   does not log anyone out
 * - Any data request that answers 401 later ends the session the same way.
 * An ended session clears only the email marker; Welcome then says why the person is back there.
 * Right after a session ended, start-up does not sign back in on its own (no reload loops).
 */
import { loadAccountSession, saveAccountSession, clearAccountSession } from './session.js'

export const SESSION_ENDED_FLAG = 'renalplate:session-ended'
const START_TIMEOUT_MS = 4000

function sessionStore() {
    try {
        return globalThis.sessionStorage ?? null
    } catch {
        return null
    }
}

/** Clears the sign-in marker and leaves a one-time note for Welcome. */
export function endSession(storage, { notes = sessionStore() } = {}) {
    const hadSession = Boolean(loadAccountSession(storage))
    clearAccountSession(storage)
    if (hadSession) {
        try {
            notes?.setItem(SESSION_ENDED_FLAG, '1')
        } catch {
            // the note is a courtesy only
        }
    }
    return hadSession
}

function hasNote(notes) {
    try {
        return notes?.getItem(SESSION_ENDED_FLAG) === '1'
    } catch {
        return false
    }
}

/** Reads and removes the note. */
export function takeSessionEndedNote(notes = sessionStore()) {
    try {
        const ended = notes?.getItem(SESSION_ENDED_FLAG) === '1'
        notes?.removeItem(SESSION_ENDED_FLAG)
        return ended
    } catch {
        return false
    }
}

/** @returns {Promise<'signed-in' | 'signed-out' | 'unknown'>} */
export async function checkSession({ auth, storage, timeoutMs = START_TIMEOUT_MS, notes = sessionStore() } = {}) {
    if (!auth?.available) return 'unknown'
    // the session just ended (a 401 sent us here): wait for the person to log in again, rather than
    // signing back in from /auth/me, so a server that disagrees with itself cannot cause a reload loop
    if (hasNote(notes)) return 'signed-out'
    let timer
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs) })
    try {
        const reply = await Promise.race([auth.me().then((r) => ({ r }), (e) => ({ e })), timeout])
        if (reply === 'timeout') return 'unknown'
        if (reply.e) {
            if (reply.e.status === 401) {
                endSession(storage, { notes })
                return 'signed-out'
            }
            return 'unknown'
        }
        const email = reply.r?.data?.email
        if (typeof email !== 'string' || !email) return 'unknown'
        const current = loadAccountSession(storage)
        if (!current || current.email !== email) saveAccountSession(storage, { email })
        return 'signed-in'
    } finally {
        clearTimeout(timer)
    }
}
