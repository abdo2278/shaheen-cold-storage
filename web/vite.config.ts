/**
 * The phone app's build (plan section 4.1: React 19 + TypeScript + Vite PWA).
 *
 * The app lives in web/ and builds to dist-web/, which the API serves as static
 * files in production. base: '/' keeps the asset URLs absolute, because the
 * phone installs it at the root of the origin.
 */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'web',
  base: '/',
  plugins: [react()],
  build: {
    outDir: '../dist-web',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
    // The API runs on 3000 in development; the app talks to /api/v1 so the same
    // relative URLs work in production behind Caddy.
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false },
    },
  },
})
