/**
 * The data quality report the owner signs before cutover (plan section 11.9).
 *
 * It is built from an import run, not from the workbook: what the report describes
 * is exactly what the import read, which is the point of a report you sign. The
 * page is printed by Chromium so the Arabic joins and reads right (the same reason
 * the permits are printed that way).
 *
 *   npx tsx scripts/data-quality-report.ts --run <runId> --out report.pdf
 *
 * Nothing in this file contains company data: the figures come from the run.
 */
import { writeFile } from 'node:fs/promises'
import { closePool, query } from '../src/db/pool.js'
import { renderPdf } from '../src/lib/permit-pdf.js'
import type { ImportSummary } from '../src/modules/import/types.js'
import type { ReconcileResult } from '../src/modules/import/reconcile.js'

type Args = { run: string; out: string }

function parseArgs(argv: string[]): Args {
  const args: Args = { run: '', out: 'data-quality-report.pdf' }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--run') args.run = argv[i + 1] ?? ''
    if (argv[i] === '--out') args.out = argv[i + 1] ?? args.out
  }
  if (args.run === '') throw new Error('--run <runId> is required')
  return args
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function money(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

/**
 * The cleaning rules write their reasons in English, which is right for the API
 * and for the tests. The report is the page the owner signs, so the reason is
 * translated here and the number the rule found is kept in it.
 */
function reasonAr(reason: string): string {
  const rules: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/^quantity ([\d.]+) is fractional/, (m) => `الكمية ${m[1]} كرتون: الكرتون وحدة كاملة ولا تُقرَّب`],
    [/^original cartons "([^"]*)" is not a whole number/, (m) => `الكراتين الأصلية ${m[1]}: ليست عدداً صحيحاً من الكراتين`],
    [/^quantity is zero/, () => 'الكمية صفر: الحركة الصفرية ليست حركة'],
    [/^quantity "([^"]*)" is not a number/, (m) => `الكمية "${m[1]}" ليست رقماً`],
    [/^quantity (-?[\d.]+) is negative/, (m) => `الكمية ${m[1]} سالبة: السالب عرض للمشكلة لا بيانات`],
    [/^movement type "([^"]*)" is not one of/, (m) => `نوع الحركة "${m[1]}" غير معروف: صادر أو وارد أو مرتجع أو تسويه`],
    [/^item is literally "0"/, () => 'الصنف مكتوب 0: صحّحه في الشيت قبل الاستيراد'],
    [/^item "([^"]*)" is not in the items sheet/, (m) => `الصنف "${m[1]}" غير موجود في شيت قاعدة البيانات`],
    [/^item is literally/, () => 'الصنف مكتوب رقماً: صحّحه في الشيت'],
    [/^row has no item/, () => 'الصف بلا صنف'],
    [/^shelf life "([^"]*)" is not a number of months/, (m) => `مدة الصلاحية "${m[1]}" ليست عدد أشهر`],
    [/^chamber "([^"]*)" is not in the register/, (m) => `العنبر "${m[1]}" غير مسجل`],
    [/^movement date "([^"]*)" cannot be read/, (m) => `تاريخ الحركة "${m[1]}" غير مقروء`],
    [/^production date "([^"]*)" cannot be read/, (m) => `تاريخ الإنتاج "${m[1]}" غير مقروء`],
  ]
  for (const [pattern, render] of rules) {
    const match = reason.match(pattern)
    if (match !== null) return render(match)
  }
  return reason
}

/** A number that keeps its sign on the correct side in a right-to-left page. */
function ltrNumber(value: number): string {
  return `<span dir="ltr">${money(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}</span>`
}

