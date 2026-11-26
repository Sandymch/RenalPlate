/**
 * The recognizer the app uses: the saved sample in mock and demo modes, the live API otherwise.
 * Demo never calls the live model (scope v0.2: demo stays local and fictional).
 */
import { ref } from 'vue'
import { dataInBrowser, auth } from '../../api/index.js'
import { createSampleRecognizer } from './sampleRecognizer.js'
import { createHttpRecognizer } from './httpRecognizer.js'

/** The sample scenario picked on the Photos step (mock and demo only). */
export const sampleScenario = ref('sample')

export const recognizer = dataInBrowser
    ? createSampleRecognizer({ scenario: () => sampleScenario.value })
    : createHttpRecognizer({
        // through the FastAPI backend only; the model service is never called directly (D-136)
        baseUrl: import.meta.env.VITE_API_BASE_URL ?? '',
        getIdToken: auth.available ? () => auth.getIdToken() : null,
    })

export { SAMPLE_SCENARIOS } from './sampleRecognizer.js'
export { SAMPLE_SOURCE } from './sample.js'
export { RecognitionError, failureText, canRetry } from './errors.js'
