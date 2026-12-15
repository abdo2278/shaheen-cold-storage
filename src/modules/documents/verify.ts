/**
 * The page a printed sheet's code opens.
 *
 * Why a page and not the document itself: the PDF endpoints need a signed-in
 * session, and the phone at the gate does not have one. So the code points here,
 * at a public page that reads the record and says, in one line, whether the sheet
 * in the reader's hand belongs to this system. It shows only what is already
 * printed on the paper (the number, the date, the item, the chamber, the
 * quantity), never a supplier, a price or another chamber's business, because the
 * page is reachable by anyone holding the code.
 *
 * The token in the address is what keeps that from being an open door: it is a
 * keyed digest of the document's kind and reference (lib/print-token.ts), so a
 * stranger cannot walk the permit numbers and read the warehouse.
 */
import { query } from '../../db/pool.js'
import { directionLabel, statusLabel } from '../../lib/permit-words.js'
import { escapeHtml, formatDate, formatDateTime, isolate, ltr, paperFontFaceCss } from '../../lib/paper.js'
import { printWords, type PrintLanguage } from '../../lib/print-words.js'
import { isPrintKind, printTokenMatches, type PrintKind } from '../../lib/print-token.js'
import { TEMPLATE_VERSIONS } from './strings.js'

export type VerifyFact = { label: string; value: string; numeric?: boolean }

export type Verification = {
  kind: PrintKind
  reference: string
  /** The paper's own facts, the ones already printed on the sheet. */
  facts: VerifyFact[]
  templateVersion: string | null
  /** The stored file's sha256, for the documents the system keeps. */
  hash: string | null
  /** When the system first produced this document, if it keeps a copy. */
  firstPrintedAt: string | null
}

/** A fact whose value is a date, a number or a code: printed left to right. */
function numeric(label: string, value: string): VerifyFact {
  return { label, value, numeric: true }
}

/**
 * Reads the record behind one document.
 *
 * `undefined` means there is no such document, which the caller answers with the
 * same page saying so: a wrong code is a fact worth stating plainly, and a 404
 * page from the framework would tell the person holding the paper nothing.
 */