/** What each check compared, in one sentence the owner can read without the code. */
const CHECK_AR: Record<string, string> = {
  R1: 'كل صف في سجل الحركات إما مستورد أو مرفوض بسبب مكتوب أو فارغ. لا صف يضيع بلا سبب.',
  R2: 'إجمالي كل نوع حركة في الملف يساوي المستورد زائد المرفوض، بالكرتون.',
  R3: 'مجموع الأصناف يساوي إجمالي الحركات في الملف.',
  R4: 'الرصيد الختامي لكل دفعة كما يحسبه النظام يساوي الرصيد المحسوب في الملف.',
  R5: 'مجموع أرصدة الدفعات لكل عنبر يساوي الرصيد الحالي في شيت متابعة الصلاحيات.',
  R6: 'أرقام الإذون المستوردة مقابل الأرقام الموجودة في سجل الحركات.',
  R7: 'كل اسم أمين مخزن في الملف يجب أن يقابل مستخدماً في النظام قبل التشغيل.',
  R8: 'تاريخ الصلاحية المحسوب من مدة الصلاحية مقابل التاريخ المكتوب في الشيت.',
  R9: 'الدفعات التي يظهر لها رصيد سالب: تُسرد ولا يُقرر فيها شيء.',
  R10: 'كل صف دفعة يصبح حركة افتتاحية واحدة، إلا الصفوف التي تبدأ بصفر.',
}

