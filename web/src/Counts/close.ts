/**
 * Writing the counted numbers, and knowing when they did not land.
 *
 * اغلاق الجرد is the tap that usually comes straight after the last number, and it
 * used to write whatever was still in a box and then open the confirmation
 * whatever happened: a line the server refused was skipped, the count closed with
 * that line still holding the book figure, and the difference the counter had
 * found was lost without a word (owner's bug list, 2026-12-18).
 *
 * The rules here are the ones the screen needs and nothing about drawing:
 *
 *   - a box holding Arabic-Indic digits is a number, not a mistake: ٢٥ is 25;
 *   - a box that cannot be a quantity is named, and the count does not close;
 *   - a save that fails stops the run, because the next one would fail too.
 */

/** What a typed box means: a number, or the reason it is not one. */
export type CountValue =
  | { ok: true; value: number }
  | { ok: false; reason: 'empty' | 'badQty' | 'negative' }

/**
 * The number in a count box.
 *
 * `Number('٢٥')` is NaN, which is why a storekeeper typing on an Arabic keyboard
 * watched his entry disappear: the box kept the digits and the line kept the book
 * figure. The conversion happens here so it happens for every caller.
 */
export function parseCountValue(raw: string, toLatin: (value: string) => string): CountValue {
  const latin = toLatin(raw).replace(/[٬,\s]/g, '').replace('٫', '.')
  if (latin.trim() === '') return { ok: false, reason: 'empty' }
  if (!/^-?\d*(\.\d*)?$/.test(latin)) return { ok: false, reason: 'badQty' }
  const value = Number(latin)
  if (!Number.isFinite(value)) return { ok: false, reason: 'badQty' }
  if (value < 0) return { ok: false, reason: 'negative' }
  return { ok: true, value }
}

export interface DraftFailure {
  batchId: string
  /** The line's item, so the message names what he typed it against. */
  label: string
  reason: 'badQty' | 'notSaved'
}

export interface DraftResult {
  saved: number
  failed: DraftFailure[]
}

/**
 * Write every box that still holds a number.
 *
 * A box that is not a quantity is recorded and the walk carries on, so every bad
 * line is named at once. A save that fails ends the walk: the count must not close
 * on a line the ledger never took, and the next save would fail for the same
 * reason.
 */
export async function saveCountDrafts(
  drafts: Record<string, string>,
  labelOf: (batchId: string) => string,
  save: (batchId: string, value: number) => Promise<void>,
  toLatin: (value: string) => string,
): Promise<DraftResult> {
  const failed: DraftFailure[] = []
  let saved = 0
  for (const [batchId, raw] of Object.entries(drafts)) {
    const parsed = parseCountValue(raw, toLatin)
    if (!parsed.ok) {
      if (parsed.reason === 'empty') continue
      failed.push({ batchId, label: labelOf(batchId), reason: 'badQty' })
      continue
    }
    try {
      await save(batchId, parsed.value)
      saved += 1
    } catch {
      failed.push({ batchId, label: labelOf(batchId), reason: 'notSaved' })
      break
    }
  }
  return { saved, failed }
}
