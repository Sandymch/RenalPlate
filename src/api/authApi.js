/**
 * Account sign-in against the RenalPlate server (D-123). DRAFT contract for the teammate to confirm:
 *
 *   POST /auth/register  { email, password }  → 201 { data: { email, displayName? } }
 *   POST /auth/login     { email, password }  → 200 { data: { email, displayName? } }
 *   POST /auth/logout                         → 204
 *   GET  /auth/me                             → 200 { data: { email, displayName? } } | 401
 *   errors: { error: { code, message, fieldErrors? } }, e.g. 401 INVALID_CREDENTIALS, 409 EMAIL_TAKEN
 *
 * The session is assumed to be an HTTP-only cookie, so requests send credentials and the browser
 * never holds a token. Google sign-in is not part of this version.
 */
import { ApiError } from './errors.js'

export function createAuthApi({ baseUrl = '', fetchImpl = globalThis.fetch } = {}) {
    async function request(method, path, body) {
        let response
        try {
            response = await fetchImpl(`${baseUrl}${path}`, {
                method,
                credentials: 'include',
                headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
                body: body === undefined ? undefined : JSON.stringify(body),
            })
        } catch {
            throw new ApiError({ code: 'UNAVAILABLE', status: 503, message: 'Cannot reach the RenalPlate server. Try again.' })
        }
        const payload = response.status === 204 ? null : await response.json().catch(() => null)
        if (!response.ok) {
            const error = payload?.error ?? {}
            throw new ApiError({
                code: error.code ?? 'UNAVAILABLE',
                status: response.status,
                message: error.message ?? 'Something went wrong. Try again.',
                fieldErrors: error.fieldErrors ?? null,
            })
        }
        return payload
    }

    return {
        available: true,
        register: ({ email, password }) => request('POST', '/auth/register', { email, password }),
        login: ({ email, password }) => request('POST', '/auth/login', { email, password }),
        logout: () => request('POST', '/auth/logout'),
        me: () => request('GET', '/auth/me'),
    }
}

/** Mock mode: the server is not connected, so there is nothing to sign in to. */
export const unavailableAuth = Object.freeze({ available: false })
