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
import { readMode, scopeKeys } from '../prototype/dataScope.js'

const apiMode = import.meta.env.VITE_API_MODE ?? 'mock'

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

/** True when food records and goals are kept in this browser (the browser-local copy applies). */
export const dataInBrowser = dataMode === 'demo' || apiMode !== 'http'

export const api = dataInBrowser
    ? createMockApi({ storage, latencyMs: 300, storeKey: keys.store, legacyKey: keys.legacy })
    : createHttpApi({ baseUrl: import.meta.env.VITE_API_BASE_URL ?? '' })

export { ApiError } from './errors.js'
