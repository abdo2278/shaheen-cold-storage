/**
 * Password rules and hashing (plan sections 4.7 and 6.4).
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  checkPasswordRules,
  generateTemporaryPassword,
  hashPassword,
  verifyPassword,
} from '../../lib/passwords.js'
import { AppError } from '../../lib/errors.js'

describe('password rules', () => {
  test('accepts a long password that is not the username and not common', () => {
    assert.doesNotThrow(() => checkPasswordRules('cold-room-2026', 'store1'))
  })

  test('refuses anything shorter than 10 characters', () => {
    assert.throws(
      () => checkPasswordRules('short123', 'store1'),
      (error: unknown) => error instanceof AppError && error.code === 'WEAK_PASSWORD',
    )
  })

  test('refuses the username itself', () => {
    assert.throws(
      () => checkPasswordRules('STORE1', 'store1'),
      (error: unknown) => error instanceof AppError && error.code === 'WEAK_PASSWORD',
    )
  })

  test('refuses one of the 200 most common passwords', () => {
    assert.throws(
      () => checkPasswordRules('password', 'store1'),
      (error: unknown) => error instanceof AppError && error.code === 'WEAK_PASSWORD',
    )
  })

  test('lists every rule the password broke, so the form can show them all', () => {
    try {
      checkPasswordRules('123456', '123456')
      assert.fail('expected a WEAK_PASSWORD error')
    } catch (error) {
      assert.ok(error instanceof AppError)
      const reasons = (error.details as { reasons: string[] }).reasons
      assert.equal(reasons.length, 3)
    }
  })
})

describe('argon2id hashing', () => {
  test('a hash verifies against the password it was made from', async () => {
    const hash = await hashPassword('cold-room-2026')
    assert.equal(await verifyPassword(hash, 'cold-room-2026'), true)
  })

  test('a different password does not verify', async () => {
    const hash = await hashPassword('cold-room-2026')
    assert.equal(await verifyPassword(hash, 'cold-room-2027'), false)
  })

  test('the stored hash is argon2id at the OWASP baseline parameters', async () => {
    const hash = await hashPassword('cold-room-2026')
    assert.match(hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/)
  })

  test('a corrupt hash returns false instead of throwing', async () => {
    assert.equal(await verifyPassword('not-a-hash', 'cold-room-2026'), false)
  })

  test('the same password hashes to two different strings (random salt)', async () => {
    const first = await hashPassword('cold-room-2026')
    const second = await hashPassword('cold-room-2026')
    assert.notEqual(first, second)
  })
})

describe('generated temporary passwords', () => {
  test('pass the same rules as a password the admin types', () => {
    for (let i = 0; i < 20; i++) {
      const generated = generateTemporaryPassword()
      assert.doesNotThrow(() => checkPasswordRules(generated, 'store1'))
    }
  })

  test('avoid characters that are misread out loud (i, l, o, 0, 1)', () => {
    const generated = generateTemporaryPassword()
    assert.doesNotMatch(generated, /[ilo01]/)
  })
})
