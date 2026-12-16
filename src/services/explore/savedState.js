import { computed, ref } from 'vue'
import { SAVED_LIMIT_MESSAGE } from './savedLimit.js'

const offline = 'You’re offline. Reconnect to update your saved items.'
const loadError = 'We couldn’t load your saved items. Please try again.'

// Each subscription owns its pending operations. Reconnecting, including a
// same-UID sign-in, invalidates all earlier callbacks and feedback.
export function createSavedState(api) {
    const savedEntries = ref([])
    const pending = ref(new Set())
    const feedback = ref('')
    const feedbackError = ref(false)
    const phase = ref('loading')
    let connection
    let generation = 0

    function notify(message, error = false) {
        feedback.value = message
        feedbackError.value = error
    }

    function connect(uid) {
        const current = ++generation
        connection?.stop()
        connection = null
        savedEntries.value = []
        pending.value.clear()
        phase.value = uid ? 'loading' : 'signed-out'
        notify(uid ? 'Loading saved items…' : 'Please sign in again to access your saved items.')
        if (!uid) return
        function failed() {
            if (current !== generation) return
            phase.value = 'failed'
            notify(loadError, true)
        }
        try {
            connection = api.connect(uid, (entries) => {
                if (current !== generation) return
                if (entries === null) {
                    phase.value = 'offline'
                    notify(offline, true)
                    return
                }
                if (phase.value !== 'ready') notify('')
                phase.value = 'ready'
                savedEntries.value = entries
            }, failed)
        } catch {
            failed()
        }
    }

    let unsubscribe
    function start() {
        unsubscribe?.()
        unsubscribe = api.subscribe(connect)
    }

    const ready = computed(() => phase.value === 'ready')
    const isSaved = (id) => savedEntries.value.some((entry) => entry.itemId === id)
    const busy = (id) => pending.value.has(id)
    async function toggleSaved(id, removing = isSaved(id)) {
        if (!ready.value || busy(id) || !connection?.isCurrent()) return
        const current = generation
        const active = connection
        pending.value.add(id)
        notify('')
        try {
            await active.change(id, removing)
            if (current === generation && active.isCurrent() && ready.value) {
                notify(removing ? 'Removed from saved items' : 'Saved for later')
            }
        } catch (error) {
            if (current !== generation || !active.isCurrent() || !ready.value) return
            const failure = removing ? 'We couldn’t remove this item. Please try again.' : 'We couldn’t save this item. Please try again.'
            notify(error.message === SAVED_LIMIT_MESSAGE ? SAVED_LIMIT_MESSAGE : api.writeError ?? failure, true)
        } finally {
            if (current === generation) pending.value.delete(id)
        }
    }

    function stop() {
        unsubscribe?.()
        unsubscribe = null
        connect(null)
    }

    return { start, stop, savedEntries, isSaved, toggleSaved, busy, ready, phase, feedback, feedbackError }
}
