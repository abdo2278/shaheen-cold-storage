/**
 * The migration runner (plan section 4.4: a 60-line runner, forward-only).
 *
 * How it works:
 *   - every .sql file in db/migrations is applied in filename order;
 *   - schema_migrations records which files have run, with a SHA-256 of the
 *     file's content;
 *   - a file that has already run is skipped, unless its content changed, which
 *     is an error: migrations are forward-only, so editing an applied one means
 *     a different machine has a different database.
 *
 * Run it as the owner role:  npm run migrate
 * It uses DATABASE_OWNER_URL when set, otherwise DATABASE_URL.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { env } from '../config/env.js'
import { logger } from '../config/logger.js'

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations')

export type AppliedMigration = { filename: string; checksum: string }

export async function migrate(connectionString?: string): Promise<{ applied: string[]; skipped: string[] }> {
  const client = new pg.Client({ connectionString: connectionString ?? env.DATABASE_OWNER_URL ?? env.DATABASE_URL })
  await client.connect()

  const applied: string[] = []
  const skipped: string[] = []

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `)

    const existing = await client.query<AppliedMigration>('SELECT filename, checksum FROM schema_migrations')
    const alreadyApplied = new Map(existing.rows.map((row) => [row.filename, row.checksum]))

    const files = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith('.sql'))
      .sort()

    for (const filename of files) {
      const sql = readFileSync(join(MIGRATIONS_DIR, filename), 'utf8')
      const checksum = createHash('sha256').update(sql, 'utf8').digest('hex')
      const previous = alreadyApplied.get(filename)

      if (previous !== undefined) {
        if (previous !== checksum) {
          throw new Error(
            `${filename} has changed since it was applied. Migrations are forward-only: ` +
              'write a new migration instead of editing this one.',
          )
        }
        skipped.push(filename)
        continue
      }

      // One transaction per file: a migration either lands whole or not at all.
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)', [
          filename,
          checksum,
        ])
        await client.query('COMMIT')
        applied.push(filename)
        logger.info({ filename }, 'migration applied')
      } catch (error) {
        await client.query('ROLLBACK')
        throw new Error(`Migration ${filename} failed: ${(error as Error).message}`, { cause: error })
      }
    }
  } finally {
    await client.end()
  }

  return { applied, skipped }
}

// Running the file directly (npm run migrate) executes the migrations; importing
// it (the tests) only gets the function.
const invokedDirectly = process.argv[1] !== undefined && import.meta.url === `file://${process.argv[1]}`

if (invokedDirectly) {
  migrate()
    .then(({ applied, skipped }) => {
      logger.info({ applied: applied.length, skipped: skipped.length }, 'migrations up to date')
      process.exit(0)
    })
    .catch((error: unknown) => {
      logger.error({ err: error }, 'migration failed')
      process.exit(1)
    })
}
