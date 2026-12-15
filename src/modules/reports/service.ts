/**
 * The reports the plan asks for (plan section 7.17, table 50) and the KPI block
 * (table 49). Everything here is a read over the ledger; nothing is stored twice,
 * so a number can never disagree with the movements that produced it.
 */
import { query, queryOne } from '../../db/pool.js'
import { bandFor, loadThresholds } from '../../lib/expiry.js'
import { CAIRO_TODAY_SQL } from '../../lib/dates.js'
import { findSetting } from '../../lib/settings-catalogue.js'

export type Kpis = {
  from: string
  to: string
  turnover: number | null
  avgAgeDays: number | null
  expiredValueCartons: number
  dispatchPerDay: number
}

/**
 * Four numbers, each defined here rather than left to the reader:
 *
 *   turnover           outbound cartons in the period divided by the cartons on
 *                      hand now. No money is involved, so it is a carton ratio,
 *                      not a value ratio.
 *   avgAgeDays         cartons on hand weighted by days since production, divided
 *                      by cartons on hand. How old the stock actually is.
 *   expiredValueCartons cartons on hand in batches whose expiry date has passed.
 *   dispatchPerDay     outbound movements in the period divided by the days in it.
 */
export async function kpis(from: string, to: string, scopeWarehouseIds?: string[]): Promise<Kpis> {
  // A storekeeper's dashboard counts their chambers only. An empty list matches
  // nothing, which is the fail-closed answer for a storekeeper with none.
  const scoped = scopeWarehouseIds !== undefined
  const scopeParams = scoped ? ` AND b.warehouse_id = ANY($3::uuid[])` : ''
  const outflowScope = scoped ? ` AND b.warehouse_id = ANY($3::uuid[])` : ''
  const rows = await query<{
    outflowCartons: number
    outflowMoves: number
    onHandCartons: number
    ageWeighted: number
    expiredCartons: number
  }>(
    `WITH outflow AS (
       SELECT coalesce(sum(m.qty), 0)::numeric(14,3) AS "outflowCartons",
              count(*)::int AS "outflowMoves"
         FROM movements m
         JOIN batches b ON b.id = m.batch_id
        WHERE m.type = 'outflow'
          AND m.movement_date BETWEEN $1::date AND $2::date${outflowScope}
     ),
     held AS (
       SELECT coalesce(sum(bb.qty_on_hand), 0)::numeric(14,3) AS "onHandCartons",
              coalesce(sum(bb.qty_on_hand * GREATEST(0, ${CAIRO_TODAY_SQL} - b.production_date)), 0)::float8 AS "ageWeighted",
              coalesce(sum(CASE WHEN b.expiry_date < ${CAIRO_TODAY_SQL} THEN bb.qty_on_hand ELSE 0 END), 0)::numeric(14,3) AS "expiredCartons"
         FROM batch_balances bb
         JOIN batches b ON b.id = bb.batch_id
        WHERE bb.qty_on_hand > 0${scopeParams}
     )
     SELECT outflow."outflowCartons", outflow."outflowMoves", held."onHandCartons",
            held."ageWeighted", held."expiredCartons"
       FROM outflow, held`,
    scoped ? [from, to, scopeWarehouseIds] : [from, to],
  )

  const row = rows[0]!
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1)

  return {
    from,
    to,
    // Two decimals turned a real day's work into a flat 0 whenever the stock was
    // large: 5 cartons out of 6309 is 0.0008. A small ratio keeps more places so
    // the tile never says nothing moved when something did.
    turnover:
      row.onHandCartons > 0
        ? Number(
            (row.outflowCartons / row.onHandCartons).toFixed(
              row.outflowCartons > 0 && row.outflowCartons / row.onHandCartons < 0.01 ? 4 : 2,
            ),
          )
        : null,
    avgAgeDays: row.onHandCartons > 0 ? Number((row.ageWeighted / row.onHandCartons).toFixed(1)) : null,
    expiredValueCartons: row.expiredCartons,
    dispatchPerDay: Number((row.outflowMoves / days).toFixed(1)),
  }
}

export type PermitGaps = {
  warehouseId: string
  year: number
  sequenceStart: number | null
  sequenceEnd: number | null
  used: number
  missing: number[]
  truncated: boolean
}

/**
 * The permit gap report (plan 5.11): the numbers that should exist in a chamber's
 * permit sequence for a year and do not.
 *
 * Only purely numeric permit numbers can be sequenced. A permit recorded as
 * "P-1042" is outside the sequence by definition and is not counted as a gap,
 * which is the honest answer rather than guessing what its number was meant to be.
 */
