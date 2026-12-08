/**
 * Prints one realistic sample of every document, so the Arabic can be read on
 * paper before the wording is approved (plan section 4.11, Phase 5).
 *
 * Run with: npx tsx scripts/sample-documents.ts /downloads
 * The files are written where you point it; the same templates the endpoints use.
 */
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { renderPdf } from '../src/lib/permit-pdf.js'
import { normalisePdf } from '../src/modules/documents/service.js'
import {
  renderDailyReport,
  renderDispatchNote,
  renderExpiryReport,
  renderStockReport,
} from '../src/modules/documents/templates.js'
import { TEMPLATE_VERSIONS } from '../src/modules/documents/strings.js'

const outDir = process.argv[2] ?? '/downloads'

async function print(name: string, html: string, seed: string): Promise<void> {
  const pdf = normalisePdf(await renderPdf(html), seed)
  const path = join(outDir, name)
  await writeFile(path, pdf)
  console.log(`${path}  ${pdf.byteLength} bytes  sha256 ${createHash('sha256').update(pdf).digest('hex').slice(0, 16)}`)
}

const date = '2026-12-08'

await print(
  'shaheen-daily-report.pdf',
  renderDailyReport(
    {
      date,
      generatedAt: '08-12-2026 00:00',
      rows: [
        { chamber: 'CH-3', opening: 1180, inflow: 240, outflow: 96, adjustment: -4, reversal: 0, closing: 1320 },
        { chamber: 'CH-5', opening: 640, inflow: 0, outflow: 120, adjustment: 6, reversal: 0, closing: 526 },
        { chamber: 'CH-7', opening: 305, inflow: 60, outflow: 40, adjustment: 0, reversal: 12, closing: 313 },
      ],
      totals: { opening: 2125, inflow: 300, outflow: 256, adjustment: 2, reversal: 12, closing: 2159 },
      pendingApprovals: 14,
      oldestPendingHours: 19,
      expiredCartons: 8,
    },
    TEMPLATE_VERSIONS.daily,
  ),
  'daily-sample',
)

// Item names are Arabic here because that is what the warehouse data holds
// (items.name_ar): the samples have to prove that path renders, not just the
// Latin item codes the seed data happens to use.
await print(
  'shaheen-stock-report.pdf',
  renderStockReport(
    {
      asOf: date,
      generatedAt: '08-12-2026 00:00',
      rows: [
        { chamber: 'CH-3', item: 'دجاج مجمد — صدر', band: 'green', cartons: 840, batches: 4 },
        { chamber: 'CH-3', item: 'لحم بقري مجمد — أرباع', band: 'yellow', cartons: 480, batches: 2 },
        { chamber: 'CH-5', item: 'سمك فيليه مجمد', band: 'orange', cartons: 320, batches: 3 },
        { chamber: 'CH-5', item: 'دجاج مجمد — أفخاذ', band: 'green', cartons: 206, batches: 1 },
        { chamber: 'CH-7', item: 'لحم بقري مجمد — أرباع', band: 'red', cartons: 313, batches: 2 },
      ],
    },
    TEMPLATE_VERSIONS.stock,
  ),
  'stock-sample',
)

await print(
  'shaheen-expiry-report.pdf',
  renderExpiryReport(
    {
      asOf: date,
      generatedAt: '08-12-2026 00:00',
      rows: [
        { chamber: 'CH-7', item: 'لحم بقري مجمد — أرباع', productionDate: '2026-06-14', expiryDate: '2026-12-14', daysRemaining: 6, band: 'red', qty: 120 },
        { chamber: 'CH-5', item: 'سمك فيليه مجمد', productionDate: '2026-08-02', expiryDate: '2027-01-02', daysRemaining: 25, band: 'orange', qty: 200 },
        { chamber: 'CH-3', item: 'لحم بقري مجمد — أرباع', productionDate: '2026-09-10', expiryDate: '2027-02-10', daysRemaining: 64, band: 'yellow', qty: 480 },
        { chamber: 'CH-3', item: 'دجاج مجمد — صدر', productionDate: '2026-11-01', expiryDate: '2027-05-01', daysRemaining: 144, band: 'green', qty: 840 },
      ],
    },
    TEMPLATE_VERSIONS.expiry,
  ),
  'expiry-sample',
)

await print(
  'shaheen-dispatch-note.pdf',
  renderDispatchNote(
    {
      generatedAt: '08-12-2026 00:00',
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
      storekeeperName: 'محمود عبد الرحمن',
      recordedAt: '08-12-2026 06:55',
    },
    TEMPLATE_VERSIONS.dispatchNote,
  ),
  'note-sample',
)
