import { createApp, watch } from 'vue'
import App from './App.vue'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './assets/theme.css'
import './assets/forms.css' // shared form and message styles (D-063, D-086)
import 'primeicons/primeicons.css'
import router from './router'
import { auth, storage } from './api/index.js'
import { checkSession } from './auth/sessionCheck.js'

import { MODE_KEY, LOCAL_PROFILE_KEY, ACCOUNT_SESSION_KEY } from './prototype/dataScope.js'

// another tab switched between personal and demo, left the profile or logged out: reload so this tab
// never keeps showing data from the other mode (DH-ACC-002)
window.addEventListener('storage', (event) => {
    if ([MODE_KEY, LOCAL_PROFILE_KEY].includes(event.key) || (!auth.available && event.key === ACCOUNT_SESSION_KEY) || event.key === null) window.location.reload()
})

const app = createApp(App)

// with the server, ask once who is signed in before the first screen (D-124), so the router's first
// decision uses the server's answer; mock mode starts at once
const ready = auth.available ? checkSession({ auth, storage }) : Promise.resolve()
ready.finally(() => {
    app.use(router)
    app.mount('#app')
    if (auth.available) {
        const stop = watch(() => auth.account.value?.uid, (uid, previousUid) => {
            if (!previousUid || uid === previousUid) return
            const { path, query, hash } = router.currentRoute.value
            void router.replace({ path, query, hash, force: true })
        })
        app.onUnmount(() => {
            stop()
            auth.dispose()
        })
    }
})
