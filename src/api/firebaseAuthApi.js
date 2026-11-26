import {
  createUserWithEmailAndPassword,
  getIdToken,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'

import { getFirebaseAuth } from '../firebase/init.js'
import { ApiError } from './errors.js'

function accountResponse(user) {
  return {
    data: {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
    },
  }
}

function translateError(error) {
  switch (error.code) {
    case 'auth/invalid-email':
      return new ApiError({
        code: 'VALIDATION_FAILED',
        status: 422,
        message: 'Enter a valid email address.',
        fieldErrors: { email: 'Enter a valid email address.' },
      })

    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return new ApiError({
        code: 'VALIDATION_FAILED',
        status: 422,
        message: 'Choose a stronger password.',
        fieldErrors: { password: 'Choose a stronger password.' },
      })

    case 'auth/email-already-in-use':
      return new ApiError({
        code: 'EMAIL_TAKEN',
        status: 409,
        message: 'This email is already registered. Try logging in.',
      })

    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/user-disabled':
      return new ApiError({
        code: 'INVALID_CREDENTIALS',
        status: 401,
        message: 'Unable to log in. Check your email and password.',
      })

    case 'auth/too-many-requests':
      return new ApiError({
        code: 'TOO_MANY_REQUESTS',
        status: 429,
        message: 'Too many attempts. Please try again later.',
      })

    default:
      return new ApiError({
        code: 'UNAVAILABLE',
        status: 503,
        message: 'Authentication is unavailable. Please try again.',
      })
  }
}

async function run(operation) {
  try {
    return await operation()
  } catch (error) {
    throw translateError(error)
  }
}

export function createFirebaseAuthApi() {
  const auth = getFirebaseAuth()

  return {
    available: true,

    register: ({ email, password }) => run(async () => {
      const result = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      )

      return accountResponse(result.user)
    }),

    login: ({ email, password }) => run(async () => {
      const result = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      )

      return accountResponse(result.user)
    }),

    logout: () => run(() => signOut(auth)),

    async getIdToken() {
        await auth.authStateReady()

        const user = auth.currentUser

        if (!user) {
            throw new ApiError({
                code: 'UNAUTHORIZED',
                status: 401,
                message: 'Log in to continue.',
            })
        }

        return run(() => user.getIdToken())
    },
    
    async me() {
      await auth.authStateReady()

      if (!auth.currentUser) {
        throw new ApiError({
          code: 'UNAUTHORIZED',
          status: 401,
          message: 'Log in to continue.',
        })
      }

      return accountResponse(auth.currentUser)
    },
  }
}