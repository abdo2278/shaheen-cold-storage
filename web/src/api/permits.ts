/**
 * The permit register: one permit, its lines, and the list of them.
 */
import { MOCKS_ENABLED, call, fetchAuthed, isMock } from './core'

/**
 * الأذون: the permit as a document, a header and the lines under it.
 *
 * The header does not invent one value for a document that has several: it
 * reports the range of its lines' dates, says "both" when they move in two
 * directions, and names the storekeeper most of the lines came from with the
 * others beside it. The lines stay the truth.
 */
export type PermitDirection = 'inflow' | 'outflow' | 'return' | 'adjustment' | 'reversal'

export type PermitStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'conflict'

export interface PermitRecord {
  id: string
  permitNo: string
  /** The pass number written beside the permit number, when the paper has one. */
  permitPassNo?: string | null
  /** Which number a search matched, when this row came back from a search. */
  matchedOn?: 'permit' | 'pass' | null
  permitYear: number
  permitDate: string | null
  direction: PermitDirection | null
  status: PermitStatus
  receiverName: string | null
  destinationName: string | null
  storekeeperName: string | null
  notes: string | null
  /** Why it was rejected, who decided and when. Kept on the permit. */
  decisionReason?: string | null
  decidedAt?: string | null
  decidedByName?: string | null
  /** The destination row the header names, so an edit starts from what it has. */
  destinationId?: string | null
  /**
   * How much of an approved permit was undone afterwards. A permit has no status
   * of its own for that: the ledger holds it, so the server reads it from there.
   */
  reversedLines?: number
  reversedAt?: string | null
  reversedBy?: string | null
  reversalReason?: string | null
  version: number
  lineCount: number
  qtyTotal: string
  firstLineDate: string | null
  lastLineDate: string | null
  directions: string[]
  storekeepers: string[]
}

export interface PermitLine {
  id: string
  position: number
  batchId: string
  qty: string
  lineDate: string | null
  direction: PermitDirection | null
  chamberCode: string
  itemCode: string
  itemNameAr: string
  productionDate: string | null
  expiryDate: string | null
  conflictCode: string | null
  movementId: string | null
  storekeeperName?: string | null
}

export const MOCK_PERMITS: PermitRecord[] = [
  {
    id: 'pm-q1', permitNo: '88421', permitYear: 2026, permitDate: '2026-12-08', direction: 'outflow',
    status: 'pending', receiverName: 'عميل تجريبي', destinationName: null, storekeeperName: 'storekeeper',
    notes: null, version: 2, lineCount: 2, qtyTotal: '40.000', firstLineDate: '2026-12-08',
    lastLineDate: '2026-12-08', directions: ['outflow'], storekeepers: [],
  },
  {
    id: 'pm-1', permitNo: '1043', permitPassNo: '55117', permitYear: 2026, permitDate: '2026-12-01', direction: 'outflow',
    status: 'draft', receiverName: 'مستلم تجريبي', destinationName: null, storekeeperName: 'admin',
    notes: null, version: 3, lineCount: 3, qtyTotal: '72.500', firstLineDate: '2026-12-01',
    lastLineDate: '2026-12-03', directions: ['outflow'], storekeepers: ['admin'],
  },
  {
    id: 'pm-2', permitNo: '1044', permitYear: 2026, permitDate: '2026-11-20', direction: 'outflow',
    status: 'approved', receiverName: 'عميل تجريبي', destinationName: null, storekeeperName: 'storekeeper',
    notes: null, version: 5, lineCount: 4, qtyTotal: '40.000', firstLineDate: '2026-11-20',
    lastLineDate: '2026-11-24', directions: ['outflow', 'return'], storekeepers: ['storekeeper', 'admin'],
  },
]

