/**
 * Recognition before the live API is connected (D-133, DH-SPEC-002 §2.4): every photo gets the
 * teammate's saved Qwen result, after a short wait, so the waiting, per-photo, cancel and failure
 * states can be tried. The result never depends on the photo and the UI labels it as a sample.
 */
import { RecognitionError } from './errors.js'
import { parseRecognition } from './schema.js'
import { SAMPLE_RESULT } from './sample.js'

export const SAMPLE_SCENARIOS = Object.freeze([
    { code: 'sample', label: 'Saved test result for each photo' },
    { code: 'second-fails', label: 'Second photo can’t be analysed' },
    { code: 'service', label: 'Analysis service unavailable' },
    { code: 'timeout', label: 'Analysis takes too long' },
    { code: 'invalid', label: 'Model returns an unusable result' },
])

const wait = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new RecognitionError('cancelled'))
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new RecognitionError('cancelled'))
    }, { once: true })
})

/**
 * @param {{ delayMs?: number, scenario?: () => string }} options  scenario is read per call
 */
export function createSampleRecognizer({ delayMs = 1500, scenario = () => 'sample' } = {}) {
    return {
        kind: 'sample',
        async recognize(photo, { signal, photoNumber = 1 } = {}) {
            const code = scenario()
            await wait(code === 'timeout' ? delayMs * 2 : delayMs, signal)
            if (code === 'timeout') throw new RecognitionError('timeout')
            if (code === 'service') throw new RecognitionError('service')
            if (code === 'invalid') return parseRecognition({ items: [{ name: '' }] })
            if (code === 'second-fails' && photoNumber === 2) throw new RecognitionError('service')
            return parseRecognition(JSON.parse(JSON.stringify(SAMPLE_RESULT)))
        },
    }
}
