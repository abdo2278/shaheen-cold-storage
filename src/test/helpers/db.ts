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

/** The role the API uses: no UPDATE or DELETE on the audit log. */
export const appPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })

/** The owner role: runs migrations and the grants, and can do what the app cannot. */
export const ownerPool = new Pool({ connectionString: process.env.DATABASE_OWNER_URL, max: 5 })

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
