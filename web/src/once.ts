/**
 * Two guards for the two ways a second press can hurt.
 *
 * Both are here rather than inline because both are the kind of thing that is
 * easy to write twice and get wrong once: a double tap on a phone is normal
 * behaviour, not an accident, and the ledger is append-only.
 */

/**
 * Run at most one task at a time; a press that arrives during a run is dropped.
 *
 * This is what a submit button needs: the second press must not start a second
 * dispatch, and it must not queue behind the first either, because the person
 * pressing it wants to know what the first press did.
 */
export function createBusyGuard() {
  let busy = false
  return {
    get busy(): boolean {
      return busy
    },
    /** False when the task did not run because one was already running. */
    async run(task: () => Promise<void>): Promise<boolean> {
      if (busy) return false
      busy = true
      try {
        await task()
        return true
      } finally {
        busy = false
      }
    },
  }
}

/**
 * One run, shared: callers that arrive during it wait for the same answer.
 *
 * This is what a refresh and a queue flush need. The refresh token is rotated by
 * the server and a family is revoked when it is presented twice, so two refreshes
 * in flight log the person out; and two flushes of the same queue would send the
 * same dispatch twice.
 */
export function createSharedRun<T>(): (task: () => Promise<T>) => Promise<T> {
  let running: Promise<T> | null = null
  return (task: () => Promise<T>): Promise<T> => {
    if (running !== null) return running
    const started = task().finally(() => {
      if (running === started) running = null
    })
    running = started
    return started
  }
}
