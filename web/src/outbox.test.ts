/**
 * Outbox logic tests. Node only: the IndexedDB adapter is not exercised here,
 * because the queue's rules (order, retry, conflict retention) live above the
 * storage and that is where the mistakes would be.
 *
 * Run with: npx tsx --test web/src/outbox.test.ts
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createOutbox, type OutboxItem, type OutboxStore } from './outbox'

function memoryStore(): OutboxStore & { rows: Map<string, OutboxItem> } {
  const rows = new Map<string, OutboxItem>()
  return {
    rows,
    getAll: async () => [...rows.values()].map((row) => ({ ...row })),
    put: async (item) => {
      rows.set(item.clientUuid, { ...item })
    },
    delete: async (clientUuid) => {
      rows.delete(clientUuid)
    },
  }
}

function clock() {
  let minute = 0
  return () => new Date(Date.UTC(2026, 11, 8, 9, minute++)).toISOString()
}

const body = (permit: string) => ({ batchId: 'b1', qty: 10, permitNo: permit, destination: 'chamber-2' })

test('enqueue stores the item with a client uuid and attempt zero', async () => {
  const store = memoryStore()
  const outbox = createOutbox(store, clock())
  const item = await outbox.enqueue(body('P-1'))
  assert.equal(item.status, 'queued')
  assert.equal(item.attempts, 0)
  assert.match(item.clientUuid, /^[0-9a-f-]{36}$/)
  assert.equal(await outbox.count(), 1)
})

test('flush sends oldest first', async () => {
  const outbox = createOutbox(memoryStore(), clock())
  await outbox.enqueue(body('P-1'))
  await outbox.enqueue(body('P-2'))
  const seen: string[] = []
  const result = await outbox.flush(async (item) => {
    seen.push(String(item.payload.permitNo))
    return { status: 201, body: { ok: true } }
  })
  assert.deepEqual(seen, ['P-1', 'P-2'])
  assert.deepEqual(result, { sent: 2, stopped: false })
  assert.equal(await outbox.count(), 0)
})

test('a network failure keeps the item queued and stops the run', async () => {
  const store = memoryStore()
  const outbox = createOutbox(store, clock())
  await outbox.enqueue(body('P-1'))
  await outbox.enqueue(body('P-2'))
  const result = await outbox.flush(async () => {
    throw new Error('offline')
  })
  assert.deepEqual(result, { sent: 0, stopped: true })
  const pending = await outbox.pending()
  assert.equal(pending.length, 2)
  assert.equal(pending[0].status, 'queued')
  assert.equal(pending[0].attempts, 1)
  assert.match(String(pending[0].lastError), /offline/)
})

test('a conflict is kept, with its detail, and the run goes on', async () => {
  const outbox = createOutbox(memoryStore(), clock())
  await outbox.enqueue(body('P-1'))
  await outbox.enqueue(body('P-2'))
  const result = await outbox.flush(async (item) =>
    item.payload.permitNo === 'P-1'
      ? { status: 409, body: { reason: 'BATCH_CHANGED', requestedQty: 10, currentQty: 4 } }
      : { status: 201, body: { ok: true } },
  )
  // One refused document does not stop the dispatch behind it: the conflict is
  // kept for the storekeeper and the run carries on.
  assert.deepEqual(result, { sent: 1, stopped: false })
  const pending = await outbox.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0]!.status, 'conflict')
  assert.equal(pending[0]!.conflictDetail?.currentQty, 4)
})

test('a conflict is left for the storekeeper and does not block the items behind it', async () => {
  const outbox = createOutbox(memoryStore(), clock())
  await outbox.enqueue(body('P-1'))
  await outbox.flush(async () => ({ status: 409, body: { reason: 'BATCH_CHANGED' } }))
  let attempts = 0
  const result = await outbox.flush(async () => {
    attempts += 1
    return { status: 201, body: {} }
  })
  // The only item is the conflicted one: nothing is sent, and the run is not
  // reported as stopped, because nothing is in the way any more.
  assert.equal(attempts, 0)
  assert.deepEqual(result, { sent: 0, stopped: false })
  assert.equal((await outbox.pending())[0]!.status, 'conflict')
})

test('a conflict at the head of the queue does not hold up a dispatch behind it', async () => {
  const outbox = createOutbox(memoryStore(), clock())
  await outbox.enqueue(body('P-1'))
  // P-1 is refused and stays in the queue as a conflict.
  await outbox.flush(async () => ({ status: 409, body: { reason: 'BATCH_CHANGED' } }))
  // The next dispatch is recorded behind it and must go out.
  await outbox.enqueue(body('P-2'))
  const sentUuids: string[] = []
  const result = await outbox.flush(async (item) => {
    sentUuids.push(item.clientUuid)
    return { status: 201, body: {} }
  })
  assert.equal(sentUuids.length, 1, 'the second dispatch is sent')
  assert.deepEqual(result, { sent: 1, stopped: false })
  const pending = await outbox.pending()
  assert.equal(pending.length, 1)
  assert.equal(pending[0]!.status, 'conflict')
})

test('a 500 keeps the dispatch in the queue instead of throwing it away', async () => {
  const outbox = createOutbox(memoryStore(), clock())
  await outbox.enqueue(body('P-1'))
  const result = await outbox.flush(async () => ({ status: 503, body: { error: { code: 'UNAVAILABLE' } } }))
  assert.deepEqual(result, { sent: 0, stopped: true })
  const pending = await outbox.pending()
  // Still his to send: a server that could not answer did not refuse it.
  assert.equal(pending[0]!.status, 'queued')
  assert.equal(pending[0]!.attempts, 1)
})

test('two flushes at once send each dispatch once', async () => {
  const store = memoryStore()
  const outbox = createOutbox(store, clock())
  await outbox.enqueue(body('P-1'))
  await outbox.enqueue(body('P-2'))
  const sent: string[] = []
  const send = async (item: OutboxItem) => {
    sent.push(String(item.payload.permitNo))
    // A slow answer, so the second flush starts while the first is still going.
    await new Promise((resolve) => setTimeout(resolve, 5))
    return { status: 201, body: {} }
  }
  const [first, second] = await Promise.all([outbox.flush(send), outbox.flush(send)])
  assert.deepEqual(sent.sort(), ['P-1', 'P-2'])
  assert.deepEqual(first, second, 'the second caller gets the first answer')
  assert.equal(await outbox.count(), 0)
})

test('a refusal that names a code keeps the code, so the screen can say why', async () => {
  const outbox = createOutbox(memoryStore(), clock())
  await outbox.enqueue(body('P-1'))
  await outbox.flush(async () => ({
    status: 403,
    body: { error: { code: 'WAREHOUSE_NOT_ASSIGNED', message: 'This chamber is not assigned to you' } },
  }))
  const pending = await outbox.pending()
  assert.equal(pending[0].status, 'failed')
  assert.equal(pending[0].lastCode, 'WAREHOUSE_NOT_ASSIGNED')
})

test('a 401 keeps the item queued and stops, so it sends after signing in again', async () => {
  const store = memoryStore()
  const outbox = createOutbox(store, clock())
  await outbox.enqueue(body('P-1'))
  const first = await outbox.flush(async () => ({ status: 401, body: { error: { code: 'UNAUTHENTICATED' } } }))
  assert.deepEqual(first, { sent: 0, stopped: true })
  const pending = await outbox.pending()
  assert.equal(pending[0].status, 'queued')
  assert.equal(pending[0].lastError, 'UNAUTHENTICATED')

  // He signs in again and the same item goes out, once.
  const second = await outbox.flush(async () => ({ status: 201, body: { ok: true } }))
  assert.deepEqual(second, { sent: 1, stopped: false })
  assert.equal(await outbox.count(), 0)
})

test('a 422 is marked failed and skipped on later flushes until explicitly requeued', async () => {
  const outbox = createOutbox(memoryStore(), clock())
  const item = await outbox.enqueue(body('P-1'))
  await outbox.flush(async () => ({ status: 422, body: { code: 'VALIDATION' } }))
  const pending = await outbox.pending()
  assert.equal(pending[0].status, 'failed')
  assert.match(String(pending[0].lastError), /VALIDATION/)

  // Later automatic flushes must not re-send a permanently failed item.
  let retries = 0
  await outbox.flush(async () => {
    retries += 1
    return { status: 201, body: {} }
  })
  assert.equal(retries, 0)

  // Explicit requeue moves it back to queued so the next flush sends it.
  assert.equal(await outbox.requeue(item.clientUuid), 1)
  const retried = await outbox.flush(async () => ({ status: 201, body: { ok: true } }))
  assert.deepEqual(retried, { sent: 1, stopped: false })
  assert.equal(await outbox.count(), 0)
})
