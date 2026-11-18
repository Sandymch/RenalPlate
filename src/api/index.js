/**
 * The single API entry point for the UI. VITE_API_MODE=mock (default) or http.
 * The mock stores data in this browser only; the http client talks to the teammate's backend.
 */
import { createMockApi } from './mockApi.js'
import { createHttpApi } from './httpApi.js'

const mode = import.meta.env.VITE_API_MODE ?? 'mock'

const memoryStorage = () => {
    const data = new Map()
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}

function browserStorage() {
    try {
        return globalThis.localStorage ?? memoryStorage()
    } catch {
        return memoryStorage()
    }
}

export const api =
    mode === 'http'
        ? createHttpApi({ baseUrl: import.meta.env.VITE_API_BASE_URL ?? '' })
        : createMockApi({ storage: browserStorage(), latencyMs: 300 })

export { ApiError } from './errors.js'
