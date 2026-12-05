import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { env } from 'node:process'
import { test } from 'node:test'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, inMemoryPersistence, initializeAuth } from 'firebase/auth'
import { createUuid } from '../src/utils/id.js'
import { createHttpRecognizer } from '../src/services/recognition/httpRecognizer.js'

const enabled = env.RECOGNITION_EMULATOR_E2E === '1'
const origin = 'http://localhost:5173'
const port = Number(env.RECOGNITION_E2E_API_PORT ?? 8000)
const baseUrl = `http://127.0.0.1:${port}`
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'

test('Auth Emulator to FastAPI to the CPU model-service fixture', { skip: !enabled }, async (t) => {
    const suffix = createUuid()
    const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-renalplate' }, suffix)
    t.after(() => deleteApp(app))
    const auth = initializeAuth(app, { persistence: inMemoryPersistence })
    connectAuthEmulator(auth, `http://127.0.0.1:${Number(env.RECOGNITION_E2E_AUTH_PORT ?? 9099)}`, { disableWarnings: true })
    const { user } = await createUserWithEmailAndPassword(auth, `recognition-${suffix}@example.test`, createUuid())
    const photo = { file: new File([Buffer.from(png, 'base64')], 'sample.png', { type: 'image/png' }) }
    const session = { isCurrent: () => auth.currentUser === user, getIdToken: () => user.getIdToken() }
    const preflight = await fetch(baseUrl + '/recognize', {
        method: 'OPTIONS', headers: {
            Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, content-type',
        },
    })
    assert.equal(preflight.status, 200)
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
    const missingAuth = await fetch(baseUrl + '/recognize', { method: 'POST', body: 'bad multipart' })
    assert.equal(missingAuth.status, 401)

    let response
    const recognizer = createHttpRecognizer({
        baseUrl,
        async fetchImpl(url, init) {
            response = await fetch(url, { ...init, headers: { ...init.headers, Origin: origin } })
            return response.clone()
        },
    })
    const items = await recognizer.recognize(photo, { session }).catch((error) => {
        assert.equal(response?.status, 200, 'Expected a successful fixture result')
        throw error
    })
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.equal((await response.json()).meta.model, 'cpu-recognition-test-double')
    assert.equal(items[0].name, 'Fixture rice')
    assert.deepEqual(items[0].estimatedGrams, { min: 100, max: 200 })
    assert.equal(items[0].energyKcal, undefined)
})
