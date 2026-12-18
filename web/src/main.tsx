/**
 * Entry point. Picks the language: the URL (?lang=ar|en), then the choice saved
 * by the language button, then Arabic. Mounts the app and registers the shell worker.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { startI18n, type Lang } from './i18n'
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
startI18n((pick(asked) ?? pick(saved) ?? 'ar') as Lang)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
)

if ('serviceWorker' in navigator && !new URLSearchParams(window.location.search).has('mock')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js')
  })
}
