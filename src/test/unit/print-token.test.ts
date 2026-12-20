/**
 * The QR on a printed page is signed with the print key, not the session key.
 *
 * The address on the paper is public: the token is the only thing that says the
 * page is this document and not another. It used to be signed with JWT_SECRET,
 * the key that keeps people signed in, so one published value would have signed
 * both the session and the paper leaving the building. `PRINT_TOKEN_SECRET` was
 * defined, validated and warned about at startup, and read by nobody.
 *
 * This file sets the two keys to different values before the environment is
 * loaded, so the assertions below can tell them apart. Node runs each test file
 * in its own process, so the values do not leak into any other test.
 */
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'

const PRINT_KEY = 'print-key-only-for-this-test-0123456789'
const SESSION_KEY = 'session-key-only-for-this-test-0123456789'
process.env['PRINT_TOKEN_SECRET'] = PRINT_KEY
process.env['JWT_SECRET'] = SESSION_KEY

const { printToken, printTokenMatches } = await import('../../lib/print-token.js')
const { env } = await import('../../config/env.js')

/** The token the old code produced, kept here so the failure mode is asserted. */
function signedWith(key: string, kind: string, reference: string): string {
  return createHmac('sha256', key).update(`${kind}|${reference}`).digest('base64url').slice(0, 22)
}

test('the print key is the one the environment names, and it is not the session key', () => {
  assert.equal(env.printTokenSecret, PRINT_KEY)
  assert.notEqual(env.printTokenSecret, env.JWT_SECRET, 'this test means nothing when both keys are the same')
})

test('a permit QR is signed with the print key', () => {
  assert.equal(printToken('permit', '9001'), signedWith(PRINT_KEY, 'permit', '9001'))
  assert.notEqual(printToken('permit', '9001'), signedWith(SESSION_KEY, 'permit', '9001'))
})

test('a QR signed with the session key does not verify', () => {
  const oldToken = signedWith(SESSION_KEY, 'permit', '9001')
  assert.equal(printTokenMatches('permit', '9001', oldToken), false, 'the old key must not verify')
  assert.equal(printTokenMatches('permit', '9001', printToken('permit', '9001')), true)
  assert.equal(printTokenMatches('permit', '9002', printToken('permit', '9001')), false)
})
