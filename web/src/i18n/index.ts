/**
 * The interface's words, one file per area of the screen.
 *
 * Every label lives in `ar/` and `en/` beside each other, the same key path in
 * both: `parity.test.ts` walks the two trees and fails when a key exists in one
 * language and not the other, which is the failure a person actually notices (a
 * screen with a blank label in English and the Arabic showing through).
 *
 * This file is the assembly: it merges the areas into the resource object i18next
 * is started with, and it is the only place that knows which areas exist.
 */
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { arShell } from './ar/shell'
import { arPermits } from './ar/permits'
import { arStock } from './ar/stock'
import { arFlow } from './ar/flow'
import { arCounts } from './ar/counts'
import { arReports } from './ar/reports'
import { arAdmin } from './ar/admin'
import { arPeople } from './ar/people'
import { arImport } from './ar/import'
import { arBell } from './ar/bell'
import { arErrors } from './ar/errors'
import { enShell } from './en/shell'
import { enPermits } from './en/permits'
import { enStock } from './en/stock'
import { enFlow } from './en/flow'
import { enCounts } from './en/counts'
import { enReports } from './en/reports'
import { enAdmin } from './en/admin'
import { enPeople } from './en/people'
import { enImport } from './en/import'
import { enBell } from './en/bell'
import { enErrors } from './en/errors'

export const resources = {
  ar: {
    translation: {
      ...arShell,
      ...arPermits,
      ...arStock,
      ...arFlow,
      ...arCounts,
      ...arReports,
      ...arAdmin,
      ...arPeople,
      ...arImport,
      ...arBell,
      ...arErrors,
    },
  },
  en: {
    translation: {
      ...enShell,
      ...enPermits,
      ...enStock,
      ...enFlow,
      ...enCounts,
      ...enReports,
      ...enAdmin,
      ...enPeople,
      ...enImport,
      ...enBell,
      ...enErrors,
    },
  },
}

export type Lang = keyof typeof resources

export function startI18n(lang: Lang) {
  void i18next.use(initReactI18next).init({
    resources,
    lng: lang,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  })
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  return i18next
}

export default i18next