export async function permitGaps(warehouseId: string, year: number): Promise<PermitGaps> {
  // The number lives on the permit, not on the movement; a permit counts once it
  // has carried a movement.
  const bounds = await query<{ lo: number | null; hi: number | null; used: number }>(
    `SELECT min(p.permit_no::int) AS lo, max(p.permit_no::int) AS hi, count(DISTINCT p.permit_no)::int AS used
       FROM permits p
      WHERE EXISTS (SELECT 1 FROM movements mm JOIN batches bb ON bb.id = mm.batch_id
                     WHERE mm.permit_id = p.id AND bb.warehouse_id = $1)
        AND p.permit_year = $2
        AND p.permit_no ~ '^[0-9]{1,9}$'
        AND EXISTS (SELECT 1 FROM movements m WHERE m.permit_id = p.id)`,
    [warehouseId, year],
  )

  const row = bounds[0]!
  if (row.lo === null || row.hi === null) {
    return { warehouseId, year, sequenceStart: null, sequenceEnd: null, used: 0, missing: [], truncated: false }
  }

  const gaps = await query<{ n: number }>(
    `WITH used AS (
       SELECT DISTINCT p.permit_no::int AS n
         FROM permits p
        WHERE EXISTS (SELECT 1 FROM movements mm JOIN batches bb ON bb.id = mm.batch_id
                     WHERE mm.permit_id = p.id AND bb.warehouse_id = $1)
          AND p.permit_year = $2
          AND p.permit_no ~ '^[0-9]{1,9}$'
          AND EXISTS (SELECT 1 FROM movements m WHERE m.permit_id = p.id)
     )
     SELECT g::int AS n
       FROM generate_series($3::int, $4::int) g
      WHERE NOT EXISTS (SELECT 1 FROM used WHERE used.n = g)
      ORDER BY g
      LIMIT 501`,
    [warehouseId, year, row.lo, row.hi],
  )

  return {
    warehouseId,
    year,
    sequenceStart: row.lo,
    sequenceEnd: row.hi,
    used: row.used,
    missing: gaps.slice(0, 500).map((g) => g.n),
    truncated: gaps.length > 500,
  }
}

export type MovementReportRow = {
  /** The group itself: a date, an item id, a chamber id or a movement type. */
  key: string
  /**
   * The same group as something a person reads. A raw id in a table cell is not
   * a label: the report grouped by صنف printed item UUIDs under a column headed
   * المدة (owner, 2026-12-09: "ايه ده").
   */
  keyLabel: string
  inflow: number
  /** Cartons that came back into the chamber (type `return`). */
  returned: number
  outflow: number
  /**
   * A تسوية is not one direction. What it adds and what it takes away are two
   * figures, because the owner reads this beside a workbook that never nets
   * them into one number: a تسوية of +5 and a تسوية of -3 are two different
   * corrections, not a net 2.
   */
  adjustmentIn: number
  adjustmentOut: number
  /**
   * A reversal, signed: it undoes an inflow (stock leaves, so the figure is
   * negative) or an outflow (stock comes back). Signed rather than a magnitude,
   * because the columns have to add up to `net` on the row they sit on: with the
   * magnitude, the reversal of an inflow printed as a positive number the total
   * then contradicted.
   */
  reversal: number
  /** inflow + returned - outflow + adjustmentIn - adjustmentOut + reversal. */
  net: number
}

export type MovementReport = {
  from: string
  to: string
  groupBy: 'day' | 'item' | 'warehouse' | 'type' | 'destination'
  rows: MovementReportRow[]
  totals: Omit<MovementReportRow, 'key' | 'keyLabel'>
}

/**
 * Movements in a date range, grouped one way at a time (plan table 50).
 *
 * The grouping is chosen from a fixed list rather than built from the query
 * string, so nothing a caller sends can reach the SQL. A year is the longest
 * range accepted, which keeps one request from scanning the whole ledger.
 */
export type DispatchDailyRow = {
  itemCode: string
  itemNameAr: string
  productionDate: string
  inflow: string
  outflow: string
  returned: string
  total: string
}

export type DispatchDailyReport = {
  date: string
  rows: DispatchDailyRow[]
  totals: { inflow: string; outflow: string; returned: string; total: string }
}

/**
 * One day of movement, per item and production date.
 *
 * The owner's sheet: الصنف، تاريخ الإنتاج، وارد، صادر، مرتجع، إجمالي الكراتين.
 * The row key is the pair, because the same item from two production dates is
 * two different things on the floor. A type that did not happen that day is a
 * zero, never a blank, so the columns line up and add up.
 *
 * إجمالي الكراتين is the cartons that moved on that row that day: the three
 * columns added. It is not the balance left in the batch, which belongs to the
 * stock report, and it is not a net, which would let an in and an out cancel
 * and hide a day's work from the sheet.
 */
export async function dispatchDaily(date: string, scopeWarehouseIds?: string[]): Promise<DispatchDailyReport> {
  const rows = await query<Omit<DispatchDailyRow, 'total'>>(
    `SELECT i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            coalesce(sum(CASE WHEN m.type = 'inflow' THEN m.qty ELSE 0 END), 0)::numeric(14,3)::text AS inflow,
            coalesce(sum(CASE WHEN m.type = 'outflow' THEN m.qty ELSE 0 END), 0)::numeric(14,3)::text AS outflow,
            coalesce(sum(CASE WHEN m.type = 'return' THEN m.qty ELSE 0 END), 0)::numeric(14,3)::text AS returned
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN items i ON i.id = b.item_id
      WHERE m.movement_date = $1::date${scopeWarehouseIds === undefined ? '' : ' AND b.warehouse_id = ANY($2::uuid[])'}
      GROUP BY i.code, i.name_ar, b.production_date
      ORDER BY b.production_date ASC, i.name_ar ASC`,
    scopeWarehouseIds === undefined ? [date] : [date, scopeWarehouseIds],
  )

  const withTotals = rows.map((row) => ({
    ...row,
    total: (Number(row.inflow) + Number(row.outflow) + Number(row.returned)).toFixed(3),
  }))

  const sum = (pick: (row: DispatchDailyRow) => string) =>
    withTotals.reduce((running, row) => running + Number(pick(row)), 0).toFixed(3)

  return {
    date,
    rows: withTotals,
    totals: {
      inflow: sum((row) => row.inflow),
      outflow: sum((row) => row.outflow),
      returned: sum((row) => row.returned),
      total: sum((row) => row.total),
    },
  }
}

