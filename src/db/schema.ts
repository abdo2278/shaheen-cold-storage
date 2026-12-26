/**
 * Is the database the one this build expects?
 *
 * The failure this answers (owner, 2026-12-26): he pulled a build whose code
 * writes `permits.origin` and did not run the migration that adds it, so every
 * write — a new batch, the Excel import — answered «حصل خطأ في السيرفر» while
 * every read worked. Nothing in the app could tell him the database was one
 * migration behind, and the log held the only sentence that said so.
 *
 * Two things are checked here, cheaply and without writing anything:
 *   - what the database says it has applied (`schema_migrations`), and
 *   - whether the newest migration this build ships is among them.
 *
 * It answers `unknown` rather than guessing: a role that was never granted
 * SELECT on `schema_migrations` (a machine that has not run `npm run db:grants`)
 * cannot be judged, and a green tick that means nothing is worse than an honest
 * "I could not check".
 *
 * LATEST_MIGRATION lives in ./schema-version.ts because a built install ships
 * `dist/` without the .sql files, so the list cannot be read from disk at
 * runtime. A unit test pins it to the newest file in src/db/migrations, so it
 * cannot drift.
 */
import { query } from './pool.js'
import { LATEST_MIGRATION } from './schema-version.js'

export { LATEST_MIGRATION }

export type SchemaState = {
  state: 'current' | 'behind' | 'unknown'
  /** The newest migration this build ships. */
  latest: string
  /** The newest migration the database says it has applied; null when unreadable. */
  appliedLatest: string | null
  /** How many migrations the database has recorded. */
  applied: number
}

export async function schemaState(): Promise<SchemaState> {
  try {
    const rows = await query<{ filename: string }>('SELECT filename FROM schema_migrations ORDER BY filename')
    const applied = rows.map((row) => row.filename)
    const appliedLatest = applied.length === 0 ? null : (applied[applied.length - 1] ?? null)
    return {
      state: applied.includes(LATEST_MIGRATION) ? 'current' : 'behind',
      latest: LATEST_MIGRATION,
      appliedLatest,
      applied: applied.length,
    }
  } catch {
    // No table (a database that never ran a migration) or no grant: either way
    // the app cannot tell, and says so instead of claiming to be up to date.
    return { state: 'unknown', latest: LATEST_MIGRATION, appliedLatest: null, applied: 0 }
  }
}

/** The line the log gets at startup, or null when there is nothing to say. */
export function schemaWarning(state: SchemaState): string | null {
  if (state.state === 'behind') {
    return (
      `the database is behind this build: ${state.latest} is not applied ` +
      `(newest applied: ${state.appliedLatest ?? 'none'}). Writes will fail until ` +
      'you run npm run migrate, then npm run db:grants, then restart.'
    )
  }
  if (state.state === 'unknown') {
    return (
      'could not read schema_migrations, so the database version is unchecked. ' +
      'Run npm run migrate and npm run db:grants, then restart.'
    )
  }
  return null
}
