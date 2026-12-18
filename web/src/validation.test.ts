/**
 * The two checks a form makes before it sends anything.
 *
 * A wrong date and a quantity with too many decimals are the two refusals the
 * server sends back as a code with no field on it, so catching them here is what
 * lets the screen point at the field instead of printing a code.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { dateIssue, isCalendarDate, isValid, quantityIssue } from './validation'

test('a real day passes, in Latin and in Arabic-Indic digits', () => {
  assert.equal(isCalendarDate('2026-12-18'), true)
  assert.equal(isCalendarDate('٢٠٢٦-١٢-١٨'), true)
  assert.equal(isCalendarDate('2024-02-29'), true)
})

test('a day that does not exist is refused', () => {
  assert.equal(isCalendarDate('2026-02-29'), false)
  assert.equal(isCalendarDate('2026-02-30'), false)
  assert.equal(isCalendarDate('2026-13-01'), false)
  assert.equal(isCalendarDate('2026-00-10'), false)
  assert.equal(isCalendarDate('2026-04-31'), false)
  assert.equal(isCalendarDate('18-12-2026'), false)
  assert.equal(isCalendarDate('2026-1-8'), false)
  assert.equal(isCalendarDate(''), false)
})

test('a date is required unless the caller says otherwise', () => {
  assert.equal(dateIssue(''), 'missing')
  assert.equal(dateIssue('', { required: false }), null)
  assert.equal(dateIssue('2026-12-18'), null)
  assert.equal(dateIssue('2026-12-32'), 'invalid')
})

test('a quantity takes at most three decimals', () => {
  assert.equal(quantityIssue('12'), null)
  assert.equal(quantityIssue('12.5'), null)
  assert.equal(quantityIssue('12.125'), null)
  assert.equal(quantityIssue('١٢٫٥'), null)
  assert.equal(quantityIssue('1,200.5'), null)
  assert.equal(quantityIssue('12.1255'), 'tooManyDecimals')
  assert.equal(quantityIssue('0.0001'), 'tooManyDecimals')
})

test('zero, negative and non-numbers are told apart', () => {
  assert.equal(quantityIssue('0'), 'zero')
  assert.equal(quantityIssue('0', { allowZero: true }), null)
  assert.equal(quantityIssue('-3'), 'negative')
  assert.equal(quantityIssue('-3', { allowNegative: true }), null)
  assert.equal(quantityIssue('abc'), 'notNumber')
  assert.equal(quantityIssue('-'), 'notNumber')
  assert.equal(quantityIssue(''), 'missing')
  assert.equal(quantityIssue('', { required: false }), null)
})

test('a form is valid only when nothing is set', () => {
  assert.equal(isValid({ a: null, b: undefined, c: '' }), true)
  assert.equal(isValid({ a: 'x' }), false)
})
