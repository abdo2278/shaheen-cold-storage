/**
 * Undoing an import run (the owner runs the system on his real data as a trial and
 * clears it afterwards).
 *
 * The undo removes exactly what the run created and nothing else. That is only
 * possible because every row the import writes carries the run that made it
 * (migration 072), so the undo never has to guess from timestamps, and it never
 * touches a row recorded by hand.
 *
 * It refuses rather than guesses. Each refusal below exists because the
 * alternative would leave a record pointing at nothing, or would delete work
 * someone did by hand:
 *
 *  - the run is not committed, so there is nothing to undo;
 *  - a later committed run touched one of the same chambers: undoing this one
 *    would leave the later run's numbers standing on nothing, so the later run
 *    goes first (last in, first out);
 *  - another run's movement sits on a batch this run created;
 *  - one of its movements has been reversed;
 *  - a dispatch submission or an attachment points at one of its movements;
 *  - a negative batch from this run has already been decided (a count or an
 *    adjustment was posted), because that decision is the owner's and its result
 *    must not disappear underneath him.
 *
 * What it deliberately does not do: it does not delete the audit log (the app role
 * cannot), it does not delete users, and it does not touch settings. It leaves a
 * permit row alone when a later movement uses it.
 */
import { query, withTransaction } from '../../db/pool.js'
import { errors } from '../../lib/errors.js'
import { appendAudit } from '../../plugins/audit.js'
import type { ImportActor } from './service.js'

export type UndoResult = {
  runId: string
  removed: { movements: number; batches: number; items: number; permits: number }
}

type RunRow = { id: string; status: string; created_at: Date; committed_at: Date | null }

async function count(tx: { query: (sql: string, values?: unknown[]) => Promise<{ rows: { n: number }[] }> }, sql: string, values: unknown[]): Promise<number> {
  const result = await tx.query(sql, values)
  return Number(result.rows[0]?.n ?? 0)
}

export async function undoRun(runId: string, actor: ImportActor): Promise<UndoResult> {
  return withTransaction(async (tx) => {
    const run = (await tx.query<RunRow>(`SELECT id, status, created_at, committed_at FROM import_runs WHERE id = $1 FOR UPDATE`, [runId]))
      .rows[0]
    if (run === undefined) throw errors.notFound('import run')
    if (run.status === 'undone') {
      throw errors.conflict('IMPORT_ALREADY_UNDONE', 'This import run has already been undone', { runId })
    }
    if (run.status !== 'committed') {
      throw errors.conflict('IMPORT_NOT_COMMITTED', 'Only a committed import run can be undone', {
        runId,
        status: run.status,
      })
    }

    const chambers = (
      await tx.query<{ warehouse_id: string }>(
        `SELECT DISTINCT b.warehouse_id
           FROM movements m JOIN batches b ON b.id = m.batch_id
          WHERE m.import_run_id = $1`,
        [runId],
      )
    ).rows.map((row) => row.warehouse_id)

    if (chambers.length > 0) {
      // "Later" means committed after this run, and never this run itself: a run
      // cannot be its own successor.
      const later = await count(
        tx,
        `SELECT count(*)::int AS n
           FROM import_runs r2
          WHERE r2.status = 'committed'
            AND r2.id <> $3
            AND COALESCE(r2.committed_at, r2.created_at) > COALESCE($4::timestamptz, $2::timestamptz)
            AND EXISTS (
              SELECT 1 FROM movements m2 JOIN batches b2 ON b2.id = m2.batch_id
               WHERE m2.import_run_id = r2.id AND b2.warehouse_id = ANY($1::uuid[])
            )`,
        [chambers, run.created_at, runId, run.committed_at],
      )
      if (later > 0) {
        throw errors.conflict(
          'IMPORT_NOT_LATEST',
          'A later import run touched the same chambers. Undo that one first.',
          { runId, laterRuns: later },
        )
      }
    }

    const foreignMovements = await count(
      tx,
      `SELECT count(*)::int AS n
         FROM movements m JOIN batches b ON b.id = m.batch_id
        WHERE b.import_run_id = $1 AND m.import_run_id IS DISTINCT FROM $1`,
      [runId],
    )
    if (foreignMovements > 0) {
      throw errors.conflict(
        'IMPORT_HAS_LATER_ACTIVITY',
        'A batch created by this run carries movements that did not come from it. They were recorded by hand or by another process, and undoing the import would delete their batch underneath them.',
        { runId, movements: foreignMovements },
      )
    }

    const reversals = await count(
      tx,
      `SELECT count(*)::int AS n FROM movements
        WHERE reverses_movement_id IN (SELECT id FROM movements WHERE import_run_id = $1)`,
      [runId],
    )
    if (reversals > 0) {
      throw errors.conflict(
        'IMPORT_HAS_LATER_ACTIVITY',
        'One of the movements from this run has been reversed since. The reversal is a record of its own and the import cannot be undone underneath it.',
        { runId, reversals },
      )
    }

    const submissions = await count(
      tx,
      `SELECT count(*)::int AS n FROM dispatch_submissions
        WHERE movement_id IN (SELECT id FROM movements WHERE import_run_id = $1)`,
      [runId],
    )
    const attachments = await count(
      tx,
      `SELECT count(*)::int AS n FROM attachments
        WHERE movement_id IN (SELECT id FROM movements WHERE import_run_id = $1)`,
      [runId],
    )
    if (submissions + attachments > 0) {
      throw errors.conflict(
        'IMPORT_HAS_LATER_ACTIVITY',
        'A dispatch submission or an attachment points at one of the movements from this run.',
        { runId, submissions, attachments },
      )
    }

    const decided = await count(
      tx,
      `SELECT count(*)::int AS n FROM batch_resolutions WHERE run_id = $1 AND resolution <> 'pending'`,
      [runId],
    )
    if (decided > 0) {
      throw errors.conflict(
        'IMPORT_NEGATIVES_DECIDED',
        'A negative batch from this run has already been decided. That decision is the owner\'s, and its result cannot be removed by an import undo.',
        { runId, decided },
      )
    }

    const removed = (
      await tx.query<{ result: { movements: number; batches: number; items: number; permits: number } }>(
        `SELECT import_undo_run($1) AS result`,
        [runId],
      )
    ).rows[0]!.result

    await tx.query(`UPDATE import_runs SET status = 'undone', undone_at = now(), undone_by = $2 WHERE id = $1`, [
      runId,
      actor.userId,
    ])

    await appendAudit(tx, {
      actorUserId: actor.userId,
      roleAtTime: actor.role,
      action: 'import.undone',
      entity: 'import_run',
      entityId: runId,
      before: { status: 'committed' },
      after: removed,
    })

    return { runId, removed }
  })
}
