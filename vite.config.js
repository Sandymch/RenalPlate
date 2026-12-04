import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import learnContentGate from './vite-plugins/learnContentGate.js'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // same rule as learnPreview in src/services/learn/index.js: dev server, or VITE_LEARN_PREVIEW=true
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_')
  const learnPreview = command === 'serve' || env.VITE_LEARN_PREVIEW === 'true'

  return {
    plugins: [
      vue(),
      vueDevTools(),
      // normal builds ship no unreviewed Learning articles or comic pictures (D-160)
      learnContentGate({ preview: learnPreview }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  }
})
