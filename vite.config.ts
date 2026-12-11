import react from '@vitejs/plugin-react'
import { defineConfig, type ProxyOptions } from 'vite'

// Bulgaria's National Access Point for transport data sends no CORS header, so the browser asks it
// through the dev/preview server (src/transit/liveVehicles.ts). Only the request path is forwarded.
const proxy: Record<string, ProxyOptions> = {
  '/bgnap-api': {
    target: 'https://sipbg.gov.bg',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/bgnap-api/, '/bgnap/portal/api/catalog'),
    headers: { 'User-Agent': 'dobrich-pulse (public transport map)' },
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
})
