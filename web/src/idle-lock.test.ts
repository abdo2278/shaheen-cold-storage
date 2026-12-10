import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUSY_FACTOR, hasWork, lockDueAt, markWork, shouldLock } from './idle-lock.js'

const MIN = 60_000

test('the lock is off when the period is 0 or not a number', () => {
  assert.equal(lockDueAt({ lastActivity: 0, periodMinutes: 0, busy: false }), null)
  assert.equal(lockDueAt({ lastActivity: 0, periodMinutes: Number.NaN, busy: false }), null)
  assert.equal(shouldLock({ now: 10 ** 12, lastActivity: 0, periodMinutes: 0, busy: false }), false)
})

test('it locks exactly one period after the last touch, not before', () => {
  const base = { lastActivity: 1_000, periodMinutes: 30, busy: false }
  assert.equal(shouldLock({ ...base, now: 1_000 + 30 * MIN - 1 }), false)
  assert.equal(shouldLock({ ...base, now: 1_000 + 30 * MIN }), true)
})

test('a touch moves the due time forward', () => {
  const first = lockDueAt({ lastActivity: 0, periodMinutes: 15, busy: false })!
  const later = lockDueAt({ lastActivity: 10 * MIN, periodMinutes: 15, busy: false })!
  assert.equal(later - first, 10 * MIN)
})

test('with unsaved permit work the lock waits BUSY_FACTOR times as long', () => {
  const idle = { lastActivity: 0, periodMinutes: 30 }
  assert.equal(shouldLock({ ...idle, busy: true, now: 31 * MIN }), false)
  assert.equal(shouldLock({ ...idle, busy: true, now: 30 * BUSY_FACTOR * MIN }), true)
  assert.equal(shouldLock({ ...idle, busy: false, now: 31 * MIN }), true)
})

test('work is counted per screen and clears when the screen says so', () => {
  assert.equal(hasWork(), false)
  markWork('dispatch', true)
  markWork('permits', true)
  markWork('dispatch', false)
  assert.equal(hasWork(), true)
  markWork('permits', false)
  assert.equal(hasWork(), false)
})
