/**
 * Chambers the workbook names that the system does not have yet.
 *
 * The importer matches a workbook chamber to a system chamber by its exact
 * normalised Arabic name, and rejects every row of a chamber it cannot match. On
 * a fresh database that is every row. The preview therefore lists those names so
 * the admin can add them with one press. Nothing is created by reading the file.
 *
 * A name that only differs from an existing chamber by letter variants, spaces
 * or case is a near miss, not a new chamber: adding it would create a second
 * chamber for the same room. It is listed as a near miss and never offered.
 */
import { query, withTransaction } from '../../db/pool.js'
import { errors } from '../../lib/errors.js'
import { appendAudit } from '../../plugins/audit.js'
import { text } from './clean.js'
import type { ImportActor } from './service.js'
import type { ChamberFindings } from './types.js'

/** The comparison key: the same name once spelling variants are ignored. */
export function foldName(value: string): string {
  return text(value)
    .normalize('NFKC')
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '') // harakat, dagger alef, tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/[\s\-_.]/g, '')
}

type Existing = { id: string; code: string; name_ar: string }

/**
 * Splits the workbook's chamber names into: already in the system (exact),
 * near misses of a system chamber, and missing.
 *
 * @param named workbook chamber name → rows that carry it
 */
export function analyseChambers(named: Map<string, number>, existing: Existing[]): ChamberFindings {
  const exact = new Set(existing.map((row) => text(row.name_ar)))
  const byFold = new Map(existing.map((row) => [foldName(row.name_ar), row]))
  const missing: ChamberFindings['missing'] = []
  const nearMisses: ChamberFindings['nearMisses'] = []
  const seenFold = new Map<string, string>()

  for (const [name, rows] of named) {
    const clean = text(name).trim()
    if (clean === '' || clean === '0' || exact.has(clean)) continue
    const key = foldName(clean)
    if (key === '') continue
    const near = byFold.get(key)
    if (near !== undefined) {
      nearMisses.push({ name: clean, rows, existingId: near.id, existingCode: near.code, existingName: near.name_ar })
      continue
    }
    // Two workbook spellings of the same new chamber: offer one, not both.
    const earlier = seenFold.get(key)
    if (earlier !== undefined) {
      const first = missing.find((m) => m.name === earlier)!
      first.rows += rows
      first.alsoSpelled = [...(first.alsoSpelled ?? []), clean]
      continue
    }
    seenFold.set(key, clean)
    missing.push({ name: clean, rows })
  }
  return { missing, nearMisses }
}

export async function loadExisting(): Promise<Existing[]> {
  return query<Existing>('SELECT id, code, name_ar FROM warehouses WHERE is_active = true')
}

/** The next free codes: CH-1, CH-2 ... (2 to 10 characters, upper case). */
function nextCodes(taken: Set<string>, count: number): string[] {
  const out: string[] = []
  let n = 1
  while (out.length < count) {
    const code = `CH-${n}`
    n += 1
    if (!taken.has(code)) out.push(code)
  }
  return out
}

/**
 * Creates the chambers a preview listed as missing, and only those. The run must
 * still be a preview; the file has to be read again afterwards because the rows
 * were cleaned against the old register.
 */
export async function createMissingChambers(
  runId: string,
  actor: ImportActor,
): Promise<{ created: { id: string; code: string; name: string }[]; skipped: string[] }> {
  const rows = await query<{ status: string; summary: { chambers?: ChamberFindings } }>(
    'SELECT status, summary FROM import_runs WHERE id = $1',
    [runId],
  )
  const run = rows[0]
  if (run === undefined) throw errors.notFound('Import run')
  if (run.status !== 'preview') {
    throw errors.conflict('IMPORT_RUN_NOT_PREVIEW', 'Chambers can only be added from a preview that has not been imported', {})
  }
  const wanted = run.summary.chambers?.missing ?? []
  if (wanted.length === 0) return { created: [], skipped: [] }

  return withTransaction(async (tx) => {
    // Checked again inside the transaction: a name added since the preview is not added twice.
    const current = await tx.query<Existing>('SELECT id, code, name_ar FROM warehouses')
    const taken = new Set(current.rows.map((row) => row.code))
    const present = new Set(current.rows.map((row) => foldName(row.name_ar)))
    const todo = wanted.filter((item) => !present.has(foldName(item.name)))
    const skipped = wanted.filter((item) => present.has(foldName(item.name))).map((item) => item.name)
    const codes = nextCodes(taken, todo.length)
    const created: { id: string; code: string; name: string }[] = []

    for (const [index, item] of todo.entries()) {
      const code = codes[index]!
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO warehouses (code, name_ar, name_en, supervisor_user_id, sort_order)
         VALUES ($1, $2, NULL, NULL, $3) RETURNING id`,
        [code, item.name, index],
      )
      const id = inserted.rows[0]!.id
      created.push({ id, code, name: item.name })
      await appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'warehouse.created',
        entity: 'warehouse',
        entityId: id,
        after: { code, nameAr: item.name, source: 'import-preview', runId },
        requestId: actor.requestId ?? null,
        deviceId: actor.deviceId ?? null,
      })
    }
    return { created, skipped }
  })
}
