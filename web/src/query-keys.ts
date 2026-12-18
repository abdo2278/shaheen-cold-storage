/**
 * The names of the answers, and what a write makes stale.
 *
 * One place for both, because they are one decision: a key nobody invalidates is
 * a screen showing yesterday's number, and an invalidation that names a key that
 * does not exist is a refresh that never happens. The test beside this file walks
 * every mutation below and fails on a key that no screen uses and on a mutation
 * with nothing to invalidate.
 *
 * A key is a colon-separated name; `invalidate('permits')` reaches `permits:list`
 * and `permits:page:2`, and reaches nothing else.
 */

/** The lookups several screens read: small lists that a write changes. */
export const LOOKUP = {
  items: 'lookup:items',
  chambers: 'lookup:chambers',
  destinations: 'lookup:destinations',
  categories: 'lookup:categories',
  batches: 'lookup:batches',
  me: 'lookup:me',
} as const

/** The lists and details each screen reads. */
export const KEYS = {
  notifications: 'notifications',
  approvals: 'approvals',
  permits: 'permits',
  permit: (id: string) => `permit:${id}`,
  items: 'items',
  item: (id: string) => `item:${id}`,
  movements: 'movements',
  chambers: 'chambers',
  chamber: (id: string) => `chamber:${id}`,
  users: 'users',
  counts: 'counts',
  count: (id: string) => `count:${id}`,
  batches: 'batches',
  batch: (id: string) => `batch:${id}`,
  destinations: 'destinations',
  backups: 'backups',
  backupStatus: 'backups:status',
  importRuns: 'import:runs',
  settings: 'settings',
  overview: 'overview',
  stock: 'stock',
  audit: 'audit',
} as const

/** Every prefix a key may start with: what a test checks an invalidation against. */
export const KNOWN_PREFIXES = [
  'notifications',
  'approvals',
  'permits',
  'permit',
  'items',
  'item',
  'movements',
  'chambers',
  'chamber',
  'users',
  'counts',
  'count',
  'batches',
  'batch',
  'destinations',
  'backups',
  'import',
  'settings',
  'overview',
  'stock',
  'audit',
  'lookup',
] as const

/** What each write makes stale. A name is the write, the list is what it touches. */
export const INVALIDATION: Record<string, string[]> = {
  // Permits: creating, editing the header, adding or removing a line, sending,
  // approving, rejecting, reversing. Each moves the register, the queue, the
  // stock numbers and often the bell.
  'permit.create': ['permits', 'approvals', 'notifications', 'overview', 'stock', 'movements'],
  'permit.updateHeader': ['permits', 'permit'],
  'permit.addLine': ['permits', 'permit', 'approvals'],
  'permit.removeLine': ['permits', 'permit', 'approvals'],
  'permit.submit': ['permits', 'permit', 'approvals', 'notifications'],
  'permit.approve': ['permits', 'permit', 'approvals', 'notifications', 'overview', 'stock', 'movements'],
  'permit.reject': ['permits', 'permit', 'approvals', 'notifications'],
  'permit.reverse': ['permits', 'permit', 'approvals', 'overview', 'stock', 'movements', 'notifications'],
  'permit.note': ['permit'],
  'permit.remove': ['permits', 'approvals'],
  // The ledger and the manual actions.
  'movement.opening': ['movements', 'stock', 'overview', 'batches', 'lookup:batches', 'chambers', 'items', 'notifications'],
  'movement.return': ['movements', 'stock', 'overview', 'batches', 'lookup:batches', 'chambers', 'notifications'],
  'movement.adjust': ['movements', 'stock', 'overview', 'batches', 'lookup:batches', 'chambers', 'items', 'notifications'],
  'movement.reverse': ['movements', 'stock', 'overview', 'batches', 'lookup:batches', 'chambers', 'notifications'],
  // Master data.
  'item.create': ['items', 'lookup:items', 'overview'],
  'item.update': ['items', 'item', 'lookup:items'],
  'item.stop': ['items', 'item', 'lookup:items', 'stock'],
  'item.restore': ['items', 'item', 'lookup:items', 'stock'],
  'chamber.create': ['chambers', 'lookup:chambers'],
  'chamber.rename': ['chambers', 'chamber', 'lookup:chambers'],
  'chamber.toggle': ['chambers', 'chamber', 'lookup:chambers', 'stock'],
  'destination.create': ['destinations', 'lookup:destinations'],
  'destination.update': ['destinations', 'lookup:destinations'],
  'batch.correct': ['batches', 'batch', 'items', 'item', 'stock', 'overview', 'movements'],
  'batch.create': ['batches', 'lookup:batches', 'items', 'item', 'stock', 'chambers'],
  // Counts.
  'count.open': ['counts', 'notifications'],
  'count.save': ['counts', 'count'],
  'count.close': ['counts', 'count', 'stock', 'overview', 'notifications', 'movements'],
  'count.cancel': ['counts', 'count'],
  // Users, settings, backups, import.
  'user.create': ['users'],
  'user.update': ['users'],
  'user.deactivate': ['users'],
  'user.reactivate': ['users'],
  'user.resetPassword': ['users'],
  'settings.save': ['settings', 'overview'],
  'backup.run': ['backups', 'backups:status'],
  'backup.drill': ['backups'],
  'import.preview': ['import:runs'],
  'import.commit': ['import:runs', 'items', 'lookup:items', 'chambers', 'lookup:chambers', 'stock', 'overview', 'movements', 'notifications', 'batches'],
  'import.undo': ['import:runs', 'items', 'lookup:items', 'stock', 'overview', 'movements', 'notifications', 'batches'],
  'import.discard': ['import:runs'],
  // Decisions from the queue: the two names the approvals screen uses.
  'approval.approve': ['approvals', 'permits', 'notifications', 'overview', 'stock', 'movements'],
  'approval.reject': ['approvals', 'permits', 'notifications'],
  'notification.dismiss': ['notifications'],
}

/** The prefixes a write makes stale, or an empty list for a name nobody wrote down. */
export function keysFor(mutation: string): string[] {
  return INVALIDATION[mutation] ?? []
}
