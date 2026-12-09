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
  // Phase 6: the import run, its staging rows and issues, the opening count and
  // its lines, and one resolution row per negative batch. The staging tables are
  // written and cleared per run, so they are read-write; nothing here is
  // append-only, because a preview is deleted and repeated by design.
  'import_runs',
  'stg_item',
  'stg_batch',
  'stg_movement',
  'stg_issue',
  'opening_counts',
  'opening_count_lines',
  'batch_resolutions',
]

/** Append-only: SELECT and INSERT only. */
const APPEND_ONLY = ['audit_log', 'movements', 'notification_dismissals']

/** Rows the app is allowed to remove: sessions, the assignment join table, and a
 * line the storekeeper takes off a permit that has not been submitted yet. */
const DELETABLE = ['refresh_tokens', 'user_warehouses', 'permit_lines']

/**
 * Views. Postgres checks SELECT on the view itself before it runs it, so a role
 * with rights on the tables underneath still needs this line. That is exactly
 * the error that appears the first time an endpoint reads a view.
 */
const READ_ONLY_VIEWS = ['item_shelf_life_current']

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
