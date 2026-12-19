import { readFileSync } from 'node:fs'

const required = {
  VITE_FIREBASE_API_KEY: /^AIza[\w-]{35}$/,
  VITE_FIREBASE_AUTH_DOMAIN: 'renalplate-ff553.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'renalplate-ff553',
  VITE_FIREBASE_STORAGE_BUCKET: 'renalplate-ff553.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '271626908782',
  VITE_FIREBASE_APP_ID: '1:271626908782:web:38efd820548e6b11f5227f',
  VITE_API_BASE_URL: 'https://renalplate-backend-i4tw7ngntq-as.a.run.app',
  VITE_AUTH_MODE: 'firebase',
  VITE_API_MODE: 'mock',
  VITE_PROFILE_MODE: 'firestore',
  VITE_GOAL_PLAN_MODE: 'firestore',
  VITE_FOOD_RECORD_MODE: 'firestore',
  VITE_EXPLORE_SAVED_MODE: 'firestore',
  VITE_DIETARY_NEEDS_MODE: 'firestore',
  VITE_RECOGNITION_MODE: 'live',
  VITE_RECOGNITION_TIMEOUT_MS: /^[1-9]\d{0,6}$/,
  VITE_TFDA_FOOD_LOG: 'true',
  VITE_LEARN_PREVIEW: 'false',
  VITE_FIREBASE_EMULATORS: 'off',
  VITE_CLOUD_STORAGE_VERIFIED: 'false',
}

// Require literal assignments so platform variables cannot expand into the bundle.
export function parseSettings(source) {
  const settings = {}
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue
    const key = line.split('=', 1)[0]
    if (!Object.hasOwn(required, key)) throw new Error('Unexpected entry in .env.production')
    if (Object.hasOwn(settings, key)) throw new Error(`Duplicate production setting: ${key}`)
    settings[key] = line.slice(key.length + 1)
  }
  for (const [key, rule] of Object.entries(required)) {
    const value = settings[key]
    if (!value || !(rule instanceof RegExp ? rule.test(value) : value === rule)) {
      throw new Error(`Missing or invalid production setting: ${key}`)
    }
  }
  if (Number(settings.VITE_RECOGNITION_TIMEOUT_MS) > 1800000) {
    throw new Error('Invalid production setting: VITE_RECOGNITION_TIMEOUT_MS')
  }
  return settings
}

// Some static builders omit all .env files before copying the build context.
export function productionSettings(read = readFileSync) {
  const mirror = parseSettings(read(new URL('./public-production.txt', import.meta.url), 'utf8'))
  let source
  try {
    source = read(new URL('../.env.production', import.meta.url), 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    console.warn('Missing .env.production in build context, using validated public-production.txt')
    return mirror
  }
  const settings = parseSettings(source)
  for (const key of Object.keys(settings)) {
    if (settings[key] !== mirror[key]) throw new Error(`Public production files disagree: ${key}`)
  }
  return settings
}
