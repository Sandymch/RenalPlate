import { readonly, shallowRef, watch } from 'vue'
import { validateDisplayName } from '../prototype/localProfile.js'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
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
  switch (error?.code) {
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

export function createFirebaseAuthApi({
  auth = getFirebaseAuth(),
  observe = onAuthStateChanged,
  createUser = createUserWithEmailAndPassword,
  signIn = signInWithEmailAndPassword,
  writeProfile = updateProfile,
} = {}) {
  const account = shallowRef(null)
  let currentUser = null
  let session = 0
  const publishedSession = shallowRef(session)

  function publish(user) {
    if (user !== auth.currentUser) return
    if (user !== currentUser) {
      currentUser = user
      session++
    }
    account.value = user ? accountResponse(user).data : null
    publishedSession.value = session
  }

  const unsubscribe = observe(auth, publish)

  function nameValue(input) {
    const { value, error } = validateDisplayName(input)
    if (error) {
      throw new ApiError({
        code: 'VALIDATION_FAILED',
        status: 422,
        message: error,
        fieldErrors: { displayName: error },
      })
    }
    return value
  }

  const accountChanged = () => new ApiError({
    code: 'ACCOUNT_CHANGED',
    status: 409,
    message: 'The signed-in account changed. Please try again.',
  })

  async function saveDisplayName(user, displayName) {
    if (!user || auth.currentUser !== user) throw accountChanged()
    publish(user)
    const started = session
    try {
      await writeProfile(user, { displayName })
    } catch {
      if (auth.currentUser !== user || started !== session) throw accountChanged()
      throw new ApiError({
        code: 'DISPLAY_NAME_SAVE_FAILED',
        status: 503,
        message: 'Your display name could not be saved. Please try again.',
      })
    }
    if (auth.currentUser !== user || started !== session) throw accountChanged()
    publish(user)
    return accountResponse(user)
  }

  return {
    available: true,
    account: readonly(account),
    dispose: unsubscribe,
    subscribeToUser(listener) {
      return watch(() => account.value?.uid ?? null, listener, { immediate: true, flush: 'sync' })
    },
    subscribeToSession(listener) {
      return watch(publishedSession, () => listener(account.value?.uid ?? null), { immediate: true, flush: 'sync' })
    },
    isCurrentAccount: (uid) => Boolean(uid) && auth.currentUser?.uid === uid,

    async register({ email, password, displayName }) {
      const name = nameValue(displayName)
      const { user } = await run(() => createUser(auth, email, password))
      if (auth.currentUser !== user) throw accountChanged()
      try {
        return await saveDisplayName(user, name)
      } catch (error) {
        if (error.code !== 'DISPLAY_NAME_SAVE_FAILED') throw error
        return { ...accountResponse(user), meta: { displayNamePending: true } }
      }
    },

    async login({ email, password }) {
      const { user } = await run(() => signIn(auth, email, password))
      if (auth.currentUser !== user) throw accountChanged()
      publish(user)
      return accountResponse(user)
    },

    async setDisplayName(displayName, expectedUid) {
      const value = nameValue(displayName)
      const started = session
      await auth.authStateReady()
      const user = auth.currentUser
      if (!user || user.uid !== expectedUid || started !== session) throw accountChanged()
      return saveDisplayName(user, value)
    },

    logout: () => run(() => signOut(auth)),

    captureSession(expectedUid) {
      const user = auth.currentUser
      const revision = session
      if (!user || user.uid !== expectedUid || user !== currentUser) throw accountChanged()
      const isCurrent = () => auth.currentUser === user && session === revision
      return {
        isCurrent,
        async getIdToken() {
          if (!isCurrent()) throw accountChanged()
          const token = await run(() => user.getIdToken())
          if (!isCurrent()) throw accountChanged()
          return token
        },
      }
    },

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

      publish(auth.currentUser)
      return accountResponse(auth.currentUser)
    },
  }
}