/**
 * The same sheet for a stretch of days: one sheet per day that has movements.
 *
 * A day with nothing in it is left out rather than printed blank, because a
 * blank sheet reads as "the paper is missing" instead of "nothing moved". The
 * range is capped: this is a reconciliation sheet a person reads, not an export.
 */
export async function dispatchDailyRange(
  from: string,
  to: string,
  scopeWarehouseIds?: string[],
): Promise<{ from: string; to: string; days: DispatchDailyReport[] }> {
  // The days listed are the days this reader has something to show for. A
  // storekeeper's range used to include every day anything moved anywhere, so a
  // week of his own work came back with blank sheets for the other chambers'
  // days: paper that reads "nothing moved" about a day he was not even in.
  const rows = await query<{ day: string }>(
    `SELECT DISTINCT m.movement_date::text AS day
       FROM movements m
      ${scopeWarehouseIds === undefined ? '' : 'JOIN batches b ON b.id = m.batch_id'}
      WHERE m.movement_date BETWEEN $1::date AND $2::date${
        scopeWarehouseIds === undefined ? '' : ' AND b.warehouse_id = ANY($3::uuid[])'
      }
      ORDER BY day ASC`,
    scopeWarehouseIds === undefined ? [from, to] : [from, to, scopeWarehouseIds],
  )

  const days: DispatchDailyReport[] = []
  for (const row of rows) {
    days.push(await dispatchDaily(row.day, scopeWarehouseIds))
  }
  return { from, to, days }
}

export async function movements(params: {
  from: string
  to: string
  groupBy: 'day' | 'item' | 'warehouse' | 'type' | 'destination'
  warehouseId?: string
  itemId?: string
  storekeeperId?: string
  destinationId?: string
  scopeWarehouseIds?: string[]
}): Promise<MovementReport> {
  const groupExpression = {
    day: `to_char(m.movement_date, 'YYYY-MM-DD')`,
    item: 'b.item_id::text',
    warehouse: 'b.warehouse_id::text',
    type: 'm.type',
    // Grouping by وجهة answers the owner's question: how much went to one
    // customer in this period. Inflows and adjustments carry no destination, so
    // they fall into one row of their own instead of vanishing from the report.
    destination: `coalesce(m.destination_id::text, '')`,
  }[params.groupBy]

  /* What the row is called on screen. The key stays for grouping and for the
     client's own formatting; the label is what a person reads. */
  const labelExpression = {
    day: `to_char(m.movement_date, 'YYYY-MM-DD')`,
    item: `i.code || ' — ' || i.name_ar`,
    warehouse: 'w.code',
    type: 'm.type',
    destination: `coalesce(d.name_ar, '—')`,
  }[params.groupBy]

  const filters: string[] = []
  const values: unknown[] = [params.from, params.to]
  if (params.warehouseId !== undefined) {
    values.push(params.warehouseId)
    filters.push(`AND b.warehouse_id = $${values.length}::uuid`)
  }
  if (params.itemId !== undefined) {
    values.push(params.itemId)
    filters.push(`AND b.item_id = $${values.length}::uuid`)
  }
  if (params.storekeeperId !== undefined) {
    values.push(params.storekeeperId)
    filters.push(`AND m.storekeeper_user_id = $${values.length}::uuid`)
  }
  if (params.destinationId !== undefined) {
    values.push(params.destinationId)
    filters.push(`AND m.destination_id = $${values.length}::uuid`)
  }
  if (params.scopeWarehouseIds !== undefined) {
    values.push(params.scopeWarehouseIds)
    filters.push(`AND b.warehouse_id = ANY($${values.length}::uuid[])`)
  }

  const rows = await query<MovementReportRow>(
    `SELECT ${groupExpression} AS key,
            min(${labelExpression}) AS "keyLabel",
            coalesce(sum(CASE WHEN m.type = 'inflow' THEN m.qty ELSE 0 END), 0)::numeric(14,3) AS inflow,
            coalesce(sum(CASE WHEN m.type = 'return' THEN m.qty ELSE 0 END), 0)::numeric(14,3) AS returned,
            coalesce(sum(CASE WHEN m.type = 'outflow' THEN m.qty ELSE 0 END), 0)::numeric(14,3) AS outflow,
            coalesce(sum(CASE WHEN m.type = 'adjustment' AND m.qty_delta > 0 THEN m.qty_delta ELSE 0 END), 0)::numeric(14,3) AS "adjustmentIn",
            coalesce(sum(CASE WHEN m.type = 'adjustment' AND m.qty_delta < 0 THEN -m.qty_delta ELSE 0 END), 0)::numeric(14,3) AS "adjustmentOut",
            coalesce(sum(CASE WHEN m.type = 'reversal' THEN m.qty_delta ELSE 0 END), 0)::numeric(14,3) AS reversal,
            coalesce(sum(m.qty_delta), 0)::numeric(14,3) AS net
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       LEFT JOIN items i ON i.id = b.item_id
       LEFT JOIN warehouses w ON w.id = b.warehouse_id
       LEFT JOIN destinations d ON d.id = m.destination_id
      WHERE m.movement_date BETWEEN $1::date AND $2::date
      ${filters.join('\n      ')}
      GROUP BY 1
      ORDER BY 1`,
    values,
  )

  const totals = rows.reduce(
    (acc, row) => ({
      inflow: acc.inflow + row.inflow,
      returned: acc.returned + row.returned,
      outflow: acc.outflow + row.outflow,
      adjustmentIn: acc.adjustmentIn + row.adjustmentIn,
      adjustmentOut: acc.adjustmentOut + row.adjustmentOut,
      reversal: acc.reversal + row.reversal,
      net: acc.net + row.net,
    }),
    { inflow: 0, returned: 0, outflow: 0, adjustmentIn: 0, adjustmentOut: 0, reversal: 0, net: 0 },
  )

  return { from: params.from, to: params.to, groupBy: params.groupBy, rows, totals }
}

