/**
 * What a screen says when the server refuses, in the reader's language.
 *
 * The server writes its messages in English because they also go to the log and
 * to whoever runs the database. A storekeeper reads Arabic, so the code is what
 * the screen speaks from, never the sentence that arrived: `describeError` turns
 * any failure into one short sentence and one suggested next step, and an
 * unknown code becomes a generic sentence with the request id underneath, which
 * is the one thing that lets the office find the entry in the log.
 *
 * This file owns the error vocabulary. `i18n.ts` spreads both objects into its
 * `errors` namespace, so `t('errors.PERMIT_DUPLICATE')` and `describeError` say
 * the same thing, and there is one place to add a code.
 */

export { ERROR_CODES } from './codes'
export { NEXT_STEPS } from './next-steps'
export { GENERIC, AR_ERRORS, EN_ERRORS } from './sentences'
export type { ErrorLang } from './sentences'
export { describeError, errorSentence, errorTextFor } from './describe'
export type { ErrorDescription } from './describe'
