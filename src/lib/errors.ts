/**
 * The one error type the application throws, and the factories that build it.
 *
 * Plan section 7.2 lists every error code the client understands. Nothing in
 * the codebase throws a bare Error for a business failure: it throws an
 * AppError, and the error mapper in src/plugins/error-mapper.ts turns it into
 * the single response envelope from section 7.1:
 *
 *   { "error": { "code", "message", "details", "requestId" } }
 *
 * Keeping the code list in one place is what makes that envelope predictable.
 */

export class AppError extends Error {
  readonly code: string
  readonly statusCode: number
  readonly details?: Record<string, unknown>

  constructor(code: string, statusCode: number, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }
}

/**
 * The database conditions that are not a bug in the request but a machine that
 * has to be prepared, named so they are never anonymous.
 *
 * A missing grant or a table the build expects but the database does not have
 * used to reach the client as "Something went wrong on the server": the operator
 * saw a dead end and the log held the only sentence that said what to run. The
 * mapper and the restore drill both ask this, so a permission problem reads the
 * same wherever it happens (owner, 2026-12-14).
 *
 * 42703 belongs here for the same reason, and it is the one that bit him on
 * 2026-12-26: migration 104 added `permits.origin`, the build started writing it,
 * and a database that had not run the migration refused every write with
 * "column origin does not exist" - a code nothing mapped, so adding a batch and
 * the Excel import both answered «حصل خطأ في السيرفر» and the reason stayed in a
 * log he does not read. A column, a table or a function the database is missing
 * is the same message to him: run npm run migrate.
 */
export type PgFailureInfo = {
  table?: string | undefined
  column?: string | undefined
  routine?: string | undefined
}

/** "permits.origin", "permits", "some_function()" - whatever the error named. */
function missingObject(info: PgFailureInfo | undefined): string | null {
  if (info === undefined) return null
  if (info.column !== undefined && info.table !== undefined) return `${info.table}.${info.column}`
  if (info.column !== undefined) return info.column
  if (info.table !== undefined) return info.table
  if (info.routine !== undefined) return `${info.routine}()`
  return null
}

export function errorForPgCode(code: string | undefined, info?: PgFailureInfo): AppError | null {
  if (code === '42501') {
    const where = missingObject(info)
    return new AppError(
      'DB_PERMISSION_DENIED',
      500,
      `The role the server connects as may not do this${where === null ? ' on that table' : ` on ${where}`}; run npm run db:grants`,
      { pgCode: code, ...(where === null ? {} : { object: where }) },
    )
  }

  // 42P01 is a missing table, 42703 a missing column, 42883 a missing function.
  // All three mean the database has not had the migrations this build ships.
  if (code === '42P01' || code === '42703' || code === '42883') {
    const where = missingObject(info)
    const what = code === '42P01' ? 'a table' : code === '42703' ? 'a column' : 'a function'
    return new AppError(
      'DB_SCHEMA_OUT_OF_DATE',
      500,
      `The database is missing ${what} this build uses${where === null ? '' : ` (${where})`}; run npm run migrate`,
      { pgCode: code, ...(where === null ? {} : { object: where }) },
    )
  }
  return null
}