export type StockAsOfRow = {
  batchId: string
  warehouseId: string
  /** The chamber's code, so a row says which chamber without a second lookup. */
  chamberCode: string
  itemId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qty: number
}

/**
 * Stock as of a date, rebuilt from the ledger (plan table 50): a batch's balance
 * on that date is the sum of every movement up to and including it. Nothing is
 * read from batch_balances, which only knows today.
 *
 * A batch whose balance went below zero is a row like any other. The system
 * accepts negative stock on purpose (owner, 2026-12-10: "خليها تسلب"), and a
 * report that dropped those rows showed a total the ledger could not produce:
 * the cartons were gone from the sheet and the shortage was never named. Only a
 * batch with nothing on hand and nothing against it is left out.
 */
export async function stockAsOf(params: {
  asOf: string
  warehouseId?: string
  itemId?: string
  scopeWarehouseIds?: string[]
}): Promise<StockAsOfRow[]> {
  const filters: string[] = []
  const values: unknown[] = [params.asOf]
  if (params.warehouseId !== undefined) {
    values.push(params.warehouseId)
    filters.push(`AND b.warehouse_id = $${values.length}::uuid`)
  }
  if (params.itemId !== undefined) {
    values.push(params.itemId)
    filters.push(`AND b.item_id = $${values.length}::uuid`)
  }
  if (params.scopeWarehouseIds !== undefined) {
    values.push(params.scopeWarehouseIds)
    filters.push(`AND b.warehouse_id = ANY($${values.length}::uuid[])`)
  }

  return query<StockAsOfRow>(
    `SELECT b.id AS "batchId",
            b.warehouse_id AS "warehouseId",
            w.code AS "chamberCode",
            b.item_id AS "itemId",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date <= $1::date), 0)::numeric(14,3) AS qty
       FROM batches b
       LEFT JOIN movements m ON m.batch_id = b.id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
      WHERE true
      ${filters.join('\n      ')}
      GROUP BY b.id, w.code, i.code, i.name_ar
     HAVING coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date <= $1::date), 0) <> 0
      ORDER BY b.production_date, b.id`,
    values,
  )
}

/**
 * الأصناف الراكدة: batches that still hold stock and have had nothing leave them
 * for N days, read next to their expiry.
 *
 * The point is the pair. A batch that has not moved for two months and expires in
 * three weeks is a decision this week; the same batch with a year of life left is
 * not. So the row carries both, and nothing here decides anything: the list is
 * read-only and names what sits.
 *
 * "Days without outflow" counts from the last day stock left the batch, or from
 * the day the batch was created when nothing ever left it. A reversal is stock
 * coming back, not leaving, so it does not reset the count.
 */
export type SlowMovingRow = {
  batchId: string
  itemId: string
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qty: number
  /** The last day stock left this batch; null when nothing ever left it. */
  lastOutflowDate: string | null
  daysWithoutOutflow: number
  daysToExpiry: number
}

export type SlowMovingReport = {
  /** The N the list was read with, so the screen can say what it means. */
  days: number
  rows: SlowMovingRow[]
}

/** The setting, with the catalogue's default when it has never been written. */
async function loadSlowMovingDays(): Promise<number> {
  const row = await queryOne<{ value: number | string }>(
    `SELECT value_json AS "value" FROM settings WHERE key = 'stock.slowMovingDays'`,
  )
  const fromCatalogue = findSetting('stock.slowMovingDays')
  const fallback = typeof fromCatalogue?.default === 'number' ? fromCatalogue.default : 60
  const stored = row === undefined ? Number.NaN : Number(row.value)
  return Number.isFinite(stored) && stored >= 1 ? Math.trunc(stored) : fallback
}

