/**
 * The interface's words, one file per area of the screen, one folder per
 * language.
 *
 * The words used to be one object holding both languages, so an Arabic-first
 * phone downloaded every English sentence before it could draw the home screen.
 * Each language is now its own file, fetched when it is needed: the language the
 * app starts in, and then the other one quietly, in the background, so the
 * switch is instant for anyone who presses it after the first seconds.
 *
 * `parity.test.ts` still walks both trees and fails when a key exists in one
 * language and not the other, which is the failure a person actually notices.
 */
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

export type Lang = 'ar' | 'en'

/** One fetch per language, and the fetch is remembered after it lands. */
const loaders: Record<Lang, () => Promise<Record<string, unknown>>> = {
  ar: () => import('./ar').then((module) => module.arTranslation),
  en: () => import('./en').then((module) => module.enTranslation),
}

/** The other language, for the switch and the background preload. */
export function otherLanguage(lang: string): Lang {
  return lang === 'ar' ? 'en' : 'ar'
}

/** Loads a language into i18next if it is not there yet. Safe to call twice. */
export async function ensureLanguage(lang: Lang): Promise<void> {
  if (i18next.hasResourceBundle(lang, 'translation')) return
  const translation = await loaders[lang]()
  i18next.addResourceBundle(lang, 'translation', translation, true, true)
}

/** Fetches a language without waiting: the switch finds it ready later. */
export function preloadLanguage(lang: Lang): void {
  void ensureLanguage(lang).catch(() => undefined)
}

/**
 * Starts i18next in one language, before the first screen draws.
 *
 * `fallbackLng` is the same language, not English: the two languages are held to
 * the same keys by the parity test, so a fallback to English could only ever
 * leak an English sentence onto an Arabic screen.
 */
export async function startI18n(lang: Lang): Promise<typeof i18next> {
  const translation = await loaders[lang]()
  await i18next.use(initReactI18next).init({
    resources: { [lang]: { translation } },
    lng: lang,
    fallbackLng: lang,
    interpolation: { escapeValue: false },
  })
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  return i18next
}

export default i18next
