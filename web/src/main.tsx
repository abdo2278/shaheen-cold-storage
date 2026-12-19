/**
 * Entry point. Picks the language: the URL (?lang=ar|en), then the choice saved
 * by the language button, then Arabic. Mounts the app and registers the shell worker.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { otherLanguage, preloadLanguage, startI18n, type Lang } from './i18n'
import { ToastProvider } from './ui/index'
import './styles/index.css'

const asked = new URLSearchParams(window.location.search).get('lang')
let saved: string | null = null
try {
  saved = window.localStorage.getItem('shaheen.lang')
} catch {
  saved = null
}
// Arabic is the language of the product: it is the default unless the URL or the
// user's saved choice says English.
const pick = (value: string | null) => (value === 'ar' || value === 'en' ? value : null)
const startLang = (pick(asked) ?? pick(saved) ?? 'ar') as Lang

void startI18n(startLang).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StrictMode>,
  )

  // The other language is fetched while the first screen is being read, so the
  // switch is instant for anyone who presses it after the first seconds. When
  // the browser has no idle callback, a short timer does the same job.
  const preload = () => preloadLanguage(otherLanguage(startLang))
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(preload, { timeout: 3000 })
  else window.setTimeout(preload, 1500)
})

/*
 * The service worker belongs to the built app, never to the dev server.
 *
 * On 127.0.0.1:5173 it cached the modules Vite serves (/src/*.ts) and answered
 * them cache-first, so after the code moved - src/api.ts becoming src/api/ - a
 * returning browser was handed the old module graph: session.ts asked for
 * /src/api.ts, which no longer exists, and the app died with "does not provide
 * an export named 'MOCKS_ENABLED'" on a blank page (owner, 2026-12-19).
 *
 * A dev session therefore never registers it, and if an earlier one did, this
 * removes it and its cache once, then reloads so the next load is honest.
 */
if ('serviceWorker' in navigator && __SHAHEEN_DEV__) {
  void (async () => {
    const registrations = await navigator.serviceWorker.getRegistrations()
    const names = (await caches.keys()).filter((name) => name.startsWith('shaheen-shell-'))
    if (registrations.length === 0 && names.length === 0) return
    await Promise.all(registrations.map((registration) => registration.unregister()))
    await Promise.all(names.map((name) => caches.delete(name)))
    if (window.sessionStorage.getItem('shaheen.dev-sw-cleared') === null) {
      window.sessionStorage.setItem('shaheen.dev-sw-cleared', '1')
      window.location.reload()
    }
  })()
} else if ('serviceWorker' in navigator && !new URLSearchParams(window.location.search).has('mock')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').then((registration) => {
      const notifyUpdate = () => window.dispatchEvent(new CustomEvent('shaheen:sw-update'))
      if (registration.waiting !== null && navigator.serviceWorker.controller !== null) {
        notifyUpdate()
      }
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing
        if (worker === null) return
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller !== null) {
            notifyUpdate()
          }
        })
      })
    })
  })
}
