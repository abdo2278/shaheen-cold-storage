/**
 * Which columns a desk table is showing, remembered per screen.
 *
 * A storekeeper reads the ledger for its quantity and its date; the office reads
 * the same table for its permit number and its storekeeper. Neither should have
 * to scroll past the other's columns every morning, so each table can drop the
 * ones it does not need, and the choice is remembered for that screen.
 *
 * Only the hidden keys are stored, so a column added to a table later appears by
 * default rather than staying invisible because somebody hid its neighbour.
 */

const PREFIX = 'shaheen.columns.'

type Memory = Pick<Storage, 'getItem' | 'setItem'>

function storage(): Memory | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** The column keys this screen is hiding. */
export function readHiddenColumns(screen: string, known: readonly string[], memory: Memory | null = storage()): string[] {
  if (memory === null) return []
  let raw: string | null = null
  try {
    raw = memory.getItem(`${PREFIX}${screen}`)
  } catch {
    return []
  }
  if (raw === null || raw === '') return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((key): key is string => typeof key === 'string' && known.includes(key))
  } catch {
    return []
  }
}

export function writeHiddenColumns(screen: string, hidden: readonly string[], memory: Memory | null = storage()): void {
  if (memory === null) return
  try {
    memory.setItem(`${PREFIX}${screen}`, JSON.stringify([...hidden]))
  } catch {
    // Out of quota, or storage turned off: the table is still usable.
  }
}

/**
 * The columns to draw: everything but the hidden ones, and never nothing.
 *
 * A table with every column hidden is a table with no answer in it, so the last
 * visible column cannot be turned off.
 */
export function visibleColumns<T>(columns: readonly T[], hidden: readonly string[], keyOf: (column: T) => string): T[] {
  const shown = columns.filter((column) => !hidden.includes(keyOf(column)))
  return shown.length === 0 ? [...columns] : shown
}
