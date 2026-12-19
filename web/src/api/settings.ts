/**
 * Settings, the database copies, and the company logo.
 */
import { MOCKS_ENABLED, API, ApiError, authHeaders, call, downloadExport, isMock } from './core'

// ---------------------------------------------------------------------------
// Settings (plan section 7.21): the catalogue, with its type and its bounds.
// ---------------------------------------------------------------------------

export interface SettingRow {
  key: string
  value: string | number | boolean
  /** The catalogue's own names: every numeric setting is `integer`, not `number`. */
  type: 'string' | 'integer' | 'number' | 'boolean' | 'enum'
  min: number | null
  max: number | null
  values: string[] | null
  locked: boolean
  description: string
  updatedAt: string | null
  updatedByName: string | null
}

const MOCK_SETTINGS: SettingRow[] = [
  {
    key: 'company.name',
    value: 'ثلاجة الإسلامية 1',
    type: 'string',
    min: null,
    max: null,
    values: null,
    locked: false,
    description: 'الاسم كما يظهر في الترويسة والإذن المطبوع',
    updatedAt: null,
    updatedByName: null,
  },
  {
    key: 'approval.cartonThreshold',
    value: 25,
    type: 'number',
    min: 1,
    max: 500,
    values: null,
    locked: false,
    description: 'الكمية بالكراتين التي فوقها يحتاج الصرف موافقة',
    updatedAt: null,
    updatedByName: null,
  },
]

export const fetchSettings = () =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(MOCK_SETTINGS)
    : call<{ data: SettingRow[] }>('/settings').then((body) => body.data)

export const updateSetting = (key: string, value: unknown) =>
  call<SettingRow>('/settings', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key, value }),
  })

export type BackupRow = {
  id: string
  kind: 'manual' | 'nightly'
  status: 'running' | 'done' | 'failed'
  startedAt: string
  finishedAt: string | null
  byteSize: number | null
  sha256: string | null
  fileName: string | null
  error: string | null
  /** The failure's code; the screen says this, not the English sentence beside it. */
  errorCode: string | null
  createdBy: string | null
  createdByName: string | null
}

/** The register of database copies, newest first. */
export async function fetchBackups(): Promise<BackupRow[]> {
  if (MOCKS_ENABLED && isMock()) return []
  const body = await call<{ data?: BackupRow[] }>('/backups')
  return body.data ?? []
}

/** Takes a copy now. The server writes it and answers with the finished row. */
export async function createBackup(): Promise<BackupRow> {
  if (MOCKS_ENABLED && isMock()) throw new Error('BACKUP_NEEDS_SERVER')
  return await call<BackupRow>('/backups', { method: 'POST' })
}

/** A restore drill: what was compared and whether it matched. */
export type BackupCheck = {
  id: string
  status: 'running' | 'passed' | 'failed'
  startedAt: string
  finishedAt: string | null
  tablesCompared: number | null
  rowsCompared: number | null
  mismatchedTables: string[]
  detail: string | null
}

/** The state of the copies: age, the second location, and the last drill. */
export type BackupStatus = {
  state: 'ok' | 'stale' | 'missing' | 'failing'
  ageHours: number | null
  lastDoneAt: string | null
  /** The machine's English sentence is kept for the log; `code` is what the
   *  screen says. */
  lastError: { at: string; code: string | null; message: string } | null
  copy: {
    state: 'ok' | 'stale' | 'missing' | 'failed' | 'not_configured'
    ageHours: number | null
    sameDevice: boolean | null
    path: string | null
  }
  check: BackupCheck | null
  diskFreeBytes: number | null
  warnings: string[]
  checks: BackupCheck[]
  config?: {
    backupDir: string
    copyDir: string | null
    nightlyHour: number
    minFreeMb: number
    toolPath: string
    toolFound: boolean
  }
}

/** How the copies are doing, for the screen that shows them. */
/**
 * Proves the newest copy restores. The server loads it into a scratch database of
 * its own, compares every table, and drops the scratch database; the live
 * database is never opened for writing. A failed drill answers 422 with the same
 * shape, so the screen can say why.
 */
export interface BackupCheckOutcome {
  passed: boolean
  scratchDropped: boolean
  dropError: string | null
  check: {
    detail: string | null
    status: string
    tablesCompared?: number | null
    rowsCompared?: number | null
    mismatchedTables?: string[]
  }
  /**
   * Why the drill could not run, as a code this app has words for, or null when
   * the drill ran and the detail is a comparison rather than an error.
   */
  code: string | null
}

export async function runBackupCheck(backupId?: string): Promise<BackupCheckOutcome> {
  if (MOCKS_ENABLED && isMock())
    return { passed: true, scratchDropped: true, dropError: null, check: { detail: null, status: 'passed' }, code: null }
  return await call<BackupCheckOutcome>('/backups/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(backupId === undefined ? {} : { backupId }),
  })
}

export async function fetchBackupStatus(): Promise<BackupStatus | null> {
  if (MOCKS_ENABLED && isMock()) return null
  return await call<BackupStatus>('/backups/status')
}

/** Downloads a copy. The bytes are the dump itself, gzipped. */
export async function downloadBackup(id: string, fileName: string): Promise<void> {
  await downloadExport(`/backups/${id}/download`, fileName)
}

/**
 * The company logo, as the bytes to preview. Null means none is set, which is a
 * normal state: the page draws its own mark until the owner uploads one.
 */
export async function fetchCompanyLogo(): Promise<Blob | null> {
  if (MOCKS_ENABLED && isMock()) return null
  const response = await fetch(`${API}/settings/company-logo`, {
    credentials: 'include',
    headers: authHeaders(),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new ApiError(response.status, 'LOGO_FAILED', 'the logo could not be read')
  return await response.blob()
}

/** Uploads the logo; the server points the setting at the stored file. */
export async function uploadCompanyLogo(file: File): Promise<void> {
  const body = new FormData()
  body.append('file', file)
  const response = await fetch(`${API}/settings/company-logo`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
    body,
  })
  if (!response.ok) {
    const raw = await response.text()
    let message = raw
    let code = 'LOGO_FAILED'
    try {
      const parsed = JSON.parse(raw) as { error?: { code?: string; message?: string } }
      if (parsed.error?.code !== undefined) {
        code = parsed.error.code
        message = parsed.error.message ?? code
      }
    } catch {
      /* not our error shape: keep the plain body */
    }
    throw new ApiError(response.status, code, message)
  }
}
