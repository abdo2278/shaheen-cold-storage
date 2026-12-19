/**
 * Removing an import attempt that wrote nothing.
 *
 * The owner's early uploads came back with errors and stayed in the list. Those
 * runs are previews: reading the file writes its rows into the staging tables
 * and nothing else, so no movement, batch, item, permit or chamber exists
 * because of them, and the whole attempt can go.
 *
 * The foreign keys do the safety work. stg_item, stg_batch, stg_movement,
 * stg_issue and batch_resolutions cascade from import_runs, so deleting the run
 * removes its own rows and nothing else. movements, batches, items and permits
 * point at a run without a cascade, so if a single real row ever carried this
 * run's id the delete would fail instead of erasing stock history. The status
 * check below refuses before that even comes up.
 *
 * A committed run keeps its record: it has data behind it, and the تراجع action
 * is the one that removes that data, with its own refusals. An undone run is the
 * history of a real import and stays too.
 */
import { withTransaction } from '../../db/pool.js'
import { errors } from '../../lib/errors.js'
import { appendAudit } from '../../plugins/audit.js'
import type { ImportActor } from './service.js'

export type DiscardResult = { runId: string; fileName: string; removedStagingRows: number }

type RunRow = { id: string; status: string; file_name: string }

export async function discardRun(runId: string, actor: ImportActor): Promise<DiscardResult> {
  return withTransaction(async (tx) => {
    const run = (
      await tx.query<RunRow>(`SELECT id, status, file_name FROM import_runs WHERE id = $1 FOR UPDATE`, [runId])
    ).rows[0]
    if (run === undefined) throw errors.notFound('import run')

    if (run.status === 'committed') {
      throw errors.conflict(
        'IMPORT_ALREADY_COMMITTED',
        'This import wrote data. Removing an import that wrote data is the تراجع action, not حذف.',
        { runId, status: run.status },
      )
    }
    /*
     * An undone run may be removed (owner, 2026-12-19): it wrote data that the
     * undo already took back, so what is left is an empty attempt that fills the
     * history list and stops him starting over. The undo itself stays in the
     * audit log, which is the record that matters.
     */

    // Belt and braces: a run that is not committed should own no ledger row at
    // all. If one is tagged with it anyway, the attempt is not the harmless
    // preview it claims to be and is not deleted.
    const owned = (
      await tx.query<{ n: string }>(
        `SELECT (
           (SELECT count(*) FROM movements WHERE import_run_id = $1)
         + (SELECT count(*) FROM batches   WHERE import_run_id = $1)
         + (SELECT count(*) FROM items     WHERE import_run_id = $1)
         + (SELECT count(*) FROM permits   WHERE import_run_id = $1)
         )::text AS n`,
        [runId],
      )
    ).rows[0]!.n
    if (owned !== '0') {
      throw errors.conflict(
        'IMPORT_HAS_DATA',
        'This import is tagged with rows in the ledger, so it is not a harmless preview and is not deleted.',
        { runId, rows: owned },
      )
    }

    const staging = (
      await tx.query<{ n: string }>(
        `SELECT (
           (SELECT count(*) FROM stg_item     WHERE run_id = $1)
         + (SELECT count(*) FROM stg_batch    WHERE run_id = $1)
         + (SELECT count(*) FROM stg_movement WHERE run_id = $1)
         + (SELECT count(*) FROM stg_issue    WHERE run_id = $1)
         )::text AS n`,
        [runId],
      )
    ).rows[0]!.n

    await tx.query(`DELETE FROM import_runs WHERE id = $1`, [runId])

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'import.discarded',
      entity: 'import_run',
      entityId: runId,
      before: { status: run.status, fileName: run.file_name, stagingRows: Number(staging) },
      after: { deleted: true },
    })

    return { runId, fileName: run.file_name, removedStagingRows: Number(staging) }
  })
}
