/**
 * The one place the shell and the screens share the tab names. It exists so a
 * screen (Home) can ask the shell to open another screen without importing the
 * shell itself.
 */
export type Tab =
  | 'home'
  | 'dispatch'
  | 'outbox'
  | 'approvals'
  | 'overview'
  | 'queue'
  | 'reports'
  | 'audit'
  | 'viewer'
  | 'chambers'
  | 'items'
  | 'item'
  | 'permits'
  | 'batches'
  | 'import'
  | 'movements'
  | 'users'
  | 'counts'
  | 'backups'
  | 'settings'
  | 'destinations'
  | 'account'
