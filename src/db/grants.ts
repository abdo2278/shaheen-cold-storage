/**
 * Database privileges (plan section 5.9).
 *
 * Two roles:
 *   shaheen_owner  owns the schema, runs migrations.
 *   shaheen_app    what the API connects as. It can read and write the rows it
 *                  needs, and it cannot update or delete the audit log.
 *
 * This script is idempotent: run it after every migration (npm run db:grants).
 * Each phase that adds tables adds their grants here, in the same commit.
 *
 * Why privileges and not just code: a rule that only exists in application code
 * is a rule the next script or manual fix will break (plan section 3.5). The
 * ledger and the audit log are the two places where that matters enough to take
 * the ability away from the application itself.
 */
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { env } from '../config/env.js'
import { logger } from '../config/logger.js'

const APP_ROLE = 'shaheen_app'

/** Read and write, no delete: deactivation replaces deletion everywhere. */
const READ_WRITE = [
  'users',
  'warehouses',
  'categories',
  'items',
  'item_shelf_life',
  'destinations',
  'settings',
  // Phase 2: the batch rows and their balances. The balance is updated in
  // place, which is why it is here and not in APPEND_ONLY.
  'batches',
  'batch_balances',
  // 085: the register of database copies. The app writes a row when a copy runs
  // and updates it when the copy finishes; nothing deletes a row.
  'backups',
  // 086: the record of the restore drills. Written by the drill, read by the
  // backup screen; nothing deletes a row.
  'backup_checks',
  'permits',
  // 077: the lines of a permit that is still being built. A line is updated in
  // place (its conflict code) and can be removed while the permit is a draft, so
  // it is read-write and it is also in DELETABLE below.
  'permit_lines',
  // Phase 3: the phone's queue, its attachments, the idempotency table and the
  // PDF queue. A submission is updated in place as it is decided, so it is not
  // append-only; attachments are written once and never changed.
  'dispatch_submissions',
  'attachments',
  'idempotency_keys',
  'pdf_jobs',
  'documents',
  // Phase 6: the opening count and its lines. The import run and its staging
  // rows are in DELETABLE below: an attempt that never committed is removed from
  // the list, and its staged rows go with it through the foreign key.
  'opening_counts',
  'opening_count_lines',
  // 084: the physical count and its lines. A draft is counted and refreshed in
  // place, so both are read-write; a cancelled draft is removed (DELETABLE).
  'stock_counts',
  'stock_count_lines',
]

/** Append-only: SELECT and INSERT only. */
const APPEND_ONLY = ['audit_log', 'movements', 'notification_dismissals']

/**
 * Rows the app is allowed to remove: sessions, the assignment join table, a line
 * the storekeeper takes off a permit that has not been submitted yet, and an
 * import attempt that never wrote anything.
 *
 * The staging tables and the resolution rows are here because the delete of an
 * import run cascades into them, and Postgres performs that cascade as the app
 * role: without DELETE on them the removal fails on the foreign key. Nothing in
 * the ledger is in this list - movements, batches, items and permits point at a
 * run without a cascade, so a delete that would take stock history with it fails
 * instead of succeeding.
 */
const DELETABLE = [
  'refresh_tokens',
  'user_warehouses',
  'permit_lines',
  /*
   * A permit that never reached the ledger (owner, 2026-12-11).
   *
   * The number on the paper is one document per year, so a mistyped number used
   * to hold that number for ever and the right permit was refused. Removing the
   * draft releases it. This is not a way around the ledger: movements.permit_id
   * is ON DELETE RESTRICT, so a permit that wrote anything cannot be removed at
   * all, and the service refuses anything but a draft. The removed document is
   * kept whole in the audit log.
   */
  'permits',
  /*
   * A paper scan attached to a permit (103, 2026-12-19).
   *
   * A draft permit that is deleted takes its scans with it, in the same
   * transaction: the row names the permit it belongs to, so leaving it behind
   * would fail the foreign key. Nothing else deletes an attachment, and the
   * bytes are removed with the row.
   */
  'attachments',
  // A count that is cancelled before it closed: its lines go with it through the
  // cascade. A closed count is never removed.
  'stock_count_lines',
  'stock_counts',
  'import_runs',
  'stg_item',
  'stg_batch',
  'stg_movement',
  'stg_issue',
  'batch_resolutions',
]

/**
 * Views. Postgres checks SELECT on the view itself before it runs it, so a role
 * with rights on the tables underneath still needs this line. That is exactly
 * the error that appears the first time an endpoint reads a view.
 */
const READ_ONLY_VIEWS = ['item_shelf_life_current']

/**
 * Evidence written by a migration, not by the app.
 *
 * batch_balance_reconcile_backup records every balance migration 102 changed,
 * with the number it held before. The app never writes it and never should: it is
 * a record of what a repair did, and a screen that shows it only reads.
 */
const READ_ONLY_TABLES = ['batch_balance_reconcile_backup']

/**
 * The migration register, readable so the app can say when the database is behind
 * the build (owner, 2026-12-26).
 *
 * It is written by `npm run migrate` and never by the app, so this is SELECT only.
 * The grant is guarded because a database that has never been migrated has no such
 * table yet, and `npm run db:grants` must not fail on the one machine that most
 * needs it to run.
 */
function schemaRegisterGrant(role: string): string {
  return `DO $$
BEGIN
  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    GRANT SELECT ON schema_migrations TO ${role};
    REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM ${role};
  END IF;
END $$`
}

export function grantStatements(role = APP_ROLE): string[] {
  const statements = [`GRANT USAGE ON SCHEMA public TO ${role}`]

  for (const table of READ_WRITE) {
    statements.push(`GRANT SELECT, INSERT, UPDATE ON ${table} TO ${role}`)
  }

  for (const table of APPEND_ONLY) {
    statements.push(`GRANT SELECT, INSERT ON ${table} TO ${role}`)
    // Stated explicitly even though it is the default: this is the line that
    // makes the audit log append-only for the application.
    statements.push(`REVOKE UPDATE, DELETE ON ${table} FROM ${role}`)
  }

  for (const table of DELETABLE) {
    statements.push(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO ${role}`)
  }

  for (const view of READ_ONLY_VIEWS) {
    statements.push(`GRANT SELECT ON ${view} TO ${role}`)
  }

  for (const table of READ_ONLY_TABLES) {
    statements.push(`GRANT SELECT ON ${table} TO ${role}`)
    statements.push(`REVOKE INSERT, UPDATE, DELETE ON ${table} FROM ${role}`)
  }

  statements.push(schemaRegisterGrant(role))

  // bigserial on audit_log: without this the app cannot insert.
  statements.push(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`)

  return statements
}

export async function applyGrants(connectionString?: string): Promise<number> {
  const client = new pg.Client({
    connectionString: connectionString ?? env.DATABASE_OWNER_URL ?? env.DATABASE_URL,
  })
  await client.connect()

  try {
    const statements = grantStatements()
    for (const statement of statements) {
      await client.query(statement)
    }
    return statements.length
  } finally {
    await client.end()
  }
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) {
  applyGrants()
    .then((count) => {
      logger.info({ statements: count, role: APP_ROLE }, 'grants applied')
      process.exit(0)
    })
    .catch((error: unknown) => {
      logger.error({ err: error }, 'applying grants failed')
      process.exit(1)
    })
}
