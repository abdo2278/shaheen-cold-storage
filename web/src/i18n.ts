/**
 * The interface's words, assembled in `./i18n/`.
 *
 * This path used to hold one four-and-a-half-thousand-line file. It is now a
 * re-export, so every existing `from './i18n'` keeps working and there is one
 * obvious place to look for a string: `web/src/i18n/ar/<area>.ts` and the file of
 * the same name in `en/`.
 */
export * from './i18n/index'
export { default } from './i18n/index'
