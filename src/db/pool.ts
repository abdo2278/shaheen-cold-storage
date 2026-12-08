/**
 * The database connection pool and the transaction helper (plan section 5.7).
 *
 * Two rules live here and nowhere else:
 *
 *   1. The API connects as shaheen_app, a role that cannot update or delete the
 *      ledger (plan section 5.9). Migrations connect as shaheen_owner.
 *   2. Every write runs inside withTransaction(), which retries a serialisation
 *      failure or deadlock at most twice and then answers 503 RETRY_LATER. The
 *      retry re-runs the whole function, so it re-reads the current values: it
 *      never retries with a stale number.
 */
import pg from 'pg'
import { env } from '../config/env.js'
import { logger } from '../config/logger.js'
import { errors } from '../lib/errors.js'

// Quantities are numeric(12,3) since migration 071. node-postgres returns numeric
// as a string by default, which would turn every quantity into a string in the
// middle of the code. A quantity is a number here, so numeric is parsed as one:
// 12 digits with 3 decimals is far inside what a float64 holds exactly, so no
// value is lost.
pg.types.setTypeParser(1700, (value: string) => Number(value))

const { Pool } = pg

export type Tx = pg.PoolClient
export type Queryable = pg.Pool | pg.PoolClient

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  // A phone on a bad WiFi connection should not hold a connection open forever.
  connectionTimeoutMillis: 5_000,
})

pool.on('error', (error) => {
  // An idle client died (the database restarted, for example). Log it: the next
  // query will open a new connection.
  logger.error({ err: error }, 'idle database client error')
})

/** A plain read. Reads never lock and never need a transaction. */
export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await pool.query<T>(text, params)
  return result.rows
}

/** The first row, or undefined. Used by every find-by-id repository method. */
export async function queryOne<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await query<T>(text, params)
  return rows[0]
}

/** Postgres SQLSTATE codes worth retrying. See plan section 5.7, listing 9. */
const RETRYABLE = new Set([
  '40001', // serialization_failure
  '40P01', // deadlock_detected
])

const MAX_RETRIES = 2

function isRetryable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && RETRYABLE.has(String((error as { code?: string }).code))
}

export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      // A lock wait longer than 2 seconds means something is stuck; failing
      // fast gives the phone a clean answer instead of a spinning screen.
      await client.query("SET LOCAL lock_timeout = '2s'")
      await client.query("SET LOCAL statement_timeout = '5s'")

      const result = await fn(client)

      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        // The connection is already unusable; nothing left to roll back.
      })

      if (isRetryable(error) && attempt < MAX_RETRIES) {
        // 50 ms, then 100 ms. Jittered so two writers do not collide again.
        const delay = 50 * (attempt + 1) + Math.floor(Math.random() * 25)
        logger.warn({ attempt, delay }, 'retrying transaction after a serialisation failure')
        await sleep(delay)
        continue
      }

      const code = (error as { code?: string }).code
      if (code === '55P03') {
        // lock_not_available: our own lock_timeout fired.
        throw errors.conflict('BATCH_BUSY', 'That record is busy, please retry', { retryAfterMs: 500 })
      }

      throw error
    } finally {
      client.release()
    }
  }

  throw errors.retryLater(1000)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Used by /health and by the startup check. Never throws. */
export async function checkDatabase(): Promise<{ ok: boolean; latencyMs: number | null; version: string | null }> {
  const startedAt = Date.now()
  try {
    const row = await queryOne<{ version: string }>('SELECT version() AS version')
    return { ok: true, latencyMs: Date.now() - startedAt, version: row?.version ?? null }
  } catch {
    return { ok: false, latencyMs: null, version: null }
  }
}

export async function closePool(): Promise<void> {
  await pool.end()
}
