/** Document routes (plan section 4.11). */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function documentRoutes(app: FastifyInstance): Promise<void> {
  app.get('/documents/daily-report.pdf', { config: { capability: 'masterdata.read' } }, controller.daily)
  app.get('/documents/stock-report.pdf', { config: { capability: 'masterdata.read' } }, controller.stock)
  app.get('/documents/expiry-report.pdf', { config: { capability: 'masterdata.read' } }, controller.expiry)
  // The stock report's other two sections, printed on their own (owner, 2026-12-12).
  app.get('/documents/reconciliation.pdf', { config: { capability: 'audit.read' } }, controller.reconciliation)
  app.get('/documents/aging.pdf', { config: { capability: 'approval.decide' } }, controller.aging)
  // The stock report's summary section, printed on its own (owner, 2026-12-12).
  app.get('/documents/stock-summary.pdf', { config: { capability: 'masterdata.read' } }, controller.stockSummary)
  app.get('/documents/ledger.pdf', { config: { capability: 'masterdata.read' } }, controller.ledger)
  app.get('/documents/slow-stock-report.pdf', { config: { capability: 'masterdata.read' } }, controller.slowStock)
  app.get('/documents/storekeeper-report.pdf', { config: { capability: 'masterdata.read' } }, controller.storekeeperReport)
  app.get('/documents/movements-report.pdf', { config: { capability: 'masterdata.read' } }, controller.movementsReport)
  // The blind count sheet: the last document to leave the browser's printer.
  app.get('/documents/count-sheet.pdf', { config: { capability: 'masterdata.read' } }, controller.countSheet)
  app.get('/documents/dispatch-note.pdf', { config: { capability: 'masterdata.read' } }, controller.dispatchNote)
  // The goods received note: the delivery note's other half, printed when stock
  // comes in so the deliverer signs for it.
  app.get('/documents/receipt-note.pdf', { config: { capability: 'masterdata.read' } }, controller.inboundNote)
  app.get('/documents', { config: { capability: 'audit.read' } }, controller.list)
  app.get('/documents/wording', { config: { capability: 'masterdata.read' } }, controller.wording)

  // The page a printed sheet's code opens. Public: a phone at the gate has no
  // session, and the token in the address is what authorises the read.
  app.get('/documents/verify/:kind/:ref/:token', { config: { public: true } }, controller.verifyPage)
}
