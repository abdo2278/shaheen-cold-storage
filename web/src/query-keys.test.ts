/**
 * The invalidation map, checked against itself and against the keys the screens
 * read. A write that invalidates nothing leaves a stale number on screen; a write
 * that names a key nobody uses refreshes nothing and hides the first mistake.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { INVALIDATION, KEYS, KNOWN_PREFIXES, LOOKUP, keysFor } from './query-keys'

const sampleKeys = [
  LOOKUP.items,
  LOOKUP.chambers,
  LOOKUP.destinations,
  LOOKUP.categories,
  LOOKUP.batches,
  LOOKUP.me,
  KEYS.notifications,
  KEYS.approvals,
  KEYS.permits,
  KEYS.permit('pm-1'),
  KEYS.items,
  KEYS.item('it-1'),
  KEYS.movements,
  KEYS.chambers,
  KEYS.chamber('wh-1'),
  KEYS.users,
  KEYS.counts,
  KEYS.count('c-1'),
  KEYS.batches,
  KEYS.batch('b-1'),
  KEYS.destinations,
  KEYS.backups,
  KEYS.backupStatus,
  KEYS.importRuns,
  KEYS.settings,
  KEYS.overview,
  KEYS.stock,
  KEYS.audit,
]

/** True when `key` is reached by `prefix`, the way invalidate() matches. */
function reachedBy(key: string, prefix: string): boolean {
  return key === prefix || key.startsWith(`${prefix}:`) || key.startsWith(prefix)
}

test('every mutation invalidates something', () => {
  for (const [mutation, prefixes] of Object.entries(INVALIDATION)) {
    assert.ok(prefixes.length > 0, `${mutation} invalidates nothing`)
  }
})

test('every prefix a mutation names is a prefix a screen uses', () => {
  for (const [mutation, prefixes] of Object.entries(INVALIDATION)) {
    for (const prefix of prefixes) {
      // A prefix is either a family (`permits`) or one exact lookup key
      // (`lookup:batches`), which invalidate() reaches as a prefix of itself.
      assert.ok(
        (KNOWN_PREFIXES as readonly string[]).includes(prefix) || sampleKeys.includes(prefix),
        `${mutation} names ${prefix}, which is not a known prefix`,
      )
      assert.ok(
        sampleKeys.some((key) => reachedBy(key, prefix)),
        `${mutation} names ${prefix}, which reaches no key any screen reads`,
      )
    }
  }
})

test('a mutation does not repeat a prefix', () => {
  for (const [mutation, prefixes] of Object.entries(INVALIDATION)) {
    assert.equal(new Set(prefixes).size, prefixes.length, `${mutation} repeats a prefix`)
  }
})

test('every known prefix is reachable from a real key', () => {
  for (const prefix of KNOWN_PREFIXES) {
    assert.ok(
      sampleKeys.some((key) => reachedBy(key, prefix)),
      `${prefix} is listed but no key starts with it`,
    )
  }
})

test('a write that touches stock also refreshes the numbers derived from it', () => {
  for (const mutation of ['permit.approve', 'movement.adjust', 'count.close', 'import.commit']) {
    const prefixes = keysFor(mutation)
    assert.ok(prefixes.includes('stock'), `${mutation} does not refresh stock`)
    assert.ok(prefixes.includes('overview'), `${mutation} does not refresh the overview`)
  }
})

test('an unknown write invalidates nothing rather than everything', () => {
  assert.deepEqual(keysFor('something.nobody.wrote'), [])
})
