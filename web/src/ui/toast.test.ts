/**
 * The toast list, as three pure functions.
 *
 * The provider only owns timers; what is on screen and what has expired is
 * decided here, which is what these tests pin down. The focus and dismissal
 * behaviour of a rendered toast is covered in the browser by the gallery page
 * (web/qa/gallery.spec.ts).
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TOAST_MS, addToast, expireToasts, removeToast, type ToastWithExpiry } from './toast'

function toast(id: string, expiresAt: number): ToastWithExpiry {
  return { id, message: `message ${id}`, tone: 'ok', durationMs: TOAST_MS, expiresAt }
}

test('a toast is added at the end of the stack', () => {
  const list = addToast([], toast('a', 100))
  assert.deepEqual(
    list.map((item) => item.id),
    ['a'],
  )
  const two = addToast(list, toast('b', 200))
  assert.deepEqual(
    two.map((item) => item.id),
    ['a', 'b'],
  )
})

test('a toast can be dismissed by id', () => {
  const list = [toast('a', 100), toast('b', 200)]
  assert.deepEqual(
    removeToast(list, 'a').map((item) => item.id),
    ['b'],
  )
  assert.deepEqual(
    removeToast(list, 'nope').map((item) => item.id),
    ['a', 'b'],
  )
})

test('a toast lives exactly its duration', () => {
  const list = [toast('a', 1000), toast('b', 5000)]
  assert.deepEqual(
    expireToasts(list, 999).map((item) => item.id),
    ['a', 'b'],
  )
  assert.deepEqual(
    expireToasts(list, 1000).map((item) => item.id),
    ['b'],
  )
  assert.deepEqual(expireToasts(list, 5001), [])
})

test('five seconds is the default a screen gets', () => {
  assert.equal(TOAST_MS, 5000)
})
