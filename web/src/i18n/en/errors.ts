/**
 * English strings for errors: errors, err.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
import { EN_ERRORS } from '../../error-messages/sentences'

export const enErrors: Record<string, unknown> = {
  // The sentences live in web/src/error-messages/sentences.ts, which is
  // where describeError reads them from. This file spreads that one table
  // instead of holding a second copy: the two used to drift, and a screen
  // using t('errors.X') said something different from the banner above it.
  "errors": EN_ERRORS,

  "err": {
    "WAREHOUSE_NOT_ASSIGNED": "This chamber is not assigned to you. Ask the admin to assign it first.",
    "FORBIDDEN": "This action is not for your role.",
    "generic": "The server refused the request. Try again, and tell the admin if it repeats.",
    "VALIDATION_FAILED": "The dispatch is incomplete or not accepted. Check the item, the quantity and the permit number.",
    "PERMIT_DUPLICATE": "That permit number is already recorded in this year. Check the number on the paper.",
    "BATCH_EXPIRED": "This batch is expired and cannot be dispatched.",
    "NOT_FOUND": "That item or batch is no longer in the register.",
    "DB_UNAVAILABLE": "The database is not reachable. The dispatch is saved on the device and sends itself.",
    "RETRY_LATER": "The server is busy. The dispatch is saved on the device and will send on the next try.",
    "RATE_LIMITED": "Too many requests in a short time. Wait a moment, then send again."
  }
}
