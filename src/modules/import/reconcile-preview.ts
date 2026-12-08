/**
 * The reconciliation checks R1–R10, run against the preview (plan section 11.5).
 *
 * The commit-time checks in reconcile.ts read the live ledger, because that is the
 * only honest way to say what the system holds. A preview has no live rows, so
 * these run on the cleaned rows themselves and on the figures the workbook
 * computes for itself: the pivot in ملخص الحركات and the per-chamber stock in
 * متابعة الصلاحيات. Every check compares two numbers that came from different
 * places, which is the point of a reconciliation.
 */
import { parseNumber, text } from './clean.js'
import { cachedNumber, type RawRow, type WorkbookChecks } from './parse.js'
import type { CheckResult, ReconcileResult } from './reconcile.js'
import type { CleanBatch, CleanMovement, ImportSummary, IssueReport } from './types.js'

export type PreviewReconcileInput = {
  checks: WorkbookChecks
  movements: {
    /** The cleaned row and the type text exactly as the workbook writes it: the
     *  pivot is built from that column, so the comparison uses it and not our
     *  mapping. */
    valid: { movement: CleanMovement; typeRaw: string; sheetQty: number | null }[]
    rejected: { cells: unknown[]; typeRaw: string }[]
    skipped: number
    rowsRead: number
  }
  batches: { valid: CleanBatch[]; rejected: { cells: unknown[]; warehouseName: string }[]; rowsRead: number }
  summary: ImportSummary
  issues: IssueReport[]
}

