import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import { productionSettings } from './vite-plugins/productionSettings.js'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import learnContentGate from './vite-plugins/learnContentGate.js'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // same rule as learnPreview in src/services/learn/index.js: dev server, or VITE_LEARN_PREVIEW=true
  const production = command === 'build' && mode === 'production'
  const env = production ? productionSettings() : loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_')
  const learnPreview = command === 'serve' || env.VITE_LEARN_PREVIEW === 'true'

  return {
    // Only expose the validated file. Shell variables and .env.local must not shadow it.
    ...(production ? {
      envDir: false,
      envPrefix: [],
      define: Object.fromEntries(Object.entries(env).map(([key, value]) =>
        [`import.meta.env.${key}`, JSON.stringify(value)])),
    } : {}),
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
