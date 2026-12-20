/**
 * The one place that talks to the API.
 *
 * Every call sends the session cookie (credentials: 'include') and never retries
 * on its own: retries are the outbox's job, because only the outbox knows the
 * client uuid that makes a retry safe.
 *
 * Mock mode (`?mock=1`) answers from fixtures instead of the network. It exists
 * so the interface can be opened and looked at without a database, which is how
 * the screens were screenshotted for the phase report. It is off unless the
 * query string asks for it.
 *
 * The modules below are the areas of the API, one file each. This file is the
 * surface screens import from, and it re-exports every name they already use,
 * so no screen changed when the file was split.
 */
export { MOCKS_ENABLED, isMock, Forbidden, errorText, ApiError, PasswordChangeRequired, WeakPassword, setAccessToken, getAccessToken, refreshSession, me, downloadExport } from './core'
export type { Me, Role } from './core'
export { login, changePassword, confirmPassword, logout, fetchSessions, revokeSession, fetchResetScope, resetEverything } from './auth'
export type { SessionRow, ResetScope } from './auth'
export { sendSubmission, fetchPendingApprovals, decide, uploadSubmissionAttachment, type UploadedScan } from './approvals'
export type { SendResult, PendingApproval } from './approvals'
export { fetchQueue, bulkApprove, bulkReject, bulkApprovePermits, bulkRejectPermits } from './queue'
export type { QueuePermitLine, QueueRow, BulkFailure, BulkApproveResult, PermitQueueRow } from './queue'
export { fetchPermits, fetchPermit, fetchPermitAttachments, uploadPermitAttachment, fetchPermitAttachmentBlob } from './permits'
export type { PermitDirection, PermitStatus, PermitRecord, PermitLine, PermitAttachment } from './permits'
export { rejectPermit, createPermit, addPermitLine, setPermitNote, submitPermit, removePermitLine, updatePermitHeader, deletePermit, reversePermit } from './permitActions'
export { fetchAging, fetchKpis, fetchPermitGaps, fetchAudit, fetchSummary, fetchExpiry, fetchReconciliation, fetchAuditVerify, fetchMovementReport, fetchStorekeeperReport } from './reports'
export type { AgingBucket, Kpis, PermitGaps, AuditRow, SummaryRow, ExpiryRow, Reconciliation, AuditVerify, MovementGroupBy, MovementReportRow, MovementReport, StorekeeperReport, StorekeeperReportPermit } from './reports'
export { fetchMovementPage, fetchMovements, postReturn, postAdjustment, reverseMovement, postOpeningInventory } from './movements'
export type { MovementType, MovementRow, ItemOption, MovementFilters } from './movements'
export { fetchDispatchDailyRange, fetchDispatchDaily, fetchItemMovements, fetchItemOptions } from './dispatch'
export type { DispatchDailyRow, DispatchDailyReport, DispatchDailyRange, ItemMovementRow } from './dispatch'
export type { BatchChoices, BatchSweep } from './batches'
export { fetchBatches, fetchItemBatches, fetchBatchesFor, createBatch, fetchBatchPage, fetchBatchRecords, correctBatch, fetchSlowMoving, fetchBatchMovements } from './batches'
export type { BatchView, BatchBand, BatchRecord, BatchMovement, BatchPage, SlowMovingRow, SlowMovingReport, BatchMovementPage } from './batches'
export { fetchCounts, fetchCount, fetchCountSheet, openStockCount, setCountLine, refreshCount, closeStockCount, cancelStockCount } from './counts'
export type { CountHeader, CountLine, CountListRow, CountDetail, CountSheetLine, CountSheet } from './counts'
export { fetchCategories, fetchItems, fetchItemPage, fetchItemSweep, fetchItemDetail, createItem, updateItem, addShelfLife, fetchItemOverview } from './items'
export type { ItemRecord, CategoryRecord, ShelfLifeVersion, ItemPage, ItemPageBody, ItemSweep } from './items'
export { fetchDestinations, createDestination, updateDestination, createCategory } from './catalog'
export type { DestinationRecord } from './catalog'
export { fetchChambers, fetchChamberRows, fetchChamberContents, fetchChamberMovements, createChamber, updateChamber } from './chambers'
export type { Chamber, ChamberRow, ChamberItem, ChamberTotals, ChamberContents, ChamberMovement } from './chambers'
export { fetchUsers, createUser, updateUser, resetUserPassword, deactivateUser, reactivateUser, fetchUserActivity } from './users'
export type { UserRow, UserActivity } from './users'
export { fetchSettings, updateSetting, fetchBackups, createBackup, runBackupCheck, fetchBackupStatus, downloadBackup, fetchCompanyLogo, uploadCompanyLogo } from './settings'
export type { SettingRow, BackupRow, BackupCheck, BackupStatus, BackupCheckOutcome } from './settings'
export { canSharePdf, shareOrDownloadPdf, sharePermitPdf, downloadPermitPdf, fetchPermitPdf, fetchDailyReportPdf, fetchStockReportPdf, fetchReconciliationPdf, fetchAgingPdf, fetchStockSummaryPdf, fetchLedgerPdf, fetchSlowStockReportPdf, fetchStorekeeperReportPdf, fetchMovementsReportPdf, fetchCountSheetPdf, fetchExpiryReportPdf, fetchReceiptNotePdf } from './pdf'
export type { PrintLang } from './pdf'
export { previewImport, createImportChambers, commitImport, fetchImportRuns, undoImportRun, discardImportRun } from './imports'
export type { ImportCounts, ImportCheck, ImportPreview, ImportIssue, ImportRunRow } from './imports'
export { fetchNotifications, dismissNotification } from './notifications'
export type { NotificationSource, NotificationView } from './notifications'
export { searchAll } from './search'
export type { SearchPermitHit, SearchItemHit, SearchBatchHit, SearchHit, SearchResults } from './search'
