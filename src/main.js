import { createApp } from 'vue'
import App from './App.vue'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './assets/theme.css'
import 'primeicons/primeicons.css'
import router from './router'

const app = createApp(App)

app.use(router)

app.mount('#app')
