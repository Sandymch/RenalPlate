/**
 * Unique IDs that work everywhere: crypto.randomUUID needs a secure context (HTTPS or localhost),
 * so phones testing over LAN http need a fallback (architecture review R4).
 * Pure: no Vue; works in browsers and Node.
 */
export function createId() {
    const cryptoApi = globalThis.crypto
    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()
    return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
