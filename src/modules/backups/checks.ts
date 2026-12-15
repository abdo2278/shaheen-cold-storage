/**
 * A restore drill, recorded.
 *
 * `restore.ts` does the work; this file decides which copy to check, writes the
 * row before the drill starts, and turns the outcome into a register row the
 * backup screen and the health report can read.
 */
import { basename } from 'node:path'
import { query, queryOne } from '../../db/pool.js'
import { AppError, errorForPgCode, errors } from '../../lib/errors.js'
import { drill, type CheckResult, type DrillOutcome, type ScratchInfo } from './restore.js'
import { filePathOf, type BackupRow, type CheckRow } from './service.js'

export type RunCheckOptions = {
  /** A row in the register to check. Defaults to the newest finished copy. */
  backupId?: string
  /** A file on disk to check, instead of a row (a copy downloaded and copied back). */
  path?: string
  /** Keep the scratch database. */
  keep?: boolean
  /** The admin who ran it, when a person did. */
  actorId?: string | null
  onProgress?: (line: string) => void
}

const CHECK_SELECT = `
  SELECT c.id, c.backup_id AS "backupId", c.status,
         c.started_at AS "startedAt", c.finished_at AS "finishedAt",
         c.scratch_database AS "scratchDatabase",
         c.tables_compared AS "tablesCompared", c.rows_compared::double precision AS "rowsCompared",
         c.mismatched_tables AS "mismatchedTables", c.detail
    FROM backup_checks c`

/** The newest finished copy, which is the one a drill checks by default. */
async function newestDone(): Promise<BackupRow> {
  const row = await queryOne<BackupRow>(
    `SELECT id, kind, status, started_at AS "startedAt", finished_at AS "finishedAt",
            byte_size::int AS "byteSize", sha256, file_name AS "fileName", error,
            disk_free_bytes::double precision AS "diskFreeBytes",
            copy_path AS "copyPath", copy_at AS "copyAt", copy_error AS "copyError", manifest,
            created_by AS "createdBy", null::text AS "createdByName"
       FROM backups WHERE status = 'done' ORDER BY finished_at DESC LIMIT 1`,
  )
  if (row === undefined) throw errors.conflict('NO_BACKUP', 'there is no finished copy to check yet')
  return row
}

export type CheckOutcome = {
  check: CheckRow
  backup: BackupRow | null
  result: CheckResult | null
  scratch: string | null
  passed: boolean
  /** True when the scratch database was dropped; false when it is still there. */
  scratchDropped: boolean
  dropError: string | null
  /**
   * Why the drill did not prove the copy, as a code the screen already has words
   * for, or null when the drill ran and reported a comparison. The English
   * sentence stays in `check.detail` for the log and for support; an Arabic
   * screen must never print it (owner, 2026-12-14).
   */
  code: string | null
}

