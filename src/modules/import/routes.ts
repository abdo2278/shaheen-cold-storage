/** Import routes (plan section 7.20). */
import type { FastifyInstance } from 'fastify'
import * as controller from './controller.js'

export async function importRoutes(app: FastifyInstance): Promise<void> {
  app.post('/import/excel/preview', { config: { capability: 'import.run' } }, controller.preview)
  app.post('/import/excel/commit', { config: { capability: 'import.run' } }, controller.commit)
  app.get('/import/runs', { config: { capability: 'import.run' } }, controller.runs)
  app.get('/import/runs/:id', { config: { capability: 'import.run' } }, controller.run)
  app.get('/import/runs/:id/negative-batches', { config: { capability: 'import.run' } }, controller.negativeBatches)
  app.post(
    '/import/runs/:id/negative-batches/:batchId/resolve',
    { config: { capability: 'import.run' } },
    controller.resolveNegative,
  )
  app.post('/import/runs/:id/create-chambers', { config: { capability: 'import.run' } }, controller.createChambers)
  // Undo is admin work like the rest of the import: it removes a run's own rows.
  app.post('/import/runs/:id/undo', { config: { capability: 'import.run' } }, controller.undo)
  // An attempt that never wrote anything: its record and its staged rows go, and
  // no stock history is touched. A committed run is refused here.
  app.delete('/import/runs/:id', { config: { capability: 'import.run' } }, controller.discard)
  // The opening count creates stock, and it is the admin's alone.
  //
  // It carried `count.post`, which the matrix gives a storekeeper, and it checked
  // no chamber at all: a keeper could open stock in any chamber in the warehouse.
  // It is `movement.create` rather than `import.run` because the screen that
  // posts it is the manual movements screen, which is gated by exactly this
  // capability (web/src/app/routes.ts), so the route and the screen now agree on
  // who may do this. It is still the same act as the rest of the import flow, and
  // the flow itself stays `import.run`.
  app.post('/opening-inventory', { config: { capability: 'movement.create' } }, controller.openingInventory)
}
