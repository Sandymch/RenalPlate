/**
 * Explore Food "Save for later" list (DH-REC-001 §11; D-135).
 *
 * Kept in this browser, under the mode's own key (personal or demo), until the teammate's
 * contract for account bookmarks exists. Only the stable item id and when it was saved are
 * kept, so a saved item always shows the latest published version, or "not available" when it
 * is withdrawn or waiting to be checked again (§11.5). Saving never touches Food Log, totals
 * or goals. `storage` is injectable (localStorage-like) for Node tests.
 */
const MAX_SAVED = 200

function read(storage, key) {
    try {
        const data = JSON.parse(storage.getItem(key) ?? 'null')
        return Array.isArray(data?.items) ? data.items.filter((i) => typeof i?.itemId === 'string' && i.itemId) : []
    } catch {
        return []
    }
}

function write(storage, key, items) {
    storage.setItem(key, JSON.stringify({ version: 1, items }))
}

export const loadSavedFoods = (storage, { key }) => read(storage, key)

/** Adds the item to the front (newest first). Saving twice keeps one entry. Throws if the browser refuses. */
export function saveFood(storage, itemId, { key, now = () => new Date().toISOString() }) {
    const items = read(storage, key).filter((i) => i.itemId !== itemId)
    const next = [{ itemId: String(itemId), savedAt: now() }, ...items].slice(0, MAX_SAVED)
    write(storage, key, next)
    return next
}

/** Removes the item. Throws if the browser refuses. */
export function removeSavedFood(storage, itemId, { key }) {
    const next = read(storage, key).filter((i) => i.itemId !== itemId)
    write(storage, key, next)
    return next
}
