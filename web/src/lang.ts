/**
 * Changing the language without leaving the page.
 *
 * The switch used to write the choice and then reload the window. A reload
 * re-runs the session restore, and on an install served over plain http the
 * refresh cookie is not stored, so every language change asked the office to
 * sign in again (owner, 2026-12-14). The resources are all in memory already,
 * so the language changes in place and nothing else is lost.
 */
import type { i18n as I18n } from 'i18next'

export const LANG_KEY = 'shaheen.lang'

export function applyLanguage(lang: 'ar' | 'en'): void {
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
}

export function switchLanguage(i18n: I18n): void {
  const next = i18n.language === 'ar' ? 'en' : 'ar'
  try {
    window.localStorage.setItem(LANG_KEY, next)
  } catch {
    // A browser with storage off keeps the choice for this visit only.
  }
  void i18n.changeLanguage(next)
  applyLanguage(next)
}
