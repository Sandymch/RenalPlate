import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore'
import { getFirebaseDb } from '../firebase/init.js'
import { checkSavedLimit } from '../services/explore/savedLimit.js'

// One ordered list per account. Read it again on each transaction retry so two
// devices cannot claim the last slot or replace one another's saved items.
export function createFirestoreExploreSavedApi({ auth, db = getFirebaseDb() }) {
    function connect(uid, receive, failed) {
        const session = auth.captureSession(uid)
        const ref = doc(db, 'users', uid, 'settings', 'savedExploreItems')
        // A cache event often precedes the initial server result even when online.
        let confirmed = false
        let timer
        const unsubscribe = onSnapshot(ref, { includeMetadataChanges: true }, (snapshot) => {
            if (!session.isCurrent() || snapshot.metadata.hasPendingWrites) return
            if (snapshot.metadata.fromCache) {
                if (confirmed || globalThis.navigator?.onLine === false) receive(null)
                else timer ??= setTimeout(() => { if (session.isCurrent()) receive(null) }, 5000)
                return
            }
            clearTimeout(timer)
            confirmed = true
            receive((snapshot.data()?.itemIds ?? []).map((itemId) => ({ itemId })))
        }, () => {
            clearTimeout(timer)
            if (session.isCurrent()) failed()
        })

        function stop() {
            clearTimeout(timer)
            unsubscribe()
        }

        async function change(id, removing) {
            const attempt = () => runTransaction(db, async (tx) => {
                if (!session.isCurrent()) throw new Error('Account changed')
                const snapshot = await tx.get(ref)
                if (!session.isCurrent()) throw new Error('Account changed')
                const ids = snapshot.data()?.itemIds ?? []
                if (removing ? !ids.includes(id) : ids.includes(id)) return
                if (!removing) checkSavedLimit(ids.length)
                const itemIds = removing ? ids.filter((key) => key !== id) : [id, ...ids]
                tx.set(ref, { itemIds, updatedAt: serverTimestamp() })
            })

            try {
                await attempt()
            } catch (error) {
                // A competing commit can make our proposed list fail the one-item
                // Rules check before Firestore reports a retryable conflict. Re-read
                // once in a fresh transaction; genuine access errors still propagate.
                if (error.code !== 'permission-denied' || !session.isCurrent()) throw error
                await attempt()
            }
        }

        return { stop, change, isCurrent: session.isCurrent }
    }

    return { connect, subscribe: auth.subscribeToSession }
}
