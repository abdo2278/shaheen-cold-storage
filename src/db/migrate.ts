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
 *
 * --accept-edits (2026-12-08, Phase 6) is the one way to re-accept a file whose
 * content changed after it was applied. It exists because 030 and 050 used to
 * create types that 001 already creates, which made a fresh database impossible
 * to migrate; fixing them means editing files that are already applied on the
 * test and office databases. The flag rewrites the stored checksum for those
 * files and names them, and it never re-runs them, so an existing database is
 * left exactly as it was.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import pg from 'pg'
import { env } from '../config/env.js'
import { logger } from '../config/logger.js'

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'migrations')

export type AppliedMigration = { filename: string; checksum: string }

export async function migrate(
  connectionString?: string,
): Promise<{ applied: string[]; skipped: string[]; repaired: string[] }> {
  const acceptEdits = process.argv.includes('--accept-edits')
  const client = new pg.Client({ connectionString: connectionString ?? env.DATABASE_OWNER_URL ?? env.DATABASE_URL })
  await client.connect()

  const applied: string[] = []
  const skipped: string[] = []
  const repaired: string[] = []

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
          if (!acceptEdits) {
            throw new Error(
              `${filename} has changed since it was applied. Migrations are forward-only: ` +
                'write a new migration instead of editing this one.',
            )
          }
          // A deliberate, documented edit: record the new content without running it.
          await client.query('UPDATE schema_migrations SET checksum = $2 WHERE filename = $1', [filename, checksum])
          repaired.push(filename)
          logger.warn({ filename }, 'applied migration content accepted after a deliberate edit')
          continue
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

  return { applied, skipped, repaired }
}

// Running the file directly (npm run migrate) executes the migrations; importing
// it (the tests) only gets the function.
const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) {
  migrate()
    .then(({ applied, skipped, repaired }) => {
      logger.info(
        { applied: applied.length, skipped: skipped.length, repaired: repaired.length },
        'migrations up to date',
      )
      process.exit(0)
    })
    .catch((error: unknown) => {
      logger.error({ err: error }, 'migration failed')
      process.exit(1)
    })
}
