import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Everything under /api is forwarded to the Hono bridge, so the browser
    // only ever talks to one origin. No CORS setup needed.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})
