/**
 * The idle lock's rules, kept apart from the screen so they can be tested.
 *
 * "Idle" means nobody touched the screen: no pointer, key, wheel or scroll. It
 * does not mean "no server calls". A clerk filling a long permit by hand makes
 * no server calls for minutes and is plainly not idle, and one who has stepped
 * away from a half-written permit must not come back to a lost form. So:
 *   - the clock is reset by touches, never by network traffic;
 *   - a screen that holds unsaved permit work says so (markWork), and the lock
 *     then waits BUSY_FACTOR times as long;
 *   - when the lock does fire it only COVERS the screen. Nothing is unmounted and
 *     nothing is signed out, so the form is exactly as it was behind the cover.
 */
export const BUSY_FACTOR = 4

/** The moment the screen should lock, or null when the lock is off. */
export function lockDueAt(input: { lastActivity: number; periodMinutes: number; busy: boolean }): number | null {
  if (!Number.isFinite(input.periodMinutes) || input.periodMinutes <= 0) return null
  const minutes = input.busy ? input.periodMinutes * BUSY_FACTOR : input.periodMinutes
  return input.lastActivity + minutes * 60_000
}

export function shouldLock(input: {
  now: number
  lastActivity: number
  periodMinutes: number
  busy: boolean
}): boolean {
  const due = lockDueAt(input)
  return due !== null && input.now >= due
}

const work = new Set<string>()

/** A screen with unsaved permit work calls this with true, and false when it is saved or gone. */
export function markWork(key: string, active: boolean): void {
  if (active) work.add(key)
  else work.delete(key)
}

export function hasWork(): boolean {
  return work.size > 0
}

/** The lock survives a page reload: a reload must not be a way past it. */
export const LOCK_FLAG = 'shaheen.locked'
