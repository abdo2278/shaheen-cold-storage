/**
 * The numbers: the dashboard summary, aging, expiry, reconciliation, the
 * audit trail, and the two report shapes drawn from it.
 */
import { MOCKS_ENABLED, call, isMock } from './core'

export interface AgingBucket {
  warehouseId: string | null
  warehouseCode: string | null
  warehouseNameAr: string | null
  storekeeper: string | null
  count: number
  oldestHours: number
}

export interface Kpis {
  from: string
  to: string
  turnover: number | null
  avgAgeDays: number | null
  expiredValueCartons: number
  dispatchPerDay: number
}

export interface PermitGaps {
  warehouseId: string
  year: number
  sequenceStart: number | null
  sequenceEnd: number | null
  used: number
  missing: number[]
}

export interface AuditRow {
  id: string
  occurredAt: string
  actorName: string | null
  roleAtTime: string
  action: string
  entity: string
  entityId: string | null
  /** What the action wrote: the reason, the note. Present on the real server. */
  beforeJson?: unknown
  afterJson?: unknown
}

export const fetchAging = (hours = 24) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve([
        {
          warehouseId: '00000000-0000-4000-8000-000000000003',
          warehouseCode: 'CH-3',
          warehouseNameAr: 'عنبر ٣',
          storekeeper: null,
          count: 1,
          oldestHours: 30,
        },
        {
          warehouseId: '00000000-0000-4000-8000-000000000005',
          warehouseCode: 'CH-5',
          warehouseNameAr: 'عنبر ٥',
          storekeeper: null,
          count: 1,
          oldestHours: 51,
        },
      ] as AgingBucket[])
    : call<{ buckets: AgingBucket[] }>(`/submissions/aging?olderThanHours=${hours}`).then((body) => body.buckets)