export async function verification(kind: PrintKind, reference: string): Promise<Verification | undefined> {
  const words = printWords(undefined)

  if (kind === 'daily' || kind === 'stock' || kind === 'expiry') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reference)) return undefined
    const key = kind === 'daily' ? 'date' : 'asOf'
    const stored = await query<{ templateVersion: string; sha256: string; generatedAt: string }>(
      `SELECT template_version AS "templateVersion", encode(sha256, 'hex') AS sha256,
              to_char(generated_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') AS "generatedAt"
         FROM documents
        WHERE kind = $1 AND params->>$2 = $3
        ORDER BY generated_at DESC
        LIMIT 1`,
      [kind, key, reference],
    )
    return {
      kind,
      reference,
      facts: [numeric(words.common.date, formatDate(reference))],
      templateVersion: stored[0]?.templateVersion ?? TEMPLATE_VERSIONS[kind],
      hash: stored[0]?.sha256 ?? null,
      firstPrintedAt: stored[0] === undefined ? null : formatDateTime(stored[0].generatedAt),
    }
  }

  if (kind === 'storekeeper') {
    // The code carries the period's last day; the page names the keeper and the
    // period the sheet was printed for.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reference)) return undefined
    const stored = await query<{ from: string; userId: string; templateVersion: string; sha256: string; generatedAt: string }>(
      `SELECT params->>'from' AS "from", params->>'userId' AS "userId",
              template_version AS "templateVersion", encode(sha256, 'hex') AS sha256,
              to_char(generated_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') AS "generatedAt"
         FROM documents
        WHERE kind = 'storekeeper' AND params->>'to' = $1
        ORDER BY generated_at DESC
        LIMIT 1`,
      [reference],
    )
    const keeper = await query<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [
      stored[0]?.userId ?? '00000000-0000-0000-0000-000000000000',
    ])
    return {
      kind,
      reference,
      facts: [
        { label: words.storekeeper.keeper, value: keeper[0]?.username ?? '—' },
        numeric(
          words.storekeeper.period,
          `${formatDate(stored[0]?.from ?? reference)} — ${formatDate(reference)}`,
        ),
      ],
      templateVersion: stored[0]?.templateVersion ?? TEMPLATE_VERSIONS[kind],
      hash: stored[0]?.sha256 ?? null,
      firstPrintedAt: stored[0] === undefined ? null : formatDateTime(stored[0].generatedAt),
    }
  }

  if (kind === 'movements') {
    // The code carries the period's last day; the page names the whole period so
    // the sheet in the reader's hand can be matched to what was printed.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reference)) return undefined
    const stored = await query<{ from: string; templateVersion: string; sha256: string; generatedAt: string }>(
      `SELECT params->>'from' AS "from", template_version AS "templateVersion",
              encode(sha256, 'hex') AS sha256,
              to_char(generated_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') AS "generatedAt"
         FROM documents
        WHERE kind = 'movements' AND params->>'to' = $1
        ORDER BY generated_at DESC
        LIMIT 1`,
      [reference],
    )
    return {
      kind,
      reference,
      facts: [
        numeric(
          words.movements.period,
          `${formatDate(stored[0]?.from ?? reference)} — ${formatDate(reference)}`,
        ),
      ],
      templateVersion: stored[0]?.templateVersion ?? TEMPLATE_VERSIONS[kind],
      hash: stored[0]?.sha256 ?? null,
      firstPrintedAt: stored[0] === undefined ? null : formatDateTime(stored[0].generatedAt),
    }
  }

  if (kind === 'dispatchNote' || kind === 'inboundNote' || kind === 'movement') {
    const rows = await query<{
      movementNo: string
      type: string
      movementDate: string
      itemName: string
      qty: number
      chamber: string
      receiverName: string | null
      destinationName: string | null
      storekeeperName: string
      templateVersion: string | null
      sha256: string | null
      generatedAt: string | null
    }>(
      `SELECT m.movement_no AS "movementNo", m.type::text AS "type",
              m.movement_date::text AS "movementDate", i.name_ar AS "itemName", m.qty,
              w.code AS chamber, m.receiver_name AS "receiverName",
              d.name_ar AS "destinationName", u.username AS "storekeeperName",
              doc.template_version AS "templateVersion",
              encode(doc.sha256, 'hex') AS sha256,
              to_char(doc.generated_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') AS "generatedAt"
         FROM movements m
         JOIN batches b ON b.id = m.batch_id
         JOIN warehouses w ON w.id = b.warehouse_id
         JOIN items i ON i.id = b.item_id
         JOIN users u ON u.id = m.storekeeper_user_id
         LEFT JOIN destinations d ON d.id = m.destination_id
         LEFT JOIN LATERAL (
           SELECT template_version, sha256, generated_at
             FROM documents
            WHERE kind = $2 AND params->>'movementId' = $1
            ORDER BY generated_at DESC
            LIMIT 1
         ) doc ON true
        WHERE m.id = $1::uuid`,
      [reference, kind],
    )
    const row = rows[0]
    if (row === undefined) return undefined
    const facts: VerifyFact[] = [
      numeric(words.dispatchNote.movementNo, row.movementNo),
      numeric(words.common.date, formatDate(row.movementDate)),
      { label: words.common.movementType, value: directionLabel(row.type) },
      { label: words.common.item, value: row.itemName },
      numeric(words.dispatchNote.qty, String(row.qty)),
      { label: words.common.chamber, value: row.chamber },
      { label: words.dispatchNote.storekeeper, value: row.storekeeperName },
    ]
    if (row.destinationName !== null) {
      facts.push({ label: words.dispatchNote.destination, value: row.destinationName })
    }
    if (row.receiverName !== null) {
      facts.push({ label: words.dispatchNote.receiver, value: row.receiverName })
    }
    return {
      kind,
      reference,
      facts,
      templateVersion: row.templateVersion ?? TEMPLATE_VERSIONS.dispatchNote,
      hash: row.sha256,
      firstPrintedAt: row.generatedAt === null ? null : formatDateTime(row.generatedAt),
    }
  }

  // A permit.
  const permits = await query<{
    permitNo: string
    permitYear: number
    permitDate: string | null
    direction: string | null
    status: string
    chamber: string
    destinationName: string | null
    receiverName: string | null
    lines: number
    qty: number
  }>(
    `SELECT p.permit_no AS "permitNo", p.permit_year AS "permitYear",
            p.permit_date::text AS "permitDate", p.direction::text AS direction,
            p.status::text AS status, w.code AS chamber,
            d.name_ar AS "destinationName", p.receiver_name AS "receiverName",
            (SELECT count(*)::int FROM movements m WHERE m.permit_id = p.id) AS lines,
            (SELECT coalesce(sum(m.qty), 0)::text FROM movements m WHERE m.permit_id = p.id) AS qty
       FROM permits p
       JOIN warehouses w ON w.id = p.warehouse_id
       LEFT JOIN destinations d ON d.id = p.destination_id
      WHERE p.id = $1::uuid`,
    [reference],
  )
  const permit = permits[0]
  if (permit === undefined) return undefined
  const facts: VerifyFact[] = [
    numeric(words.permitSheet.permitNo, `${permit.permitNo} / ${permit.permitYear}`),
    numeric(words.permitSheet.date, formatDate(permit.permitDate)),
    { label: words.permitSheet.direction, value: directionLabel(permit.direction) },
    { label: words.permitSheet.status, value: statusLabel(permit.status) },
    { label: words.common.chamber, value: permit.chamber },
    numeric(words.verify.lines, String(permit.lines)),
    numeric(words.permitSheet.qty, String(permit.qty)),
  ]
  if (permit.destinationName !== null) {
    facts.push({ label: words.permitSheet.destination, value: permit.destinationName })
  }
  if (permit.receiverName !== null) {
    facts.push({ label: words.permitSheet.receiver, value: permit.receiverName })
  }
  return {
    kind,
    reference,
    facts,
    templateVersion: TEMPLATE_VERSIONS.permit,
    hash: null,
    firstPrintedAt: null,
  }
}

