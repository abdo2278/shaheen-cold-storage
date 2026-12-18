/**
 * Closing a count: the numbers in the boxes, and what happens when one of them
 * does not land.
 *
 * Two bugs lived here (owner's bug list, 2026-12-18): a line the server refused
 * was skipped and the count closed anyway, and Arabic-Indic digits typed in the
 * quantity box became `NaN` and disappeared without a message.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { toLatinDigits } from '../ui/digits'
import { parseCountValue, saveCountDrafts } from './close'

test('Arabic-Indic digits in a count box are a number', () => {
  assert.deepEqual(parseCountValue('٢٥', toLatinDigits), { ok: true, value: 25 })
  // Extended Arabic-Indic, as a Persian keyboard sends them, and the Arabic
  // decimal separator.
  assert.deepEqual(parseCountValue('۲۵٫٥', toLatinDigits), { ok: true, value: 25.5 })
  assert.deepEqual(parseCountValue(' ٣ ', toLatinDigits), { ok: true, value: 3 })
})

test('an empty box is skipped, and a box that is not a number is named', () => {
  assert.deepEqual(parseCountValue('', toLatinDigits), { ok: false, reason: 'empty' })
  assert.deepEqual(parseCountValue('abc', toLatinDigits), { ok: false, reason: 'badQty' })
  assert.deepEqual(parseCountValue('1.2.3', toLatinDigits), { ok: false, reason: 'badQty' })
  assert.deepEqual(parseCountValue('-4', toLatinDigits), { ok: false, reason: 'negative' })
})

test('a save that fails stops the close and names the line', async () => {
  const saved: Array<[string, number]> = []
  const result = await saveCountDrafts(
    { b1: '١٠', b2: '20', b3: '30' },
    (batchId) => `صنف ${batchId}`,
    async (batchId, value) => {
      if (batchId === 'b2') throw new Error('PERMIT_NOT_OPEN')
      saved.push([batchId, value])
    },
    toLatinDigits,
  )
  assert.deepEqual(saved, [['b1', 10]], 'the first line landed, and the Arabic digits were read as 10')
  assert.deepEqual(result, {
    saved: 1,
    failed: [{ batchId: 'b2', label: 'صنف b2', reason: 'notSaved' }],
  })
  // b3 was never attempted: the count is not going to close, and the ledger must
  // not take half of it while the confirmation says it took all of it.
})

test('a box that is not a number is reported without stopping the other lines', async () => {
  const saved: Array<[string, number]> = []
  const result = await saveCountDrafts(
    { b1: '١٢', b2: 'twelve', b3: '٣' },
    (batchId) => batchId,
    async (batchId, value) => {
      saved.push([batchId, value])
    },
    toLatinDigits,
  )
  assert.deepEqual(saved, [['b1', 12], ['b3', 3]])
  assert.deepEqual(result.failed, [{ batchId: 'b2', label: 'b2', reason: 'badQty' }])
})

test('empty boxes are not failures', async () => {
  const result = await saveCountDrafts({ b1: '', b2: '  ' }, (id) => id, async () => {}, toLatinDigits)
  assert.deepEqual(result, { saved: 0, failed: [] })
})