export const errors = {
  /** 400: malformed JSON or a missing header. A bug on the client side. */
  badRequest(message = 'Malformed request'): AppError {
    return new AppError('BAD_REQUEST', 400, message)
  },

  /** 401: no token, or an expired one. The client refreshes and retries once. */
  unauthenticated(message = 'Authentication required'): AppError {
    return new AppError('UNAUTHENTICATED', 401, message)
  },

  /**
   * 400: a program the copy needs is not on this machine's PATH.
   *
   * The code carries the tool's name, because "pg_dump was not found at pg_dump"
   * tells the owner nothing he can act on: the page names the env var to set and
   * gives an example path for his own platform.
   */
  toolMissing(tool: string, tried: string): AppError {
    return new AppError('TOOL_MISSING', 400, `${tool} was not found at ${tried}`, { tool, tried })
  },

  /** 401: wrong username or password. The same answer for both, on purpose. */
  invalidCredentials(): AppError {
    return new AppError('INVALID_CREDENTIALS', 401, 'Wrong username or password')
  },

  /** 401: the presented refresh token is unknown, expired or already rotated. */
  refreshExpired(): AppError {
    return new AppError('REFRESH_EXPIRED', 401, 'The session has expired, please log in again')
  },

  /** 401: an already-rotated refresh token came back, so the family is revoked. */
  tokenReuse(): AppError {
    return new AppError('TOKEN_REUSE', 401, 'This session was ended for security reasons, please log in again')
  },

  /**
   * 403: the role lacks the capability (plan section 6.2). details.capability
   * names what was missing so the client can log it as a spec-change request.
   */
  forbidden(capability: string, message: string): AppError {
    return new AppError('FORBIDDEN', 403, message, { capability })
  },

  /** 403: a storekeeper asked for a chamber they are not assigned to. */
  warehouseNotAssigned(warehouseId: string, warehouseCode?: string): AppError {
    return new AppError(
      'WAREHOUSE_NOT_ASSIGNED',
      403,
      'This chamber is not assigned to you',
      { warehouseId, warehouseCode },
    )
  },

  /** 403: the account still has its temporary password (plan section 6.4). */
  passwordChangeRequired(): AppError {
    return new AppError(
      'PASSWORD_CHANGE_REQUIRED',
      403,
      'Change your password before using the system',
    )
  },

  /** 404: unknown id. */
  /** 500: no Chromium browser was found, so nothing can be printed to PDF. */
  pdfNoBrowser(): AppError {
    return new AppError('PDF_NO_BROWSER', 500, 'No Chrome or Edge was found to print the permit', {
      hint: 'Set CHROME_BIN in .env to the browser executable, for example C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    })
  },

  /** 500: the browser was found but the permit did not come out. */
  pdfRenderFailed(detail: string): AppError {
    return new AppError('PDF_RENDER_FAILED', 500, 'The permit could not be printed', {
      detail: detail.slice(0, 300),
    })
  },

  notFound(what: string): AppError {
    return new AppError('NOT_FOUND', 404, `${what} not found`)
  },

  /** Any 409 the client has a defined behaviour for (plan section 7.2). */
  conflict(code: string, message: string, details?: Record<string, unknown>): AppError {
    return new AppError(code, 409, message, details)
  },

  /**
   * 422: the new password breaks a rule (plan section 6.4). details.reasons
   * lists every rule it broke, so the form can show them all at once.
   */
  weakPassword(reasons: string[]): AppError {
    return new AppError('WEAK_PASSWORD', 422, 'That password is not allowed', { reasons })
  },

  /** 422: field-level validation, details.fields[] names each bad field. */
  validationFailed(fields: Array<{ path: string; message: string }>): AppError {
    return new AppError('VALIDATION_FAILED', 422, 'One or more fields are invalid', { fields })
  },

  /** 423: too many failed logins; details.lockedUntil says until when. */
  accountLocked(lockedUntil: Date, attempts: number | null = null): AppError {
    return new AppError('ACCOUNT_LOCKED', 423, 'This account is locked', {
      lockedUntil: lockedUntil.toISOString(),
      // How many failures got the account here. The sign-in screen says why, not
      // only that the door is shut, and the admin sees the same count in the bell.
      attempts,
    })
  },

  /** 503: the database is unreachable. The phone keeps the work queued. */
  dbUnavailable(): AppError {
    return new AppError('DB_UNAVAILABLE', 503, 'The database is not reachable')
  },

  /** 503: a serialisation failure survived the retry policy (plan section 5.7). */
  retryLater(retryAfterMs: number): AppError {
    return new AppError('RETRY_LATER', 503, 'Please retry', { retryAfterMs })
  },
}
