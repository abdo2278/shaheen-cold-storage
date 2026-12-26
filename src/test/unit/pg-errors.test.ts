/**
 * A database that is behind the build is never an anonymous failure.
 *
 * 2026-12-26: he added a batch and got «حصل خطأ في السيرفر»; the import failed the
 * same way while every read worked. The cause was a column the build writes and
 * the database does not have (migration 104 added `permits.origin`), and the code
 * for it, 42703, had no name in the app, so it fell through to the generic
 * sentence and the reason stayed in the log. These tests pin the mapping.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { errorForPgCode } from '../../lib/errors.js'

describe('errorForPgCode', () => {
  test('a missing column is a database that needs migrating, and names the column', () => {
    const error = errorForPgCode('42703', { table: 'permits', column: 'origin' })
    assert.ok(error !== null)
    assert.equal(error.code, 'DB_SCHEMA_OUT_OF_DATE')
    assert.equal(error.statusCode, 500)
    assert.equal(error.details?.object, 'permits.origin')
    assert.match(error.message, /npm run migrate/)
  })

  test('a missing table is the same answer', () => {
    const error = errorForPgCode('42P01', { table: 'stock_counts' })
    assert.equal(error?.code, 'DB_SCHEMA_OUT_OF_DATE')
    assert.equal(error?.details?.object, 'stock_counts')
  })

  test('a missing function is the same answer', () => {
    const error = errorForPgCode('42883', { routine: 'shaheen_next_permit' })
    assert.equal(error?.code, 'DB_SCHEMA_OUT_OF_DATE')
    assert.equal(error?.details?.object, 'shaheen_next_permit()')
  })

  test('a refused grant names the table and the grants script', () => {
    const error = errorForPgCode('42501', { table: 'audit_log' })
    assert.equal(error?.code, 'DB_PERMISSION_DENIED')
    assert.equal(error?.details?.object, 'audit_log')
    assert.match(error?.message ?? '', /npm run db:grants/)
  })

  test('a constraint violation is not a database-version problem', () => {
    assert.equal(errorForPgCode('23505'), null)
    assert.equal(errorForPgCode('23514'), null)
    assert.equal(errorForPgCode(undefined), null)
  })
})
