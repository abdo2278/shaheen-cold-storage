/**
 * Entry point. Picks the language from the URL (?lang=ar|en) and falls back to
 * the phone's own language, then mounts the app and registers the shell worker.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { startI18n, type Lang } from './i18n'
import './styles.css'

const asked = new URLSearchParams(window.location.search).get('lang')
const browser: Lang = navigator.language.startsWith('ar') ? 'ar' : 'en'
startI18n((asked === 'ar' || asked === 'en' ? asked : browser) as Lang)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ('serviceWorker' in navigator && !new URLSearchParams(window.location.search).has('mock')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js')
  })
}
