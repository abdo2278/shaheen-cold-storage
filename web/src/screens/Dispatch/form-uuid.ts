/**
 * The client uuid one form sends.
 *
 * The server treats the uuid as the idempotency key: the same uuid twice returns
 * the permit it already recorded, a new uuid records a second one. So the uuid
 * belongs to the form, not to the press: a double tap on a slow connection used
 * to build a second uuid and write the dispatch twice (owner's bug list,
 * 2026-12-18). A form that has landed is empty, and the next dispatch is a new
 * document, which is what `reset` is for.
 */
export function createFormUuid(make: () => string) {
  let current: string | null = null
  return {
    /** The uuid for this form, made once and kept until `reset`. */
    get(): string {
      if (current === null) current = make()
      return current
    },
    reset(): void {
      current = null
    },
  }
}
