/**
 * The digit rules a storekeeper's keyboard depends on.
 *
 * A phone set to Arabic sends ٢٥, not 25; the API takes a decimal with at most
 * three places. Both conversions are pure, so they are tested here rather than
 * through a screen.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normaliseQuantity, toLatinDigits } from './digits'

test('Arabic-Indic digits become Latin', () => {
  assert.equal(toLatinDigits('٢٥'), '25')
  assert.equal(toLatinDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789')
})

test('extended Arabic-Indic digits become Latin', () => {
  assert.equal(toLatinDigits('۲۵'), '25')
  assert.equal(toLatinDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789')
})

test('the Arabic decimal separator becomes a point', () => {
  assert.equal(toLatinDigits('٢٥٫٥'), '25.5')
})

test('Latin digits and a minus sign are left alone', () => {
  assert.equal(toLatinDigits('12.5'), '12.5')
  assert.equal(toLatinDigits('-3'), '-3')
  assert.equal(toLatinDigits(''), '')
})

test('anything that is not a digit is kept, so validation can refuse it', () => {
  assert.equal(toLatinDigits('١٢abc'), '12abc')
  assert.equal(toLatinDigits('١ ٢'), '1 2')
})

test('a quantity keeps at most three decimals', () => {
  assert.equal(normaliseQuantity('٢٥٫٥٥٥٥'), '25.555')
  assert.equal(normaliseQuantity('12.5'), '12.5')
  assert.equal(normaliseQuantity('12.0004'), '12.000')
})

test('a quantity drops thousands separators and spaces', () => {
  assert.equal(normaliseQuantity('1,234'), '1234')
  assert.equal(normaliseQuantity('١٬٢٣٤'), '1234')
  assert.equal(normaliseQuantity(' 12 '), '12')
})

test('a quantity without a whole part keeps its leading zero', () => {
  assert.equal(normaliseQuantity('.5'), '0.5')
  assert.equal(normaliseQuantity('٫٥'), '0.5')
})

test('an empty quantity stays empty rather than becoming zero', () => {
  assert.equal(normaliseQuantity(''), '')
  assert.equal(normaliseQuantity('-'), '-')
})
