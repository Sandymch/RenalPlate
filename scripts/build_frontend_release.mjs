import { build } from 'vite'

// Use the same production configuration as npm run build on static hosts.
await build({ mode: 'production' })
