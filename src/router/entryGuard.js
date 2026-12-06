/**
 * Where a navigation may go, given the data mode, the account and the local profile
 * (DH-ACC-002 Phase B; accounts D-123). Pure function so it can be tested without a router.
 *
 * - demo: the whole app is open; Welcome is not (leave demo first)
 * - with the server (accountsOn): sign in or create an account first; then the profile rules below
 * - profile rules: no profile → Welcome, Log in, Create account and the name step only;
 *   profile not yet confirmed, or exited → Welcome (Continue) and Before you begin only;
 *   active → the whole app, and Welcome sends you on (to ?redirect or Home)
 * Any other address waits in ?redirect.
 */
import { profileState } from '../prototype/localProfile.js'

export const WELCOME_ROUTES = Object.freeze(['welcome', 'welcome-login', 'welcome-register', 'welcome-profile', 'welcome-acknowledge'])
const SIGN_IN_ROUTES = ['welcome', 'welcome-login', 'welcome-register']

/** A redirect target is accepted only if it is an in-app path outside Welcome. */
export function safeRedirect(value) {
    const v = Array.isArray(value) ? value[0] : value
    if (typeof v !== 'string' || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return null
    if (v === '/welcome' || v.startsWith('/welcome/') || v.startsWith('/welcome?')) return null
    return v
}

/** @returns {null | object} null to allow, otherwise the location to go to instead */
export function entryDecision({ to, mode, profile, accountsOn = false, account, accountAcknowledged = false }) {
    const isWelcome = WELCOME_ROUTES.includes(to.name)
    if (mode === 'demo') return isWelcome ? { path: '/home' } : null

    const redirect = isWelcome ? safeRedirect(to.query?.redirect) : safeRedirect(to.fullPath)
    const query = redirect && redirect !== '/home' ? { redirect } : {}
    const welcome = { name: 'welcome', query }

    if (accountsOn) {
        if (!account) return SIGN_IN_ROUTES.includes(to.name) ? null : welcome
        if (!account.displayName?.trim()) {
            return to.name === 'welcome-profile' ? null : { name: 'welcome-profile', query }
        }
        if (!accountAcknowledged) {
            return to.name === 'welcome-acknowledge' ? null : { name: 'welcome-acknowledge', query }
        }
        return isWelcome ? { path: redirect ?? '/home' } : null
    }

    const state = profileState(profile)
    if (state === 'active') return isWelcome ? { path: redirect ?? '/home' } : null
    if (state === 'none') {
        return ['welcome', 'welcome-login', 'welcome-register', 'welcome-profile'].includes(to.name) ? null : welcome
    }
    if (to.name === 'welcome') return null
    if (to.name === 'welcome-acknowledge') return state === 'unconfirmed' ? null : welcome
    return welcome
}
