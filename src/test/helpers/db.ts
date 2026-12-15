/**
 * Database helpers for the tests.
 *
 * The suite runs against a real PostgreSQL database, not a mock (plan section
 * 4.1: "the concurrency tests need real PostgreSQL connections, not mocks").
 * Every test file starts from the same empty state: the schema is migrated once
 * per process, then each test truncates the tables it shares with the others.
 */
import './env.js'
import pg from 'pg'
import { migrate } from '../../db/migrate.js'
import { applyGrants } from '../../db/grants.js'
import { SETTINGS_CATALOGUE } from '../../lib/settings-catalogue.js'

const { Pool } = pg

/**
 * A test that waits forever reports nothing: a session left holding a lock on the
 * shared test database hangs the whole suite before its first test, and the run
 * looks like a slow suite rather than a stuck one.
 *
 * These two limits turn that into a named failure in seconds. They are generous
 * enough for a migration on an empty database and for the slowest query the tests
 * run, and small enough that a lock held by somebody else is reported instead of
 * waited on.
 */
const POOL_LIMITS = {
  max: 5,
  application_name: 'shaheen-test',
  /**
   * A server whose own timezone is Cairo hides the whole class of bug these tests
   * are about: CURRENT_DATE would already be Cairo's date. The suite pins its
   * sessions to UTC, which is what the production server runs on, so a read that
   * forgets the zone fails here instead of passing by luck.
   */
  options: '-c timezone=UTC',
  /** Fail a statement that is blocked on a lock after five seconds. */
  lock_timeout: 5_000,
  /** Fail a statement that runs too long, rather than hanging the run. */
  statement_timeout: 60_000,
  /** A connection left inside a transaction is closed, so it cannot hold a lock. */
  idle_in_transaction_session_timeout: 60_000,
}

/** The role the API uses: no UPDATE or DELETE on the audit log. */
export const appPool = new Pool({ connectionString: process.env.DATABASE_URL, ...POOL_LIMITS })

/** The owner role: runs migrations and the grants, and can do what the app cannot. */
export const ownerPool = new Pool({ connectionString: process.env.DATABASE_OWNER_URL, ...POOL_LIMITS })

let schemaReady: Promise<void> | null = null

/** Migrates and applies grants once per test process. Safe to call in every before(). */
export function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    await migrate(process.env.DATABASE_OWNER_URL)
    await applyGrants(process.env.DATABASE_OWNER_URL)
  })()

  return schemaReady
}

/**
 * Empties every Phase 1 table and puts the settings defaults back.
 *
 * TRUNCATE is used rather than DELETE because the audit log refuses DELETE (that
 * is the point of the trigger), and because the ids should start over so a test
 * that asserts on ordering is not affected by the test before it.
 */
export async function resetDatabase(): Promise<void> {
  await ownerPool.query(`
    TRUNCATE TABLE audit_log, notification_dismissals, refresh_tokens, user_warehouses, item_shelf_life,
                   attachments, pdf_jobs, idempotency_keys, dispatch_submissions,
                   documents, import_runs, opening_counts, batch_resolutions,
                   movements, permits, batch_balances, batches,
                   items, categories, warehouses, destinations, settings, users
    RESTART IDENTITY CASCADE
  `)

  for (const definition of SETTINGS_CATALOGUE) {
    await ownerPool.query('INSERT INTO settings (key, value_json) VALUES ($1, $2::jsonb)', [
      definition.key,
      JSON.stringify(definition.default),
    ])
  }
}

export async function appSql<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await appPool.query<T>(text, params)
  return result.rows
}

export async function ownerSql<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await ownerPool.query<T>(text, params)
  return result.rows
}

export async function closeTestPools(): Promise<void> {
  await appPool.end()
  await ownerPool.end()
}
