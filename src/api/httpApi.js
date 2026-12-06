/**
 * HTTP client for the future backend (owner: teammate, D-030). Same functions and shapes as
 * mockApi.js so the UI does not change when VITE_API_MODE=http. Not used yet.
 * Paths and envelopes: PHASE-1B_feasibility_v2.md §4 (API contract v0, D-047).
 */
import { ApiError } from './errors.js'

/**
 * @param {object} options
 * @param {() => void} [options.onUnauthorized]  called when the server answers 401 (the session ended, D-124)
 */
export function createHttpApi({
    baseUrl,
    fetchImpl = globalThis.fetch,
    onUnauthorized = null,
    getIdToken = null,
} = {}) {
    async function request(method, path, body, session) {
        const assertCurrent = () => {
            if (session && !session.isCurrent()) {
                throw new ApiError({ code: 'ACCOUNT_CHANGED', status: 409, message: 'The signed-in account changed.' })
            }
        }
        assertCurrent()
        const headers = {}

        if (body !== undefined) {
            headers['Content-Type'] = 'application/json'
        }

        //Token errors remain separate from network errors.
        if (session || getIdToken) {
            const token = await (session ? session.getIdToken() : getIdToken())
            headers.Authorization = `Bearer ${token}`
        }

        assertCurrent()
        let response

        try {
            response = await fetchImpl(`${baseUrl}${path}`, {
                method,
                credentials: 'omit',
                ...(session ? { signal: AbortSignal.timeout(20000) } : {}),
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
            })
        } catch {
            assertCurrent()
            throw new ApiError({
                code: 'UNAVAILABLE',
                status: 503,
                message: 'Cannot reach the server. Try again.',
            })
        }

        const payload = response.status === 204 ? null : await response.json().catch(() => null)

        assertCurrent()
        if (response.status === 401 && onUnauthorized) {
            onUnauthorized()
        }

        if (!response.ok) {
            const error = payload?.error ?? {}

            throw new ApiError({
                code: error.code ?? 'UNAVAILABLE',
                status: response.status,
                message: error.message ?? 'Something went wrong. Try again.',
                fieldErrors: error.fieldErrors ?? null,
                calculation: error.calculation ?? null,
            })
        }

        if (session && path === '/goal-plans' && (
            ![200, 201].includes(response.status) ||
            payload?.data?.id !== body.requestId ||
            payload.data.sourceType !== body.sourceType ||
            payload.meta?.replayed !== (response.status === 200)
        )) {
            throw new ApiError({ code: 'OUTCOME_UNKNOWN', status: 503, message: 'The save could not be confirmed. Retry the same request.' })
        }
        return payload
    }


    return {
        getProfile: () => request('GET', '/profile'),
        putProfile: (body) => request('PUT', '/profile', body),
        getDietaryNeeds: () => request('GET', '/dietary-needs'),
        putDietaryNeeds: (body, session) => request('PUT', '/dietary-needs', body, session),
        getAllergenCategories: () => request('GET', '/allergen-categories'),
        listCareTeamRecommendations: ({ limit } = {}) =>
            request('GET', `/care-team-recommendations${limit ? `?limit=${limit}` : ''}`),
        createCareTeamRecommendation: (body) => request('POST', '/care-team-recommendations', body),
        updateCareTeamRecommendation: (id, body) =>
            request('PUT', `/care-team-recommendations/${encodeURIComponent(id)}`, body),
        getCustomGoal: () => request('GET', '/custom-goal'),
        putCustomGoal: (body) => request('PUT', '/custom-goal', body),
        previewReferencePlan: (inputs) => request('POST', '/reference-plan/preview', inputs),
        listGoalPlans: () => request('GET', '/goal-plans'),
        createGoalPlan: (body, session) => request('POST', '/goal-plans', body, session),
        calculateTfdaNutrition: (body, session) => request('POST', '/foods/tfda/nutrition', body, session),
        listFoodRecords: ({ date } = {}) =>
            request('GET', `/food-records${date ? `?date=${encodeURIComponent(date)}` : ''}`),
        getFoodRecord: (id) => request('GET', `/food-records/${encodeURIComponent(id)}`),
        createFoodRecord: (body) => request('POST', '/food-records', body),
        updateFoodRecord: (id, body, { expectedVersion } = {}) =>
            request('PUT', `/food-records/${encodeURIComponent(id)}`, { ...body, expectedVersion }),
        deleteFoodRecord: (id) => request('DELETE', `/food-records/${encodeURIComponent(id)}`),
        // recognition is a demo in this phase; the real service will take uploaded photos
        recognizeDemo: (body = {}) => request('POST', '/recognition/demo', body),
    }
}
