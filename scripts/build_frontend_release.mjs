import { build } from 'vite'

const defaults = {
    VITE_API_BASE_URL: 'https://renalplate-backend-i4tw7ngntq-as.a.run.app',
    VITE_AUTH_MODE: 'firebase',
    VITE_API_MODE: 'mock',
    VITE_PROFILE_MODE: 'firestore',
    VITE_GOAL_PLAN_MODE: 'firestore',
    VITE_FOOD_RECORD_MODE: 'firestore',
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
    plugins: [{
        name: 'firebase-runtime-config',
        transformIndexHtml() {
            return [{ tag: 'script', attrs: { src: '/firebase-config.js' }, injectTo: 'head-prepend' }]
        },
    }],
})
