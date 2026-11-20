/**
 * Email and password checks for Log in and Create account (D-123). Frontend checks only:
 * the backend stays the authority (it may set its own password rules and reply with fieldErrors).
 * Passwords are never stored, logged or kept after a submit.
 */
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128
const EMAIL_MAX = 254
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateEmail(input) {
    const value = String(input ?? '').trim()
    if (!value) return { value: null, error: 'Enter your email address.' }
    if (value.length > EMAIL_MAX || !EMAIL_PATTERN.test(value)) return { value: null, error: 'Enter an email address like name@example.com.' }
    return { value: value.toLowerCase(), error: null }
}

export function validatePassword(input, { creating = false } = {}) {
    const value = String(input ?? '')
    if (!value) return { value: null, error: creating ? 'Create a password.' : 'Enter your password.' }
    if (creating && value.length < PASSWORD_MIN) return { value: null, error: `Use at least ${PASSWORD_MIN} characters.` }
    if (value.length > PASSWORD_MAX) return { value: null, error: `Use ${PASSWORD_MAX} characters or fewer.` }
    return { value, error: null }
}

/** @returns {{ value: { email, password } | null, errors: object }} */
export function validateCredentials({ email, password }, { creating = false } = {}) {
    const e = validateEmail(email)
    const p = validatePassword(password, { creating })
    const errors = {}
    if (e.error) errors.email = e.error
    if (p.error) errors.password = p.error
    return Object.keys(errors).length ? { value: null, errors } : { value: { email: e.value, password: p.value }, errors }
}
