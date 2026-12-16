import { build } from 'vite'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const staticHosting = process.argv.includes('--firebase-hosting')
if (staticHosting) {
    const localPath = new URL('../.env.local', import.meta.url)
    let local = {}
    try {
        local = parseEnv(readFileSync(localPath, 'utf8'))
    } catch (error) {
        if (error.code !== 'ENOENT') throw error
    }
    const firebaseKeys = [
        'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID',
        'VITE_FIREBASE_STORAGE_BUCKET', 'VITE_FIREBASE_MESSAGING_SENDER_ID', 'VITE_FIREBASE_APP_ID',
    ]
    for (const key of firebaseKeys) process.env[key] ??= local[key] ?? ''
    const missing = firebaseKeys.filter((key) => !process.env[key].trim())
    if (missing.length) throw new Error(`Missing Firebase Web settings: ${missing.join(', ')}`)
    if (process.env.VITE_FIREBASE_PROJECT_ID !== 'renalplate-ff553') {
        throw new Error('The frontend release expects Firebase project renalplate-ff553.')
    }
}

const defaults = {
    VITE_API_BASE_URL: 'https://renalplate-backend-i4tw7ngntq-as.a.run.app',
    VITE_AUTH_MODE: 'firebase',
    VITE_API_MODE: 'mock',
    VITE_PROFILE_MODE: 'firestore',
    VITE_GOAL_PLAN_MODE: 'firestore',
    VITE_FOOD_RECORD_MODE: 'firestore',
    VITE_EXPLORE_SAVED_MODE: 'firestore',
    VITE_DIETARY_NEEDS_MODE: 'firestore',
    VITE_RECOGNITION_MODE: 'live',
    VITE_RECOGNITION_TIMEOUT_MS: '960000',
    VITE_TFDA_FOOD_LOG: 'true',
}
for (const [key, value] of Object.entries(defaults)) process.env[key] ??= value
process.env.VITE_LEARN_PREVIEW = 'false'
process.env.VITE_FIREBASE_EMULATORS = 'off'

await build({
    mode: 'production',
    envDir: false,
    build: { outDir: 'dist' },
    plugins: staticHosting ? [] : [{
        name: 'firebase-runtime-config',
        transformIndexHtml() {
            return [{ tag: 'script', attrs: { src: '/firebase-config.js' }, injectTo: 'head-prepend' }]
        },
    }],
})
