/**
 * The offline queue, as the shell needs it: the items, the four moves, and when
 * the queue last emptied into the server.
 *
 * `web/src/outbox.ts` is the queue logic and is not touched here; this is the
 * React wrapper that gives it an IndexedDB store, keeps a copy of the items for
 * the screens, and records the last successful sync so the offline banner can say
 * how old it is. An item that failed is still in the queue, so "empty" after a
 * live flush is the only honest signal that the server has everything.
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

  const markSynced = useCallback(() => {
    const now = new Date().toISOString()
    setLastSync(now)
    try {
      window.localStorage.setItem(LAST_SYNC_KEY, now)
    } catch {
      // No storage: the banner says it does not know, which is the truth.
    }
  }, [])

  const refresh = useCallback(async (syncedOnline = false) => {
    if (!outboxRef.current) return
    const list = await outboxRef.current.list()
    setItems(list)
    // Only record lastSync when an online flush actually completed with an empty
    // queue — never when deleting an item or opening the app while offline.
    if (syncedOnline && navigator.onLine && list.length === 0) {
      markSynced()
    }
  }, [markSynced])

  const enqueue = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!outboxRef.current) return null
      const item = await outboxRef.current.enqueue(payload)
      await refresh(false)
      return item
    },
    [refresh],
  )

  const flush = useCallback(async () => {
    if (!outboxRef.current) return
    const result = await outboxRef.current.flush(sendSubmission)
    await refresh(!result.stopped)
  }, [refresh])

  /** Explicitly requeue one failed item (or all failed items) and flush now. */
  const retryFailed = useCallback(
    async (clientUuid?: string) => {
      if (!outboxRef.current) return
      await outboxRef.current.requeue(clientUuid)
      const result = await outboxRef.current.flush(sendSubmission)
      await refresh(!result.stopped)
    },
    [refresh],
  )

  const drop = useCallback(
    async (clientUuid: string) => {
      if (!outboxRef.current) return
      await outboxRef.current.store.delete(clientUuid)
      await refresh(false)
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
    async (
      payload: Record<string, unknown>,
    ): Promise<{ status: OutboxOutcome; item: OutboxItem | null; permitId?: string | null }> => {
      if (!outboxRef.current) return { status: 'queued', item: null }
      const item = await outboxRef.current.enqueue(payload)
      if (!navigator.onLine) {
        await refresh(false)
        return { status: 'queued', item }
      }
      let capturedPermitId: string | null = null
      const result = await outboxRef.current.flush(async (candidate) => {
        const res = await sendSubmission(candidate)
        if (candidate.clientUuid === item.clientUuid && res.status >= 200 && res.status < 300) {
          const permitObj = res.body.permit as { id?: unknown } | undefined
          const rawId = permitObj?.id ?? res.body.permitId ?? res.body.id
          if (typeof rawId === 'string' && rawId.length > 0) capturedPermitId = rawId
        }
        return res
      })
      const after = (await outboxRef.current.list()).find((candidate) => candidate.clientUuid === item.clientUuid)
      await refresh(!result.stopped)
      if (after === undefined) return { status: 'sent', item, permitId: capturedPermitId }
      if (after.status === 'conflict') return { status: 'conflict', item: after }
      if (after.status === 'failed') return { status: 'failed', item: after }
      return { status: 'queued', item: after }
    },
    [refresh],
  )

  return { items, ready, enqueue, flush, retryFailed, drop, refresh, submit, lastSync }
}
