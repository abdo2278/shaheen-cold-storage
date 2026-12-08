/**
 * Deterministic JSON, used by the audit hash chain.
 *
 * Why this file exists: jsonb does not keep the key order of the object you
 * wrote into it. Postgres stores jsonb in its own order and hands it back that
 * way, so hashing JSON.stringify(row.before_json) would produce a different
 * hash when the row is read back than when it was written, and every audit row
 * would look tampered with.
 *
 * canonicalJson sorts object keys at every level and leaves array order alone
 * (array order is meaningful). The result is stable across a round trip through
 * jsonb, which is exactly what the chain needs.
 */

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value))
}

function sortValue(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null

  if (Array.isArray(value)) {
    return value.map(sortValue)
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (typeof value === 'object') {
    const source = value as Record<string, unknown>
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(source).sort()) {
      sorted[key] = sortValue(source[key])
    }
    return sorted
  }

  return value
}
