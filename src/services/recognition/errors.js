/**
 * Recognition failures as user-facing kinds (DH-SPEC-001 §9.7). The UI never shows raw model
 * output or infrastructure messages.
 */
export class RecognitionError extends Error {
    constructor(kind, detail = '') {
        super(detail || kind)
        this.name = 'RecognitionError'
        this.kind = kind // timeout | invalid-output | service | cancelled | too-large | unsupported | unreadable | network
    }
}

const MESSAGES = Object.freeze({
    'sign-in': 'Sign in again to analyse this photo.',
    timeout: 'This photo took too long to analyse.',
    'invalid-output': 'The suggestions for this photo could not be used.',
    'no-food': 'No food detected.',
    service: 'Photo analysis is not available right now.',
    network: 'Photo analysis could not be reached. Check your connection.',
    cancelled: 'Analysis was cancelled.',
    'too-large': 'This photo is too large to analyse. Try a smaller photo.',
    unsupported: 'This photo format can’t be analysed. Use a JPEG, PNG or WebP photo.',
    unreadable: 'This photo could not be read. Try another photo.',
})

/** Plain words for a failure; retrying makes sense for every kind except a bad file. */
export function failureText(kind) {
    return MESSAGES[kind] ?? MESSAGES.service
}
export const canRetry = (kind) => !['too-large', 'unsupported', 'unreadable', 'sign-in', 'no-food'].includes(kind)
