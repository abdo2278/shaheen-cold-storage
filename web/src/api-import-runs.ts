/**
 * سجل الاستيراد: one run, opened.
 *
 * The runs list answers "which files came in". This answers what that file did:
 * the counts it wrote, the checks it passed, the rows it refused and the reason
 * each one was refused. It sits beside api.ts rather than inside it because it
 * is one screen's read, and it repeats the two conventions api.ts keeps: the
 * session cookie travels with the call, and nothing retries on its own.
 */
const API = '/api/v1'

/**
 * The same gate as `api/core.ts`: the fixtures answer under `vite` only, never in
 * a build that serves the office.
 */
const isMock = () => import.meta.env.DEV && new URLSearchParams(window.location.search).has('mock')

export interface ImportRunDetail {
  id: string
  status: string
  fileName: string
  fileSha256: string
  byteSize: number
  createdAt: string
  committedAt: string | null
  counts: {
    items: number
    movements: number
    validMovements: number
    rejectedMovements: number
    validBatches: number
    rejectedBatches: number
    permits: number
    destinations: number
    storekeepers: number
  } | null
  checks: Array<{ name: string; passed: boolean; detail: string | null; detailAr?: string | null; titleAr?: string | null }>
  rejected: Array<{ kind: string; sheet: string; rowNo: number; reason: string | null; reasonAr?: string | null }>
  issues: Array<{ sheet: string; rowNo: number; severity: string; code: string; message: string }>
}

const MOCK_RUN_DETAIL: Record<string, ImportRunDetail> = {
  'run-2': {
    id: 'run-2',
    status: 'committed',
    fileName: 'سجل-الحركات.xlsx',
    fileSha256: '3f9a1c0d2b7e4a58c9d1e6f30b7a2c4d',
    byteSize: 512340,
    createdAt: '2026-12-01T09:12:00Z',
    committedAt: '2026-12-01T09:30:00Z',
    counts: {
      items: 24,
      movements: 612,
      validMovements: 598,
      rejectedMovements: 14,
      validBatches: 214,
      rejectedBatches: 3,
      permits: 600,
      destinations: 11,
      storekeepers: 3,
    },
    checks: [
      { name: 'R1 إجمالي الوارد', passed: true, detail: null },
      { name: 'R2 إجمالي الصادر', passed: true, detail: null },
      { name: 'R3 المرتجعات', passed: true, detail: null },
      { name: 'R6 كراتين العنابر', passed: false, detail: 'فرق 4 كراتين في عنبر CH-3' },
    ],
    rejected: [
      { kind: 'movement', sheet: 'سجل الحركات', rowNo: 87, reason: 'تاريخ غير مقروء' },
      { kind: 'batch', sheet: 'الدفعات', rowNo: 12, reason: 'صنف غير موجود' },
    ],
    issues: [
      { sheet: 'سجل الحركات', rowNo: 214, severity: 'warning', code: 'MISSING_PERMIT', message: 'صادر بلا رقم إذن' },
    ],
  },
  'run-1': {
    id: 'run-1',
    status: 'preview',
    fileName: 'سجل-الحركات-قديم.xlsx',
    fileSha256: '8b1e5f2a9c4d7e0f3a6b9c2d5e8f1a4b',
    byteSize: 498120,
    createdAt: '2026-11-28T18:02:00Z',
    committedAt: null,
    counts: {
      items: 24,
      movements: 590,
      validMovements: 588,
      rejectedMovements: 2,
      validBatches: 210,
      rejectedBatches: 0,
      permits: 590,
      destinations: 9,
      storekeepers: 3,
    },
    checks: [{ name: 'R1 إجمالي الوارد', passed: true, detail: null }],
    rejected: [],
    issues: [],
  },
}

export const fetchImportRun = (runId: string): Promise<ImportRunDetail> => {
  if (isMock()) {
    const fixture = MOCK_RUN_DETAIL[runId]
    if (fixture === undefined) return Promise.reject(new Error('unknown run'))
    return Promise.resolve(fixture)
  }

  return fetch(`${API}/import/runs/${runId}`, { credentials: 'include' }).then(async (response) => {
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) throw new Error(`import run failed: ${response.status}`)

    const summary = (body.summary ?? {}) as Record<string, unknown>
    const counts = (summary.counts ?? null) as Record<string, number> | null
    const reconciliation = (body.reconciliation ?? {}) as Record<string, unknown>
    const checks = (reconciliation.checks ?? []) as Array<Record<string, unknown>>

    return {
      id: String(body.id ?? ''),
      status: String(body.status ?? ''),
      fileName: String(body.fileName ?? ''),
      fileSha256: String(body.fileSha256 ?? ''),
      byteSize: Number(body.byteSize ?? 0),
      createdAt: String(body.createdAt ?? ''),
      committedAt: (body.committedAt as string | null) ?? null,
      counts:
        counts === null
          ? null
          : {
              items: Number(counts.items ?? 0),
              movements: Number(counts.movementRows ?? 0),
              validMovements: Number(counts.validMovements ?? 0),
              rejectedMovements: Number(counts.rejectedMovements ?? 0),
              validBatches: Number(counts.validBatches ?? 0),
              rejectedBatches: Number(counts.rejectedBatches ?? 0),
              permits: Number(counts.distinctPermits ?? 0),
              destinations: Number(counts.distinctDestinations ?? 0),
              storekeepers: Number(counts.distinctStorekeepers ?? 0),
            },
      checks: checks.map((check) => {
        const ar = check.ar as Record<string, unknown> | undefined
        return {
          name: String(check.name ?? check.code ?? check.check ?? ''),
          passed: (check.pass ?? check.passed) === true,
          detail:
            check.actual !== undefined ? `${String(check.expected ?? '')} | ${String(check.actual)}` : ((check.detail as string | null) ?? null),
          detailAr:
            ar === undefined || ar === null ? null : `${String(ar.expected ?? '')} | ${String(ar.actual ?? '')}`,
          titleAr: ar === undefined || ar === null ? null : String(ar.title ?? ''),
        }
      }),
      rejected: ((body.rejected ?? []) as Array<Record<string, unknown>>).map((row) => ({
        kind: String(row.kind ?? ''),
        sheet: String(row.sheet ?? ''),
        rowNo: Number(row.rowNo ?? 0),
        reason: (row.reason as string | null) ?? null,
        reasonAr: (row.reasonAr as string | null) ?? null,
      })),
      issues: ((body.issues ?? []) as Array<Record<string, unknown>>).map((row) => ({
        sheet: String(row.sheet ?? ''),
        rowNo: Number(row.rowNo ?? 0),
        severity: String(row.severity ?? ''),
        code: String(row.code ?? ''),
        message: String(row.message ?? ''),
      })),
    }
  })
}
