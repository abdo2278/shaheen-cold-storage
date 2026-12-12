/**
 * One item, everything about it: which chambers hold it and how much, its
 * batches with their dates and state, and every movement it ever took part in.
 *
 * The numbers come from the same place the stock report gets them: stockAsOf
 * rebuilds a batch's balance from the ledger, so this page and the report can
 * never disagree about what is in a chamber. A storekeeper sees only his own
 * chambers, and the scope is applied inside the query, not filtered afterwards.
 */
import { query } from '../../db/pool.js'
import { bandFor, loadThresholds } from '../../lib/expiry.js'
import { errors } from '../../lib/errors.js'
import { chamberScope } from '../../lib/scope.js'
import type { AuthContext } from '../../types/fastify.js'
import { stockAsOf } from '../reports/service.js'

export type ItemHead = {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  categoryName: string
  unit: string
}

export type ChamberRow = { warehouseId: string; code: string; nameAr: string; qty: number; batchCount: number }

export type BatchRow = {
  batchId: string
  chamberCode: string
  productionDate: string
  expiryDate: string
  qty: number
  daysRemaining: number
  band: 'expired' | 'red' | 'orange' | 'yellow' | 'green'
}

export type MovementRow = {
  id: string
  movementDate: string
  type: string
  qty: number
  qtyDelta: number
  chamberCode: string
  productionDate: string
  expiryDate: string
  permitNo: string | null
  permitId: string | null
  destinationName: string | null
  reason: string | null
}

export type ItemDetail = {
  item: ItemHead
  from: string | null
  to: string | null
  chambers: ChamberRow[]
  batches: BatchRow[]
  movements: MovementRow[]
  totals: { qty: number; batches: number; chambers: number }
}

export async function detail(
  actor: AuthContext,
  itemId: string,
  range: { from?: string; to?: string },
  asOf: string,
): Promise<ItemDetail> {
  const item = await query<ItemHead>(
    `SELECT i.id, i.code, i.name_ar AS "nameAr", i.name_en AS "nameEn",
            c.name_ar AS "categoryName", i.unit
       FROM items i JOIN categories c ON c.id = i.category_id
      WHERE i.id = $1`,
    [itemId],
  )
  if (item.length === 0) throw errors.notFound('Item')

  const scope = chamberScope(actor)
  const thresholds = await loadThresholds()

  // Every batch of this item that still holds stock, as of today, scoped.
  const held = await stockAsOf({ asOf, itemId, scopeWarehouseIds: scope })
  const kept = held.filter(
    (row) =>
      (range.from === undefined || row.productionDate >= range.from) &&
      (range.to === undefined || row.productionDate <= range.to),
  )

  const chambers = new Map<string, ChamberRow>()
  for (const row of kept) {
    const found = chambers.get(row.warehouseId)
    if (found === undefined) {
      chambers.set(row.warehouseId, { warehouseId: row.warehouseId, code: row.chamberCode, nameAr: row.chamberCode, qty: row.qty, batchCount: 1 })
    } else {
      found.qty += row.qty
      found.batchCount += 1
    }
  }
  // The chamber's own name, not only its code, so the page reads like the others.
  const names = await query<{ id: string; nameAr: string }>(
    `SELECT id, name_ar AS "nameAr" FROM warehouses WHERE id = ANY($1::uuid[])`,
    [[...chambers.keys()]],
  )
  for (const row of names) {
    const found = chambers.get(row.id)
    if (found !== undefined) found.nameAr = row.nameAr
  }

  const batches: BatchRow[] = kept.map((row) => {
    const daysRemaining = Math.round((Date.parse(row.expiryDate) - Date.parse(asOf)) / 86_400_000)
    const shared = bandFor(daysRemaining, thresholds)
    return {
      batchId: row.batchId,
      chamberCode: row.chamberCode,
      productionDate: row.productionDate,
      expiryDate: row.expiryDate,
      qty: row.qty,
      daysRemaining,
      band: shared === 'ok' ? 'green' : shared,
    }
  })

  const values: unknown[] = [itemId]
  const filters: string[] = []
  if (scope !== undefined) {
    values.push(scope)
    filters.push(`AND b.warehouse_id = ANY($${values.length}::uuid[])`)
  }
  if (range.from !== undefined) {
    values.push(range.from)
    filters.push(`AND b.production_date >= $${values.length}::date`)
  }
  if (range.to !== undefined) {
    values.push(range.to)
    filters.push(`AND b.production_date <= $${values.length}::date`)
  }

  const movements = await query<MovementRow>(
    `SELECT m.id,
            m.movement_date::text AS "movementDate",
            m.type,
            m.qty::numeric(14,3) AS qty,
            m.qty_delta::numeric(14,3) AS "qtyDelta",
            w.code AS "chamberCode",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            m.permit_id AS "permitId",
            p.permit_no AS "permitNo",
            d.name_ar AS "destinationName",
            m.reason
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       LEFT JOIN permits p ON p.id = m.permit_id
       LEFT JOIN destinations d ON d.id = m.destination_id
      WHERE b.item_id = $1
      ${filters.join('\n      ')}
      ORDER BY m.movement_date DESC, m.received_at DESC NULLS LAST, m.id DESC
      LIMIT 300`,
    values,
  )

  return {
    item: item[0]!,
    from: range.from ?? null,
    to: range.to ?? null,
    chambers: [...chambers.values()].sort((a, b) => a.code.localeCompare(b.code)),
    batches: batches.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)),
    movements,
    totals: {
      qty: batches.reduce((sum, row) => sum + row.qty, 0),
      batches: batches.length,
      chambers: chambers.size,
    },
  }
}
