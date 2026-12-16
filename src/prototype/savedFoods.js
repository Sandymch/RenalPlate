/**
 * Explore Food "Save for later" list (DH-REC-001 §11; D-135).
 *
 * Local and Demo lists have separate browser keys. Only the stable item id and save time are
 * kept, so a saved item always shows the latest published version, or "not available" when it
 * is withdrawn or waiting to be checked again (§11.5). Saving never touches Food Log, totals
 * or goals. `storage` is injectable (localStorage-like) for Node tests.
 */
import { checkSavedLimit } from '../services/explore/savedLimit.js'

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
    checkSavedLimit(items.length)
    const next = [{ itemId: String(itemId), savedAt: now() }, ...items]
    write(storage, key, next)
    return next
}

/** Removes the item. Throws if the browser refuses. */
export function removeSavedFood(storage, itemId, { key }) {
    const next = read(storage, key).filter((i) => i.itemId !== itemId)
    write(storage, key, next)
    return next
}

// Serialize read-modify-write across tabs when Web Locks are available.
// Explicit add/remove intent prevents stale clicks from toggling the opposite way.
export function localSavedApi(storage, key) {
    return {
        subscribe(listener) {
            listener(key)
            return () => {}
        },
        writeError: 'This could not be changed in this browser. Private browsing or full storage can cause this.',
        connect(_, receive) {
            let active = true
            const refresh = () => receive(read(storage, key))
            const sync = (event) => {
                if (!event.key || event.key === key) refresh()
            }
            refresh()
            globalThis.addEventListener?.('storage', sync)
            return {
                isCurrent: () => active,
                stop() {
                    active = false
                    globalThis.removeEventListener?.('storage', sync)
                },
                change(id, removing) {
                    function apply() {
                        if (!active) return
                        const items = read(storage, key)
                        const exists = items.some((item) => item.itemId === id)
                        if (removing ? !exists : exists) {
                            receive(items)
                            return
                        }
                        try {
                            receive(removing ? removeSavedFood(storage, id, { key }) : saveFood(storage, id, { key }))
                        } catch (error) {
                            refresh()
                            throw error
                        }
                    }
                    const locks = globalThis.window?.navigator.locks
                    return locks ? locks.request(key, apply) : apply()
                },
            }
        },
    }
}
