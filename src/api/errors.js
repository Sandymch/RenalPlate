/** Error shape shared by the mock and the future HTTP backend (API contract v0, §4.1). */
export class ApiError extends Error {
    constructor({ code, status, message, fieldErrors = null, details = null }) {
        super(message)
        this.details = details
        this.name = 'ApiError'
        this.code = code
        this.status = status
        this.fieldErrors = fieldErrors
    }
}

export const validationFailed = (fieldErrors, message = 'Check the highlighted fields.') =>
    new ApiError({ code: 'VALIDATION_FAILED', status: 422, message, fieldErrors })
export const notFound = (message) => new ApiError({ code: 'NOT_FOUND', status: 404, message })
export const conflict = (message, details = null) => new ApiError({ code: 'CONFLICT', status: 409, message, details })
export const unavailable = (message = 'Saving is not available right now. Try again.') =>
    new ApiError({ code: 'UNAVAILABLE', status: 503, message })
