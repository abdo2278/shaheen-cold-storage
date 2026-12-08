/**
 * Screenshot fixtures.
 *
 * These exist so a screen can be opened and looked at without a database and
 * without waiting for IndexedDB, which is how the phase report's screenshots
 * were taken. They are only reachable through a query string (?screen=conflict,
 * ?demo=1) and nothing in the running app reads them: the real conflict comes
 * from a 409 the server answered, and the real outbox comes from IndexedDB.
 */
import type { OutboxItem } from './outbox'

export const demoConflict: OutboxItem = {
  clientUuid: 'demo-conflict-item',
  payload: { batchId: '9f1c1c7e-0000-4000-8000-000000000001', qty: 260, permitNo: 'P-88421', destination: 'chamber-2', snapshotQty: 240 },
  createdAt: '2026-12-08T12:41:00.000Z',
  attempts: 1,
  status: 'conflict',
  conflictDetail: { reason: 'BATCH_CHANGED', requestedQty: 260, currentQty: 180, batchCode: 'B-2411' },
}

export const demoOutbox: OutboxItem[] = [
  {
    clientUuid: 'demo-queued-1',
    payload: { batchId: 'b1', qty: 40, permitNo: 'P-88419', destination: 'chamber-2', snapshotQty: 240 },
    createdAt: '2026-12-08T12:05:00.000Z',
    attempts: 2,
    status: 'queued',
  },
  {
    clientUuid: 'demo-queued-2',
    payload: { batchId: 'b2', qty: 20, permitNo: 'P-88420', destination: 'chamber-4', snapshotQty: 90 },
    createdAt: '2026-12-08T12:12:00.000Z',
    attempts: 2,
    status: 'queued',
  },
]
