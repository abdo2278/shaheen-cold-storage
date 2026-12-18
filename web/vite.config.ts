/**
 * The phone app's build (plan section 4.1: React 19 + TypeScript + Vite PWA).
 *
 * The app lives in web/ and builds to dist-web/, which the API serves as static
 * files in production. base: '/' keeps the asset URLs absolute, because the
 * phone installs it at the root of the origin.
 */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => ({
  root: 'web',
  base: '/',
  plugins: [react()],
  define: {
    // The mock fixtures answer under the dev server and never in a build. As a
    // literal the bundler can drop `if (__SHAHEEN_DEV__ && isMock())` and the
    // fixtures it reads, so the demo data is not in the download the office gets.
    __SHAHEEN_DEV__: JSON.stringify(command === 'serve'),
  },
  build: {
    outDir: '../dist-web',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // React and the translation runtime change far less often than the app
        // does. Given their own files, a new build only replaces the app chunk
        // and a returning phone keeps the two vendors it already has.
        // React and the translation runtime change far less often than the app
        // does. Given their own files, a new build only replaces the app chunk
        // and a returning phone keeps the two vendors it already has.
        manualChunks(id: string) {
          if (id.includes('/node_modules/react-dom/') || id.includes('/node_modules/react/') || id.includes('/node_modules/scheduler/')) {
            return 'react'
          }
          if (id.includes('/node_modules/i18next') || id.includes('/node_modules/react-i18next') || id.includes('/node_modules/@babel/runtime')) {
            return 'i18n'
          }
          return undefined
        },
      },
    },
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
}))