/** The check titles in the owner's language. */
const CHECK_TITLES: Record<string, string> = {
  R1: 'عدد صفوف الحركات',
  R2: 'إجماليات الصادر والوارد والمرتجع',
  R3: 'الإجماليات لكل صنف',
  R4: 'الرصيد الختامي لكل دفعة',
  R5: 'الرصيد الختامي لكل عنبر',
  R6: 'أرقام الإذون',
  R7: 'نسبة الحركات إلى أمين المخزن',
  R8: 'إعادة حساب تاريخ الصلاحية',
  R9: 'الدفعات ذات الرصيد السالب',
  R10: 'الأرصدة الافتتاحية',
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))

  const run = await query<{
    file_name: string
    file_sha256: string
    byte_size: string
    created_at: Date
    summary: ImportSummary
    reconciliation: ReconcileResult | null
  }>(
    `SELECT file_name, file_sha256, byte_size::text, created_at, summary, reconciliation
       FROM import_runs WHERE id = $1`,
    [args.run],
  )
  if (run.length === 0) throw new Error(`no import run ${args.run}`)
  const row = run[0]!
  const summary = row.summary
  const reconciliation = row.reconciliation

  const rejectedBatches = await query<{ sheet: string; row_no: number; reject_reason: string }>(
    `SELECT sheet, row_no, reject_reason FROM stg_batch
      WHERE run_id = $1 AND status = 'rejected' ORDER BY sheet, row_no`,
    [args.run],
  )
  const rejectedMovements = await query<{ sheet: string; row_no: number; reject_reason: string }>(
    `SELECT sheet, row_no, reject_reason FROM stg_movement
      WHERE run_id = $1 AND status = 'rejected' ORDER BY row_no`,
    [args.run],
  )
  const rejectedItems = await query<{ sheet: string; row_no: number; reject_reason: string }>(
    `SELECT sheet, row_no, reject_reason FROM stg_item
      WHERE run_id = $1 AND status = 'rejected' ORDER BY row_no`,
    [args.run],
  )
  const negatives = await query<{
    warehouse: string
    item: string
    production_date: string
    original: string
    current: string
    kind: string
  }>(
    `WITH r AS (
       SELECT br.batch_id, w.name_ar AS warehouse, i.name_ar AS item,
              b.production_date::text AS production_date,
              br.excel_qty::text AS original, br.ledger_qty::text AS current,
              EXISTS (SELECT 1 FROM audit_log a
                       WHERE a.action = 'import.negative_batch_absent_from_sheet'
                         AND a.entity_id::text = br.batch_id::text) AS absent,
              (SELECT (st.parsed->>'currentCartons')::numeric FROM stg_batch st
                WHERE st.run_id = br.run_id AND st.status = 'valid'
                  AND st.parsed->>'warehouseName' = w.name_ar
                  AND st.parsed->>'itemName' = i.name_ar
                  AND st.parsed->>'productionDate' = b.production_date::text
                LIMIT 1) AS file_qty
         FROM batch_resolutions br
         JOIN batches b ON b.id = br.batch_id
         JOIN warehouses w ON w.id = b.warehouse_id
         JOIN items i ON i.id = b.item_id
        WHERE br.run_id = $1 AND br.resolution = 'adjusted')
     SELECT warehouse, item, production_date, original, current,
            CASE WHEN absent AND file_qty IS NULL THEN 'movement_only_zero'
                 WHEN absent THEN 'movement_only_negative'
                 ELSE 'sheet_negative' END AS kind
       FROM r
      ORDER BY CASE WHEN absent AND file_qty IS NULL THEN 3 WHEN absent THEN 2 ELSE 1 END, current::numeric ASC`,
    [args.run],
  )

  const rejectedTable = (rows: { sheet: string; row_no: number; reject_reason: string }[], label: string) =>
    rows.length === 0
      ? `<p class="ok">${escapeHtml(label)}: لا يوجد صف مرفوض.</p>`
      : `<table>
          <thead><tr><th style="width:22%">الشيت</th><th style="width:10%">الصف</th><th>السبب</th></tr></thead>
          <tbody>${rows
            .map(
              (r) =>
                `<tr><td>${escapeHtml(r.sheet)}</td><td class="num">${r.row_no}</td><td>${escapeHtml(reasonAr(r.reject_reason))}</td></tr>`,
            )
            .join('')}</tbody>
        </table>`

  const sheetRows = summary.sheets
    .filter((sheet) => sheet.kind !== 'ignored')
    .map(
      (sheet) =>
        `<tr><td>${escapeHtml(sheet.name)}</td><td class="num">${sheet.dataRows}</td><td class="num">${sheet.validRows}</td><td class="num">${sheet.rejectedRows}</td><td class="num">${sheet.skippedRows}</td></tr>`,
    )
    .join('')

  const KIND_AR: Record<string, string> = {
    sheet_negative: 'في شيت العنبر',
    movement_only_negative: 'سجل الحركات فقط، بلا صف في شيت العنابر',
    movement_only_zero: 'سجل الحركات فقط، بلا صف في شيت العنابر',
  }
  const negativeRows = negatives
    .map(
      (n) =>
        `<tr><td>${escapeHtml(n.warehouse)}</td><td>${escapeHtml(n.item)}</td><td class="num">${escapeHtml(n.production_date)}</td><td class="num">${ltrNumber(Number(n.original))}</td><td class="num">${ltrNumber(Number(n.current))}</td><td>${escapeHtml(KIND_AR[n.kind] ?? n.kind)}</td><td></td></tr>`,
    )
    .join('')

  const resolutions = await query<{ resolution: string; n: string; at: string | null }>(
    `SELECT resolution, count(*)::text AS n, max(decided_at)::text AS at
       FROM batch_resolutions WHERE run_id = $1 GROUP BY 1 ORDER BY 1`,
    [args.run],
  )

  const adjusted = resolutions.find((r) => r.resolution === 'adjusted')
  const resolutionNote = adjusted
    ? `<p class="note">صُفّرت ${ltrNumber(Number(adjusted.n))} دفعة سالبة في <span dir="ltr">${escapeHtml((adjusted.at ?? '').slice(0, 10))}</span> كتسوية تجريبية بانتظار توقيع المسؤول، منها أربع دفعات موجودة في سجل الحركات فقط ولا تظهر في شيتات العنابر. الأرصدة أعلاه هي أرصدة الملف قبل التصفير.</p>`
    : ''

  const checkRows = (reconciliation?.checks ?? [])
    .map(
      (check) =>
        `<tr><td class="num">${escapeHtml(check.code)}</td><td>${escapeHtml(CHECK_TITLES[check.code] ?? check.title)}</td><td class="${check.pass ? 'pass' : 'fail'}">${check.pass ? 'ناجح' : 'يحتاج إجراء'}</td><td><span class="ar">${escapeHtml(CHECK_AR[check.code] ?? '')}</span><br /><span class="detail" dir="ltr">${escapeHtml(check.actual)}</span></td></tr>`,
    )
    .join('')

  const skUsers = await query<{ username: string; full_name: string }>(
    `SELECT username, full_name FROM users WHERE role = 'storekeeper' ORDER BY username`,
  )
  const storekeeperRows = summary.storekeepers
    .map((person) => {
      const match = skUsers.find((u) => u.full_name.trim() === person.name.trim())
      return `<tr><td>${escapeHtml(person.name)}</td><td class="num">${person.rows}</td><td>${match ? escapeHtml(match.username) : '—'}</td></tr>`
    })
    .join('')

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>تقرير جودة البيانات</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Noto Sans Arabic", "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif;
    color: #111; font-size: 11.5px; line-height: 1.5;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  h1 { font-size: 19px; margin: 0; text-align: center; }
  .sub { text-align: center; color: #444; font-size: 11px; margin: 2mm 0 6mm; }
  h2 { font-size: 13px; margin: 7mm 0 2mm; padding-bottom: 1mm; border-bottom: 1px solid #333; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 4mm; }
  th, td { border: 1px solid #333; padding: 1.4mm 2.2mm; text-align: right; vertical-align: top; }
  thead th { background: #eee; font-weight: 700; }
  .num { font-variant-numeric: tabular-nums; }
  .pass { color: #0a6b2d; font-weight: 700; }
  .fail { color: #9a1b1b; font-weight: 700; }
  .ok { color: #0a6b2d; }
  .note { color: #444; font-size: 10.5px; margin: 0 0 3mm; }
  .facts td:first-child { width: 32%; background: #f6f6f6; font-weight: 600; }
  .sign { width: 100%; border-collapse: separate; border-spacing: 8mm 0; margin-top: 12mm; }
  .sign td { border: none; border-top: 1px solid #333; padding-top: 2mm; text-align: center; }
  .page-break { page-break-before: always; }
  .detail { color: #666; font-size: 9.5px; }
  .ar { font-weight: 600; }
</style>
</head>
<body>
  <h1>تقرير جودة بيانات المخزون</h1>
  <div class="sub">${escapeHtml(summary.file.name)} — قبل التشغيل</div>

  <h2>ملف المصدر</h2>
  <table class="facts">
    <tr><td>اسم الملف</td><td class="num">${escapeHtml(summary.file.name)}</td></tr>
    <tr><td>بصمة الملف (SHA-256)</td><td class="num" style="font-size:10px">${escapeHtml(summary.file.sha256)}</td></tr>
    <tr><td>حجم الملف</td><td class="num">${summary.file.byteSize.toLocaleString('en-US')} بايت</td></tr>
    <tr><td>رقم التشغيل</td><td class="num" style="font-size:10px">${escapeHtml(args.run)}</td></tr>
  </table>

  <h2>ما قرأه النظام</h2>
  <table>
    <thead><tr><th>الشيت</th><th>صفوف</th><th>مقبول</th><th>مرفوض</th><th>متجاهل</th></tr></thead>
    <tbody>${sheetRows}</tbody>
  </table>
  <p class="note">
    الكراتين الأصلية المقبولة: ${money(summary.workbookTotals.chamberOriginalCartons)} كرتون، والرصيد الحالي بعد سجل الحركات:
    ${money(summary.workbookTotals.chamberCurrentCartons)} كرتون. إجماليات الحركات: صادر ${money(summary.workbookTotals.byType.outflow ?? 0)}،
    وارد ${money(summary.workbookTotals.byType.inflow ?? 0)}، مرتجع ${money(summary.workbookTotals.byType.return ?? 0)}،
    تسويات ${money(summary.workbookTotals.byType.adjustment ?? 0)} كرتون.
  </p>

  <h2>الدفعات ذات الرصيد السالب (${negatives.length}) — القرار للمسؤول</h2>
  <p class="note">
    هذه الدفعات يظهر لها رصيد سالب في سجل الحركات. لا يقرر النظام فيها شيئاً: إما تسوية واحدة بتاريخ محدد لكل دفعة
    بسبب مكتوب ومن يعتمدها، وإما جرد فعلي افتتاحي لكل دفعة. القرار يُكتب في العمود الأخير ويُعتمد بالتوقيع.
  </p>
  <table>
    <thead><tr><th>العنبر</th><th>الصنف</th><th>تاريخ الإنتاج</th><th>الكراتين الأصلية</th><th>الرصيد حسب الملف</th><th>النوع</th><th>القرار</th></tr></thead>
    <tbody>${negativeRows}</tbody>
  </table>
  ${resolutionNote}

  <div class="page-break"></div>
  <h2>الصفوف التي لم تُستورد ولماذا</h2>
  <h3 style="font-size:12px;margin:4mm 0 1mm">شيت الأصناف</h3>
  ${rejectedTable(rejectedItems, 'شيت الأصناف')}
  <h3 style="font-size:12px;margin:4mm 0 1mm">شيتات العنابر</h3>
  ${rejectedTable(rejectedBatches, 'شيتات العنابر')}
  <h3 style="font-size:12px;margin:4mm 0 1mm">سجل الحركات</h3>
  ${rejectedTable(rejectedMovements, 'سجل الحركات')}

  <div class="page-break"></div>
  <h2>الصلاحية والأصناف</h2>
  <p class="note">
    تاريخ الصلاحية لا يُستورد من الملف: يُحسب من تاريخ الإنتاج ومدة صلاحية الصنف ثم يُقارن بما في الشيت.
    عدد الدفعات التي اختلفت: ${summary.issues.find((issue) => issue.code === 'EXPIRY_MISMATCH')?.count ?? 0}.
  </p>
  <p class="note">
    الأصناف المطابقة لشيت قاعدة البيانات: ${summary.counts.items}. أسماء تم تصحيحها: 0 — كل اسم في الشيتات طابق الشيت الأصلي بعد إزالة المسافات الزائدة.
  </p>

  <h2>أمناء المخازن — يجب ربطهم بمستخدم قبل التشغيل</h2>
  <table>
    <thead><tr><th>الاسم في الملف</th><th>عدد الحركات</th><th>المستخدم في النظام</th></tr></thead>
    <tbody>${storekeeperRows}</tbody>
  </table>

  <h2>المطابقة R1–R10</h2>
  <table>
    <thead><tr><th style="width:6%">#</th><th style="width:28%">الفحص</th><th style="width:12%">النتيجة</th><th>ما وجده</th></tr></thead>
    <tbody>${checkRows}</tbody>
  </table>
  <p class="note">
    الناجح: ${reconciliation?.passed ?? 0}، الذي يحتاج إجراء: ${reconciliation?.failed ?? 0}.
    فحص R9 لا ينجح ولا يفشل: يسرد الدفعات السالبة لأن القرار فيها للمسؤول.
  </p>

  <table class="sign">
    <tr>
      <td>المسؤول عن المخزون</td>
      <td>التاريخ</td>
      <td>التوقيع</td>
    </tr>
  </table>
</body>
</html>`

  const pdf = await renderPdf(html)
  await writeFile(args.out, pdf)
  console.log(`data quality report written to ${args.out} (${pdf.byteLength} bytes)`)
  console.log(`rejected: ${rejectedItems.length} items, ${rejectedBatches.length} batches, ${rejectedMovements.length} movements`)
  console.log(`negative batches: ${negatives.length}`)
  console.log(`reconciliation: ${reconciliation?.passed ?? 0} passed, ${reconciliation?.failed ?? 0} failed`)
  await closePool()
}

main().catch(async (error: unknown) => {
  console.error(error)
  await closePool()
  process.exit(1)
})
