/**
 * Any failure, turned into the one sentence and one next step a screen shows.
 */
import { NEXT_STEPS } from './next-steps'
import { AR_ERRORS, EN_ERRORS, GENERIC } from './sentences'
import type { ErrorLang } from './sentences'

export interface ErrorDescription {
  /** The server's code, or `UNKNOWN` when the failure did not carry one. */
  code: string
  /** False when this app has no sentence for the code. */
  known: boolean
  /** One short sentence: what went wrong. */
  sentence: string
  /** One short sentence: what to do about it. */
  next: string
  /** The two together, for a line that has room for both. */
  text: string
  /** The server's own id for the failed request, when it sent one. */
  requestId: string | null
}

function languageOf(lang: string | undefined): ErrorLang {
  return lang === 'en' ? 'en' : 'ar'
}

/**
 * Any failure, as the screen should say it.
 *
 * An `ApiError` carries the code the server chose; anything else is a bug or a
 * broken connection, and neither has words worth showing. Nothing here prints
 * the server's own sentence, so the Arabic screen cannot leak English.
 */
export function describeError(failure: unknown, lang?: string): ErrorDescription {
  const language = languageOf(lang)
  const code =
    typeof failure === 'object' && failure !== null && typeof (failure as { code?: unknown }).code === 'string'
      ? ((failure as { code: string }).code)
      : 'UNKNOWN'
  const details =
    typeof failure === 'object' && failure !== null && typeof (failure as { details?: unknown }).details === 'object'
      ? ((failure as { details?: Record<string, unknown> }).details ?? {})
      : {}
  const requestId = typeof details.requestId === 'string' && details.requestId !== '' ? details.requestId : null
  const table = language === 'ar' ? AR_ERRORS : EN_ERRORS
  const known = typeof table[code] === 'string'
  const sentence = known ? table[code] : GENERIC[language]
  const next = NEXT_STEPS[code]?.[language] ?? (language === 'ar' ? GENERIC_NEXT.ar : GENERIC_NEXT.en)
  return {
    code,
    known,
    sentence,
    next,
    text: oneParagraph(sentence, next),
    requestId,
  }
}

/**
 * The two lines, never the same instruction twice.
 *
 * Every sentence says what went wrong and every next step says what to do, and
 * for years a few of them said both: the screen read «حصل خطأ في السيرفر، جرّب
 * تاني. جرّب تاني، ولو اتكرر ابعت رقم الطلب للمسؤول» (owner, 2026-12-26, with a
 * photo of it). The sentences are trimmed so this cannot happen, and this guard
 * keeps it that way if one is written carelessly again: a next step already in
 * the sentence is not repeated.
 */
function oneParagraph(sentence: string, next: string): string {
  const trimmed = next.trim()
  if (trimmed === '') return sentence
  return sentence.includes(trimmed) ? sentence : `${sentence} ${trimmed}`
}

const GENERIC_NEXT = {
  ar: 'جرّب تاني، ولو المشكلة اتكررت ابعت رقم الطلب للمسؤول.',
  en: 'Try again; if it keeps happening, send the request id to the administrator.',
}

/** The sentence alone, which is what most lines need. */
export function errorSentence(failure: unknown, lang?: string): string {
  return describeError(failure, lang).sentence
}

/** The sentence and the next step, for a form that has the room. */
export function errorTextFor(failure: unknown, lang?: string): string {
  return describeError(failure, lang).text
}
