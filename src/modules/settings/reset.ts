/**
 * The reset: empty the warehouse and keep the account that asked for it.
 *
 * The owner asked for one button in الإعدادات that wipes everything so he can
 * start a season clean. A single click must not be able to destroy him, so this
 * does four things in this order and refuses to go on if any of them fails:
 *
 *  1. Checks his password against his own row. A wrong password is nothing
 *     happened: no dump, no deletes, one audit row saying it was refused.
 *  2. Takes a full copy of the database through the backup service, which writes
 *     a timestamped file, reads it back and looks for the line pg_dump writes at
 *     the end. A file that is short, empty or unreadable aborts the reset.
 *  3. Empties the tables in RESET_TABLES and the other accounts, on the owner
 *     connection, in one transaction. The audit table is TRUNCATEd rather than
 *     DELETEd because its own trigger forbids row deletes, for every role.
 *  4. Writes one audit row naming who reset, when, and the copy's path. That row
 *     is written after the wipe, so it is the first row of the new chain and it
 *     survives.
 *
 * What survives is SURVIVORS, in one place, so changing it is one edit.
 */
import pg from 'pg'
import { env } from '../../config/env.js'
import { errors } from '../../lib/errors.js'
import { verifyPassword } from '../../lib/passwords.js'
import { pool, queryOne } from '../../db/pool.js'
import { appendAudit } from '../../plugins/audit.js'
import type { AuthContext } from '../../types/fastify.js'
import * as backups from '../backups/service.js'

/**
 * Everything the reset empties. One list, so adding a table later is one line
 * here and nowhere else. `items` is in it because the owner said "كل حاجه"; if
 * he decides to keep his item master, delete that line and nothing else.
 */
export const RESET_TABLES = [
  'attachments',
  'audit_log',
  'backup_checks',
  'backups',
  'batch_balances',
  'batch_resolutions',
  'batches',
  'dispatch_submissions',
  'documents',
  'idempotency_keys',
  'import_runs',
  'item_shelf_life',
  'items',
  'movements',
  'notification_dismissals',
  'opening_count_lines',
  'opening_counts',
  'pdf_jobs',
  'permit_lines',
  'permits',
  'stg_batch',
  'stg_issue',
  'stg_item',
  'stg_movement',
  'stock_count_lines',
  'stock_counts',
  'user_warehouses',
  'warehouses',
] as const

/**
 * What the reset keeps: the settings row (so the company name still prints), the
 * migration ledger (so the app still knows the schema), the two reference lists
 * he maintains by hand, and his own account with its sessions.
 */
export const SURVIVORS = ['settings', 'schema_migrations', 'categories', 'destinations', 'users (the account that reset)'] as const

export type ResetResult = {
  dumpPath: string
  dumpBytes: number
  tables: string[]
  kept: string[]
}

function ownerUrl(): string {
  return env.DATABASE_OWNER_URL ?? env.DATABASE_URL
}

/** The password check, against the row of the account that is asking. */
async function assertOwnPassword(actor: AuthContext, password: string): Promise<void> {
  const row = await queryOne<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = $1',
    [actor.userId],
  )
  if (!row) throw errors.unauthenticated('Sign in again')
  if (!(await verifyPassword(row.password_hash, password))) {
    throw errors.badRequest('The password is not right. Nothing was deleted.')
  }
}

export async function runReset(actor: AuthContext, password: string, requestId: string | null): Promise<ResetResult> {
  // 1. The password, before anything else is touched.
  try {
    await assertOwnPassword(actor, password)
  } catch (failure) {
    await appendOne(actor, 'settings.reset_refused', { reason: 'wrong password' }, requestId)
    throw failure
  }

  // 2. The copy, before anything is deleted. runBackup writes the row and the
  //    file and reads the file back; assertDumpComplete is the gate.
  const copy = await backups.runBackup(actor, 'manual')
  if (copy.status !== 'done' || copy.fileName === null) {
    throw errors.badRequest('The copy did not finish, so nothing was deleted')
  }
  // The copy beside the database is the one this depends on. The second location
  // is optional - copyOffsite records its own failure rather than throwing - so a
  // server that keeps one copy must still be able to wipe.
  const { path: copyPath } = await backups.filePathOf(copy.id)
  const bytes = await backups.assertDumpComplete(copyPath)

  // 3. The wipe, on the owner connection, in one transaction: either the whole
  //    warehouse is empty or none of it is.
  const client = new pg.Client({ connectionString: ownerUrl() })
  await client.connect()
  try {
    await client.query('BEGIN')
    await client.query(`TRUNCATE TABLE ${RESET_TABLES.join(', ')} RESTART IDENTITY CASCADE`)
    // Sessions first: refresh_tokens points at users, so deleting the accounts
    // before their rows would fail the whole transaction. His own session stays,
    // so the screen that pressed the button is still signed in afterwards.
    await client.query('DELETE FROM refresh_tokens WHERE user_id <> $1', [actor.userId])
    await client.query('DELETE FROM users WHERE id <> $1', [actor.userId])
    await client.query('COMMIT')
  } catch (failure) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw failure
  } finally {
    await client.end()
  }

  // 4. The one row that says it happened, written after the wipe so it is the
  //    first row of the new chain.
  await appendOne(
    actor,
    'settings.reset',
    { dumpPath: copyPath, dumpBytes: bytes, tables: RESET_TABLES, kept: SURVIVORS },
    requestId,
  )

  return { dumpPath: copyPath, dumpBytes: bytes, tables: [...RESET_TABLES], kept: [...SURVIVORS] }
}

/** One audit row, hash-chained like every other, in its own transaction. */
async function appendOne(
  actor: AuthContext,
  action: string,
  after: unknown,
  requestId: string | null,
): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await appendAudit(client, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action,
      entity: 'settings',
      entityId: 'reset',
      after,
      requestId,
    })
    await client.query('COMMIT')
  } catch (failure) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw failure
  } finally {
    client.release()
  }
}

/** What the screen shows before anybody presses anything. */
export function describe(): { tables: string[]; kept: string[] } {
  return { tables: [...RESET_TABLES], kept: [...SURVIVORS] }
}
