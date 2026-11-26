import { onAuthStateChanged } from 'firebase/auth'
import {
    doc,
    getDocFromServer,
    runTransaction,
    serverTimestamp,
} from 'firebase/firestore'

import {
    getFirebaseAuth,
    getFirebaseDb,
} from '../firebase/init.js'

import { ApiError } from './errors.js'

// Matches the backend ProfileInput fields.
const PROFILE_FIELDS = [
    'age',
    'heightCm',
    'weightKg',
    'weightMeasuredOn',
    'sex',
    'ckdStage',
    'dialysis',
    'dialysisType',
    'transplant',
    'weightLoss',
    'previousWeightKg',
    'previousWeightOn',
    'previousWeightUnknown',
    'appetiteReduced',
    'swellingOrFluid',
    'frailtyTold',
    'recentIllness',
    'diabetes',
    'pregnantOrBreastfeeding',
    'otherConditions',
    'activityNote',
    'weightIntentionNote',
]

const allowedFields = new Set(PROFILE_FIELDS)

function emptyProfile() {
    return {
        ...Object.fromEntries(
            PROFILE_FIELDS.map((field) => [field, null]),
        ),
        previousWeightUnknown: false,
    }
}

function profileData(document) {
    const result = emptyProfile()

    for (const field of PROFILE_FIELDS) {
        if (Object.hasOwn(document, field)) {
            result[field] = document[field]
        }
    }

    return { ...result, updatedAt: document.updatedAt?.toDate?.().toISOString() ?? null }
}

function conflict(message) {
    return new ApiError({
        code: 'CONFLICT',
        status: 409,
        message,
    })
}

function savedVersion(snapshot) {
    if (!snapshot.exists()) return 0

    const version = snapshot.data().version

    if (!Number.isSafeInteger(version) || version < 1) {
        throw conflict(
            'The saved profile has an invalid version. Please review the saved data.',
        )
    }

    return version
}

function validatePatch(patch) {
    if (
        !patch ||
        typeof patch !== 'object' ||
        Array.isArray(patch) ||
        Object.keys(patch).length === 0
    ) {
        throw new ApiError({
            code: 'VALIDATION_FAILED',
            status: 422,
            message: 'Provide at least one profile field.',
        })
    }

    for (const [field, value] of Object.entries(patch)) {
        if (
            !allowedFields.has(field) || value === undefined ||
            (field === 'previousWeightUnknown' && typeof value !== 'boolean')
        ) {
            throw new ApiError({
                code: 'VALIDATION_FAILED',
                status: 422,
                message: `Invalid profile field: ${field}.`,
            })
        }
    }
}

async function currentProfileReference(auth, getDb) {
    await auth.authStateReady()

    const user = auth.currentUser

    if (!user) {
        throw new ApiError({
            code: 'UNAUTHORIZED',
            status: 401,
            message: 'Log in to continue.',
        })
    }

    const db = getDb()

    return {
        auth,
        db,
        uid: user.uid,
        ref: doc(db, 'users', user.uid, 'settings', 'profile'),
    }
}

function ensureSameUser(auth, uid) {
    if (auth.currentUser?.uid !== uid) {
        throw conflict(
            'The signed-in account has changed. Reload before continuing.',
        )
    }
}

function translateError(error) {
    if (error instanceof ApiError) return error

    if (error.code === 'permission-denied') {
        return new ApiError({
            code: 'FORBIDDEN',
            status: 403,
            message: 'You do not have permission to access this profile.',
        })
    }

    if (error.code === 'aborted') {
        return conflict(
            'The profile changed while saving. Reload and try again.',
        )
    }

    return new ApiError({
        code: 'UNAVAILABLE',
        status: 503,
        message: 'Your profile could not be accessed. Please try again.',
    })
}

function profileResponse(snapshot, uid) {
    return {
        data: profileData(snapshot.exists() ? snapshot.data() : {}),
        meta: { uid, profileVersion: savedVersion(snapshot) },
    }
}

export function createFirestoreProfileApi({
    getAuth = getFirebaseAuth,
    getDb = getFirebaseDb,
    readDocument = getDocFromServer,
    subscribeToUser = (listener) => onAuthStateChanged(getAuth(), (user) => listener(user?.uid ?? null)),
} = {}) {
    return {
        currentUid: () => getAuth().currentUser?.uid ?? null,
        subscribeToUser,

        async getProfile() {
            try {
                const { auth, uid, ref } = await currentProfileReference(getAuth(), getDb)
                const snapshot = await readDocument(ref)
                ensureSameUser(auth, uid)
                return profileResponse(snapshot, uid)
            } catch (error) {
                throw translateError(error)
            }
        },

        async patchProfile(
            patch,
            { expectedVersion, expectedUid } = {},
        ) {
            validatePatch(patch)

            if (
                !Number.isSafeInteger(expectedVersion) ||
                expectedVersion < 0 ||
                typeof expectedUid !== 'string' ||
                !expectedUid
            ) {
                throw new ApiError({
                    code: 'VALIDATION_FAILED',
                    status: 422,
                    message: 'Reload the profile before saving.',
                })
            }

            // Freeze the submitted fields before transaction retries.
            const submittedPatch = structuredClone(patch)

            try {
                const { auth, db, uid, ref } =
                    await currentProfileReference(getAuth(), getDb)

                if (uid !== expectedUid) {
                    throw conflict(
                        'The signed-in account has changed. Reload before saving.',
                    )
                }

                const result = await runTransaction(
                    db,
                    async (transaction) => {
                        const snapshot = await transaction.get(ref)
                        ensureSameUser(auth, uid)

                        const version = savedVersion(snapshot)

                        if (version !== expectedVersion) {
                            throw conflict(
                                'Your health details have changed. Reload and review your answers before saving.',
                            )
                        }

                        if (version >= Number.MAX_SAFE_INTEGER) {
                            throw conflict(
                                'The profile version cannot be updated.',
                            )
                        }

                        const nextProfile = {
                            ...profileData(
                                snapshot.exists()
                                    ? snapshot.data()
                                    : {},
                            ),
                            ...submittedPatch,
                        }

                        const nextVersion = version + 1

                        const documentUpdate = {
                            ...submittedPatch,
                            version: nextVersion,
                            updatedAt: serverTimestamp(),
                        }

                        if (!snapshot.exists()) {
                            documentUpdate.createdAt = serverTimestamp()
                        }

                        transaction.set(ref, documentUpdate, { merge: true })

                        return {
                            data: { ...nextProfile, updatedAt: null },
                            meta: {
                                uid,
                                profileVersion: nextVersion,
                            },
                        }
                    },
                )

                try {
                    ensureSameUser(auth, uid)
                    const snapshot = await readDocument(ref)
                    ensureSameUser(auth, uid)
                    const refreshed = profileResponse(snapshot, uid)
                    if (refreshed.meta.profileVersion >= result.meta.profileVersion) return refreshed
                } catch {
                    // The transaction already committed. The caller can refresh the timestamp later.
                }
                return { ...result, meta: { ...result.meta, refreshPending: true } }
            } catch (error) {
                throw translateError(error)
            }
        },
    }
}