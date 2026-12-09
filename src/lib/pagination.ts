/**
 * Cursor pagination (plan section 7.1).
 *
 * Lists are paged by cursor, not by offset: ?limit=50&cursor=<opaque>. The
 * cursor is the last row's sort value plus its id, base64url-encoded. That
 * keeps the query an index scan and, unlike OFFSET, does not skip or repeat
 * rows when someone inserts while the admin is paging.
 *
 * Lists the office reads with page numbers use offset paging with a count
 * instead: the owner asked for "خليها اول 30 و اعرف اتنقل بين الصفحات", and a
 * page number needs a total, which a cursor cannot give. That is the audit log,
 * the permits list, the movements ledger, the batches list, the items list and
 * the lists that follow them; each answers ?page= and returns the count.
 */
import { errors } from './errors.js'

export const DEFAULT_LIMIT = 50
export const MAX_LIMIT = 200

export type Cursor = {
  /** The sort column value of the last row on the previous page. */
  value: string | number | null
  /** The row id, which breaks ties on the sort column. */
  id: string
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify({ v: cursor.value, i: cursor.id }), 'utf8').toString('base64url')
}

export function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch {
    throw errors.validationFailed([{ path: 'cursor', message: 'cursor is not valid' }])
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as { i?: unknown }).i !== 'string'
  ) {
    throw errors.validationFailed([{ path: 'cursor', message: 'cursor is not valid' }])
  }

  const { v, i } = parsed as { v?: unknown; i: string }
  if (v !== null && typeof v !== 'string' && typeof v !== 'number') {
    throw errors.validationFailed([{ path: 'cursor', message: 'cursor is not valid' }])
  }

  return { value: (v ?? null) as string | number | null, id: i }
}

/**
 * The page envelope every list endpoint returns:
 *   { data: [...], page: { nextCursor, hasMore } }
 * We ask the database for limit + 1 rows: if the extra row exists there is
 * another page, and we drop it before answering.
 */
export function buildPage<T>(rows: T[], limit: number, toCursor: (row: T) => Cursor) {
  const hasMore = rows.length > limit
  const data = hasMore ? rows.slice(0, limit) : rows
  const last = data[data.length - 1]
  return {
    data,
    page: {
      nextCursor: hasMore && last ? encodeCursor(toCursor(last)) : null,
      hasMore,
    },
  }
}

/** Reads ?limit= and clamps it, so a typo cannot ask for the whole table. */
export function readLimit(raw: string | undefined, fallback = DEFAULT_LIMIT): number {
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw errors.validationFailed([{ path: 'limit', message: 'limit must be a positive whole number' }])
  }
  return Math.min(value, MAX_LIMIT)
}
