/**
 * The token a printed page's QR carries.
 *
 * The address on the paper has to be one a phone can open with no login, so the
 * page it points at is public. That makes the token the only thing standing
 * between "anyone can read a document's identity" and "anyone can read any
 * document's identity", so it is a keyed digest: HMAC over the document's kind
 * and its reference, keyed with the installation's print key (`PRINT_TOKEN_SECRET`,
 * which falls back to `JWT_SECRET` when it is not set). It used to be the session
 * key itself: the key that keeps people signed in was also the key that signs
 * paper leaving the building, and one published value would have signed both.
 *
 * Two properties this buys, both of which matter here:
 *
 *  1. Stable. The same document always prints the same token, so printing the
 *     same page twice still produces the same bytes (the phase's determinism
 *     criterion in documents/service.ts).
 *  2. Not forgeable and not enumerable. A movement's uuid is not a secret to
 *     anyone holding a link, but the token means a stranger cannot walk the
 *     permit numbers and read the warehouse's business.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'

/** The documents that can carry a code. */
export const PRINT_KINDS = [
  'daily',
  'stock',
  'expiry',
  'movements',
  'storekeeper',
  'slow',
  'ledger',
  'dispatchNote',
  'inboundNote',
  'permit',
  'movement',
] as const

export type PrintKind = (typeof PRINT_KINDS)[number]

export function isPrintKind(value: string): value is PrintKind {
  return (PRINT_KINDS as readonly string[]).includes(value)
}

/**
 * The token for one document. 22 base64url characters of a SHA-256 HMAC is 132
 * bits: short enough to keep the QR small, long enough that guessing is not a
 * plan.
 */
export function printToken(kind: PrintKind, reference: string): string {
  return createHmac('sha256', env.printTokenSecret).update(`${kind}|${reference}`).digest('base64url').slice(0, 22)
}

/** Whether a token is the one this document prints. */
export function printTokenMatches(kind: PrintKind, reference: string, token: string): boolean {
  const expected = Buffer.from(printToken(kind, reference))
  const given = Buffer.from(token)
  if (expected.length !== given.length) return false
  return timingSafeEqual(expected, given)
}

/** The path the QR encodes, relative to the API root (`/api/v1`). */
export function verifyPath(kind: PrintKind, reference: string): string {
  return `/documents/verify/${kind}/${encodeURIComponent(reference)}/${printToken(kind, reference)}`
}