export async function slowMovingReport(params: {
  asOf: string
  warehouseId?: string
  scopeWarehouseIds?: string[]
}): Promise<SlowMovingReport> {
  const days = await loadSlowMovingDays()
  // The report is read as of a day, and every figure on it is that day's: the
  // cartons it counts, the last time stock left, the days since. The cartons
  // used to be today's balance beside a past date's expiry count, so a report
  // reprinted for last month answered with this month's stock.
  const filters: string[] = []
  const values: unknown[] = [params.asOf]
  if (params.warehouseId !== undefined) {
    values.push(params.warehouseId)
    filters.push(`AND b.warehouse_id = $${values.length}::uuid`)
  }
  if (params.scopeWarehouseIds !== undefined) {
    values.push(params.scopeWarehouseIds)
    filters.push(`AND b.warehouse_id = ANY($${values.length}::uuid[])`)
  }

  const rows = await query<{
    batchId: string
    itemId: string
    chamberCode: string
    itemCode: string
    itemNameAr: string
    productionDate: string
    expiryDate: string
    qty: string
    lastOutflowDate: string | null
    idleSince: string
  }>(
    `SELECT b.id AS "batchId",
            b.item_id AS "itemId",
            w.code AS "chamberCode",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date <= $1::date), 0)::numeric(14,3)::text AS qty,
            max(m.movement_date) FILTER (WHERE m.type = 'outflow' AND m.movement_date <= $1::date)::text AS "lastOutflowDate",
            coalesce(max(m.movement_date) FILTER (WHERE m.type = 'outflow' AND m.movement_date <= $1::date), b.created_at::date)::text AS "idleSince"
       FROM batches b
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
       LEFT JOIN movements m ON m.batch_id = b.id
      WHERE true
      ${filters.join('\n      ')}
      GROUP BY b.id, w.code, i.code, i.name_ar
     HAVING coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date <= $1::date), 0) > 0
      ORDER BY "idleSince", b.expiry_date, b.id`,
    values,
  )

  const day = 86_400_000
  const slow = rows
    .map((row) => ({
      ...row,
      daysWithoutOutflow: Math.floor((Date.parse(params.asOf) - Date.parse(row.idleSince)) / day),
      daysToExpiry: Math.round((Date.parse(row.expiryDate) - Date.parse(params.asOf)) / day),
    }))
    .filter((row) => row.daysWithoutOutflow >= days)
    .sort((a, b) => b.daysWithoutOutflow - a.daysWithoutOutflow)
    .slice(0, 200)

  return {
    days,
    rows: slow.map((row) => ({
      batchId: row.batchId,
      itemId: row.itemId,
      chamberCode: row.chamberCode,
      itemCode: row.itemCode,
      itemNameAr: row.itemNameAr,
      productionDate: row.productionDate,
      expiryDate: row.expiryDate,
      qty: Number(row.qty),
      lastOutflowDate: row.lastOutflowDate,
      daysWithoutOutflow: row.daysWithoutOutflow,
      daysToExpiry: row.daysToExpiry,
    })),
  }
}

export type StorekeeperReport = {
  userId: string
  from: string
  to: string
  /** Permits he recorded, by the permit's own date. */
  submissions: number
  /** Permits approved, by the day the decision was taken. */
  approvals: number
  /** Permits rejected, by the day the decision was taken. */
  rejections: number
  /** Permits still waiting for a decision, by the permit's own date. */
  pending: number
  /** Submissions that came back in conflict, by the day they arrived. */
  conflicted: number
  adjustments: number
  /**
   * The permits behind `submissions`, one row each, so the number on the report
   * can be checked against the rows under it. Same filter as that cell: the same
   * storekeeper, the same outflow direction, the same permit-date window.
   */
  permits: StorekeeperReportPermit[]
}

export type StorekeeperReportPermit = {
  id: string
  permitNo: string
  permitDate: string | null
  status: string
  /** `permit` rows open; `submission` rows are still waiting for a decision, so
   *  there is no permit to open yet. */
  source: 'permit' | 'submission'
  /** Cartons across the permit's lines. */
  qty: string
  lines: number
  items: string
  chambers: string
}

/**
 * One storekeeper's activity in a period (plan table 50). Written as counts by
 * user id, so it still answers for a person who has since been deactivated.
 */
