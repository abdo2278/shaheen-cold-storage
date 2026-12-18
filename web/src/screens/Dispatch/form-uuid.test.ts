/**
 * The two guards the dispatch button needs, tested on their own.
 *
 * A double tap on a phone is normal, and on the dispatch screen it used to mean
 * two permits: each press built its own client uuid, and the server treats a new
 * uuid as a new document (owner's bug list, 2026-12-18).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createBusyGuard } from '../../once'
import { createFormUuid } from './form-uuid'

test('a second press while the first is in flight does not run the task again', async () => {
  const guard = createBusyGuard()
  let runs = 0
  const task = async () => {
    runs += 1
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  const results = await Promise.all([guard.run(task), guard.run(task), guard.run(task)])
  assert.equal(runs, 1, 'three presses, one dispatch')
  assert.deepEqual(results, [true, false, false])
  // The guard opens again once the answer is in, so the next dispatch is a press.
  assert.equal(await guard.run(task), true)
  assert.equal(runs, 2)
})

test('one uuid for the form, and a new one once the form has landed', () => {
  let made = 0
  const form = createFormUuid(() => `uuid-${(made += 1)}`)
  const first = form.get()
  assert.equal(form.get(), first, 'a second press sends the same uuid')
  assert.equal(form.get(), first)
  form.reset()
  assert.notEqual(form.get(), first, 'the next dispatch is a new document')
  assert.equal(made, 2)
})
