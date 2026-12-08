/**
 * Date helpers (plan section 4.8: store UTC, think in Africa/Cairo).
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { addMonths, isIsoDate, todayInCairo } from '../../lib/dates.js'

describe('todayInCairo', () => {
  test('formats as YYYY-MM-DD', () => {
    assert.match(todayInCairo(), /^\d{4}-\d{2}-\d{2}$/)
  })

  test('is a day ahead of UTC late in the Cairo evening', () => {
    // 22:30 UTC on 8 December is 00:30 on 9 December in Cairo (UTC+2 in winter).
    const lateUtc = new Date('2026-12-08T22:30:00Z')
    assert.equal(todayInCairo(lateUtc), '2026-12-09')
  })
})

describe('isIsoDate', () => {
  test('accepts a real date', () => {
    assert.equal(isIsoDate('2026-06-14'), true)
  })

  test('rejects a date that does not exist', () => {
    assert.equal(isIsoDate('2026-02-30'), false)
  })

  test('rejects other formats', () => {
    assert.equal(isIsoDate('14/06/2026'), false)
    assert.equal(isIsoDate('2026-6-14'), false)
  })
})

describe('addMonths', () => {
  test('adds whole months across a year boundary', () => {
    assert.equal(addMonths('2026-11-14', 3), '2027-02-14')
  })

  test('keeps the day of month', () => {
    assert.equal(addMonths('2026-06-14', 12), '2027-06-14')
  })
})
