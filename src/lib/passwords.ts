/**
 * Password hashing and the password rules (plan sections 4.7 and 6.4).
 *
 * argon2id at the OWASP baseline: 19 MiB of memory, 2 iterations, parallelism 1.
 * The parameters travel inside the hash string, so raising them later does not
 * invalidate existing passwords: an old hash still verifies with the parameters
 * it was created with.
 */
import { randomInt } from 'node:crypto'
import argon2 from 'argon2'
import { errors } from './errors.js'
import { COMMON_PASSWORDS } from './common-passwords.js'

export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const

export const PASSWORD_MIN_LENGTH = 10

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS)
}

/**
 * Returns false instead of throwing: a wrong password is an expected answer,
 * not an exception. A malformed stored hash also returns false, so a corrupt
 * row cannot lock everyone out with a 500.
 */
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain)
  } catch {
    return false
  }
}

/**
 * Plan section 6.4: at least 10 characters, not the username, not one of the
 * 200 most common passwords. The comparison against the stored hash (a new
 * password may not equal the old one) happens in the auth service, because only
 * it has the hash.
 */
export function checkPasswordRules(plain: string, username: string): void {
  const reasons: string[] = []

  if (plain.length < PASSWORD_MIN_LENGTH) {
    reasons.push(`at least ${PASSWORD_MIN_LENGTH} characters`)
  }
  if (plain.toLowerCase() === username.toLowerCase()) {
    reasons.push('not the same as the username')
  }
  if (COMMON_PASSWORDS.has(plain.toLowerCase())) {
    reasons.push('not one of the 200 most common passwords')
  }

  if (reasons.length > 0) {
    throw errors.weakPassword(reasons)
  }
}

/**
 * A temporary password the admin reads out loud once. Letters that look alike
 * are left out (i, l, o, 0, 1) because this gets typed on a phone in a cold
 * room, often by someone reading it from a screen across the desk.
 */
const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

export function generateTemporaryPassword(): string {
  const groups: string[] = []
  for (let group = 0; group < 3; group++) {
    let chunk = ''
    for (let i = 0; i < 4; i++) {
      // crypto.randomInt is uniform; Math.random is not, and this is a password.
      chunk += TEMP_ALPHABET[randomInt(0, TEMP_ALPHABET.length)]
    }
    groups.push(chunk)
  }
  return groups.join('-')
}
