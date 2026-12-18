/**
 * The import screen's small helpers: a file size, a refusal in the reader's
 * language, and a check's one-line comparison.
 */
import { ApiError } from '../api'
import { errorTextFor } from '../error-messages'

export function kilobytes(bytes: number): string {
  if (bytes <= 0) return '—'
  return `${Math.round(bytes / 1024)} KB`
}

/** A refusal in the reader's language: the server's code, never its raw body. */
export function failureText(failure: unknown, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (failure instanceof ApiError) {
    const known = t(`import.err.${failure.code}`, { ...failure.details, defaultValue: '' })
    return known === '' ? t('import.err.generic') : known
  }
  return errorTextFor(failure)
}

/** The check's one-line comparison in the language on screen. */
export function checkLine(
  check: { detail?: string | null; detailAr?: string | null; ar?: { expected: string; actual: string } },
  arabic: boolean,
): string | null {
  if (arabic) {
    const value = check.detailAr ?? (check.ar === undefined ? null : `${check.ar.expected} | ${check.ar.actual}`)
    return value ?? check.detail ?? null
  }
  return check.detail ?? null
}
