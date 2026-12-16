export const MAX_SAVED = 5
export const SAVED_LIMIT_MESSAGE = 'You can save up to 5 items. Remove one to save another.'

export function checkSavedLimit(count) {
    if (count >= MAX_SAVED) throw new Error(SAVED_LIMIT_MESSAGE)
}
