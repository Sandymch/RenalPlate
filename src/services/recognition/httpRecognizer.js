import { RecognitionError } from './errors.js'
import { parseRecognition } from './schema.js'

const STATUS_KINDS = {
    401: 'sign-in', 413: 'too-large', 431: 'too-large', 415: 'unsupported',
    422: 'unreadable', 502: 'invalid-output', 503: 'service', 504: 'timeout',
}

const PHOTO_EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

export function createHttpRecognizer({ baseUrl = '', fetchImpl = globalThis.fetch, timeoutMs = 180000 } = {}) {
    return {
        kind: 'live',
        async recognize(photo, { signal, session } = {}) {
            if (!photo?.file) throw new RecognitionError('unreadable')
            if (signal?.aborted || (session && !session.isCurrent())) throw new RecognitionError('cancelled')
            if (!session) throw new RecognitionError('sign-in')
            const controller = new AbortController()
            const cancel = () => controller.abort(new RecognitionError('cancelled'))
            const timer = setTimeout(() => controller.abort(new RecognitionError('timeout')), timeoutMs)
            signal?.addEventListener('abort', cancel, { once: true })
            let rejectAbort
            const aborted = new Promise((_, reject) => { rejectAbort = reject })
            const onAbort = () => rejectAbort(controller.signal.reason)
            controller.signal.addEventListener('abort', onAbort, { once: true })
            const check = () => {
                if (controller.signal.aborted) throw controller.signal.reason
                if (!session.isCurrent()) throw new RecognitionError('cancelled')
            }

            async function submit() {
                check()
                let token
                try {
                    token = await session.getIdToken()
                } catch {
                    check()
                    throw new RecognitionError('sign-in')
                }
                check()
                if (!token) throw new RecognitionError('sign-in')
                const body = new FormData()
                const extension = PHOTO_EXTENSIONS[photo.file.type]
                body.append('photo', photo.file, extension ? `photo.${extension}` : 'photo')
                let response
                try {
                    response = await fetchImpl(`${baseUrl}/recognize`, {
                        method: 'POST', body, headers: { Authorization: `Bearer ${token}` },
                        credentials: 'omit', redirect: 'error', signal: controller.signal,
                    })
                } catch {
                    check()
                    throw new RecognitionError('network')
                }
                check()
                if (!response.ok) throw new RecognitionError(STATUS_KINDS[response.status] ?? 'service')
                const payload = await response.json().catch(() => null)
                check()
                const items = parseRecognition(payload?.data)
                if (!items.length) throw new RecognitionError('no-food')
                if (items.some(({ photoIndex }) => photoIndex !== 0)) throw new RecognitionError('invalid-output')
                return items
            }

            try {
                return await Promise.race([aborted, submit()])
            } finally {
                clearTimeout(timer)
                signal?.removeEventListener('abort', cancel)
                controller.signal.removeEventListener('abort', onAbort)
            }
        },
    }
}
