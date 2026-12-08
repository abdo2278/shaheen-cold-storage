/**
 * Zeroes the negative batches of one import run, as the owner's trial decision.
 *
 *   npx tsx scripts/resolve-negatives.ts <runId>
 *
 * His decision, made 2026-12-08: this import is a trial, and afterwards he clears
 * it and starts fresh. So each negative batch gets one dated تسويه that brings it
 * to zero, with the reason recorded and the admin as the approver. It is not the
 * permanent migration decision, and the import undo can take the whole run back.
 *
 * Two kinds are recorded, and the difference is kept in the audit:
 *  - a batch the chamber sheets also list, so its negative figure is the sheet's;
 *  - a batch that exists only in the movement log, which the chamber sheets never
 *    list, so its negative figure is the ledger's alone. Those carry their ledger
 *    balance into the audit, because the sheet cannot speak for them.
 */
import { closePool, query, withTransaction } from '../src/db/pool.js'
import { appendAudit } from '../src/plugins/audit.js'
import { resolveNegativeBatch } from '../src/modules/import/opening.js'

const runId = process.argv[2]
if (runId === undefined || runId.startsWith('--')) {
  console.error('usage: tsx scripts/resolve-negatives.ts <runId>')
  process.exit(2)
}

const admin = await query<{ id: string; role: string }>(
  `SELECT id, role::text AS role FROM users WHERE role = 'admin' AND is_active = true ORDER BY created_at LIMIT 1`,
)
if (admin[0] === undefined) {
  console.error('no active admin user')
  process.exit(2)
}
const actor = { userId: admin[0].id, role: 'admin' as const, requestId: 'cli', deviceId: null }

const pending = await query<{ batch_id: string; chamber: string; item: string; production_date: string; ledger: string; excel: string }>(
  `SELECT r.batch_id, w.name_ar AS chamber, i.name_ar AS item, b.production_date::text AS production_date,
          r.ledger_qty::text AS ledger, r.excel_qty::text AS excel
     FROM batch_resolutions r
     JOIN batches b ON b.id = r.batch_id
     JOIN warehouses w ON w.id = b.warehouse_id
     JOIN items i ON i.id = b.item_id
    WHERE r.run_id = $1 AND r.resolution = 'pending'
    ORDER BY w.name_ar, i.name_ar, b.production_date`,
  [runId],
)

let inSheet = 0
let sheetAbsent = 0
for (const row of pending) {
  const rows = await query<{ n: string }>(
    `SELECT count(*)::text AS n FROM stg_batch
      WHERE run_id = $1 AND status = 'valid'
        AND (parsed->>'warehouseName') = $2 AND (parsed->>'itemName') = $3 AND (parsed->>'productionDate') = $4`,
    [runId, row.chamber, row.item, row.production_date],
  )
  const absent = Number(rows[0]!.n) === 0
  const reason = absent
    ? `تسويه — قرار تجريبي مؤقت: دفعة موجودة في سجل الحركات فقط وغير مدرجة في كشوف العنابر، رصيد الدفتر ${row.ledger}`
    : `تسويه — قرار تجريبي مؤقت: تصفير الرصيد السلبي ${row.ledger}`

  await resolveNegativeBatch({ runId, batchId: row.batch_id, resolution: 'adjusted', targetQty: 0, reason, actor })

  if (absent) {
    sheetAbsent += 1
    await withTransaction(async (tx) =>
      appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'import.negative_batch_absent_from_sheet',
        entity: 'batch',
        entityId: row.batch_id,
        before: { ledgerQty: Number(row.ledger), chamber: row.chamber, item: row.item, productionDate: row.production_date },
        after: { targetQty: 0, note: 'The chamber sheets never list this batch; its negative figure is the movement log\'s alone.' },
      }),
    )
  } else {
    inSheet += 1
  }
  console.log(`${row.chamber} | ${row.item} | ${row.production_date} | ledger ${row.ledger} -> 0${absent ? '  (not in the chamber sheets)' : ''}`)
}

const left = await query<Record<string, string>>(
  `SELECT (SELECT count(*) FROM batch_resolutions WHERE run_id = $1 AND resolution = 'pending')::text AS pending,
          (SELECT count(*) FROM batch_balances WHERE qty_on_hand < 0)::text AS negative_balances,
          (SELECT COALESCE(SUM(qty_on_hand), 0)::text FROM batch_balances) AS total_stock`,
  [runId],
)
console.log(`\nresolved ${inSheet} listed in the sheets and ${sheetAbsent} absent from them`)
console.log(JSON.stringify(left))
await closePool()