export async function storekeeperReport(userId: string, from: string, to: string): Promise<StorekeeperReport> {
  // The storekeeper's work is the permits he records, not the approval queue.
  // dispatch_submissions only ever holds the over-threshold permits that wait for
  // a decision, so counting that table as "permit recorded" showed zero for a man
  // who dispatches all day under the threshold. Every cell names the date it
  // counts, because the permit date and the decision date are different days and
  // a row that hides which one it used cannot be reconciled.
  const rows = await query<Omit<StorekeeperReport, 'userId' | 'from' | 'to'>>(
    `WITH mine AS (
       SELECT count(*)::int AS recorded FROM permits p
        WHERE p.storekeeper_user_id = $1 AND p.direction = 'outflow'
          AND p.permit_date BETWEEN $2::date AND $3::date
     ), waiting AS (
       SELECT count(*)::int AS waiting FROM dispatch_submissions s
        WHERE s.storekeeper_user_id = $1 AND s.status = 'pending'
          AND (s.received_at AT TIME ZONE 'Africa/Cairo')::date BETWEEN $2::date AND $3::date
     ), held AS (
       SELECT count(*)::int AS held FROM dispatch_submissions s
        WHERE s.storekeeper_user_id = $1 AND s.status = 'conflict'
          AND (s.received_at AT TIME ZONE 'Africa/Cairo')::date BETWEEN $2::date AND $3::date
     )
     SELECT
       (SELECT recorded FROM mine) + (SELECT waiting FROM waiting) + (SELECT held FROM held) AS submissions,
       (SELECT count(*)::int FROM permits p
         WHERE p.storekeeper_user_id = $1 AND p.direction = 'outflow' AND p.status = 'approved'
           AND (p.decided_at AT TIME ZONE 'Africa/Cairo')::date BETWEEN $2::date AND $3::date) AS approvals,
       (SELECT count(*)::int FROM permits p
         WHERE p.storekeeper_user_id = $1 AND p.direction = 'outflow' AND p.status = 'rejected'
           AND (p.decided_at AT TIME ZONE 'Africa/Cairo')::date BETWEEN $2::date AND $3::date) AS rejections,
       (SELECT count(*)::int FROM permits p
         WHERE p.storekeeper_user_id = $1 AND p.direction = 'outflow' AND p.status = 'pending'
           AND p.permit_date BETWEEN $2::date AND $3::date) + (SELECT waiting FROM waiting) AS pending,
       (SELECT held FROM held) AS conflicted,
       (SELECT count(*)::int FROM movements m
         WHERE m.storekeeper_user_id = $1 AND m.type = 'adjustment'
           AND m.movement_date BETWEEN $2::date AND $3::date) AS adjustments`,
    [userId, from, to],
  )
  // Everything the `submissions` cell counted, row by row: the permits he
  // recorded in the period, plus the ones still waiting for a decision, which
  // have no permit row yet. Same filters as the cell, so the list and the number
  // cannot drift apart.
  const permits = await query<StorekeeperReportPermit>(
    `WITH recorded AS (
       SELECT p.id,
              p.permit_no AS "permitNo",
              p.permit_date::text AS "permitDate",
              p.status::text AS status,
              'permit'::text AS source,
              COALESCE(sum(pl.qty), 0)::text AS qty,
              count(pl.permit_id)::int AS lines,
              COALESCE(string_agg(DISTINCT pl.item_name_ar, '، '), '') AS items,
              COALESCE(string_agg(DISTINCT pl.chamber_code, '، '), '') AS chambers
         FROM permits p
         LEFT JOIN (
           SELECT pl.permit_id, pl.qty, pl.item_name_ar, pl.chamber_code
             FROM permit_lines pl
           UNION ALL
           /* A permit recorded through the old submission path has its contents
              in the ledger, not in permit_lines. */
           SELECT m.permit_id, m.qty, i.name_ar AS item_name_ar, w.code AS chamber_code
             FROM movements m
             JOIN batches b ON b.id = m.batch_id
             JOIN items i ON i.id = b.item_id
             JOIN warehouses w ON w.id = b.warehouse_id
            WHERE m.permit_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM permit_lines pl2 WHERE pl2.movement_id = m.id)
         ) pl ON pl.permit_id = p.id
        WHERE p.storekeeper_user_id = $1 AND p.direction = 'outflow'
          AND p.permit_date BETWEEN $2::date AND $3::date
        GROUP BY p.id, p.permit_no, p.permit_date, p.status
       UNION ALL
       SELECT s.id,
              s.permit_no,
              (s.received_at AT TIME ZONE 'Africa/Cairo')::date::text,
              s.status::text,
              'submission'::text,
              s.qty_requested::text,
              1,
              COALESCE(i.name_ar, ''),
              COALESCE(w.code, '')
         FROM dispatch_submissions s
         LEFT JOIN batches b ON b.id = s.batch_id
         LEFT JOIN items i ON i.id = b.item_id
         LEFT JOIN warehouses w ON w.id = b.warehouse_id
        WHERE s.storekeeper_user_id = $1 AND s.status IN ('pending', 'conflict')
          AND (s.received_at AT TIME ZONE 'Africa/Cairo')::date BETWEEN $2::date AND $3::date
     )
     SELECT id, "permitNo", "permitDate", status, source, qty, lines, items, chambers
       FROM recorded
      ORDER BY "permitDate" DESC NULLS LAST,
               NULLIF(regexp_replace("permitNo", '[^0-9]', '', 'g'), '')::numeric DESC NULLS LAST,
               "permitNo" DESC`,
    [userId, from, to],
  )
  return { userId, from, to, ...rows[0]!, permits }
}

