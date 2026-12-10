/**
 * The search box: one query, three groups.
 *
 * What he types is normalised before it reaches the database, because the same
 * number is typed four ways on a phone: Arabic-Indic digits (٤٥٦), Persian
 * digits, Western digits, and sometimes with the tatweel or a vowel mark left in
 * a name. The database folds the letter variants; the digits are folded here,
 * since a digit has one meaning and no accent.
 */
import type { AuthContext } from '../../types/fastify.js'
import { chamberScope } from '../../lib/scope.js'
import * as repo from './repository.js'

export type SearchResult = {
  query: string
  permits: repo.PermitHit[]
  items: repo.ItemHit[]
  batches: repo.BatchHit[]
}

/** ٠١٢٣٤٥٦٧٨٩ and ۰۱۲۳۴۵۶۷۸۹ are the same numbers as 0123456789. */
const DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g
/** Tatweel and the vowel marks that a phone keyboard adds and a search must ignore. */
const NOISE = /[\u0640\u064B-\u0652\u0670]/g
/**
 * The letter variants folded on both sides of the match: the query is folded here
 * and the column is folded by the same translate() in the query, so a name stored
 * with أ is found by someone typing ا and the other way round.
 */
const FOLD: Record<string, string> = { أ: 'ا', إ: 'ا', آ: 'ا', ى: 'ي', ة: 'ه' }

export function normalize(input: string): string {
  return input
    .normalize('NFC')
    .replace(NOISE, '')
    .replace(DIGITS, (digit) => String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))
    .replace(/[أإآىة]/g, (letter) => FOLD[letter] ?? letter)
    .trim()
    .toLowerCase()
}

export async function search(
  actor: AuthContext,
  params: { q: string; limit: number },
): Promise<SearchResult> {
  const needle = normalize(params.q)
  // A query of only noise (a lone tatweel, say) is no query at all.
  if (needle === '') return { query: '', permits: [], items: [], batches: [] }

  const scope = chamberScope(actor)
  // A date typed into the box is a batch search by production date; anything
  // else is a batch search through the item. The two are separate reads because
  // one condition spanning both tables costs a scan of every batch.
  const asDate = /^\d{4}-\d{2}-\d{2}$/.test(needle) ? needle : null
  const [permits, items, byItem, byDate] = await Promise.all([
    repo.permits(needle, params.limit, scope),
    repo.items(needle, params.limit),
    repo.batchesByItems(needle, params.limit, scope),
    asDate === null ? Promise.resolve([]) : repo.batchesByDate(asDate, params.limit, scope),
  ])
  const seen = new Set<string>()
  const batches = [...byItem, ...byDate]
    .filter((batch) => (seen.has(batch.id) ? false : seen.add(batch.id)))
    .sort((a, b) => (a.expiryDate < b.expiryDate ? -1 : a.expiryDate > b.expiryDate ? 1 : 0))
    .slice(0, params.limit)
  return { query: needle, permits, items, batches }
}
