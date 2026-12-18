/**
 * Every code the API can answer with, as the screens know it.
 */

/**
 * What a screen says when the server refuses, in the reader's language.
 *
 * The server writes its messages in English because they also go to the log and
 * to whoever runs the database. A storekeeper reads Arabic, so the code is what
 * the screen speaks from, never the sentence that arrived: `describeError` turns
 * any failure into one short sentence and one suggested next step, and an
 * unknown code becomes a generic sentence with the request id underneath, which
 * is the one thing that lets the office find the entry in the log.
 *
 * This file owns the error vocabulary. `i18n.ts` spreads both objects into its
 * `errors` namespace, so `t('errors.PERMIT_DUPLICATE')` and `describeError` say
 * the same thing, and there is one place to add a code.
 */

/** Every code the API can answer with, as the screens know it. */
export const ERROR_CODES = [
  'NETWORK_FAILED',
  'PG_DUMP_VERSION',
  'failureUnrecorded',
  'DB_PERMISSION_DENIED',
  'DB_SCHEMA_OUT_OF_DATE',
  'RESTORE_CHECK_FAILED',
  'RESTORE_COPY_INCOMPLETE',
  'DISK_LOW',
  'RESTORE_NO_CREATEDB',
  'CONFLICT',
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'FORBIDDEN',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'REFRESH_EXPIRED',
  'TOKEN_REUSE',
  'ACCOUNT_LOCKED',
  'WEAK_PASSWORD',
  'PASSWORD_CHANGE_REQUIRED',
  'USERNAME_TAKEN',
  'LAST_ADMIN',
  'WAREHOUSE_NOT_ASSIGNED',
  'WAREHOUSE_CODE_TAKEN',
  'WAREHOUSE_UNKNOWN',
  'ITEM_CODE_TAKEN',
  'ITEM_HAS_STOCK',
  'ITEM_UNKNOWN',
  'ALREADY_DECIDED',
  'ALREADY_REVERSED',
  'PERMIT_MISSING',
  'PERMIT_DUPLICATE',
  'PERMIT_AMBIGUOUS',
  'PERMIT_NOT_APPROVED',
  'PERMIT_NOT_DRAFT',
  'PERMIT_NOT_OPEN',
  'PERMIT_NEEDS_DIRECTION',
  'QTY_MISSING',
  'QTY_ZERO',
  'QTY_NEGATIVE',
  'QTY_FRACTIONAL',
  'BATCH_MISSING',
  'BATCH_EXISTS',
  'BATCH_EXPIRED',
  'BATCH_CHANGED',
  'BACKUP_RUNNING',
  'BACKUP_NOT_READY',
  'NO_BACKUP',
  'TOOL_MISSING',
  'PDF_NO_BROWSER',
  'PDF_RENDER_FAILED',
  'DB_UNAVAILABLE',
  'RETRY_LATER',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'INTERNAL',
  'BAD_REQUEST',
  'IMPORT_ALREADY_COMMITTED',
  'IMPORT_ALREADY_UNDONE',
  'IMPORT_NOT_COMMITTED',
  'IMPORT_NOT_LATEST',
  'IMPORT_HAS_DATA',
  'IMPORT_ROWS_REJECTED',
  'IMPORT_TOKEN_EXPIRED',
  'SHEET_NOT_RECOGNISED',
  'DATE_INVALID',
  'DATE_MISSING',
  'DATE_AMBIGUOUS',
  'EXPIRY_MISMATCH',
  'SHELF_LIFE_MISSING',
  'SHELF_LIFE_OVERLAP',
  'COUNT_ALREADY_OPEN',
  'COUNT_CLOSED',
  'COUNT_STALE',
  'STOREKEEPER_UNKNOWN',
  'STOREKEEPER_UNMAPPED',
  'LINE_ALREADY_MOVED',
  'LINE_DIRECTION_MISMATCH',
  'PRODUCTION_AFTER_MOVEMENT',
  'PRODUCTION_DATE_MISSING',
  'DUPLICATE_MOVEMENT_ROW',
  'IMPORT_ITEM_MISSING',
  'IMPORT_CHAMBER_UNKNOWN',
  'RATE_LIMITED',
]
