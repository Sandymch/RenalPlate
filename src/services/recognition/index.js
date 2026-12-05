import { ref } from 'vue'
import { dataMode, auth } from '../../api/index.js'
import { createSampleRecognizer } from './sampleRecognizer.js'
import { createHttpRecognizer } from './httpRecognizer.js'

export const sampleScenario = ref('sample')

function initializeRecognizer() {
    const mode = import.meta.env.VITE_RECOGNITION_MODE ?? 'sample'
    if (dataMode === 'demo' || mode === 'sample') {
        return createSampleRecognizer({ scenario: () => sampleScenario.value })
    }
    if (mode !== 'live') throw new Error('VITE_RECOGNITION_MODE must be sample or live.')
    if (!auth.available) throw new Error('Live photo analysis requires Firebase Auth.')
    let url
    try {
        url = new URL(import.meta.env.VITE_API_BASE_URL?.trim())
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new TypeError()
    } catch {
        throw new Error('Live photo analysis requires a valid HTTP(S) VITE_API_BASE_URL.')
    }
    const timeoutMs = Number(import.meta.env.VITE_RECOGNITION_TIMEOUT_MS ?? 180000)
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 1800000) {
        throw new Error('VITE_RECOGNITION_TIMEOUT_MS must be between 1 and 1800000.')
    }
    return createHttpRecognizer({ baseUrl: url.href.replace(/\/+$/, ''), timeoutMs })
}

export const recognizer = initializeRecognizer()
export { SAMPLE_SCENARIOS } from './sampleRecognizer.js'
export { SAMPLE_SOURCE } from './sample.js'
export { RecognitionError, failureText, canRetry } from './errors.js'
