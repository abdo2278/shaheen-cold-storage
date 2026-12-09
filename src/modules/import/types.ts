/**
 * The shapes the import works in (plan section 11.3).
 *
 * Reading, cleaning and committing are three separate steps on purpose:
 *
 *   parse   turns the workbook into rows with a sheet name and a row number, and
 *           decides nothing about them.
 *   clean   decides, per row, whether it is valid, rejected or a warning, and
 *           says why. It is pure: no database, no clock, no randomness, so a
 *           test can pin the exact outcome of a rule.
 *   commit  writes the valid rows into the live tables, one chamber per
 *           transaction, and refuses to write a row the cleaner rejected.
 *
 * The preview is the parse+clean result. It is stored in the stg_* tables so the
 * admin can read the rejected rows after the upload has finished.
 */

/** What the cleaner decided about one workbook row. */
export type RowStatus = 'valid' | 'rejected' | 'skipped'

/** Every rejection and warning the cleaner can produce. */
export type IssueCode =
  | 'ITEM_UNKNOWN'
  | 'ITEM_ZERO'
  | 'QTY_FRACTIONAL'
  | 'QTY_ZERO'
  | 'QTY_NEGATIVE'
  | 'QTY_MISSING'
  | 'TYPE_UNKNOWN'
  | 'WAREHOUSE_UNKNOWN'
  | 'DATE_MISSING'
  | 'DATE_INVALID'
  | 'DATE_AMBIGUOUS'
  | 'PRODUCTION_DATE_MISSING'
  | 'PRODUCTION_AFTER_MOVEMENT'
  | 'PERMIT_AMBIGUOUS'
  | 'PERMIT_MISSING'
  | 'DUPLICATE_MOVEMENT_ROW'
  | 'STOREKEEPER_UNKNOWN'
  | 'EXPIRY_MISMATCH'
  | 'SHELF_LIFE_MISSING'
  | 'CHAMBER_NOT_IN_REGISTER'
  | 'ITEM_MASTER_MISSING'
  | 'SHEET_NOT_RECOGNISED'
  | 'BLANK_ROW'
  | 'REPEATED_HEADER'
  | 'TOTAL_ROW'
  | 'NOTE_ROW'

/** A cleaned row is either usable or it is not, and it always carries a reason. */
export type CleanedRow<T> =
  | { status: 'valid'; value: T }
  | { status: 'rejected'; code: IssueCode; reason: string }
  | { status: 'skipped'; code: IssueCode; reason: string }

/** One item row from the items sheet, cleaned. */
export type CleanItem = {
  sheet: string
  rowNo: number
  name: string
  category: string
  months: number
  unit: string
}

/** One batch row from a chamber sheet, cleaned. */
export type CleanBatch = {
  sheet: string
  rowNo: number
  warehouseName: string
  itemName: string
  productionDate: string
  expiryDate: string
  originalCartons: number
  /** The workbook's own current-cartons figure, when the file carries one. It is a
   *  formula and Excel stores the last calculated value; a row that has never been
   *  recalculated carries nothing, and null says so instead of pretending to zero. */
  sheetCurrentCartons: number | null
  /** Recomputed with the sheet's own rule: original + وارد + مرتجع − صادر, over
   *  every movement row including the ones the import rejects. This is the figure
   *  the workbook would show. */
  currentCartons: number
  pallets: number | null
}

/** One movement row from the movement log, cleaned. */
export type CleanMovement = {
  sheet: string
  rowNo: number
  type: 'inflow' | 'outflow' | 'return' | 'adjustment'
  warehouseName: string
  itemName: string
  productionDate: string
  movementDate: string
  qty: number
  /** The signed amount the balance moves by: +qty in, -qty out, and the sheet's
   *  own sign for an adjustment (a تسويه of -5 is stored as qty 5, delta -5). */
  qtyDelta: number
  permitNo: string | null
  permitPassNo: string | null
  /** Which reference the row carried: a permit number, a crossing permit only, or none. */
  permitRefKind: 'number' | 'pass' | 'none'
  destinationName: string | null
  receiverName: string | null
  storekeeperName: string | null
  notes: string | null
}

/** Chambers the workbook names, compared with the system's register. */
export type ChamberFindings = {
  /** Not in the system and not a spelling of one that is: can be added. */
  missing: { name: string; rows: number; alsoSpelled?: string[] }[]
  /** Look like an existing chamber (letters, spaces, case): never offered as new. */
  nearMisses: { name: string; rows: number; existingId: string; existingCode: string; existingName: string }[]
}

/** What one sheet contributed, for the run summary. */
export type SheetReport = {
  name: string
  kind: 'items' | 'chamber' | 'movements' | 'ignored'
  dataRows: number
  validRows: number
  rejectedRows: number
  skippedRows: number
  note?: string
}

/** One grouped issue, with row references so it can be opened and fixed. */
export type IssueReport = {
  code: IssueCode
  severity: 'warning' | 'blocking'
  message: string
  count: number
  examples: { sheet: string; rowNo: number; detail: string; detailAr?: string }[]
}

/** The preview summary, stored on the run and returned to the browser. */
export type ImportSummary = {
  file: { name: string; sha256: string; byteSize: number }
  sheets: SheetReport[]
  counts: {
    items: number
    chamberRows: number
    movementRows: number
    validMovements: number
    rejectedMovements: number
    validBatches: number
    rejectedBatches: number
    distinctPermits: number
    distinctDestinations: number
    distinctStorekeepers: number
  }
  /** 'chamber|item|production date' → the workbook's own current-cartons figure,
   *  computed with the sheet's rule because the cell is a formula with no stored
   *  result. Reconciliation compares the ledger against this. */
  workbookCurrent: Record<string, number>
  workbookTotals: {
    chamberOriginalCartons: number
    chamberCurrentCartons: number
    byType: Record<string, number>
    byChamber: Record<string, { inflow: number; outflow: number; return: number; adjustment: number }>
  }
  storekeepers: { name: string; rows: number }[]
  issues: IssueReport[]
  chambers?: ChamberFindings
}
