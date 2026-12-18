/**
 * Changing the language without leaving the page.
 *
 * The switch used to write the choice and then reload the window. A reload
 * re-runs the session restore, and on an install served over plain http the
 * refresh cookie is not stored, so every language change asked the office to
 * sign in again (owner, 2026-12-14). Nothing reloads now.
 *
 * The other language arrives in the background right after the first screen
 * draws, so the switch is instant for anyone who presses it after the first
 * seconds. If it is pressed before that text has landed, the screen shows the
 * same skeleton a list shows while it loads, rather than a blank or a jump: the
 * words have to be in hand before the switch can be made.
 */
import type { i18n as I18n } from 'i18next'
import { ensureLanguage, otherLanguage } from './i18n'

export const LANG_KEY = 'shaheen.lang'

export function applyLanguage(lang: 'ar' | 'en'): void {
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
}

/*
 * Whether a switch is waiting for the other language's text. The screen reads
 * this through `useSyncExternalStore`, so the skeleton appears the moment the
 * switch starts and goes when the words are in.
 */
let switching = false
const listeners = new Set<() => void>()

export function subscribeSwitching(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isSwitching(): boolean {
  return switching
}

function setSwitching(value: boolean): void {
  if (switching === value) return
  switching = value
  for (const listener of listeners) listener()
}

export async function switchLanguage(i18n: I18n): Promise<void> {
  const next = otherLanguage(i18n.language)
  try {
    window.localStorage.setItem(LANG_KEY, next)
  } catch {
    // A browser with storage off keeps the choice for this visit only.
  }
  if (i18n.hasResourceBundle(next, 'translation')) {
    await i18n.changeLanguage(next)
    applyLanguage(next)
    return
  }
  setSwitching(true)
  try {
    await ensureLanguage(next)
    await i18n.changeLanguage(next)
    applyLanguage(next)
  } finally {
    setSwitching(false)
  }
}
