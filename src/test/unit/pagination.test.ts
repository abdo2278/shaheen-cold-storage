/**
 * Cursor pagination and the page envelope (plan section 7.1).
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { buildPage, decodeCursor, encodeCursor, readLimit, MAX_LIMIT } from '../../lib/pagination.js'
import { AppError } from '../../lib/errors.js'

describe('cursor encoding', () => {
  test('round trips a value and an id', () => {
    const cursor = { value: 'كبد بقري', id: '0193b0c2-7f4e-7c11-9a2e-2f0c9b7d1234' }
    assert.deepEqual(decodeCursor(encodeCursor(cursor)), cursor)
  })

  test('is opaque: base64url, no padding, safe in a query string', () => {
    const encoded = encodeCursor({ value: 'a b/c', id: 'x' })
    assert.match(encoded, /^[A-Za-z0-9_-]+$/)
  })

  test('an absent cursor means the first page', () => {
    assert.equal(decodeCursor(undefined), null)
  })

  test('a malformed cursor is a 422, not a 500', () => {
    assert.throws(
      () => decodeCursor('not-base64-json'),
      (error: unknown) => error instanceof AppError && error.statusCode === 422,
    )
  })

  test('a cursor without an id is refused', () => {
    const bad = Buffer.from(JSON.stringify({ v: 1 }), 'utf8').toString('base64url')
    assert.throws(() => decodeCursor(bad), (error: unknown) => error instanceof AppError)
  })
})

describe('buildPage', () => {
  const toCursor = (row: { name: string; id: string }) => ({ value: row.name, id: row.id })

  test('reports hasMore and drops the extra row it asked the database for', () => {
    const rows = [
      { name: 'a', id: '1' },
      { name: 'b', id: '2' },
      { name: 'c', id: '3' },
    ]
    const page = buildPage(rows, 2, toCursor)

    assert.equal(page.data.length, 2)
    assert.equal(page.page.hasMore, true)
    assert.equal(page.page.nextCursor, encodeCursor({ value: 'b', id: '2' }))
  })

  test('the last page has no cursor', () => {
    const page = buildPage([{ name: 'a', id: '1' }], 2, toCursor)
    assert.equal(page.page.hasMore, false)
    assert.equal(page.page.nextCursor, null)
  })

  test('an empty page is not an error', () => {
    const page = buildPage([], 2, toCursor)
    assert.deepEqual(page.data, [])
    assert.equal(page.page.nextCursor, null)
  })
})

describe('readLimit', () => {
  test('defaults to 50', () => {
    assert.equal(readLimit(undefined), 50)
  })

  test('clamps to the documented maximum of 200', () => {
    assert.equal(readLimit('5000'), MAX_LIMIT)
  })

  test('refuses a zero or a fraction', () => {
    assert.throws(() => readLimit('0'), (error: unknown) => error instanceof AppError)
    assert.throws(() => readLimit('2.5'), (error: unknown) => error instanceof AppError)
  })
})