export const MOCK_PERMIT_LINES: Record<string, PermitLine[]> = {
  // The permit that waits in the mock queue: two chambers, one document.
  'pm-q1': [
    { id: 'pq-1', position: 1, batchId: 'b-1', qty: '20.000', lineDate: '2026-12-08', direction: 'outflow', chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-11-01', conflictCode: null, movementId: null },
    { id: 'pq-2', position: 2, batchId: 'b-2', qty: '20.000', lineDate: '2026-12-08', direction: 'outflow', chamberCode: 'CH-3', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-02', expiryDate: '2027-03-14', conflictCode: null, movementId: null },
  ],
  'pm-1': [
    { id: 'pl-1', position: 1, batchId: 'b-1', qty: '30.000', lineDate: '2026-12-01', direction: 'outflow', chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-11-01', conflictCode: null, movementId: 'mv-1', storekeeperName: 'storekeeper' },
    { id: 'pl-2', position: 2, batchId: 'b-2', qty: '12.500', lineDate: '2026-12-02', direction: 'outflow', chamberCode: 'CH-2', itemCode: 'BEEF-02', itemNameAr: 'لحم بقري', productionDate: '2026-10-20', expiryDate: '2027-07-20', conflictCode: null, movementId: null },
    { id: 'pl-3', position: 3, batchId: 'b-3', qty: '30.000', lineDate: '2026-12-03', direction: 'outflow', chamberCode: 'CH-3', itemCode: 'FSH-03', itemNameAr: 'سمك فيليه', productionDate: '2026-09-15', expiryDate: '2027-03-15', conflictCode: null, movementId: null },
  ],
  'pm-2': [
    { id: 'pl-4', position: 1, batchId: 'b-1', qty: '40.000', lineDate: '2026-11-20', direction: 'outflow', chamberCode: 'CH-1', itemCode: 'CHK-01', itemNameAr: 'دجاج مجمد', productionDate: '2026-11-01', expiryDate: '2027-11-01', conflictCode: null, movementId: 'mv-1' },
  ],
}

export function toPermit(row: Record<string, unknown>): PermitRecord {
  return {
    id: String(row.id ?? ''),
    permitNo: String(row.permitNo ?? ''),
    permitPassNo: (row.permitPassNo as string | null) ?? null,
    matchedOn: (row.matchedOn as 'permit' | 'pass' | null) ?? null,
    permitYear: Number(row.permitYear ?? 0),
    // A permit recorded through the old submission path has no date on its
    // header, but its lines are dated by the ledger. Showing nothing there made a
    // real dispatch look like an empty draft.
    permitDate: (row.permitDate as string | null) ?? (row.firstLineDate as string | null) ?? null,
    direction: (row.direction as PermitDirection | null) ?? null,
    status: (row.status as PermitStatus) ?? 'draft',
    receiverName: (row.receiverName as string | null) ?? null,
    destinationName: (row.destinationName as string | null) ?? null,
    storekeeperName: (row.storekeeperName as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    decisionReason: (row.decisionReason as string | null) ?? null,
    decidedAt: (row.decidedAt as string | null) ?? null,
    decidedByName: (row.decidedByName as string | null) ?? null,
    destinationId: (row.destinationId as string | null) ?? null,
    reversedLines: Number(row.reversedLines ?? 0),
    reversedAt: (row.reversedAt as string | null) ?? null,
    reversedBy: (row.reversedBy as string | null) ?? null,
    reversalReason: (row.reversalReason as string | null) ?? null,
    version: Number(row.version ?? 1),
    lineCount: Number(row.lineCount ?? 0),
    qtyTotal: String(row.qtyTotal ?? '0'),
    firstLineDate: (row.firstLineDate as string | null) ?? null,
    lastLineDate: (row.lastLineDate as string | null) ?? null,
    directions: Array.isArray(row.directions) ? (row.directions as string[]) : [],
    storekeepers: Array.isArray(row.storekeepers) ? (row.storekeepers as string[]) : [],
  }
}

export const fetchPermits = (
  query: {
    search?: string
    status?: string
    year?: number
    /** The permit date range, inclusive, and the direction of the stock. */
    from?: string
    to?: string
    direction?: string
    /** 1-based page; the register is 30 to a page. */
    page?: number
  } = {},
) => {
  const pageSize = 30
  if (MOCKS_ENABLED && isMock()) {
    const needle = (query.search ?? '').trim()
    const matched = MOCK_PERMITS.filter(
      (row) => needle === '' || row.permitNo.includes(needle) || (row.permitPassNo ?? '').includes(needle),
    ).map((row) => ({
      ...row,
      matchedOn: needle === '' ? null : row.permitNo.includes(needle) ? ('permit' as const) : ('pass' as const),
    }))
    const page = query.page ?? 1
    return Promise.resolve({
      rows: matched.slice((page - 1) * pageSize, page * pageSize),
      total: matched.length,
      page,
      pageSize,
    })
  }
  const params = new URLSearchParams()
  if (query.search !== undefined && query.search.trim() !== '') params.set('search', query.search.trim())
  if (query.status !== undefined) params.set('status', query.status)
  if (query.year !== undefined) params.set('year', String(query.year))
  if (query.from !== undefined && query.from !== '') params.set('from', query.from)
  if (query.to !== undefined && query.to !== '') params.set('to', query.to)
  if (query.direction !== undefined && query.direction !== '') params.set('direction', query.direction)
  params.set('page', String(query.page ?? 1))
  params.set('limit', String(pageSize))
  const qs = params.toString()
  return call<{
    data?: Array<Record<string, unknown>>
    total?: number
    page?: number
    pageSize?: number
  }>(`/permits?${qs}`).then((body) => ({
    rows: (body.data ?? []).map(toPermit),
    total: Number(body.total ?? 0),
    page: Number(body.page ?? query.page ?? 1),
    pageSize: Number(body.pageSize ?? pageSize),
  }))
}

export const fetchPermit = (id: string) => {
  if (MOCKS_ENABLED && isMock()) {
    return Promise.resolve({
      permit: MOCK_PERMITS.find((row) => row.id === id) ?? MOCK_PERMITS[0]!,
      lines: MOCK_PERMIT_LINES[id] ?? [],
    })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>(`/permits/${id}`).then(
    (body) => ({
      permit: toPermit(body.permit),
      lines: (body.lines ?? []).map((row) => ({
        id: String(row.id ?? ''),
        position: Number(row.position ?? 0),
        batchId: String(row.batchId ?? ''),
        qty: String(row.qty ?? '0'),
        lineDate: (row.lineDate as string | null) ?? null,
        direction: (row.direction as PermitDirection | null) ?? null,
        chamberCode: String(row.chamberCode ?? ''),
        itemCode: String(row.itemCode ?? ''),
        itemNameAr: String(row.itemNameAr ?? ''),
        productionDate: (row.productionDate as string | null) ?? null,
        expiryDate: (row.expiryDate as string | null) ?? null,
        conflictCode: (row.conflictCode as string | null) ?? null,
        movementId: (row.movementId as string | null) ?? null,
        storekeeperName: (row.storekeeperName as string | null) ?? null,
      })),
    }),
  )
}

function toPermitLine(row: Record<string, unknown>): PermitLine {
  return {
    id: String(row.id ?? ''),
    position: Number(row.position ?? 0),
    batchId: String(row.batchId ?? ''),
    qty: String(row.qty ?? '0'),
    lineDate: (row.lineDate as string | null) ?? null,
    direction: (row.direction as PermitDirection | null) ?? null,
    chamberCode: String(row.chamberCode ?? ''),
    itemCode: String(row.itemCode ?? ''),
    itemNameAr: String(row.itemNameAr ?? ''),
    productionDate: (row.productionDate as string | null) ?? null,
    expiryDate: (row.expiryDate as string | null) ?? null,
    conflictCode: (row.conflictCode as string | null) ?? null,
    movementId: (row.movementId as string | null) ?? null,
    storekeeperName: (row.storekeeperName as string | null) ?? null,
  }
}

export type PermitDetailBody = { permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }

export function toPermitDetail(body: PermitDetailBody): { permit: PermitRecord; lines: PermitLine[] } {
  return { permit: toPermit(body.permit), lines: (body.lines ?? []).map(toPermitLine) }
}

export interface PermitAttachment {
  id: string
  kind: string
  mimeType: string
  byteSize: number
  sha256: string
  uploadedAt: string
}

export async function fetchPermitAttachments(permitId: string): Promise<PermitAttachment[]> {
  if (MOCKS_ENABLED && isMock()) return []
  const body = await call<{ data: PermitAttachment[] }>(`/permits/${encodeURIComponent(permitId)}/attachments`)
  return body.data ?? []
}

export async function uploadPermitAttachment(permitId: string, file: File): Promise<PermitAttachment> {
  if (MOCKS_ENABLED && isMock()) {
    return {
      id: 'mock-scan',
      kind: 'permit_scan',
      mimeType: file.type || 'image/jpeg',
      byteSize: file.size,
      sha256: 'mock',
      uploadedAt: new Date().toISOString(),
    }
  }
  const form = new FormData()
  form.append('file', file, file.name)
  const response = await fetchAuthed(`/permits/${encodeURIComponent(permitId)}/attachments`, {
    method: 'POST',
    body: form,
  })
  if (!response.ok) {
    throw new Error(`Permit attachment upload failed (${response.status})`)
  }
  return (await response.json()) as PermitAttachment
}

export async function fetchPermitAttachmentBlob(permitId: string, attachmentId: string): Promise<Blob> {
  const response = await fetchAuthed(
    `/permits/${encodeURIComponent(permitId)}/attachments/${encodeURIComponent(attachmentId)}`,
  )
  if (!response.ok) {
    throw new Error(`Attachment fetch failed (${response.status})`)
  }
  return await response.blob()
}