export const fetchKpis = (from: string, to: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({ from, to, turnover: 0.43, avgAgeDays: 41.2, expiredValueCartons: 0, dispatchPerDay: 3.1 } as Kpis)
    : call<Kpis>(`/dashboards/kpis?from=${from}&to=${to}`)

export const fetchPermitGaps = (warehouseId: string, year: number) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({ warehouseId, year, sequenceStart: 1043, sequenceEnd: 1050, used: 6, missing: [1047, 1049] })
    : call<PermitGaps>(`/reports/permit-gaps?warehouseId=${warehouseId}&year=${year}`)

const MOCK_AUDIT: AuditRow[] = [
  {
    id: 'mock-audit-1',
    occurredAt: '2026-12-08T07:12:00Z',
    actorName: 'مدير النظام (تجريبي)',
    roleAtTime: 'admin',
    action: 'submission.approved',
    entity: 'movement',
    entityId: '9f2c1b40-7a11-4d3e-9a55-1c0d84b7f210',
  },
  {
    id: 'mock-audit-2',
    occurredAt: '2026-12-08T06:40:00Z',
    actorName: 'أمين المخزن (تجريبي)',
    roleAtTime: 'storekeeper',
    action: 'submission.created',
    entity: 'movement',
    entityId: '3b71e0c9-5d42-4a86-b3f7-0e6d2c9a4f18',
  },
  {
    id: 'mock-audit-3',
    occurredAt: '2026-12-07T13:05:00Z',
    actorName: 'مدير النظام (تجريبي)',
    roleAtTime: 'admin',
    action: 'user.password_reset',
    entity: 'user',
    entityId: 'c4a8d2f6-1e93-4b07-8f52-6a1d9e3c5b74',
  },
  {
    id: 'mock-audit-4',
    occurredAt: '2026-12-07T09:31:00Z',
    actorName: 'مدير النظام (تجريبي)',
    roleAtTime: 'admin',
    action: 'import.negative_batch_resolved',
    entity: 'import_run',
    entityId: '7d0e5a13-8c64-42f9-a1b8-5f3c2e9d60ab',
  },
]

export const fetchAudit = (params: { from?: string; to?: string; limit?: number; page?: number }) => {
  if (MOCKS_ENABLED && isMock()) {
    const limit = params.limit ?? 50
    const rows = MOCK_AUDIT.slice(0, limit)
    return Promise.resolve({ data: rows, page: { total: MOCK_AUDIT.length } })
  }
  const search = new URLSearchParams()
  if (params.from) search.set('from', params.from)
  if (params.to) search.set('to', params.to)
  search.set('limit', String(params.limit ?? 50))
  search.set('page', String(params.page ?? 1))
  return call<{ data: AuditRow[]; page: { total: number } }>(`/audit?${search.toString()}`)
}

export interface SummaryRow {
  warehouseCode: string
  /** The item's id: the stock table opens the item's page from it. */
  itemId: string
  itemCode: string
  /** The item's Arabic name: the stock table shows the code and the name. */
  itemNameAr: string
  /** The row is one batch, so the screen can say which batch and when it expires. */
  batchId: string
  productionDate: string
  expiryDate: string
  band: string
  cartons: number
  batches: number
}

export const fetchSummary = () =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve([
        // One row per batch: two EX-001 batches in one chamber, each with its own
        // production date, expiry and status, so the screen shows what differs.
        {
          warehouseCode: 'CH-1',
          itemId: 'it-ex-001',
          itemCode: 'EX-001',
          itemNameAr: 'دجاج مجمد',
          batchId: '7c1a9e04-2b51-4f6d-9a11-0000000000a1',
          productionDate: '2026-11-20',
          expiryDate: '2027-02-10',
          band: 'yellow',
          cartons: 30,
          batches: 1,
        },
        {
          warehouseCode: 'CH-1',
          itemId: 'it-ex-001',
          itemCode: 'EX-001',
          itemNameAr: 'دجاج مجمد',
          batchId: 'd2f45b18-7e30-4c02-8f77-0000000000a2',
          productionDate: '2026-09-05',
          expiryDate: '2026-12-20',
          band: 'orange',
          cartons: 8,
          batches: 1,
        },
        {
          warehouseCode: 'CH-1',
          itemId: 'it-ex-003',
          itemCode: 'EX-003',
          itemNameAr: 'لحم بقري مفروم',
          batchId: '31be70c6-91aa-4d55-9c23-0000000000a3',
          productionDate: '2026-10-01',
          expiryDate: '2026-12-28',
          band: 'orange',
          cartons: 0.9,
          batches: 1,
        },
        {
          warehouseCode: 'CH-5',
          itemId: 'it-ex-020',
          itemCode: 'EX-020',
          itemNameAr: 'فراخ كاملة',
          batchId: 'a45c09d1-3f7e-4b18-bd6a-0000000000a4',
          productionDate: '2026-12-01',
          expiryDate: '2027-06-01',
          band: 'green',
          cartons: 5000,
          batches: 1,
        },
      ] as SummaryRow[])
    : // The endpoint answers { data: [...] }. Reading it as a bare array made
      // every card and the stock table read zero with real stock in the
      // database: the response was an object, so the screen kept an empty list.
      call<{ data?: SummaryRow[] }>('/inventory/summary').then((body) => body.data ?? [])

export interface ExpiryRow {
  batchId: string
  warehouseId: string
  /** The chamber and the item, so a row says what it is without a second call. */
  chamberCode: string
  itemId: string
  itemCode: string
  itemNameAr: string
  productionDate: string
  expiryDate: string
  qty: number
  daysRemaining: number
  /** `expired` is its own state, not the red end of near-expiry. */
  band: string
}

export interface Reconciliation {
  date: string
  rows: {
    batchId: string
    opening: number
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }[]
  totals: {
    opening: number
    inflow: number
    returned: number
    outflow: number
    adjustmentIn: number
    adjustmentOut: number
    reversal: number
    closing: number
  }
}

export const fetchExpiry = (asOf: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve([
        { batchId: 'b1', warehouseId: 'w1', chamberCode: 'CH-3', itemId: 'i1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-03-14', qty: 240, daysRemaining: 96, band: 'green' },
        { batchId: 'b2', warehouseId: 'w1', chamberCode: 'CH-5', itemId: 'i1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-09-12', expiryDate: '2026-12-20', qty: 12, daysRemaining: 12, band: 'orange' },
      ] as ExpiryRow[])
    : call<{ data: ExpiryRow[] }>(`/reports/expiry?asOf=${asOf}`).then((body) => body.data)

export const fetchReconciliation = (date: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({
        date,
        rows: [
          { batchId: 'b1', opening: 100, inflow: 0, returned: 0, outflow: 30, adjustmentIn: 4, adjustmentOut: 2, reversal: 0, closing: 72 },
        ],
        totals: { opening: 100, inflow: 0, returned: 0, outflow: 30, adjustmentIn: 4, adjustmentOut: 2, reversal: 0, closing: 72 },
      } as Reconciliation)
    : call<Reconciliation>(`/reports/reconciliation?date=${date}`)

/**
 * The audit chain check. The server recomputes every row hash and its link to
 * the row before it; a null firstBrokenId means nothing moved under us.
 */
export interface AuditVerify {
  checked: number
  firstBrokenId: number | null
}

export const fetchAuditVerify = (filters: { from?: string; to?: string } = {}) => {
  // The mock log is four rows long, so the mock walk answers for four: a count
  // that disagrees with the list beside it reads as a broken chain to anyone
  // comparing the two numbers.
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ checked: MOCK_AUDIT.length, firstBrokenId: null })
  const params = new URLSearchParams()
  if (filters.from !== undefined) params.set('from', filters.from)
  if (filters.to !== undefined) params.set('to', filters.to)
  const query = params.toString()
  return call<AuditVerify>(`/audit/verify${query === '' ? '' : `?${query}`}`)
}

/**
 * تقارير الحركات وأمين المخزن.
 *
 * The movement report groups one way at a time over a date range, and always
 * carries its totals so a page of rows never has to be added up by hand. The
 * storekeeper report is counts by person over a period, written by user id so it
 * still answers for someone who has since been deactivated.
 */
export type MovementGroupBy = 'day' | 'item' | 'warehouse' | 'type' | 'destination'

export interface MovementReportRow {
  key: string
  /** The group as a person reads it: an item name, a chamber code, a date. */
  keyLabel: string
  inflow: number
  /** Cartons that came back into the chamber (type `return`). */
  returned: number
  outflow: number
  adjustmentIn: number
  adjustmentOut: number
  reversal: number
  net: number
}

export interface MovementReport {
  from: string
  to: string
  groupBy: MovementGroupBy
  rows: MovementReportRow[]
  totals: Omit<MovementReportRow, 'key' | 'keyLabel'>
}

export interface StorekeeperReport {
  userId: string
  from: string
  to: string
  /** Permits he recorded, by the permit's own date. */
  submissions: number
  /** Permits approved, by the day the decision was taken. */
  approvals: number
  /** Permits rejected, by the day the decision was taken. */
  rejections: number
  /** Permits still waiting for a decision, by the permit's own date. */
  pending: number
  /** Submissions that came back in conflict, by the day they arrived. */
  conflicted: number
  adjustments: number
  /** The permits behind `submissions`, one row each. */
  permits: StorekeeperReportPermit[]
}

export interface StorekeeperReportPermit {
  id: string
  permitNo: string
  permitDate: string | null
  status: string
  /** A row still waiting for a decision has no permit to open yet. */
  source: 'permit' | 'submission'
  qty: string
  lines: number
  items: string
  chambers: string
}

const MOCK_MOVEMENT_REPORT: MovementReport = {
  from: '2026-11-08',
  to: '2026-12-08',
  groupBy: 'day',
  rows: [
    {
      key: '2026-12-07',
      keyLabel: '2026-12-07',
      inflow: 0,
      returned: 0,
      outflow: 30,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      net: -30,
    },
    {
      key: '2026-12-05',
      keyLabel: '2026-12-05',
      inflow: 120,
      returned: 4,
      outflow: 0,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      net: 124,
    },
    {
      key: '2026-12-03',
      keyLabel: '2026-12-03',
      inflow: 0,
      returned: 0,
      outflow: 0,
      adjustmentIn: 9,
      adjustmentOut: 4,
      reversal: 0,
      net: 5,
    },
  ],
  totals: { inflow: 120, returned: 4, outflow: 30, adjustmentIn: 9, adjustmentOut: 4, reversal: 0, net: 99 },
}

const MOCK_STOREKEEPER_REPORT: StorekeeperReport = {
  userId: 'demo',
  from: '2026-11-08',
  to: '2026-12-08',
  submissions: 42,
  approvals: 38,
  rejections: 4,
  pending: 2,
  conflicted: 1,
  adjustments: 6,
  permits: [],
}

export const fetchMovementReport = (query: { from: string; to: string; groupBy: MovementGroupBy }) => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ ...MOCK_MOVEMENT_REPORT, from: query.from, to: query.to, groupBy: query.groupBy })
  const params = new URLSearchParams({ from: query.from, to: query.to, groupBy: query.groupBy })
  return call<MovementReport>(`/reports/movements?${params.toString()}`)
}

export const fetchStorekeeperReport = (userId: string, from: string, to: string) => {
  if (MOCKS_ENABLED && isMock()) return Promise.resolve({ ...MOCK_STOREKEEPER_REPORT, userId, from, to })
  const params = new URLSearchParams({ from, to })
  return call<StorekeeperReport>(`/reports/storekeeper/${userId}?${params.toString()}`)
}