/**
 * Whether a code in the address is the one this document prints.
 *
 * Kept next to the reader because it is the only thing that decides whether the
 * page is allowed to say what it found: the token is checked before the record is
 * even read, so a wrong code cannot be used to test whether a reference exists.
 */
export function tokenAccepted(kind: string, reference: string, token: string): kind is PrintKind {
  return isPrintKind(kind) && printTokenMatches(kind, reference, token)
}

/**
 * The page itself.
 *
 * A phone, not a printer: one column, large type, no table that needs a wide
 * screen, and the verdict at the top where a thumb cannot hide it.
 */
export function renderVerifyHtml(
  page: Verification | undefined,
  language: PrintLanguage | undefined,
): string {
  const words = printWords(language)
  const rtl = language !== 'en'
  const title = page === undefined ? words.verify.title : words.verify.kinds[page.kind]
  const verdict = page === undefined ? words.verify.bad : words.verify.ok
  const facts = page?.facts ?? []

  return `<!doctype html>
<html lang="${rtl ? 'ar' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
${paperFontFaceCss()}
:root { color-scheme: light; }
body {
  margin: 0; padding: 0; background: #eef2f7;
  font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif; color: #14202b;
}
main { max-width: 520px; margin: 0 auto; padding: 18px 14px 40px; }
.head {
  background: #0a2233; color: #f2f7fb; border-bottom: 3px solid #ffd23f;
  padding: 18px 16px; border-radius: 14px 14px 0 0;
}
.head .kicker { color: #a9bccd; font-size: 12px; }
.head h1 { margin: 4px 0 0; font-size: 22px; color: #ffd23f; }
.verdict {
  padding: 14px 16px; font-size: 15px; font-weight: 600; line-height: 1.5;
  background: ${page === undefined ? '#fdecec' : '#eaf7ee'};
  color: ${page === undefined ? '#8a1c1c' : '#14532d'};
  border-inline-start: 5px solid ${page === undefined ? '#b42318' : '#1a7f37'};
}
.card { background: #fff; border-radius: 0 0 14px 14px; padding: 6px 16px 16px; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: start; padding: 11px 0; border-bottom: 1px solid #e3e9f0; font-size: 15px; }
th { color: #5a6b7c; font-weight: 600; width: 42%; }
td { font-weight: 600; }
.meta { margin-top: 14px; font-size: 12px; color: #5a6b7c; line-height: 1.7; }
.meta code { font-size: 11px; word-break: break-all; color: #14202b; }
.lead { font-size: 13px; color: #3c4c5c; padding: 12px 16px 0; }
</style>
</head>
<body>
<main>
  <div class="head">
    <div class="kicker">${escapeHtml(words.verify.title)}</div>
    <h1>${escapeHtml(title)}</h1>
  </div>
  <div class="verdict">${escapeHtml(verdict)}</div>
  <div class="card">
    <p class="lead">${escapeHtml(words.verify.lead)}</p>
    <table>
      ${facts
        .map(
          (fact) =>
            `<tr><th>${escapeHtml(fact.label)}</th><td>${
              fact.numeric ? ltr(fact.value) : escapeHtml(fact.value)
            }</td></tr>`,
        )
        .join('')}
    </table>
    ${
      page === undefined
        ? ''
        : `<div class="meta">
      ${
        page.templateVersion === null
          ? ''
          : `<div>${escapeHtml(words.verify.templateVersion)}: ${escapeHtml(page.templateVersion)}</div>`
      }
      ${
        page.firstPrintedAt === null
          ? ''
          : `<div>${escapeHtml(words.verify.printedAt)}: ${ltr(page.firstPrintedAt)}</div>`
      }
      ${page.hash === null ? '' : `<div>${escapeHtml(words.verify.hash)}: <code>${escapeHtml(page.hash)}</code></div>`}
      <div>${escapeHtml(words.verify.reference)}: ${isolate(page.reference)}</div>
    </div>`
    }
  </div>
</main>
</body>
</html>`
}
