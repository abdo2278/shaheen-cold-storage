/**
 * Expiry bands (plan section 7.10: "bands come from settings, not hard-coded").
 *
 * The boundary days are the whole point: a batch that expires today is red, not
 * expired, and a batch 31 days out is orange when red stops at 30.
 */
import '../helpers/env.js'
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { bandFor, bandSql, daysUntil, DEFAULT_THRESHOLDS } from '../../lib/expiry.js'

describe('daysUntil', () => {
  test('counts the expiry date itself as zero', () => {
    assert.equal(daysUntil('2026-12-08', '2026-12-08'), 0)
  })

  test('counts forward and backward', () => {
    assert.equal(daysUntil('2026-12-18', '2026-12-08'), 10)
    assert.equal(daysUntil('2026-12-01', '2026-12-08'), -7)
  })

  test('crosses a month boundary', () => {
    assert.equal(daysUntil('2027-01-01', '2026-12-31'), 1)
  })
})

describe('bandFor', () => {
  test('yesterday is expired, today is red', () => {
    assert.equal(bandFor(-1, DEFAULT_THRESHOLDS), 'expired')
    assert.equal(bandFor(0, DEFAULT_THRESHOLDS), 'red')
  })

  test('the band edges belong to the nearer band', () => {
    assert.equal(bandFor(30, DEFAULT_THRESHOLDS), 'red')
    assert.equal(bandFor(31, DEFAULT_THRESHOLDS), 'orange')
    assert.equal(bandFor(60, DEFAULT_THRESHOLDS), 'orange')
    assert.equal(bandFor(61, DEFAULT_THRESHOLDS), 'yellow')
    assert.equal(bandFor(90, DEFAULT_THRESHOLDS), 'yellow')
    assert.equal(bandFor(91, DEFAULT_THRESHOLDS), 'ok')
  })

  test('follows thresholds that an admin changed', () => {
    const tight = { red: 5, orange: 10, yellow: 20 }
    assert.equal(bandFor(6, tight), 'orange')
    assert.equal(bandFor(21, tight), 'ok')
  })
})

describe('bandSql', () => {
  test('builds the same rule as SQL', () => {
    const sql = bandSql('b.expiry_date', DEFAULT_THRESHOLDS)
    assert.match(sql, /<= 30 THEN 'red'/)
    assert.match(sql, /<= 60 THEN 'orange'/)
    assert.match(sql, /<= 90 THEN 'yellow'/)
  })

  test('refuses a threshold that is not a whole number of days', () => {
    assert.throws(() => bandSql('b.expiry_date', { red: 30.5, orange: 60, yellow: 90 }))
    assert.throws(() => bandSql('b.expiry_date', { red: -1, orange: 60, yellow: 90 }))
  })
})
