/**
 * The outbox (plan section 4.6: a dispatch typed in a chamber with no signal is
 * stored on the phone and sent later, in order, exactly once).
 *
 * The rule that makes this safe: an item carries a client-generated uuid that
 * the server treats as the idempotency key (dispatch_submissions.client_uuid is
 * UNIQUE), so a resend after a dropped response returns the first submission
 * instead of posting the movement twice.
 *
 * This file holds the queue logic only, behind a tiny storage interface, so the
 * logic can be tested in Node without a browser (web/src/outbox.test.ts) and the
 * browser gets an IndexedDB adapter underneath.
 */
import { createSharedRun } from './once'

export type OutboxStatus = 'queued' | 'syncing' | 'failed' | 'conflict' | 'done'

export interface OutboxItem {
  /** Client uuid, doubles as the server-side idempotency key. */
  clientUuid: string
  /** The exact JSON body POST /api/v1/submissions expects. */
  payload: Record<string, unknown>
  createdAt: string
  attempts: number
  status: OutboxStatus
  lastError?: string
  /** Set when the server answered 409 with a conflict body. */
  conflictDetail?: Record<string, unknown>
  /** The code the server refused with, so the screen can say why in Arabic. */
  lastCode?: string
}

export interface OutboxStore {
  getAll(): Promise<OutboxItem[]>
  put(item: OutboxItem): Promise<void>
  delete(clientUuid: string): Promise<void>
}

export function newClientUuid(): string {
  // crypto.randomUUID exists in every browser the plan targets (iOS 15.4+,
  // Chrome 92+) and in Node 19+.
  return globalThis.crypto.randomUUID()
}

export function createOutbox(store: OutboxStore, now: () => string = () => new Date().toISOString()) {
  async function enqueue(payload: Record<string, unknown>): Promise<OutboxItem> {
    const clientUuid = String(payload.clientUuid ?? newClientUuid())
    const item: OutboxItem = {
      clientUuid,
      // The body carries the same uuid: the server dedupes on it, so a resend
      // after a dropped answer returns the first permit instead of a second one.
      payload: { ...payload, clientUuid },
      createdAt: now(),
      attempts: 0,
      status: 'queued',
    }
    await store.put(item)
    return item
  }

  async function list(): Promise<OutboxItem[]> {
    const items = await store.getAll()
    // Oldest first: a dispatch recorded first must reach the ledger first,
    // otherwise the second one can fail on a balance the first would have used.
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async function pending(): Promise<OutboxItem[]> {
    return (await list()).filter((item) => item.status !== 'done')
  }

  async function count(): Promise<number> {
    return (await pending()).length
  }

  /**
   * Put a permanently-failed item back into `queued` when the storekeeper
   * explicitly asks to retry it (for example after an admin fixes permissions
   * or activates a chamber).
   */
  async function requeue(clientUuid?: string): Promise<number> {
    const items = await list()
    let moved = 0
    for (const item of items) {
      if (item.status !== 'failed') continue
      if (clientUuid !== undefined && item.clientUuid !== clientUuid) continue
      await store.put({ ...item, status: 'queued' })
      moved += 1
    }
    return moved
  }

  /**
   * One flush at a time, shared by every caller.
   *
   * The shell flushes on open, the outbox screen flushes on its button and the
   * dispatch screen flushes on every send. Two of those at once walked the same
   * queue twice and sent the same dispatch twice; the shared run makes the second
   * caller wait for the first answer instead.
   */
  const flushShared = createSharedRun<{ sent: number; stopped: boolean }>()

  async function flush(
    send: (item: OutboxItem) => Promise<{ status: number; body: Record<string, unknown> }>,
  ): Promise<{ sent: number; stopped: boolean }> {
    return flushShared(() => flushRun(send))
  }

  /**
   * Send everything that is waiting, oldest first.
   *
   * A network failure stops the run: the rest would fail too. A conflict or a
   * permanently failed 4xx item does not: it stays in the outbox until the
   * storekeeper resolves, deletes, or explicitly retries it, without blocking
   * newer queued dispatches or hammering the server on every flush.
   */
  async function flushRun(
    send: (item: OutboxItem) => Promise<{ status: number; body: Record<string, unknown> }>,
  ): Promise<{ sent: number; stopped: boolean }> {
    let sent = 0
    for (const item of await pending()) {
      if (item.status === 'conflict' || item.status === 'failed') continue
      const syncing: OutboxItem = { ...item, status: 'syncing', attempts: item.attempts + 1 }
      await store.put(syncing)
      let response: { status: number; body: Record<string, unknown> }
      try {
        response = await send(syncing)
      } catch (error) {
        // No answer at all: keep the item queued and stop. The next flush retries.
        await store.put({ ...syncing, status: 'queued', lastError: String(error) })
        return { sent, stopped: true }
      }
      if (response.status >= 200 && response.status < 300) {
        await store.delete(item.clientUuid)
        sent += 1
        continue
      }
      if (response.status === 409) {
        // Kept, and the run goes on: one permit number that is already used must
        // not stop the three dispatches behind it.
        await store.put({ ...syncing, status: 'conflict', conflictDetail: response.body })
        continue
      }
      if (response.status === 401) {
        // The session ended underneath him: a password reset revokes every token,
        // and an access token also dies as soon as its epoch is bumped. Nothing is
        // wrong with the submission, so it stays queued and the run stops. After he
        // signs in again the next flush sends it, in order, exactly once, because
        // the client uuid is still the idempotency key.
        await store.put({ ...syncing, status: 'queued', lastError: 'UNAUTHENTICATED' })
        return { sent, stopped: true }
      }
      // A server that answered 5xx (or asked to slow down) did not refuse the
      // request: it failed to handle it. Marking that as a final failure threw
      // away a dispatch the shop had already made, so it stays queued and the run
      // stops, because the next item would meet the same server.
      if (response.status >= 500 || response.status === 408 || response.status === 429) {
        await store.put({ ...syncing, status: 'queued', lastError: JSON.stringify(response.body) })
        return { sent, stopped: true }
      }
      // 4xx other than a conflict: the request itself is wrong, retrying will not
      // help, so mark it failed and let the storekeeper see it. The refusal's own
      // code is kept beside the raw body, so the screen says the reason in Arabic
      // instead of putting the server's JSON in front of him.
      const refusal = response.body.error as { code?: string } | undefined
      await store.put({
        ...syncing,
        status: 'failed',
        lastCode: refusal?.code,
        lastError: JSON.stringify(response.body),
      })
      sent += 0
    }
    return { sent, stopped: false }
  }

  return { enqueue, list, pending, count, requeue, flush, store }
}

/** IndexedDB adapter: one object store keyed by the client uuid. */
export async function openIdbStore(dbName = 'shaheen-outbox'): Promise<OutboxStore> {
  const { openDB } = await import('idb')
  const db = await openDB(dbName, 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('outbox')) {
        database.createObjectStore('outbox', { keyPath: 'clientUuid' })
      }
    },
  })
  return {
    getAll: () => db.getAll('outbox'),
    put: async (item) => {
      await db.put('outbox', item)
    },
    delete: async (clientUuid) => {
      await db.delete('outbox', clientUuid)
    },
  }
}
