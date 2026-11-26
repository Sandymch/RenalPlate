import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// Checked when Firebase is first used (VITE_AUTH_MODE=firebase), not when the app loads, so the
// local prototype and the demo still start without any Firebase settings.
function firebaseApp() {
  const firebaseConfig = {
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
  authInstance ??= getAuth(firebaseApp())
  return authInstance
}

export function getFirebaseDb() {
  dbInstance ??= getFirestore(firebaseApp())
  return dbInstance
}
