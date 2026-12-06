import { getApp, getApps, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

// Checked when Firebase is first used (VITE_AUTH_MODE=firebase), not when the app loads, so the
// local prototype and the demo still start without any Firebase settings.
const useEmulators = () => import.meta.env.VITE_FIREBASE_EMULATORS === 'local'

function firebaseApp() {
  if (useEmulators()) {
    return getApps().length > 0 ? getApp() : initializeApp({
      apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-renalplate',
    })
  }
  const firebaseConfig = globalThis.__RENALPLATE_FIREBASE_CONFIG__ ?? {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  }
  for (const [key, value] of Object.entries(firebaseConfig)) {
    if (!value) {
      throw new Error(`Missing Firebase configuration: ${key}. Copy .env.example to .env.local and fill in the Firebase values.`)
    }
  }
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)
}

let authInstance = null
let dbInstance = null

export function getFirebaseAuth() {
  if (!authInstance) {
    authInstance = getAuth(firebaseApp())
    if (useEmulators()) connectAuthEmulator(authInstance, 'http://127.0.0.1:9099')
  }
  return authInstance
}

export function getFirebaseDb() {
  if (!dbInstance) {
    dbInstance = getFirestore(firebaseApp())
    if (useEmulators()) connectFirestoreEmulator(dbInstance, '127.0.0.1', 8085)
  }
  return dbInstance
}
