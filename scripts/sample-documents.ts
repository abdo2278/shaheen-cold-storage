/**
 * Prints one realistic sample of every document, so the Arabic can be read on
 * paper before the wording is approved (plan section 4.11, Phase 5).
 *
 * Run with: npx tsx scripts/sample-documents.ts [output dir] [name prefix]
 *
 * The output dir defaults to var/sample-documents beside package.json, which is
 * gitignored, so the samples never land in the repository.
 *
 * It prints all six surfaces the system puts on paper: the four reports, the
 * dispatch note, the movement permit and the permit sheet. Two of them are
 * printed to run over a page on purpose (34 permit lines, and the stock report
 * can be given more rows), because the footer band's page number and the
 * repeated table header only prove themselves on a second page.
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { renderPdf, renderPermitHtml } from '../src/lib/permit-pdf.js'
import { renderPermitSheetHtml } from '../src/lib/permit-sheet-pdf.js'
import {
  renderDailyReport,
  renderDispatchNote,
  renderExpiryReport,
  renderStockReport,
} from '../src/modules/documents/templates.js'
import { TEMPLATE_VERSIONS } from '../src/modules/documents/strings.js'

const outDir = process.argv[2] ?? join(process.cwd(), 'var', 'sample-documents')
const prefix = process.argv[3] ?? 'shaheen'

async function print(name: string, html: string): Promise<void> {
  const pdf = await renderPdf(html)
  const path = join(outDir, `${prefix}-${name}.pdf`)
  await writeFile(path, pdf)
  console.log(`${path}  ${pdf.byteLength} bytes`)
}

const date = '2026-12-08'
const generatedAt = '08-12-2026 07:15'

await mkdir(outDir, { recursive: true })

await print(
  'daily-report',
  renderDailyReport(
    {
      date,
      generatedAt,
      rows: [
        { chamber: 'CH-3', opening: 1180, inflow: 240, outflow: 96, adjustmentIn: 0, adjustmentOut: 4, reversal: 0, closing: 1320 },
        { chamber: 'CH-5', opening: 640, inflow: 0, outflow: 120, adjustmentIn: 6, adjustmentOut: 0, reversal: 0, closing: 526 },
        { chamber: 'CH-7', opening: 305, inflow: 60, outflow: 40, adjustmentIn: 0, adjustmentOut: 0, reversal: 12, closing: 313 },
      ],
      totals: { opening: 2125, inflow: 300, outflow: 256, adjustmentIn: 6, adjustmentOut: 4, reversal: 12, closing: 2159 },
      pendingApprovals: 14,
      oldestPendingHours: 19,
      expiredCartons: 8,
    },
    TEMPLATE_VERSIONS.daily,
  ),
)

// Item names are Arabic here because that is what the warehouse data holds
// (items.name_ar): the samples have to prove that path renders, not just the
// Latin item codes the seed data happens to use.
await print(
  'stock-report',
  renderStockReport(
    {
      asOf: date,
      generatedAt,
      rows: [
        { chamber: 'CH-3', item: 'دجاج مجمد — صدر', band: 'green', cartons: 840, batches: 4 },
        { chamber: 'CH-3', item: 'لحم بقري مجمد — أرباع', band: 'yellow', cartons: 480, batches: 2 },
        { chamber: 'CH-5', item: 'سمك فيليه مجمد', band: 'orange', cartons: 320, batches: 3 },
        { chamber: 'CH-5', item: 'دجاج مجمد — أفخاذ', band: 'green', cartons: 206, batches: 1 },
        { chamber: 'CH-7', item: 'لحم بقري مجمد — أرباع', band: 'red', cartons: 313, batches: 2 },
        { chamber: 'CH-7', item: 'كبدة مجمدة', band: 'green', cartons: 118, batches: 1 },
      ],
    },
    TEMPLATE_VERSIONS.stock,
  ),
)

await print(
  'expiry-report',
  renderExpiryReport(
    {
      asOf: date,
      generatedAt,
      rows: [
        { chamber: 'CH-3', item: 'دجاج مجمد — صدر', productionDate: '2026-11-01', expiryDate: '2027-05-01', daysRemaining: 144, band: 'green', qty: 240 },
        { chamber: 'CH-3', item: 'لحم بقري مجمد — أرباع', productionDate: '2026-01-12', expiryDate: '2026-12-20', daysRemaining: 12, band: 'red', qty: 96 },
        { chamber: 'CH-5', item: 'سمك فيليه مجمد', productionDate: '2026-06-30', expiryDate: '2027-01-15', daysRemaining: 38, band: 'orange', qty: 320 },
        { chamber: 'CH-5', item: 'دجاج مجمد — أفخاذ', productionDate: '2026-09-18', expiryDate: '2027-03-18', daysRemaining: 100, band: 'yellow', qty: 206 },
        { chamber: 'CH-7', item: 'لحم بقري مجمد — أرباع', productionDate: '2025-12-02', expiryDate: '2026-12-05', daysRemaining: -3, band: 'red', qty: 42 },
        { chamber: 'CH-7', item: 'كبدة مجمدة', productionDate: '2026-10-05', expiryDate: '2027-04-05', daysRemaining: 118, band: 'green', qty: 118 },
      ],
    },
    TEMPLATE_VERSIONS.expiry,
  ),
)

await print(
  'dispatch-note',
  renderDispatchNote(
    {
      generatedAt,
      movementNo: 'M-2026-000417',
      permitNo: '1042',
      movementDate: date,
      itemName: 'دجاج مجمد — صدر',
      productionDate: '2026-11-01',
      expiryDate: '2027-05-01',
      qty: 30,
      chamber: 'CH-3',
      destinationName: 'مطعم النخيل',
      receiverName: 'أحمد مصطفى',
      storekeeperName: 'محمد عبد الرحيم',
      recordedAt: '08-12-2026 06:55',
    },
    TEMPLATE_VERSIONS.dispatchNote,
  ),
)

await print(
  'permit',
  renderPermitHtml({
    movementId: '3f8a1c2e-9b47-4d61-8a05-6c2d7e9f1b34',
    movementNo: 'M-2026-000417',
    movementType: 'outflow',
    movementDate: date,
    permitNo: '1042',
    permitDate: date,
    permitYear: 2026,
    itemName: 'دجاج مجمد — صدر',
    batchCode: 'CHK-01 / 2026-11-01',
    qty: 40,
    warehouseName: 'CH-3',
    destinationName: null,
    receiverName: 'أحمد مصطفى',
    storekeeperName: 'محمد عبد الرحيم',
    receivedAt: '2026-12-08 06:55',
  }),
)

// 34 lines: the sheet runs onto a second page, which is where the repeated
// table header and the page number in the footer have to hold up.
const items: [string, string][] = [
  ['CHK-01', 'دجاج مجمد — صدر'],
  ['BEF-04', 'لحم بقري مجمد — أرباع'],
  ['FSH-02', 'سمك فيليه مجمد'],
  ['CHK-07', 'دجاج مجمد — أفخاذ'],
  ['LVR-01', 'كبدة مجمدة'],
  ['BEF-11', 'لحم ضأن مجمد'],
]
const lines = Array.from({ length: 34 }, (_, index) => {
  const [code, name] = items[index % items.length]!
  return {
    position: index + 1,
    chamberCode: ['CH-3', 'CH-5', 'CH-7'][index % 3]!,
    itemCode: code,
    itemNameAr: name,
    productionDate: '2026-11-01',
    expiryDate: '2027-05-01',
    qty: String(10 + (index % 7) * 4),
  }
})

await print(
  'permit-sheet',
  renderPermitSheetHtml({
    permitNo: '1042',
    permitYear: 2026,
    permitDate: date,
    direction: 'outflow',
    status: 'approved',
    permitPassNo: 'P-8891',
    storekeeperName: 'محمد عبد الرحيم',
    receiverName: 'أحمد مصطفى',
    destinationName: 'مطعم النخيل',
    notes: 'يُسلَّم على دفعتين، الثانية بعد الساعة الرابعة.',
    qtyTotal: lines.reduce((sum, line) => sum + Number(line.qty), 0).toFixed(3),
    lines,
  }),
)
