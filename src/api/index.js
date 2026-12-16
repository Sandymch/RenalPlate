/**
 * The single API entry point for the UI. VITE_API_MODE=mock (default) or http.
 * The mock stores data in this browser only; the http client talks to the teammate's backend.
 *
 * The data mode (personal or demo, DH-ACC-002) is read once at start-up and picks the storage keys;
 * switching modes reloads the page, so one mode's data can never stay on screen in the other.
 * The demo always uses the mock, so fictional data is never sent to a server.
 */
import { createMockApi } from './mockApi.js'
import { createHttpApi } from './httpApi.js'
import { unavailableAuth } from './authApi.js'

import { readMode, scopeKeys } from '../prototype/dataScope.js'
import { loadHealthContext } from '../prototype/healthContext.js'
import { endSession } from '../auth/sessionCheck.js'

const apiMode = import.meta.env.VITE_API_MODE ?? 'mock'
const authMode = import.meta.env.VITE_AUTH_MODE ?? 'off'

const profileMode = import.meta.env.VITE_PROFILE_MODE ?? 'mock'

const memoryStorage = () => {
    const data = new Map()
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) }
}

function browserStorage() {
    try {
        return globalThis.localStorage ?? memoryStorage()
    } catch {
        return memoryStorage()
    }
}

export const storage = browserStorage()
export const dataMode = readMode(storage)
const keys = scopeKeys(dataMode)
const usesCloudProfile = dataMode !== 'demo' && profileMode === 'firestore'

/** True when food records and goals are kept in this browser (the browser-local copy applies). */
export const dataInBrowser = dataMode === 'demo' || apiMode !== 'http'

const mockApi = createMockApi({
        storage, latencyMs: 300, storeKey: keys.store, legacyKey: keys.legacy,
        loadContext: () => usesCloudProfile ? null : loadHealthContext(storage, { key: keys.healthContext }),
})

export const api = dataInBrowser
    ? mockApi
    : createHttpApi({
        baseUrl: import.meta.env.VITE_API_BASE_URL ?? '',
        onUnauthorized: sessionEnded,
        getIdToken: () => auth.getIdToken(),
    })
// a 401 from the server: the sign-in ended, so go back to Welcome (full reload) and keep the page to return to
function sessionEnded() {
    endSession(storage)
    const here = `${window.location.pathname}${window.location.search}`
    if (window.location.pathname.startsWith('/welcome')) return
    window.location.assign(`/welcome?redirect=${encodeURIComponent(here)}`)
}

// Load Firebase only when account sign-in is enabled outside demo mode.
async function initializeAuth() {
    if (dataMode === 'demo' || authMode !== 'firebase') {
        return unavailableAuth
    }

    const { createFirebaseAuthApi } = await import('./firebaseAuthApi.js')
    return createFirebaseAuthApi()
}

export const auth = await initializeAuth()

const tfdaBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
export const lookupTfdaNutrition = import.meta.env.VITE_TFDA_FOOD_LOG === 'true'
    && tfdaBaseUrl && dataMode !== 'demo' && (auth.available || import.meta.env.DEV)
    ? (body) => createHttpApi({ baseUrl: tfdaBaseUrl }).calculateTfdaNutrition(
        body, auth.available ? auth.captureSession(auth.account.value?.uid) : undefined,
    )
    : null

async function initializeProfileApi() {
    if (!usesCloudProfile) {
        return null
    }

    if (authMode !== 'firebase') {
        throw new Error(
            'Firestore profiles require VITE_AUTH_MODE=firebase.',
        )
    }

    const { createFirestoreProfileApi } =
        await import('./firestoreProfileApi.js')

    return createFirestoreProfileApi({ subscribeToUser: auth.subscribeToUser })
}

export const profileApi = await initializeProfileApi()

async function initializeGoalApi() {
    const mode = import.meta.env.VITE_GOAL_PLAN_MODE ?? 'mock'
    if (dataMode === 'demo' || mode === 'mock') return null
    if (mode !== 'firestore' || !profileApi || !auth.available) {
        throw new Error('Firestore Goal Plans require Firebase Auth and VITE_PROFILE_MODE=firestore.')
    }
    const baseUrl = import.meta.env.VITE_API_BASE_URL
    if (!baseUrl) throw new Error('Firestore Goal Plans require VITE_API_BASE_URL for confirmation.')
    const { createFirestoreGoalApi } = await import('./firestoreGoalApi.js')
    const confirm = createHttpApi({ baseUrl })
    return { ...createFirestoreGoalApi({ auth }), createGoalPlan: confirm.createGoalPlan }
}

export const goalApi = await initializeGoalApi()
export const goals = goalApi ?? api

async function initializeFoodRecordApi() {
    const mode = import.meta.env.VITE_FOOD_RECORD_MODE ?? 'mock'
    if (dataMode === 'demo' || mode === 'mock') return null
    if (mode !== 'firestore' || !auth.available) {
        throw new Error('Firestore food records require VITE_AUTH_MODE=firebase.')
    }
    const { createFirestoreFoodApi } = await import('./firestoreFoodApi.js')
    return createFirestoreFoodApi({ auth })
}

export const foodRecordApi = await initializeFoodRecordApi()
export const foodRecords = foodRecordApi ?? mockApi

async function initializeExploreSavedApi() {
    const mode = import.meta.env.VITE_EXPLORE_SAVED_MODE ?? 'local'
    if (dataMode === 'demo' || mode === 'local') return null
    if (mode !== 'firestore' || !auth.available) {
        throw new Error('Firestore Explore saves require VITE_AUTH_MODE=firebase.')
    }
    const { createFirestoreExploreSavedApi } = await import('./firestoreExploreSavedApi.js')
    return createFirestoreExploreSavedApi({ auth })
}

export const exploreSavedApi = await initializeExploreSavedApi()

async function initializeDietaryNeedsApi() {
    const mode = import.meta.env.VITE_DIETARY_NEEDS_MODE ?? 'mock'
    if (dataMode === 'demo' || mode === 'mock') return null
    if (mode !== 'firestore' || !auth.available) {
        throw new Error('Firestore dietary needs require VITE_AUTH_MODE=firebase.')
    }
    const configuredUrl = import.meta.env.VITE_API_BASE_URL?.trim()
    let baseUrl
    try {
        const url = new URL(configuredUrl)
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
            throw new TypeError('Invalid API URL.')
        }
        baseUrl = url.href.replace(/\/+$/, '')
    } catch {
        throw new Error('Firestore dietary needs require a valid HTTP(S) VITE_API_BASE_URL for saving.')
    }
    const { createFirestoreDietaryNeedsApi } = await import('./firestoreDietaryNeedsApi.js')
    const { putDietaryNeeds: save } = createHttpApi({ baseUrl })
    return createFirestoreDietaryNeedsApi({ auth, save })
}

export const dietaryNeedsApi = await initializeDietaryNeedsApi()
export const dietaryNeeds = dietaryNeedsApi ?? mockApi

export { ApiError } from './errors.js'
