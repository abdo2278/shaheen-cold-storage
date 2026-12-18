/**
 * The offline queue, as the shell needs it: the items, the four moves, and when
 * the queue last emptied into the server.
 *
 * `web/src/outbox.ts` is the queue logic and is not touched here; this is the
 * React wrapper that gives it an IndexedDB store, keeps a copy of the items for
 * the screens, and records the last successful sync so the offline banner can say
 * how old it is. An item that failed is still in the queue, so "empty" is the only
 * honest signal that the server has everything.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { openIdbStore, createOutbox, type OutboxItem } from '../outbox'
import { sendSubmission } from '../api'

export type OutboxOutcome = 'sent' | 'queued' | 'failed' | 'conflict'

/** Where the last time the queue reached the server is kept, across reloads. */
const LAST_SYNC_KEY = 'shaheen.outbox.lastSync'

function readLastSync(): string | null {
  try {
    return window.localStorage.getItem(LAST_SYNC_KEY)
  } catch {
    return null
  }
}

export function useOutbox() {
  const outboxRef = useRef<ReturnType<typeof createOutbox> | null>(null)
  const [items, setItems] = useState<OutboxItem[]>([])
  const [ready, setReady] = useState(false)
  /** When the queue last emptied into the server, so the banner can say how old it is. */
  const [lastSync, setLastSync] = useState<string | null>(readLastSync)

  useEffect(() => {
    let cancelled = false
    void openIdbStore().then((store) => {
      if (cancelled) return
      outboxRef.current = createOutbox(store)
      setReady(true)
      void outboxRef.current.list().then(setItems)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!outboxRef.current) return
    const list = await outboxRef.current.list()
    setItems(list)
    // The queue emptying is the only honest signal that the server has everything:
    // an item that failed is still in it.
    if (list.length === 0) {
      const now = new Date().toISOString()
      setLastSync(now)
      try {
        window.localStorage.setItem(LAST_SYNC_KEY, now)
      } catch {
        // No storage: the banner says it does not know, which is the truth.
      }
    }
  }, [])

  const enqueue = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!outboxRef.current) return null
      const item = await outboxRef.current.enqueue(payload)
      await refresh()
      return item
    },
    [refresh],
  )

  const flush = useCallback(async () => {
    if (!outboxRef.current) return
    await outboxRef.current.flush(sendSubmission)
    await refresh()
  }, [refresh])

  const drop = useCallback(
    async (clientUuid: string) => {
      if (!outboxRef.current) return
      await outboxRef.current.store.delete(clientUuid)
      await refresh()
    },
    [refresh],
  )

  /**
   * Record one dispatch and, when there is a network, send it before answering.
   *
   * The answer is what the queue holds afterwards, not what was hoped for: the
   * screen is allowed to say "تم التسجيل" only when the item is gone because the
   * server took it. Without this, a refused dispatch cleared the form and showed
   * a tick while nothing had reached the ledger (2026-12-10).
   */
  const submit = useCallback(
    async (payload: Record<string, unknown>): Promise<{ status: OutboxOutcome; item: OutboxItem | null }> => {
      if (!outboxRef.current) return { status: 'queued', item: null }
      const item = await outboxRef.current.enqueue(payload)
      if (!navigator.onLine) {
        await refresh()
        return { status: 'queued', item }
      }
      await outboxRef.current.flush(sendSubmission)
      const after = (await outboxRef.current.list()).find((candidate) => candidate.clientUuid === item.clientUuid)
      await refresh()
      if (after === undefined) return { status: 'sent', item }
      if (after.status === 'conflict') return { status: 'conflict', item: after }
      if (after.status === 'failed') return { status: 'failed', item: after }
      return { status: 'queued', item: after }
    },
    [refresh],
  )

  return { items, ready, enqueue, flush, drop, refresh, submit, lastSync }
}