export async function runCheck(options: RunCheckOptions = {}): Promise<CheckOutcome> {
  const say = options.onProgress ?? (() => {})

  let backup: BackupRow | null = null
  // Declared out here because the failure path writes the reason into the row
  // this drill opened, and the row may not exist yet when the first thing that
  // can fail fails.
  let checkId: string | null = null
  let path: string

  /*
   * Everything is inside the try, including finding the copy and opening the
   * drill's own row.
   *
   * It was not, and that was a hole: a database that refused the INSERT into
   * backup_checks (a grant that was never re-applied, a table a migration had
   * not created yet) threw before the try and left the API answering "Something
   * went wrong on the server" with the one useful sentence in the log. A drill
   * that cannot run is a failed check with a reason, never a bare 500
   * (owner, 2026-12-14).
   */
  try {
    if (options.path !== undefined) {
      path = options.path
      backup = (await queryOne<BackupRow>(
        `SELECT id, kind, status, started_at AS "startedAt", finished_at AS "finishedAt",
                byte_size::int AS "byteSize", sha256, file_name AS "fileName", error,
                disk_free_bytes::double precision AS "diskFreeBytes",
                copy_path AS "copyPath", copy_at AS "copyAt", copy_error AS "copyError", manifest,
                created_by AS "createdBy", null::text AS "createdByName"
           FROM backups WHERE file_name = $1 ORDER BY started_at DESC LIMIT 1`,
        [basename(path)],
      )) ?? null
    } else if (options.backupId !== undefined) {
      const opened = await filePathOf(options.backupId)
      backup = opened.row
      path = opened.path
    } else {
      backup = await newestDone()
      path = (await filePathOf(backup.id)).path
    }

    const started = await queryOne<{ id: string }>(
      `INSERT INTO backup_checks (backup_id, status, created_by) VALUES ($1, 'running', $2) RETURNING id`,
      [backup?.id ?? null, options.actorId ?? null],
    )
    // A check of a file that is not in the register has no row to point at: the
    // foreign key says so, and a file that is not registered is not a copy this
    // system made.
    checkId = started?.id ?? null

    const outcome: DrillOutcome = await drill({
      path,
      backupId: backup?.id,
      keep: options.keep,
      manifest: backup?.manifest ?? null,
      onProgress: say,
    })
    const detail = withScratchNote(
      outcome.result.mismatches.length === 0
        ? `${outcome.result.tables} tables, ${outcome.result.sequences} sequences and ` +
          `${outcome.result.migrations} migrations came back; ` +
          (outcome.result.proven
            ? outcome.result.changed.length === 0
              ? 'every row matched what the database held when the copy was taken'
              : `${outcome.result.changed.length} table(s) have moved since the copy was taken`
            : 'the copy loaded and every table is present, but it carries no record of what it held, ' +
              'so the rows themselves were not proven')
        : outcome.result.mismatches.slice(0, 5).join('; ').slice(0, 1000),
      outcome,
    )
    if (checkId !== null) {
      await query(
        `UPDATE backup_checks
            SET status = $2, finished_at = now(), scratch_database = $3,
                tables_compared = $4, rows_compared = $5, mismatched_tables = $6, detail = $7
          WHERE id = $1`,
        [
          checkId,
          outcome.passed ? 'passed' : 'failed',
          outcome.scratch,
          outcome.result.tables,
          outcome.result.rows,
          outcome.result.mismatches
            .filter((line) => line.includes(':'))
            .map((line) => line.split(':')[0]!.slice(0, 120)),
          detail,
        ],
      )
    }
    const check =
      checkId === null
        ? synthetic(outcome, detail)
        : (await queryOne<CheckRow>(`${CHECK_SELECT} WHERE c.id = $1`, [checkId]))!
    return {
      check,
      backup,
      result: outcome.result,
      scratch: outcome.scratch,
      passed: outcome.passed,
      scratchDropped: outcome.scratchDropped,
      dropError: outcome.dropError,
      // The drill ran and answered about the copy itself: there is nothing to
      // translate, the detail is a comparison and not an error.
      code: null,
    }
  } catch (error) {
    const message = (error as Error).message.slice(0, 1000)
    const code =
      error instanceof AppError
        ? error.code
        : (errorForPgCode((error as { code?: string }).code)?.code ?? 'RESTORE_CHECK_FAILED')
    // The register keeps the English sentence: it is what support reads.
    if (checkId !== null) {
      try {
        await query(
          `UPDATE backup_checks SET status = 'failed', finished_at = now(), detail = $2 WHERE id = $1`,
          [checkId, message],
        )
      } catch (writeError) {
        // The row could not be written either. That is not a reason to lose the
        // reason the drill failed, so the answer goes out unrecorded.
        say(`the drill's row could not be updated: ${(writeError as Error).message}`)
      }
    }
    const check =
      checkId === null
        ? synthetic(null, message)
        : (await queryOne<CheckRow>(`${CHECK_SELECT} WHERE c.id = $1`, [checkId]).catch(() => undefined)) ??
          synthetic(null, message)
    // A drill that failed may still have dropped its scratch database; saying it
    // was left behind when it was not sends the operator to clean up nothing.
    const scratchInfo = (error as Error & { scratchInfo?: ScratchInfo }).scratchInfo ?? null
    return {
      check,
      backup,
      result: null,
      scratch: scratchInfo?.scratch ?? null,
      passed: false,
      scratchDropped: scratchInfo?.scratchDropped ?? false,
      dropError: scratchInfo?.dropError ?? null,
      code,
    }
  }
}

/** The detail line, with a note when the scratch database is still there. */
function withScratchNote(detail: string, outcome: DrillOutcome): string {
  if (outcome.scratchDropped || outcome.dropError === null) return detail
  return `${detail} (the scratch database ${outcome.scratch} could not be dropped: ${outcome.dropError})`.slice(0, 1000)
}

/** A result for a file that is not in the register: nothing is written down. */
function synthetic(outcome: DrillOutcome | null, detail: string): CheckRow {
  return {
    id: 'not-recorded',
    backupId: null,
    status: outcome === null ? 'failed' : outcome.passed ? 'passed' : 'failed',
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    scratchDatabase: outcome?.scratch ?? null,
    tablesCompared: outcome?.result.tables ?? null,
    rowsCompared: outcome?.result.rows ?? null,
    mismatchedTables: outcome?.result.mismatches ?? [],
    detail,
  }
}
