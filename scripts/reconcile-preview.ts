/**
 * What migration 102 would change, printed and never written.
 *
 * Migration 102 puts every balance back to its ledger's sum and keeps the number
 * it replaced in batch_balance_reconcile_backup. That is a repair of real numbers,
 * so before it runs on the workshop database the owner can look at exactly what
 * it would touch:
 *
 *   npx tsx scripts/reconcile-preview.ts
 *
 * It reads only. It opens no transaction that writes, runs one SELECT and one
 * more, and prints what it found. Run it with DATABASE_URL pointed at the
 * database in question (the same variable the API uses).
 */
import { closePool, query } from '../src/db/pool.js'

type Drifted = {
  batchId: string
  chamber: string
  itemCode: string
  productionDate: string
  balance: number
  ledger: number
  difference: number
}

type Missing = {
  batchId: string
  chamber: string
  itemCode: string
  productionDate: string
  ledger: number
}

/**
 * The two questions migration 102 asks, worded the same way.
 *
 * `<>` rather than `!=` is the same operator; it is written this way because the
 * rest of the codebase does, and because a numeric comparison that is NULL-safe
 * matters here: qty_on_hand is NOT NULL, so a plain comparison is exact.
 */
async function driftedRows(): Promise<Drifted[]> {
  return query<Drifted>(
    `SELECT b.id AS "batchId",
            w.code AS chamber,
            i.code AS "itemCode",
            b.production_date::text AS "productionDate",
            bb.qty_on_hand::float8 AS balance,
            l.total::float8 AS ledger,
            (l.total - bb.qty_on_hand)::float8 AS difference
       FROM batch_balances bb
       JOIN batches b ON b.id = bb.batch_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
       JOIN (
         SELECT b2.id, COALESCE(SUM(m.qty_delta), 0)::numeric(14,3) AS total
           FROM batches b2
           LEFT JOIN movements m ON m.batch_id = b2.id
          GROUP BY b2.id
       ) AS l ON l.id = bb.batch_id
      WHERE bb.qty_on_hand <> l.total
      ORDER BY w.code, i.code, b.production_date`,
  )
}

async function missingRows(): Promise<Missing[]> {
  return query<Missing>(
    `SELECT b.id AS "batchId",
            w.code AS chamber,
            i.code AS "itemCode",
            b.production_date::text AS "productionDate",
            COALESCE(SUM(m.qty_delta), 0)::float8 AS ledger
       FROM batches b
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN items i ON i.id = b.item_id
       LEFT JOIN movements m ON m.batch_id = b.id
      WHERE NOT EXISTS (SELECT 1 FROM batch_balances bb WHERE bb.batch_id = b.id)
      GROUP BY b.id, w.code, i.code, b.production_date
      ORDER BY w.code, i.code, b.production_date`,
  )
}

function pad(value: string, width: number): string {
  return value.length >= width ? value : value + ' '.repeat(width - value.length)
}

function padLeft(value: string, width: number): string {
  return value.length >= width ? value : ' '.repeat(width - value.length) + value
}

async function main(): Promise<void> {
  console.log('READ ONLY: this prints what migration 102 would change and writes nothing.')

  const drifted = await driftedRows()
  const missing = await missingRows()

  if (drifted.length === 0 && missing.length === 0) {
    console.log('\nEvery balance already equals its ledger. Migration 102 would change nothing.')
    return
  }

  if (drifted.length > 0) {
    console.log(`\n${drifted.length} balance(s) disagree with the ledger and would be set to the ledger sum:`)
    console.log(
      `${pad('chamber', 10)}${pad('item', 12)}${pad('produced', 12)}${padLeft('balance', 10)}${padLeft('ledger', 10)}${padLeft('change', 10)}`,
    )
    for (const row of drifted) {
      console.log(
        `${pad(row.chamber, 10)}${pad(row.itemCode, 12)}${pad(row.productionDate, 12)}` +
          `${padLeft(String(row.balance), 10)}${padLeft(String(row.ledger), 10)}${padLeft(String(row.difference), 10)}`,
      )
    }
  }

  if (missing.length > 0) {
    console.log(`\n${missing.length} batch(es) have no balance row at all and would get one:`)
    console.log(
      `${pad('chamber', 10)}${pad('item', 12)}${pad('produced', 12)}${padLeft('ledger', 10)}`,
    )
    for (const row of missing) {
      console.log(
        `${pad(row.chamber, 10)}${pad(row.itemCode, 12)}${pad(row.productionDate, 12)}${padLeft(String(row.ledger), 10)}`,
      )
    }
  }

  console.log(
    '\nThe migration keeps every number it replaces in batch_balance_reconcile_backup, so each of the rows above can be put back by hand.',
  )
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(() => closePool())
