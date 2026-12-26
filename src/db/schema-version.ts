/**
 * The newest migration this build ships.
 *
 * A built install ships `dist/` without the .sql files, so the migration list
 * cannot be read from disk at runtime; the schema check in ./schema.ts needs one
 * filename to ask the database about. Kept in its own module, with no imports, so
 * a test can read it without a database or an environment: a unit test pins it to
 * the newest file in ./migrations, which is the only thing that can go stale here.
 */
export const LATEST_MIGRATION = '104_permit_origin.sql'
