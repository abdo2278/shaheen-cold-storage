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

if ('serviceWorker' in navigator && !new URLSearchParams(window.location.search).has('mock')) {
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
