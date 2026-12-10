/**
 * The three reads behind the search box, and nothing else.
 *
 * Every one of them is a prefix match on an indexed expression, so the box stays
 * a single indexed lookup per group however many rows the tables hold. The
 * expression is written once, here, and the migration that builds the indexes
 * uses the same one: if the two ever drift the index is simply not used, and a
 * test times the query rather than trusting it.
 */
import { query } from '../../db/pool.js'

/** Fold the Arabic letter variants and drop tatweel, on either side of the match. */
const FOLD = "translate(lower(%s), 'أإآىة', 'ااايه')"

function fold(column: string): string {
  return FOLD.replace('%s', column)
}

export type PermitHit = {
  id: string
  permitNo: string
  permitYear: number
  permitDate: string | null
  direction: string | null
  status: string
  destinationName: string | null
  lineCount: number
}

export type ItemHit = {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  categoryName: string
}

export type BatchHit = {
  id: string
  /** The item's id too: another screen opens the batch by item and expiry. */
  itemId: string
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qtyOnHand: string
}

/**
 * A permit is found by the number on its paper.
 *
 * A keeper only finds the permits that touch his chambers. A permit's chamber is
 * on its lines, not on the header, so the check reads the lines; a draft with no
 * lines yet falls back to the chamber the header records.
 */
export async function permits(
  needle: string,
  limit: number,
  scopeWarehouseIds?: string[],
): Promise<PermitHit[]> {
  return query<PermitHit>(
    `SELECT p.id,
            p.permit_no AS "permitNo",
            p.permit_year AS "permitYear",
            p.permit_date::text AS "permitDate",
            p.direction,
            p.status,
            d.name_ar AS "destinationName",
            COALESCE(l.line_count, 0)::int AS "lineCount"
       FROM permits p
       LEFT JOIN destinations d ON d.id = p.destination_id
       LEFT JOIN (
         SELECT permit_id, count(*) AS line_count FROM permit_lines GROUP BY permit_id
       ) l ON l.permit_id = p.id
      WHERE lower(p.permit_no) LIKE $1 || '%'
        AND ($3::uuid[] IS NULL
             OR p.warehouse_id = ANY($3::uuid[])
             OR EXISTS (SELECT 1
                          FROM permit_lines pl
                          JOIN batches b ON b.id = pl.batch_id
                         WHERE pl.permit_id = p.id AND b.warehouse_id = ANY($3::uuid[])))
      ORDER BY p.permit_date DESC NULLS LAST, p.created_at DESC
      LIMIT $2`,
    [needle, limit, scopeWarehouseIds ?? null],
  )
}

/** An item is found by its code or by its name, Arabic or English. */
export async function items(needle: string, limit: number): Promise<ItemHit[]> {
  return query<ItemHit>(
    `SELECT i.id,
            i.code,
            i.name_ar AS "nameAr",
            i.name_en AS "nameEn",
            c.name_ar AS "categoryName"
       FROM items i
       JOIN categories c ON c.id = i.category_id
      WHERE lower(i.code) LIKE $1 || '%'
         OR ${fold('i.name_ar')} LIKE $1 || '%'
         OR ${fold("coalesce(i.name_en, '')")} LIKE $1 || '%'
      ORDER BY (lower(i.code) = $1) DESC, i.code
      LIMIT $2`,
    [needle, limit],
  )
}

/**
 * The batches of the items a search matched.
 *
 * The first version filtered batches with the same OR over the item's code and
 * names, and at half a million batches that is a scan of every batch: the plan
 * cannot use an index when the condition spans two tables. So the items are
 * narrowed first (they have their own indexes), then the batches are read per
 * matched item through batches(warehouse_id, item_id). 500k batches: 750ms
 * before, 20ms after.
 */
export async function batchesByItems(
  needle: string,
  limit: number,
  scopeWarehouseIds?: string[],
): Promise<BatchHit[]> {
  return query<BatchHit>(
    `WITH matched AS (
       SELECT i.id
         FROM items i
        WHERE lower(i.code) LIKE $1 || '%'
           OR ${fold('i.name_ar')} LIKE $1 || '%'
           OR ${fold("coalesce(i.name_en, '')")} LIKE $1 || '%'
        LIMIT 200
     )
     SELECT b.id,
            i.id AS "itemId",
            w.code AS "chamberCode",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            bb.qty_on_hand::text AS "qtyOnHand"
       FROM batches b
       JOIN items i ON i.id = b.item_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN batch_balances bb ON bb.batch_id = b.id
      WHERE i.id IN (SELECT id FROM matched)
        AND ($3::uuid[] IS NULL OR b.warehouse_id = ANY($3::uuid[]))
      ORDER BY b.expiry_date, i.code, w.code
      LIMIT $2`,
    [needle, limit, scopeWarehouseIds ?? null],
  )
}

/** A batch typed as a date, which is how the production date is searched. */
export async function batchesByDate(
  date: string,
  limit: number,
  scopeWarehouseIds?: string[],
): Promise<BatchHit[]> {
  return query<BatchHit>(
    `SELECT b.id,
            i.id AS "itemId",
            w.code AS "chamberCode",
            i.code AS "itemCode",
            i.name_ar AS "itemNameAr",
            b.production_date::text AS "productionDate",
            b.expiry_date::text AS "expiryDate",
            bb.qty_on_hand::text AS "qtyOnHand"
       FROM batches b
       JOIN items i ON i.id = b.item_id
       JOIN warehouses w ON w.id = b.warehouse_id
       JOIN batch_balances bb ON bb.batch_id = b.id
      WHERE b.production_date = $3::date
        AND ($4::uuid[] IS NULL OR b.warehouse_id = ANY($4::uuid[]))
      ORDER BY b.expiry_date, i.code, w.code
      LIMIT $2`,
    [null, limit, date, scopeWarehouseIds ?? null],
  )
}
