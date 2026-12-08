/**
 * The audit hash chain (plan section 6.6).
 *
 * The property that matters: the hash must not depend on the order the keys
 * happen to come back from jsonb, or every row would look tampered with.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { canonicalJson } from '../../lib/canonical-json.js'
import { computeRowHash, hashesEqual, type AuditHashInput } from '../../lib/hash-chain.js'

const baseEntry: AuditHashInput = {
  prevHash: null,
  occurredAt: '2026-12-08T09:41:12.418Z',
  actorUserId: '0193b0c2-7f4e-7c11-9a2e-2f0c9b7d1234',
  roleAtTime: 'admin',
  action: 'user.created',
  entity: 'user',
  entityId: '0193b0d1-7f4e-7c11-9a2e-2f0c9b7d1234',
  beforeJson: null,
  afterJson: { username: 'store1', role: 'storekeeper' },
  requestId: 'req_01J8Z3K4',
  deviceId: null,
}

describe('canonicalJson', () => {
  test('sorts object keys at every level', () => {
    assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}')
  })

  test('leaves array order alone, because array order means something', () => {
    assert.equal(canonicalJson(['b', 'a']), '["b","a"]')
  })

  test('produces the same string for the same data with keys in a different order', () => {
    // This is the jsonb round trip: Postgres hands the object back in its own
    // key order, and the hash must not notice.
    const fromApp = { role: 'storekeeper', username: 'store1' }
    const fromDatabase = { username: 'store1', role: 'storekeeper' }
    assert.equal(canonicalJson(fromApp), canonicalJson(fromDatabase))
  })
})

describe('computeRowHash', () => {
  test('is deterministic', () => {
    assert.ok(hashesEqual(computeRowHash(baseEntry), computeRowHash({ ...baseEntry })))
  })

  test('changes when any covered field changes', () => {
    const original = computeRowHash(baseEntry)
    const changed = computeRowHash({ ...baseEntry, action: 'user.updated' })
    assert.equal(hashesEqual(original, changed), false)
  })

  test('changes when the previous hash changes, which is what links the chain', () => {
    const first = computeRowHash({ ...baseEntry, prevHash: 'aa' })
    const second = computeRowHash({ ...baseEntry, prevHash: 'bb' })
    assert.equal(hashesEqual(first, second), false)
  })

  test('does not depend on the key order of before/after', () => {
    const one = computeRowHash({ ...baseEntry, afterJson: { a: 1, b: 2 } })
    const two = computeRowHash({ ...baseEntry, afterJson: { b: 2, a: 1 } })
    assert.ok(hashesEqual(one, two))
  })
})
