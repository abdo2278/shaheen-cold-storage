/**
 * The printable permit (plan sections 5.6 and 8.4).
 *
 * Generation is synchronous on purpose: a permit is printed at the desk, while
 * somebody waits. It still writes a pdf_jobs row, because that table is how the
 * system answers "was this permit ever produced, when, and from which version of
 * the record" long after the fact.
 *
 * POST /movements/:id/permit.pdf renders (or re-renders) and returns the file.
 * GET  /movements/:id/permit.pdf returns the last rendered file, 404 if none.
 */
import type { FastifyReply, FastifyRequest } from 'fastify'
import { query, queryOne } from '../../db/pool.js'
import { errors } from '../../lib/errors.js'
import { renderPdf, renderPermitHtml, type PermitData } from '../../lib/permit-pdf.js'
import { originOf } from '../../lib/http-origin.js'
import { printContext, type PrintContextOptions } from '../../lib/paper-context.js'
import { isPrintLanguage } from '../../lib/print-words.js'
import { readStored, storeBytes } from '../../lib/uploads.js'
import type { AuthContext } from '../../types/fastify.js'

type PermitSource = {
  id: string
  movementNo: string
  type: string
  movementDate: string
  permitNo: string | null
  permitDate: string | null
  permitYear: number | null
  qty: number
  receiverName: string | null
  batchCode: string
  itemName: string
  warehouseCode: string
  storekeeperName: string
  receivedAt: string
}

async function loadPermitData(movementId: string): Promise<PermitData | undefined> {
  const row = await queryOne<PermitSource>(
    `SELECT m.id,
            -- The number a person reads out and writes down. The uuid stays the
            -- internal key; it never reaches the paper (see the dispatch note).
            m.movement_no AS "movementNo",
            m.type::text AS "type",
            m.movement_date::text AS "movementDate",
            p.permit_no AS "permitNo",
            p.permit_date::text AS "permitDate",
            p.permit_year AS "permitYear",
            m.qty,
            m.receiver_name AS "receiverName",
            -- A batch has no code of its own: it is identified by its item and its
            -- production date (batches UNIQUE (warehouse_id, item_id, production_date)),
            -- so that is what the paper shows.
            i.code || ' / ' || to_char(b.production_date, 'YYYY-MM-DD') AS "batchCode",
            i.name_ar AS "itemName",
            w.code AS "warehouseCode",
            -- A movement imported from the workbook may carry a name with no
            -- user behind it (the import leaves the link empty when the name
            -- matches nobody). It still has to print: the paper shows the name
            -- the row carried, or a dash.
            COALESCE(u.full_name, '—') AS "storekeeperName",
            -- Local time on the sheet, not the raw timestamptz: the permit is read
            -- in the workshop, where the clock is Cairo's.
            to_char(m.received_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') AS "receivedAt"
       FROM movements m
       JOIN batches b ON b.id = m.batch_id
       JOIN items i ON i.id = b.item_id
       JOIN warehouses w ON w.id = b.warehouse_id
       LEFT JOIN users u ON u.id = m.storekeeper_user_id
       -- The permit number lives on the permit (permits is scoped per chamber and
       -- year), so an inflow with no permit simply prints a dash.
       LEFT JOIN permits p ON p.id = m.permit_id
      WHERE m.id = $1`,
    [movementId],
  )
  if (!row) return undefined
  return {
    movementId: row.id,
    movementNo: row.movementNo,
    movementType: row.type,
    movementDate: row.movementDate,
    permitNo: row.permitNo,
    permitDate: row.permitDate,
    permitYear: row.permitYear,
    itemName: row.itemName,
    batchCode: row.batchCode,
    qty: row.qty,
    warehouseName: row.warehouseCode,
    destinationName: null,
    receiverName: row.receiverName,
    storekeeperName: row.storekeeperName,
    receivedAt: row.receivedAt,
  }
}

/**
 * Renders, stores, and records the job. Returns the PDF bytes.
 *
 * `options` carries the two things the paper needs from the request rather than
 * from the record: the language it is wanted in, and the address its code should
 * reach this system on.
 */
export async function generatePermitPdf(
  auth: AuthContext,
  movementId: string,
  options: PrintContextOptions = {},
): Promise<Buffer> {
  const data = await loadPermitData(movementId)
  if (!data) throw errors.notFound('movement')

  const job = await queryOne<{ id: string }>(
    `INSERT INTO pdf_jobs (kind, ref_table, ref_id, status, attempts, requested_by)
     VALUES ('permit', 'movements', $1, 'running', 1, $2)
     RETURNING id`,
    [movementId, auth.userId],
  )

  try {
    const pdf = await renderPdf(renderPermitHtml(data, await printContext('movement', movementId, options)))
    const { relativePath, sha256 } = await storeBytes(pdf, 'pdf')
    await query(
      `UPDATE pdf_jobs
          SET status = 'done', relative_path = $2, sha256 = $3, finished_at = now()
        WHERE id = $1`,
      [job!.id, relativePath, sha256],
    )
    return pdf
  } catch (error) {
    // The row stays behind as the record of a failed attempt, which is the whole
    // point of the table: a permit that was never produced is a fact worth having.
    await query(`UPDATE pdf_jobs SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`, [
      job!.id,
      String(error).slice(0, 500),
    ])
    throw error
  }
}

export async function generate(
  request: FastifyRequest<{ Params: { id: string }; Querystring: { lang?: string } }>,
  reply: FastifyReply,
) {
  const query = request.query ?? {}
  const pdf = await generatePermitPdf(request.auth!, request.params.id, {
    lang: isPrintLanguage(query.lang) ? query.lang : undefined,
    baseUrl: originOf(request),
  })
  return reply
    .status(201)
    .header('content-type', 'application/pdf')
    .header('content-disposition', `inline; filename="permit-${request.params.id}.pdf"`)
    .send(pdf)
}

export async function download(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const job = await queryOne<{ relativePath: string }>(
    `SELECT relative_path AS "relativePath"
       FROM pdf_jobs
      WHERE kind = 'permit' AND ref_table = 'movements' AND ref_id = $1 AND status = 'done'
      ORDER BY finished_at DESC NULLS LAST
      LIMIT 1`,
    [request.params.id],
  )
  if (!job?.relativePath) throw errors.notFound('permit for this movement')
  const pdf = await readStored(job.relativePath)
  return reply
    .status(200)
    .header('content-type', 'application/pdf')
    .header('content-disposition', `inline; filename="permit-${request.params.id}.pdf"`)
    .send(pdf)
}