export type ExpiryReportRow = StockAsOfRow & {
  daysRemaining: number
  /**
   * `expired` is its own state, not the red end of "near expiry": a batch that
   * went past its date is not close to expiring, it has expired, and calling it
   * قريب الانتهاء is a wrong label on a screen about what to dispatch first
   * (owner, 2026-12-09: a batch 99 days past its date still read قريب الانتهاء).
   */
  band: 'expired' | 'red' | 'orange' | 'yellow' | 'green'
}

/**
 * The expiry report (plan table 50), with the bands taken from settings so the
 * report and the screens agree on what "red" means.
 *
 * `asOf` moves the whole report to a past date: the quantities come from the
 * ledger at that date, and the days remaining are counted from it too, so a
 * report printed on Friday still reads the same next month.
 */
export async function expiryReport(params: {
  asOf: string
  warehouseId?: string
  band?: 'expired' | 'red' | 'orange' | 'yellow' | 'green'
  scopeWarehouseIds?: string[]
}): Promise<ExpiryReportRow[]> {
  const thresholds = await loadThresholds()
  const rows = await stockAsOf({
    asOf: params.asOf,
    warehouseId: params.warehouseId,
    scopeWarehouseIds: params.scopeWarehouseIds,
  })

  const withDays = rows.map((row) => {
    const daysRemaining = Math.round((Date.parse(row.expiryDate) - Date.parse(params.asOf)) / 86_400_000)
    /* The shared rule decides the band, not a copy of it here: this report used
       to carry its own thresholds and had no expired state, so a batch 99 days
       past its date read قريب الانتهاء. `ok` keeps the wire name `green`. */
    const shared = bandFor(daysRemaining, thresholds)
    const band: ExpiryReportRow['band'] = shared === 'ok' ? 'green' : shared
    return { ...row, daysRemaining, band }
  })

  return params.band === undefined ? withDays : withDays.filter((row) => row.band === params.band)
}

export type ReconciliationRow = {
  batchId: string
  itemId: string
  productionDate: string
  opening: number
  inflow: number
  /** Cartons that came back into the chamber that day (type `return`). */
  returned: number
  outflow: number
  /** The two directions of a تسوية, both as positive cartons. */
  adjustmentIn: number
  adjustmentOut: number
  /** A reversal, signed the way it moved the balance (see MovementReportRow). */
  reversal: number
  closing: number
}

/**
 * The daily reconciliation (plan section 12.2): one page, one day, every batch
 * that moved or held stock, with the system's own figures.
 *
 * The other half of the plan's comparison is the workbook's numbers for the same
 * day, which arrive with the Excel import in a later phase. Until then this is
 * the system side of the page, and the admin puts it beside the workbook. It is
 * built from the ledger only, so the lines always add up to the closing figure:
 * opening + inflow + returned - outflow + adjustmentIn - adjustmentOut +
 * reversal = closing.
 *
 * مرتجع is its own line. It was missing, and a day with a return on it printed a
 * page whose lines did not reach its own closing figure: the cartons were in the
 * total and nowhere above it (owner, 2026-12-14: "كلها غلطات").
 */
/**
 * التقرير الإداري اليومي: one line per chamber for one day, opening to closing.
 *
 * The printed page and the workbook read this, so the two can never disagree:
 * the page renders these numbers and the sheet writes them.
 */
export type DailyManagementRow = {
  chamber: string
  opening: number
  inflow: number
  returned: number
  outflow: number
  adjustmentIn: number
  adjustmentOut: number
  reversal: number
  closing: number
}

export type DailyManagement = {
  date: string
  rows: DailyManagementRow[]
  totals: Omit<DailyManagementRow, 'chamber'>
  pendingApprovals: number
  oldestPendingHours: number
}

/**
 * One line per chamber for one day.
 *
 * A storekeeper's copy holds his own chambers and nothing else, the same rule
 * every other report follows: the page is printed and exported by whoever may
 * read a report, so the narrowing has to happen here rather than on the screen.
 */
