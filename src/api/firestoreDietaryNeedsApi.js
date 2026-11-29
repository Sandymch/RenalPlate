import { doc, getDocFromServer } from 'firebase/firestore'
import { getFirebaseAuth, getFirebaseDb } from '../firebase/init.js'
import { ALLERGEN_CATEGORIES, ALLERGEN_CODES } from '../config/allergenCategories.js'
import { emptyDietaryNeeds } from '../utils/dietaryNeeds.js'
import { validateDietaryNeeds } from '../utils/goalValidation.js'
import { todayInTimeZone } from '../utils/dates.js'
import { createUuid } from '../utils/id.js'
import { ApiError, conflict, unavailable, validationFailed } from './errors.js'

const iso = (timestamp) => timestamp?.toDate().toISOString() ?? null

function versionOf(snapshot) {
    if (!snapshot.exists()) return 0
    const { version } = snapshot.data()
    if (!Number.isSafeInteger(version) || version < 1) throw conflict('The saved dietary needs version is invalid.')
    return version
}

function response(snapshot, uid) {
    const version = versionOf(snapshot)
    const meta = { uid, dietaryNeedsVersion: version }
    if (!version) return { data: emptyDietaryNeeds(), meta }
    const { allergies, avoidFoods, restrictions, updatedAt } = snapshot.data()
    return {
        data: {
            allergies, avoidFoods,
            restrictions,
            updatedAt: iso(updatedAt),
        },
        meta,
    }
}

function accessError(error) {
    if (error instanceof ApiError) return error
    if (error.code === 'aborted') return conflict('Dietary needs changed while saving. Load the latest version.')
    if (error.code === 'permission-denied') {
        return new ApiError({ code: 'FORBIDDEN', status: 403, message: 'You do not have permission to access these dietary needs.' })
    }
    return unavailable('Dietary needs could not be accessed. Try again.')
}

export function createFirestoreDietaryNeedsApi({
    auth, save, getAuth = getFirebaseAuth, getDb = getFirebaseDb, readDocument = getDocFromServer,
    makeRequestId = createUuid, now = () => new Date(),
}) {
    const pending = new WeakMap()

    function prepare(body, binding) {
        const { expectedVersion, timeZone, session } = binding
        if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || !session) {
            throw validationFailed(null, 'Reload dietary needs before saving.')
        }
        const key = JSON.stringify([body, expectedVersion, timeZone])
        const previous = pending.get(session)
        if (previous?.key === key) return previous.request

        let today
        try {
            today = todayInTimeZone(timeZone, now())
        } catch {
            throw validationFailed(null, 'A supported time zone is required.')
        }
        const { value, errors } = validateDietaryNeeds(body, { allowedCodes: ALLERGEN_CODES, today })
        if (Object.keys(errors).length) throw validationFailed(errors)

        const request = { ...value, expectedVersion, timeZone, requestId: makeRequestId() }
        pending.set(session, { key, request })
        return request
    }

    async function scope(binding) {
        const firebaseAuth = getAuth()
        await firebaseAuth.authStateReady()
        const uid = firebaseAuth.currentUser?.uid
        if (!uid) throw new ApiError({ code: 'UNAUTHORIZED', status: 401, message: 'Log in to continue.' })
        const session = binding?.session ?? auth.captureSession(uid)
        const assertCurrent = () => {
            if (firebaseAuth.currentUser?.uid !== uid || (binding && binding.expectedUid !== uid) || !session.isCurrent()) {
                throw conflict('The signed-in session changed. Reload dietary needs.')
            }
        }
        assertCurrent()
        const db = getDb()
        return { uid, ref: doc(db, 'users', uid, 'settings', 'dietaryNeeds'), assertCurrent }
    }

    return {
        async getAllergenCategories() {
            return { data: ALLERGEN_CATEGORIES }
        },

        async getDietaryNeeds(binding) {
            try {
                const { uid, ref, assertCurrent } = await scope(binding)
                const saved = await readDocument(ref)
                assertCurrent()
                return response(saved, uid)
            } catch (error) {
                throw accessError(error)
            }
        },

        async putDietaryNeeds(body, binding = {}) {
            try {
                const { uid, ref, assertCurrent } = await scope(binding)
                const request = prepare(body, binding)
                const { session } = binding
                let result
                try {
                    result = await save(request, session)
                    assertCurrent()
                    if (!isSaveResult(result, uid, request)) throw outcomeUnknown()
                } catch (error) {
                    assertCurrent()
                    if (!(error instanceof ApiError) || error.status >= 500 || error.status === 408) {
                        throw outcomeUnknown()
                    }
                    pending.delete(session)
                    throw error
                }
                pending.delete(session)
                try {
                    const saved = await readDocument(ref)
                    assertCurrent()
                    if (versionOf(saved) === result.meta.dietaryNeedsVersion) {
                        const refreshed = response(saved, uid)
                        return { data: refreshed.data, meta: {
                            ...refreshed.meta, requestId: result.meta.requestId, replayed: result.meta.replayed,
                        } }
                    }
                } catch {
                    assertCurrent()
                }
                return { ...result, meta: { ...result.meta, refreshPending: true } }
            } catch (error) {
                throw accessError(error)
            }
        },
    }
}

function isSaveResult(result, uid, request) {
    const { data, meta } = result ?? {}
    return meta?.uid === uid && meta.requestId === request.requestId
        && meta.dietaryNeedsVersion === request.expectedVersion + 1
        && typeof meta.replayed === 'boolean' && data?.allergies?.status === request.allergies.status
        && Array.isArray(data.allergies.items) && Array.isArray(data.avoidFoods) && Array.isArray(data.restrictions)
        && (typeof data.updatedAt === 'string' || (data.updatedAt === null && meta.refreshPending === true))
}

function outcomeUnknown() {
    return new ApiError({
        status: 503, code: 'OUTCOME_UNKNOWN',
        message: 'The save could not be confirmed. Retry the same save to check its result.',
    })
}
