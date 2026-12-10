/**
 * The permission matrix, as code (plan section 6.1, table 31).
 *
 * There are three roles and no per-user permissions. Each route declares the
 * capability it needs; the RBAC plugin looks the capability up here and rejects
 * a role that does not hold it with 403 FORBIDDEN naming the capability.
 *
 * Adding a capability is a spec change that goes through the owner (section
 * 6.2). There is no per-user exception path, so this table is the whole story.
 */

export const ROLES = ['admin', 'storekeeper', 'viewer'] as const
export type Role = (typeof ROLES)[number]

export type Capability =
  // Phase 1
  | 'auth.self'
  | 'masterdata.read'
  | 'masterdata.manage'
  // Receiving goods: opening a batch in a chamber with the cartons that arrived.
  | 'batch.create'
  | 'users.read'
  | 'users.manage'
  | 'users.deactivate'
  | 'settings.read'
  | 'settings.manage'
  | 'settings.reset'
  | 'audit.read'
  | 'health.read'
  // Phase 2 and later. The names are here because table 31 defines them; the
  // routes that use them arrive with the ledger (Phase 2) and the phone
  // dispatch flow (Phase 3).
  | 'movement.create'
  | 'submission.create'
  | 'approval.decide'
  | 'adjustment.post'
  | 'movement.reverse'
  | 'override.post'
  | 'count.post'
  | 'destination.manage'
  | 'export.all'
  | 'export.own'
  | 'import.run'
  | 'backup.read'

const ALL: readonly Role[] = ROLES
const ADMIN: readonly Role[] = ['admin']
const ADMIN_AND_STOREKEEPER: readonly Role[] = ['admin', 'storekeeper']

export const CAPABILITIES: Record<Capability, readonly Role[]> = {
  'auth.self': ALL,

  // View dashboards, stock, expiry, movements, reports. A storekeeper sees only
  // their own chambers; that narrowing is applied by the query, not here.
  'masterdata.read': ALL,
  'masterdata.manage': ADMIN,

  // The owner's decision: goods arriving is the storekeeper's own job, and
  // making him wait for the admin was the thing that left deliveries standing.
  // He opens a batch only in a chamber assigned to him; the service narrows it
  // with the same chamber rule the dispatch screen uses, so this opens no other
  // chamber. Every receipt is one inflow movement plus a batch.created audit
  // row, both carrying the storekeeper's own user id, so the ledger still says
  // who took the goods in.
  'batch.create': ADMIN_AND_STOREKEEPER,

  'users.read': ADMIN,
  'users.manage': ADMIN,
  'users.deactivate': ADMIN,

  'settings.read': ADMIN,
  'settings.manage': ADMIN,
  // The reset wipes the warehouse. It is the one button that can lose a day's
  // work, so it is the admin's alone and the server checks it, not the screen.
  'settings.reset': ADMIN,
  'audit.read': ADMIN,
  'health.read': ALL,

  'movement.create': ADMIN,
  'submission.create': ADMIN_AND_STOREKEEPER,
  'approval.decide': ADMIN,
  'adjustment.post': ADMIN,
  'movement.reverse': ADMIN,
  'override.post': ADMIN,
  // The keeper counts his own chambers; the routes and the service narrow every
  // by-id call to them, so this capability alone opens no other chamber.
  'count.post': ADMIN_AND_STOREKEEPER,
  'destination.manage': ADMIN,
  'export.all': ['admin', 'viewer'],
  'export.own': ADMIN_AND_STOREKEEPER,
  'import.run': ADMIN,
  'backup.read': ADMIN,
}

export function can(role: Role, capability: Capability): boolean {
  return CAPABILITIES[capability].includes(role)
}

/** Used by GET /auth/me so the client knows what to show. */
export function capabilitiesFor(role: Role): Capability[] {
  return (Object.keys(CAPABILITIES) as Capability[]).filter((capability) =>
    CAPABILITIES[capability].includes(role),
  )
}

/**
 * The message that goes with a 403. Plan section 6.2 shows "admin role required"
 * for an admin-only capability, so the wording follows from the roles allowed.
 */
export function requiredRoleMessage(capability: Capability): string {
  const roles = CAPABILITIES[capability]
  if (roles.length === 1) return `${roles[0]} role required`
  return `${roles.slice(0, -1).join(', ')} or ${roles[roles.length - 1]} role required`
}