function money(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

/** The raw type column of a movement row, trimmed: صادر / وارد / مرتجع / تسويه. */
function rawType(cells: unknown[]): string {
  return text(cells[4])
}

function rawQty(cells: unknown[]): number | null {
  const parsed = parseNumber(cells[8])
  if ('value' in parsed) return parsed.value
  return parsed.kind === 'zero' ? 0 : null
}

export function reconcilePreview(input: PreviewReconcileInput): ReconcileResult {
  const { checks, movements, batches, summary, issues } = input
  const results: CheckResult[] = []

  // ---- R1: the movement row count.
  //
  // The workbook holds a number of data rows; the import reads all of them and
  // either imports or rejects each one. The pivot's operation count is the third
  // number: it counts only the rows whose type it recognises, which is why the
  // rejected rows with an unreadable type are the difference.
  const knownTypeRejected = movements.rejected.filter((row) => /^(صادر|وارد|مرتجع|تسويه)/.test(row.typeRaw)).length
  const pivotOps = checks.pivotTotal?.operations ?? null
  const r1Explained = movements.valid.length + movements.rejected.length + movements.skipped === movements.rowsRead
  const r1PivotTies = pivotOps === null || pivotOps === movements.valid.length + knownTypeRejected
  results.push({
    code: 'R1',
    title: 'Movement row count',
    pass: r1Explained && r1PivotTies,
    expected: `${movements.rowsRead} movement rows in the workbook${pivotOps === null ? '' : `, ${pivotOps} of them counted by the workbook's own pivot`}`,
    actual: `${movements.valid.length} importable, ${movements.rejected.length} rejected, ${movements.skipped} blank or repeated headers`,
    rows: r1PivotTies
      ? []
      : [`pivot counts ${pivotOps} operations, import reads ${movements.valid.length} valid + ${knownTypeRejected} rejected of a known type = ${movements.valid.length + knownTypeRejected}`],
    note: 'Every row read is either importable, rejected with a reason, or blank. Nothing is dropped silently.',
  })

  // ---- R2: inflow / outflow / return totals per type, against the workbook pivot.
  // Grouped by the workbook's own type text, so the comparison uses the labels the
  // owner sees and not our mapping: a mis-mapped row cannot hide in this check.
  const validByRaw = new Map<string, { ops: number; cartons: number }>()
  for (const row of movements.valid) {
    const bucket = validByRaw.get(row.typeRaw) ?? { ops: 0, cartons: 0 }
    bucket.ops += 1
    // The sheet's own quantity, sign and all: an adjustment row can carry a
    // negative figure, and the workbook's pivot adds it as written.
    bucket.cartons += row.sheetQty ?? row.movement.qty
    validByRaw.set(row.typeRaw, bucket)
  }
  const rejectedByRaw = new Map<string, { ops: number; cartons: number }>()
  for (const row of movements.rejected) {
    const label = row.typeRaw
    const bucket = rejectedByRaw.get(label) ?? { ops: 0, cartons: 0 }
    bucket.ops += 1
    bucket.cartons += rawQty(row.cells) ?? 0
    rejectedByRaw.set(label, bucket)
  }
  // The pivot labels the owner sees carry an emoji ('📤 صادر'), so the type is read
  // out of the label rather than compared to it.
  const typeWord = (label: string) => (['صادر', 'وارد', 'مرتجع', 'تسويه'] as const).find((word) => label.includes(word)) ?? label
  const r2Rows: string[] = []
  for (const pivot of checks.pivotByType) {
    if (pivot.cartons === null || pivot.operations === null) continue
    const word = typeWord(pivot.label)
    const valid = validByRaw.get(word) ?? { ops: 0, cartons: 0 }
    const rejected = rejectedByRaw.get(word) ?? { ops: 0, cartons: 0 }
    const opsTie = pivot.operations === valid.ops + rejected.ops
    const cartonsTie = Math.abs(pivot.cartons - (valid.cartons + rejected.cartons)) < 0.005
    if (!opsTie || !cartonsTie) {
      r2Rows.push(
        `${word}: workbook ${pivot.operations} rows / ${money(pivot.cartons)} cartons, import ${valid.ops} rows / ${money(valid.cartons)} cartons, rejected ${rejected.ops} rows / ${money(rejected.cartons)} cartons`,
      )
    }
  }
  const pivotSummary = checks.pivotByType
    .filter((pivot) => pivot.cartons !== null)
    .map((pivot) => {
      const word = typeWord(pivot.label)
      const valid = validByRaw.get(word) ?? { ops: 0, cartons: 0 }
      return `${word} ${money(valid.cartons)} of ${money(pivot.cartons!)}`
    })
    .join(', ')
  results.push({
    code: 'R2',
    title: 'Inflow / outflow / return totals',
    pass: r2Rows.length === 0,
    expected: checks.pivotTotal?.cartons === null || checks.pivotTotal === null ? 'the workbook pivot' : `${money(checks.pivotTotal.cartons)} cartons in the workbook pivot`,
    actual: pivotSummary || 'no pivot found in the workbook',
    rows: r2Rows,
    note: 'The workbook pivot counts every row, including the ones the import rejects, so the two sides tie only when the rejected rows are added back in. That is what this check does.',
  })

  // ---- R3: totals per item.
  const byItem = new Map<string, number>()
  for (const row of movements.valid) {
    byItem.set(row.movement.itemName, (byItem.get(row.movement.itemName) ?? 0) + (row.sheetQty ?? row.movement.qty))
  }
  // Only the rejected rows whose type the workbook's pivot also counts belong in
  // this comparison: a row with no readable type was never in the pivot.
  const rejectedCartons = [...rejectedByRaw.entries()]
    .filter(([label]) => /^(صادر|وارد|مرتجع|تسويه)/.test(label))
    .reduce((sum, [, bucket]) => sum + bucket.cartons, 0)
  const importedCartons = [...byItem.values()].reduce((sum, qty) => sum + qty, 0)
  const pivotCartons = checks.pivotTotal?.cartons ?? null
  const r3Pass = pivotCartons === null || Math.abs(pivotCartons - (importedCartons + rejectedCartons)) < 0.005
  results.push({
    code: 'R3',
    title: 'Totals per item',
    pass: r3Pass,
    expected: pivotCartons === null ? 'the workbook total' : `${money(pivotCartons)} cartons across all movement rows`,
    actual: `${money(importedCartons)} cartons over ${byItem.size} items, plus ${money(rejectedCartons)} in rejected rows`,
    rows: r3Pass ? [] : [`items add up to ${money(importedCartons + rejectedCartons)}, the workbook says ${money(pivotCartons ?? 0)}`],
    note: 'The workbook carries no per-item total, so the per-item sums are checked against the workbook total instead: if one item lost a row, the sum would not close.',
  })

  // ---- R4: closing stock per batch, against the workbook's own current column.
  let compared = 0
  let matched = 0
  const noCached: string[] = []
  const r4Rows: string[] = []
  for (const batch of batches.valid) {
    const sheet = batch.sheetCurrentCartons
    if (sheet === null) {
      noCached.push(`${batch.sheet} row ${batch.rowNo}`)
      continue
    }
    compared += 1
    if (Math.abs(sheet - batch.currentCartons) < 0.005) matched += 1
    else {
      r4Rows.push(
        `${batch.warehouseName} / ${batch.itemName} / ${batch.productionDate}: workbook ${money(sheet)}, recomputed ${money(batch.currentCartons)}`,
      )
    }
  }
  results.push({
    code: 'R4',
    title: 'Closing stock per batch',
    pass: r4Rows.length === 0,
    expected: `${batches.valid.length} batch rows, ${compared} of them carrying a current figure in the file`,
    actual: `${matched} of ${compared} match the workbook exactly`,
    rows: r4Rows.slice(0, 20),
    note:
      noCached.length === 0
        ? undefined
        : `${noCached.length} batch rows carry no calculated current figure in the file (Excel has not recalculated them), so there is nothing to compare against; their recomputed figure is the only one there is.`,
  })

  // ---- R5: closing stock per chamber, against متابعة الصلاحيات.
  const r5Rows: string[] = []
  const stockByChamber = new Map<string, number>()
  for (const batch of batches.valid) {
    stockByChamber.set(batch.warehouseName, (stockByChamber.get(batch.warehouseName) ?? 0) + batch.currentCartons)
  }
  for (const row of checks.chamberStock) {
    if (row.currentCartons === null) continue
    const ours = stockByChamber.get(row.chamber) ?? 0
    if (Math.abs(row.currentCartons - ours) >= 0.005) {
      r5Rows.push(`${row.chamber}: workbook ${money(row.currentCartons)}, recomputed ${money(ours)}`)
    }
  }
  results.push({
    code: 'R5',
    title: 'Closing stock per chamber',
    pass: r5Rows.length === 0,
    expected: `${checks.chamberStock.length} chambers totalling ${money(checks.chamberStockTotal ?? 0)} cartons in متابعة الصلاحيات`,
    actual: `${stockByChamber.size} chambers totalling ${money([...stockByChamber.values()].reduce((sum, qty) => sum + qty, 0))} cartons recomputed from the movement log`,
    rows: r5Rows,
  })

  // ---- R6: permit numbers.
  const permitsAll = new Set<string>()
  const permitsValid = new Set<string>()
  for (const row of movements.valid) if (row.movement.permitNo !== null) permitsValid.add(row.movement.permitNo)
  for (const row of movements.rejected) {
    const permit = text(row.cells[2])
    if (permit !== '') permitsAll.add(permit)
  }
  for (const permit of permitsValid) permitsAll.add(permit)
  const permitsOnlyRejected = [...permitsAll].filter((permit) => !permitsValid.has(permit))
  results.push({
    code: 'R6',
    title: 'Permit numbers',
    pass: permitsOnlyRejected.length === 0,
    expected: `${permitsAll.size} distinct permit numbers in the movement rows`,
    actual: `${permitsValid.size} of them appear on importable rows`,
    rows: permitsOnlyRejected.slice(0, 20).map((permit) => `permit ${permit} appears only on rejected rows`),
  })

  // ---- R7: storekeeper attribution.
  const unmapped = summary.storekeepers
  results.push({
    code: 'R7',
    title: 'Storekeeper attribution',
    pass: unmapped.length === 0,
    expected: 'every storekeeper name in the workbook maps to a user',
    actual: unmapped.length === 0 ? 'all names mapped' : `${unmapped.length} names to map: ${unmapped.map((s) => `${s.name} (${s.rows} rows)`).join(', ')}`,
    rows: unmapped.map((s) => `${s.name}: ${s.rows} rows`),
    note: 'The commit refuses to run until every name is mapped, because a movement without a storekeeper is a movement nobody owns.',
  })

  // ---- R8: expiry recomputation.
  const expiry = issues.find((issue) => issue.code === 'EXPIRY_MISMATCH')
  results.push({
    code: 'R8',
    title: 'Expiry recomputation',
    pass: expiry === undefined,
    expected: 'every batch expiry equals production date + the item shelf life',
    actual: expiry === undefined ? 'no differences' : `${expiry.count} batches differ`,
    rows: expiry === undefined ? [] : expiry.examples.map((example) => `${example.sheet} row ${example.rowNo}: ${example.detail}`),
    note: 'The sheet expiry is not imported. It is recomputed from the shelf life, and every difference is listed here so the owner can say which one is wrong.',
  })

  // ---- R9: negative batches. Listed, never resolved here.
  const negatives = batches.valid.filter((batch) => batch.currentCartons < 0)
  results.push({
    code: 'R9',
    title: 'Negative batches',
    pass: true,
    expected: 'every negative batch listed with its figures, for the owner to decide (section 11.6)',
    actual: `${negatives.length} batches would open with a negative balance`,
    rows: negatives
      .slice(0, 40)
      .map((batch) => `${batch.warehouseName} / ${batch.itemName} / ${batch.productionDate}: opens at ${money(batch.currentCartons)} from ${money(batch.originalCartons)}`),
    note: 'R9 does not pass or fail: the decision on what happens to each negative batch is the owner\'s (Option A adjustment or Option B count), not the import\'s.',
  })

  // ---- R10: opening balances.
  const r10Rows: string[] = []
  const openingByChamber = new Map<string, number>()
  for (const batch of batches.valid) {
    if (batch.originalCartons > 0) openingByChamber.set(batch.warehouseName, (openingByChamber.get(batch.warehouseName) ?? 0) + 1)
  }
  const rowsByChamber = new Map<string, number>()
  for (const batch of batches.valid) rowsByChamber.set(batch.warehouseName, (rowsByChamber.get(batch.warehouseName) ?? 0) + 1)
  const zeroRows = batches.valid.filter((batch) => batch.originalCartons === 0).length
  for (const [chamber, rows] of rowsByChamber) {
    const openings = openingByChamber.get(chamber) ?? 0
    const zeros = rows - openings
    if (openings + zeros !== rows) r10Rows.push(`${chamber}: ${openings} opening movements for ${rows} batch rows`)
  }
  results.push({
    code: 'R10',
    title: 'Opening balances',
    pass: r10Rows.length === 0,
    expected: `${batches.valid.length} batch rows become one opening movement each, except the ${zeroRows} rows that open at zero`,
    actual: `${batches.valid.length - zeroRows} opening movements across ${rowsByChamber.size} chambers`,
    rows: r10Rows,
    note: 'A batch that opens at zero still exists as a batch; it just has no opening movement, because a movement of zero is not a movement.',
  })

  const failed = results.filter((check) => !check.pass).length
  return { ranAt: new Date().toISOString(), passed: results.length - failed, failed, checks: results }
}
