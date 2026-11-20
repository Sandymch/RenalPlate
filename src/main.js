import { createApp } from 'vue'
import App from './App.vue'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './assets/theme.css'
import './assets/forms.css' // shared form and message styles (D-063, D-086)
import 'primeicons/primeicons.css'
import router from './router'

import { MODE_KEY, LOCAL_PROFILE_KEY } from './prototype/dataScope.js'

// another tab switched between personal and demo, or left the profile: reload so this tab
// never keeps showing data from the other mode (DH-ACC-002)
window.addEventListener('storage', (event) => {
    if (event.key === MODE_KEY || event.key === LOCAL_PROFILE_KEY || event.key === null) window.location.reload()
})

const app = createApp(App)

app.use(router)

app.mount('#app')
