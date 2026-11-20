/**
 * Where a navigation may go, given the data mode and the local profile (DH-ACC-002 Phase B).
 * Pure function so it can be tested without a router; the router calls it before each navigation.
 *
 * - demo: the whole app is open; Welcome is not (leave demo first)
 * - personal, active profile: the whole app is open; Welcome sends you on (to ?redirect or Home)
 * - personal, no profile: only Welcome and the profile step; any other address waits in ?redirect
 * - personal, profile not yet confirmed, or exited: Welcome (Continue) and Before you begin only
 */
import { profileState } from '../prototype/localProfile.js'

export const WELCOME_ROUTES = Object.freeze(['welcome', 'welcome-profile', 'welcome-acknowledge'])

/** A redirect target is accepted only if it is an in-app path outside Welcome. */
export function safeRedirect(value) {
    const v = Array.isArray(value) ? value[0] : value
    if (typeof v !== 'string' || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return null
    if (v === '/welcome' || v.startsWith('/welcome/') || v.startsWith('/welcome?')) return null
    return v
}

/** @returns {null | object} null to allow, otherwise the location to go to instead */
export function entryDecision({ to, mode, profile }) {
    const isWelcome = WELCOME_ROUTES.includes(to.name)
    if (mode === 'demo') return isWelcome ? { path: '/home' } : null

    const state = profileState(profile)
    const redirect = isWelcome ? safeRedirect(to.query?.redirect) : safeRedirect(to.fullPath)
    if (state === 'active') return isWelcome ? { path: redirect ?? '/home' } : null

    const query = redirect && redirect !== '/home' ? { redirect } : {}
    const welcome = { name: 'welcome', query }
    if (state === 'none') return to.name === 'welcome' || to.name === 'welcome-profile' ? null : welcome
    if (to.name === 'welcome') return null
    if (to.name === 'welcome-acknowledge') return state === 'unconfirmed' ? null : welcome
    return welcome
}
