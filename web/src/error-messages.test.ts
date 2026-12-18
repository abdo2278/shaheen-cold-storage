/**
 * The error vocabulary, checked rather than trusted.
 *
 * A code the API can answer with but this file has no sentence for is a screen
 * that shows an unknown-error line to a storekeeper; a code with a sentence but
 * no next step is a dead end. Both are cheap to catch here.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  AR_ERRORS,
  EN_ERRORS,
  ERROR_CODES,
  NEXT_STEPS,
  describeError,
  errorSentence,
  errorTextFor,
} from './error-messages'

const ARABIC = /[\u0600-\u06FF]/

test('every code has a sentence in both languages', () => {
  for (const code of ERROR_CODES) {
    const ar = AR_ERRORS[code]
    const en = EN_ERRORS[code]
    assert.equal(typeof ar, 'string', `${code} has no Arabic sentence`)
    assert.equal(typeof en, 'string', `${code} has no English sentence`)
    assert.ok(ar.trim().length > 0, `${code} Arabic sentence is empty`)
    assert.ok(en.trim().length > 0, `${code} English sentence is empty`)
    assert.ok(ARABIC.test(ar), `${code} Arabic sentence is not Arabic: ${ar}`)
  }
})

test('every code has a next step in both languages', () => {
  for (const code of ERROR_CODES) {
    const step = NEXT_STEPS[code]
    assert.ok(step !== undefined, `${code} has no next step`)
    assert.ok(step.ar.trim().length > 0, `${code} next step is empty in Arabic`)
    assert.ok(step.en.trim().length > 0, `${code} next step is empty in English`)
    assert.ok(ARABIC.test(step.ar), `${code} Arabic next step is not Arabic`)
  }
})

test('the list of codes has no duplicates and covers the brief', () => {
  assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length)
  for (const code of [
    'VALIDATION_FAILED',
    'PERMIT_DUPLICATE',
    'BATCH_EXPIRED',
    'ALREADY_REVERSED',
    'ALREADY_DECIDED',
    'LAST_ADMIN',
    'WAREHOUSE_NOT_ASSIGNED',
    'RATE_LIMITED',
    'RETRY_LATER',
    'INTERNAL',
    'DB_UNAVAILABLE',
    'PASSWORD_CHANGE_REQUIRED',
    'TOKEN_REUSE',
    'REFRESH_EXPIRED',
  ]) {
    assert.ok(ERROR_CODES.includes(code), `${code} is missing from ERROR_CODES`)
  }
})

test('a known code says its own sentence and next step', () => {
  const failure = { code: 'PERMIT_DUPLICATE', status: 409, details: {} }
  const arabic = describeError(failure, 'ar')
  assert.equal(arabic.known, true)
  assert.equal(arabic.sentence, AR_ERRORS.PERMIT_DUPLICATE)
  assert.equal(arabic.next, NEXT_STEPS.PERMIT_DUPLICATE?.ar)
  assert.ok(arabic.text.includes(arabic.sentence) && arabic.text.includes(arabic.next))
  const english = describeError(failure, 'en')
  assert.equal(english.sentence, EN_ERRORS.PERMIT_DUPLICATE)
})

test('an unknown code never shows the words that arrived', () => {
  const failure = { code: 'SOMETHING_NEW', status: 500, details: { requestId: 'req-42' } }
  const described = describeError(failure, 'ar')
  assert.equal(described.known, false)
  assert.equal(described.requestId, 'req-42')
  assert.ok(!described.text.includes('SOMETHING_NEW'))
  assert.ok(ARABIC.test(described.sentence))
})

test('a plain failure is generic, and keeps the request id when there is one', () => {
  const described = describeError(new Error('connect ECONNREFUSED 127.0.0.1:5432'), 'en')
  assert.equal(described.code, 'UNKNOWN')
  assert.equal(described.known, false)
  assert.ok(!described.text.includes('ECONNREFUSED'))
  assert.equal(described.requestId, null)
  assert.equal(errorSentence(new Error('x'), 'en'), described.sentence)
  assert.ok(errorTextFor(new Error('x'), 'en').includes(described.next))
})

test('the language defaults to Arabic, which is the product language', () => {
  const described = describeError({ code: 'NOT_FOUND', details: {} })
  assert.equal(described.sentence, AR_ERRORS.NOT_FOUND)
})
