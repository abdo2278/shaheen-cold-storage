import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BAND_ORDER, bandTone, worstBand } from './bands.js'

test('the worst band that still carries cartons wins', () => {
  assert.equal(worstBand({ ok: '900', yellow: '10' }), 'yellow')
  assert.equal(worstBand({ ok: '900', orange: '5', red: '2' }), 'red')
  assert.equal(worstBand({ ok: '1' }), 'ok')
})

test('an emptied row still shows the band its batches are in', () => {
  // The owner's case: one batch, nothing left in the chamber, expiry already
  // past. The card used to render no chip at all.
  assert.equal(worstBand({ expired: '0' }), 'expired')
  assert.equal(worstBand({ expired: '0', ok: '0' }), 'expired')
  assert.equal(worstBand({ yellow: '0' }), 'yellow')
})

test('cartons beat an emptied worse band, because that is what needs attention', () => {
  // 200 fresh cartons and an emptied expired batch: the chamber's stock is fine.
  assert.equal(worstBand({ expired: '0', ok: '200' }), 'ok')
})

test('a row with no bands at all is neutral, not a blank chip', () => {
  assert.equal(worstBand(undefined), null)
  assert.equal(worstBand(null), null)
  assert.equal(worstBand({}), null)
  assert.equal(bandTone(null), 'neutral')
})

test('every band has a tone', () => {
  assert.deepEqual(
    BAND_ORDER.map((band) => bandTone(band)),
    ['bad', 'bad', 'warn', 'warn', 'ok'],
  )
})
