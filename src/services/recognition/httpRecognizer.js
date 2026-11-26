/**
 * Live recognition (teammate's POST /recognize, multipart field `photo`, one photo per call).
 * Route agreed with the teammate (D-136): front end -> FastAPI backend -> model service, with the
 * Firebase ID token checked by the backend; the model service is never called directly. The
 * backend route name is PENDING (the model is not deployed yet), so `/recognize` on
 * VITE_API_BASE_URL is a placeholder. The timeout is generous (a photo took 9 to 40 s in tests).
 * Errors accept both FastAPI's `{ detail }` and the backend's `{ error }` shapes, and are
 * turned into user-facing kinds; their text is never shown.
 */
import { RecognitionError } from './errors.js'
import { parseRecognition } from './schema.js'

const STATUS_KINDS = { 413: 'too-large', 431: 'too-large', 415: 'unsupported', 422: 'unreadable', 502: 'invalid-output', 503: 'service', 504: 'timeout' }

export function createHttpRecognizer({ baseUrl = '', fetchImpl = globalThis.fetch, getIdToken = null, timeoutMs = 120000 } = {}) {
    return {
        kind: 'live',
        async recognize(photo, { signal } = {}) {
            if (!photo?.file) throw new RecognitionError('unreadable')
            const controller = new AbortController()
            let timedOut = false
            const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
            const onAbort = () => controller.abort()
            signal?.addEventListener('abort', onAbort, { once: true })
            try {
                const body = new FormData()
                body.append('photo', photo.file, photo.file.name || 'photo')
                const headers = {}
                if (getIdToken) headers.Authorization = `Bearer ${await getIdToken()}`
                let response
                try {
                    response = await fetchImpl(`${baseUrl}/recognize`, { method: 'POST', body, headers, signal: controller.signal })
                } catch {
                    if (signal?.aborted) throw new RecognitionError('cancelled')
                    throw new RecognitionError(timedOut ? 'timeout' : 'network')
                }
                if (!response.ok) throw new RecognitionError(STATUS_KINDS[response.status] ?? 'service')
                const payload = await response.json().catch(() => null)
                return parseRecognition(payload?.data)
            } finally {
                clearTimeout(timer)
                signal?.removeEventListener('abort', onAbort)
            }
        },
    }
}
