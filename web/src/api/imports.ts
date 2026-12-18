/**
 * Importing a spreadsheet: the preview, the commit, and undoing a run.
 */
import { MOCKS_ENABLED, API, Forbidden, authHeaders, call, isMock } from './core'

/**
 * الاستيراد: the workbook comes in as a preview first.
 *
 * A preview writes nothing to the live tables: it reads the file, cleans every
 * row, stores the result and reports what it found, so the same file can be
 * corrected and read again. Only the commit writes, and an undo removes exactly
 * what one run created.
 */
export interface ImportCounts {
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

export interface ImportCheck {
  name: string
  passed: boolean
  detail?: string
  /** The same check in Arabic; the screen shows it when the app is Arabic. */
  ar?: { title: string; expected: string; actual: string; rows: string[]; note?: string }
}

export interface ImportPreview {
  runId: string
  token: string
  expiresAt: string
  fileName: string
  counts: ImportCounts
  passed: number
  failed: number
  checks: ImportCheck[]
  storekeepers: Array<{ name: string; rows: number }>
  /** Rejections and warnings grouped by reason, from the server's own summary. */
  issues: ImportIssue[]
  /** Chambers the workbook names that the system does not have, and near misses. */
  chambers: {
    missing: Array<{ name: string; rows: number }>
    nearMisses: Array<{ name: string; rows: number; existingCode: string; existingName: string }>
  }
}

export interface ImportIssue {
  code: string
  severity: string
  count: number
  examples: string[]
  /** The same examples in Arabic, one per example. */
  examplesAr: string[]
}

export interface ImportRunRow {
  id: string
  status: string
  fileName: string
  byteSize: number
  createdAt: string
  committedAt: string | null
}

const MOCK_IMPORT_COUNTS: ImportCounts = {
  items: 24,
  chamberRows: 9,
  movementRows: 612,
  validMovements: 598,
  rejectedMovements: 14,
  validBatches: 214,
  rejectedBatches: 3,
  distinctPermits: 600,
  distinctDestinations: 11,
  distinctStorekeepers: 3,
}

const MOCK_IMPORT_RUNS: ImportRunRow[] = [
  { id: 'run-2', status: 'committed', fileName: 'سجل-الحركات.xlsx', byteSize: 512340, createdAt: '2026-12-01T09:12:00Z', committedAt: '2026-12-01T09:30:00Z' },
  { id: 'run-1', status: 'preview', fileName: 'سجل-الحركات-قديم.xlsx', byteSize: 498120, createdAt: '2026-11-28T18:02:00Z', committedAt: null },
]

export const previewImport = (file: File): Promise<ImportPreview> => {
  if (MOCKS_ENABLED && isMock()) {
    return Promise.resolve({
      runId: 'run-3',
      token: 'mock-token',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      fileName: file.name,
      counts: MOCK_IMPORT_COUNTS,
      passed: 6,
      failed: 1,
      checks: [
        { name: 'totals', passed: true, detail: 'كل عنبر يطابق مجموعه' },
        { name: 'balances', passed: false, detail: '3 دفعات برصيد سالب' },
      ],
      storekeepers: [
        { name: 'أمين المخزن (تجريبي)', rows: 402 },
        { name: 'مستلم ٢ (تجريبي)', rows: 210 },
      ],
      issues: [
        {
          code: 'WAREHOUSE_UNKNOWN',
          severity: 'blocking',
          count: 900,
          examples: ['chamber "عنبر ٧" is not in the register'],
          examplesAr: ['العنبر "عنبر ٧" غير موجود في السجل'],
        },
        { code: 'QTY_ZERO', severity: 'blocking', count: 12, examples: [], examplesAr: [] },
      ],
      chambers: {
        missing: [
          { name: 'عنبر 7', rows: 420 },
          { name: 'عنبر 8', rows: 310 },
        ],
        nearMisses: [{ name: 'عنبر الامل', rows: 12, existingCode: 'CH09', existingName: 'عنبر الأمل' }],
      },
    })
  }
  const form = new FormData()
  form.append('file', file)
  return fetch(`${API}/import/excel/preview`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders(),
    body: form,
  }).then(async (response) => {
    if (response.status === 403) throw new Forbidden('forbidden')
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}`)
    const body = (await response.json()) as Record<string, unknown>
    const summary = (body.summary ?? {}) as Record<string, unknown>
    const counts = (summary.counts ?? {}) as ImportCounts
    const reconciliation = (body.reconciliation ?? {}) as Record<string, unknown>
    return {
      runId: String(body.runId ?? ''),
      token: String(body.token ?? ''),
      expiresAt: String(body.expiresAt ?? ''),
      fileName: String(((summary.file ?? {}) as Record<string, unknown>).name ?? file.name),
      counts,
      passed: Number(reconciliation.passed ?? 0),
      failed: Number(reconciliation.failed ?? 0),
      // The server sends { code, title, pass, expected, actual }. The label comes
      // from the code (translated on screen); expected and actual are the numbers.
      checks: ((reconciliation.checks ?? []) as Array<Record<string, unknown>>).map((check) => ({
        name: String(check.code ?? check.name ?? ''),
        passed: Boolean(check.pass ?? check.passed ?? check.ok ?? false),
        detail:
          check.actual !== undefined
            ? `${String(check.expected ?? '')} | ${String(check.actual)}`
            : check.detail === undefined
              ? undefined
              : String(check.detail),
        ar: (() => {
          const ar = check.ar as Record<string, unknown> | undefined
          if (ar === undefined || ar === null) return undefined
          return {
            title: String(ar.title ?? ''),
            expected: String(ar.expected ?? ''),
            actual: String(ar.actual ?? ''),
            rows: ((ar.rows ?? []) as unknown[]).map((row) => String(row)),
            note: ar.note === undefined ? undefined : String(ar.note),
          }
        })(),
      })),
      issues: ((summary.issues ?? []) as Array<Record<string, unknown>>).map((row) => ({
        code: String(row.code ?? ''),
        severity: String(row.severity ?? ''),
        count: Number(row.count ?? 0),
        examples: ((row.examples ?? []) as Array<Record<string, unknown>>).map((example) => String(example.detail ?? '')),
        examplesAr: ((row.examples ?? []) as Array<Record<string, unknown>>).map((example) =>
          String(example.detailAr ?? example.detail ?? ''),
        ),
      })),
      storekeepers: ((summary.storekeepers ?? []) as Array<Record<string, unknown>>).map((row) => ({
        name: String(row.name ?? ''),
        rows: Number(row.rows ?? 0),
      })),
      chambers: {
        missing: (((summary.chambers ?? {}) as Record<string, unknown>).missing as Array<Record<string, unknown>> | undefined ?? []).map(
          (row) => ({ name: String(row.name ?? ''), rows: Number(row.rows ?? 0) }),
        ),
        nearMisses: (((summary.chambers ?? {}) as Record<string, unknown>).nearMisses as Array<Record<string, unknown>> | undefined ?? []).map(
          (row) => ({
            name: String(row.name ?? ''),
            rows: Number(row.rows ?? 0),
            existingCode: String(row.existingCode ?? ''),
            existingName: String(row.existingName ?? ''),
          }),
        ),
      },
    }
  })
}

/** Adds the chambers the preview listed as missing. Nothing is created until this is called. */
export const createImportChambers = (runId: string) => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ created: [{ id: 'c1', code: 'CH-1', name: 'عنبر 7' }], skipped: [] as string[] })
  return call<{ created: Array<{ id: string; code: string; name: string }>; skipped: string[] }>(
    `/import/runs/${encodeURIComponent(runId)}/create-chambers`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
  )
}

export const commitImport = (
  token: string,
  allowPartial = false,
  storekeeperMap: Record<string, string> = {},
) => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ runId: 'run-3', status: 'committed' })
  return call<Record<string, unknown>>('/import/excel/commit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, allowPartial, storekeeperMap }),
  })
}

/**
 * One page of the import runs, newest first, with the count.
 *
 * The endpoint used to answer a bare array capped at 20 with no cursor, so the
 * twenty-first run was unreachable. It now takes a page number and says how
 * many runs there are.
 */
export const fetchImportRuns = (params: { page?: number; limit?: number } = {}) => {
  const page = params.page ?? 1
  const limit = params.limit ?? 30
  if (MOCKS_ENABLED && isMock()) {
    return Promise.resolve({
      rows: MOCK_IMPORT_RUNS.slice((page - 1) * limit, page * limit),
      total: MOCK_IMPORT_RUNS.length,
    })
  }
  return call<{ data?: Array<Record<string, unknown>>; page?: { total?: number } }>(
    `/import/runs?limit=${limit}&page=${page}`,
  ).then((body) => ({
    rows: (body.data ?? []).map((row) => ({
      id: String(row.id ?? ''),
      status: String(row.status ?? ''),
      fileName: String(row.fileName ?? ''),
      byteSize: Number(row.byteSize ?? 0),
      createdAt: String(row.createdAt ?? ''),
      committedAt: (row.committedAt as string | null) ?? null,
    })),
    total: body.page?.total ?? 0,
  }))
}

export const undoImportRun = (runId: string) => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ undone: true })
  return call<Record<string, unknown>>(`/import/runs/${runId}/undo`, { method: 'POST' })
}

/**
 * حذف an attempt that never wrote anything: an upload that came back with errors
 * and stayed in the list. The server deletes its record and its staged rows and
 * refuses on anything that committed.
 */
export const discardImportRun = (runId: string) => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ deleted: true })
  return call<Record<string, unknown>>(`/import/runs/${runId}`, { method: 'DELETE' })
}