export async function dailyManagement(date: string, scopeWarehouseIds?: string[]): Promise<DailyManagement> {
  const sheet = await reconciliation(date, undefined, scopeWarehouseIds)

  const chambers = await query<{ code: string }>(
    scopeWarehouseIds === undefined
      ? `SELECT code FROM warehouses ORDER BY code`
      : `SELECT code FROM warehouses WHERE id = ANY($1::uuid[]) ORDER BY code`,
    scopeWarehouseIds === undefined ? [] : [scopeWarehouseIds],
  )
  const batchChamber = await query<{ batchId: string; code: string }>(
    `SELECT b.id AS "batchId", w.code FROM batches b JOIN warehouses w ON w.id = b.warehouse_id`,
  )
  const chamberOf = new Map(batchChamber.map((row) => [row.batchId, row.code]))

  const lines = new Map<string, DailyManagementRow>()
  for (const chamber of chambers) {
    lines.set(chamber.code, {
      chamber: chamber.code,
      opening: 0,
      inflow: 0,
      returned: 0,
      outflow: 0,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      closing: 0,
    })
  }
  for (const row of sheet.rows) {
    const code = chamberOf.get(row.batchId)
    const line = code === undefined ? undefined : lines.get(code)
    if (line === undefined) continue
    line.opening += row.opening
    line.inflow += row.inflow
    line.returned += row.returned
    line.outflow += row.outflow
    line.adjustmentIn += row.adjustmentIn
    line.adjustmentOut += row.adjustmentOut
    line.reversal += row.reversal
    line.closing += row.closing
  }

  // A chamber line is printed when any figure on it is not zero, not only the
  // four that were there first: a chamber whose whole day was a تسوية and a
  // مرتجع moved stock, and dropping the line printed a sheet that said the
  // chamber was untouched.
  const touched = (line: DailyManagementRow) =>
    line.opening !== 0 ||
    line.inflow !== 0 ||
    line.returned !== 0 ||
    line.outflow !== 0 ||
    line.adjustmentIn !== 0 ||
    line.adjustmentOut !== 0 ||
    line.reversal !== 0 ||
    line.closing !== 0

  const pending = await query<{ count: number; oldestHours: number }>(
    `SELECT count(*)::int AS count,
            coalesce(round(max(extract(epoch FROM (now() - s.received_at)) / 3600))::int, 0) AS "oldestHours"
       FROM dispatch_submissions s
       JOIN batches b ON b.id = s.batch_id
      WHERE s.status = 'pending'${
        scopeWarehouseIds === undefined ? '' : ' AND b.warehouse_id = ANY($1::uuid[])'
      }`,
    scopeWarehouseIds === undefined ? [] : [scopeWarehouseIds],
  )

  return {
    date,
    rows: [...lines.values()].filter(touched),
    totals: sheet.totals,
    pendingApprovals: pending[0]?.count ?? 0,
    oldestPendingHours: pending[0]?.oldestHours ?? 0,
  }
}

export async function reconciliation(
  date: string,
  warehouseId?: string,
  scopeWarehouseIds?: string[],
): Promise<{
  date: string
  rows: ReconciliationRow[]
  totals: Omit<ReconciliationRow, 'batchId' | 'itemId' | 'productionDate'>
}> {
  const values: unknown[] = [date]
  const filters: string[] = []
  if (warehouseId !== undefined) {
    values.push(warehouseId)
    filters.push(`AND b.warehouse_id = $${values.length}::uuid`)
  }
  if (scopeWarehouseIds !== undefined) {
    values.push(scopeWarehouseIds)
    filters.push(`AND b.warehouse_id = ANY($${values.length}::uuid[])`)
  }

  const rows = await query<ReconciliationRow>(
    `SELECT b.id AS "batchId",
            b.item_id AS "itemId",
            b.production_date::text AS "productionDate",
            coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date < $1::date), 0)::numeric(14,3) AS opening,
            coalesce(sum(CASE WHEN m.type = 'inflow' THEN m.qty ELSE 0 END) FILTER (WHERE m.movement_date = $1::date), 0)::numeric(14,3) AS inflow,
            coalesce(sum(CASE WHEN m.type = 'return' THEN m.qty ELSE 0 END) FILTER (WHERE m.movement_date = $1::date), 0)::numeric(14,3) AS returned,
            coalesce(sum(CASE WHEN m.type = 'outflow' THEN m.qty ELSE 0 END) FILTER (WHERE m.movement_date = $1::date), 0)::numeric(14,3) AS outflow,
            coalesce(sum(CASE WHEN m.type = 'adjustment' AND m.qty_delta > 0 THEN m.qty_delta ELSE 0 END) FILTER (WHERE m.movement_date = $1::date), 0)::numeric(14,3) AS "adjustmentIn",
            coalesce(sum(CASE WHEN m.type = 'adjustment' AND m.qty_delta < 0 THEN -m.qty_delta ELSE 0 END) FILTER (WHERE m.movement_date = $1::date), 0)::numeric(14,3) AS "adjustmentOut",
            coalesce(sum(CASE WHEN m.type = 'reversal' THEN m.qty_delta ELSE 0 END) FILTER (WHERE m.movement_date = $1::date), 0)::numeric(14,3) AS reversal,
            coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date <= $1::date), 0)::numeric(14,3) AS closing
       FROM batches b
       LEFT JOIN movements m ON m.batch_id = b.id AND m.movement_date <= $1::date
      WHERE true ${filters.join(' ')}
      GROUP BY b.id
     HAVING coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date <= $1::date), 0) <> 0
         OR coalesce(sum(m.qty_delta) FILTER (WHERE m.movement_date = $1::date), 0) <> 0
      ORDER BY b.production_date, b.id`,
    values,
  )

  const totals = rows.reduce(
    (acc, row) => ({
      opening: acc.opening + row.opening,
      inflow: acc.inflow + row.inflow,
      returned: acc.returned + row.returned,
      outflow: acc.outflow + row.outflow,
      adjustmentIn: acc.adjustmentIn + row.adjustmentIn,
      adjustmentOut: acc.adjustmentOut + row.adjustmentOut,
      reversal: acc.reversal + row.reversal,
      closing: acc.closing + row.closing,
    }),
    {
      opening: 0,
      inflow: 0,
      returned: 0,
      outflow: 0,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      closing: 0,
    },
  )

  return { date, rows, totals }
}
