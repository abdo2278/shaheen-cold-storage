/**
 * Chambers: the rooms, what each one holds, and the movements through it.
 */
import { MOCKS_ENABLED, call, isMock } from './core'

export interface Chamber {
  id: string
  code: string
  nameAr: string
}

export const fetchChambers = () =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve([
        { id: 'w-3', code: 'CH-3', nameAr: 'عنبر 3' },
        { id: 'w-5', code: 'CH-5', nameAr: 'عنبر 5' },
        { id: 'w-7', code: 'CH-7', nameAr: 'عنبر 7' },
      ])
    : call<Array<Record<string, unknown>>>('/warehouses').then((rows) =>
        (Array.isArray(rows) ? rows : ((rows as { data?: Array<Record<string, unknown>> }).data ?? [])).map(
          (row) => ({
            id: String(row.id ?? ''),
            code: String(row.code ?? ''),
            nameAr: String(row.nameAr ?? row.name_ar ?? row.code ?? ''),
          }),
        ),
      )

/* ------------------------------------------------------------------ *
 * Chambers: the list, what one chamber holds now, and its history.
 * ------------------------------------------------------------------ */

export interface ChamberRow {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  supervisorName: string | null
  isActive: boolean
  sortOrder: number
}

export interface ChamberItem {
  itemId: string
  itemCode: string
  itemNameAr: string
  cartons: string
  batches: number
  nearestExpiry: string | null
  bands: Record<string, string>
}

export interface ChamberTotals {
  cartons: string
  items: number
  batches: number
  bands: Record<string, string>
}

export interface ChamberContents {
  warehouse: ChamberRow
  totals: ChamberTotals
  items: ChamberItem[]
}

export interface ChamberMovement {
  id: string
  movementNo: string | null
  movementDate: string
  type: string
  qty: string
  qtyDelta: string
  itemCode: string
  itemNameAr: string
  storekeeperName: string | null
  permitNo: string | null
  permitYear: number | null
}

const MOCK_CHAMBER_ROWS: ChamberRow[] = [
  { id: 'w-3', code: 'CH-3', nameAr: 'عنبر ٣', nameEn: 'Chamber 3', supervisorName: null, isActive: true, sortOrder: 1 },
  { id: 'w-5', code: 'CH-5', nameAr: 'عنبر ٥', nameEn: 'Chamber 5', supervisorName: null, isActive: true, sortOrder: 2 },
  { id: 'w-9', code: 'CH-9', nameAr: 'عنبر ٩', nameEn: 'Chamber 9', supervisorName: null, isActive: true, sortOrder: 3 },
  { id: 'w-1', code: 'CH-1', nameAr: 'عنبر ١', nameEn: 'Chamber 1', supervisorName: null, isActive: false, sortOrder: 4 },
]

const MOCK_CHAMBER_CONTENTS: Record<string, ChamberContents> = {
  'w-3': {
    warehouse: MOCK_CHAMBER_ROWS[0]!,
    totals: { cartons: '240.000', items: 2, batches: 3, bands: { ok: '210.000', orange: '30.000' } },
    items: [
      {
        itemId: 'it-1',
        itemCode: 'CHK-01',
        itemNameAr: 'دجاج مجمد',
        cartons: '210.000',
        batches: 2,
        nearestExpiry: '2026-12-20',
        bands: { ok: '180.000', orange: '30.000' },
      },
      {
        itemId: 'it-2',
        itemCode: 'BEEF-02',
        itemNameAr: 'لحم بقري',
        cartons: '30.000',
        batches: 1,
        nearestExpiry: '2026-12-20',
        bands: { ok: '30.000' },
      },
    ],
  },
  'w-5': {
    warehouse: MOCK_CHAMBER_ROWS[1]!,
    totals: { cartons: '90.000', items: 1, batches: 1, bands: { ok: '90.000' } },
    items: [
      {
        itemId: 'it-2',
        itemCode: 'BEEF-02',
        itemNameAr: 'لحم بقري',
        cartons: '90.000',
        batches: 1,
        nearestExpiry: '2027-01-20',
        bands: { ok: '90.000' },
      },
    ],
  },
  'w-9': {
    warehouse: MOCK_CHAMBER_ROWS[2]!,
    totals: { cartons: '0.000', items: 0, batches: 0, bands: {} },
    items: [],
  },
  'w-1': {
    warehouse: MOCK_CHAMBER_ROWS[3]!,
    totals: { cartons: '252.000', items: 1, batches: 2, bands: { ok: '252.000' } },
    items: [
      {
        itemId: 'it-1',
        itemCode: 'CHK-01',
        itemNameAr: 'دجاج مجمد',
        cartons: '252.000',
        batches: 2,
        nearestExpiry: '2027-01-05',
        bands: { ok: '252.000' },
      },
    ],
  },
}

const MOCK_CHAMBER_MOVEMENTS: Record<string, ChamberMovement[]> = {
  'w-3': [
    {
      id: 'm-3',
      movementNo: 'M-1043',
      movementDate: '2026-12-07',
      type: 'outflow',
      qty: '30.000',
      qtyDelta: '-30.000',
      itemCode: 'CHK-01',
      itemNameAr: 'دجاج مجمد',
      storekeeperName: 'مستلم ٢ (تجريبي)',
      permitNo: '1043',
      permitYear: 2026,
    },
    {
      id: 'm-2',
      movementNo: 'M-1041',
      movementDate: '2026-12-05',
      type: 'inflow',
      qty: '120.000',
      qtyDelta: '120.000',
      itemCode: 'CHK-01',
      itemNameAr: 'دجاج مجمد',
      storekeeperName: 'أمين المخزن (تجريبي)',
      permitNo: null,
      permitYear: null,
    },
  ],
}

export const fetchChamberRows = () =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(
        MOCK_CHAMBER_ROWS.map((row) => ({
          ...row,
          totals: MOCK_CHAMBER_CONTENTS[row.id]?.totals ?? { cartons: '0.000', items: 0, batches: 0, bands: {} },
        })),
      )
    : call<{ data?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>('/warehouses').then(
        (rows) => {
          const list = Array.isArray(rows) ? rows : (rows.data ?? [])
          return list.map((row) => ({
            id: String(row.id ?? ''),
            code: String(row.code ?? ''),
            nameAr: String(row.nameAr ?? ''),
            nameEn: (row.nameEn as string | null) ?? null,
            supervisorName: (row.supervisorName as string | null) ?? null,
            isActive: Boolean(row.isActive ?? true),
            sortOrder: Number(row.sortOrder ?? 0),
            // The server already sends each chamber's cartons, item count and
            // batch count. Dropping them here is why the list read "—" and "0
            // فيها مخزون" while the same chamber's detail pane showed thousands.
            totals: row.totals as
              | { cartons: string; items: number; batches: number; bands: Record<string, string> }
              | undefined,
          }))
        },
      )

export const fetchChamberContents = (id: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(MOCK_CHAMBER_CONTENTS[id] ?? MOCK_CHAMBER_CONTENTS['w-9']!)
    : call<ChamberContents>(`/warehouses/${id}/contents`)

export const fetchChamberMovements = (id: string, limit = 8) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(MOCK_CHAMBER_MOVEMENTS[id] ?? [])
    : call<{ data: ChamberMovement[] }>(`/warehouses/${id}/movements?limit=${limit}`).then((body) => body.data)

export const createChamber = (body: { code: string; nameAr: string; nameEn?: string; sortOrder?: number }) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({ id: `w-${Date.now()}`, code: body.code, nameAr: body.nameAr, nameEn: body.nameEn ?? null, supervisorName: null, isActive: true, sortOrder: body.sortOrder ?? 0 })
    : call<ChamberRow>('/warehouses', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

export const updateChamber = (id: string, patch: { nameAr?: string; nameEn?: string; isActive?: boolean; sortOrder?: number }) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(MOCK_CHAMBER_ROWS.find((row) => row.id === id) ?? MOCK_CHAMBER_ROWS[0]!)
    : call<ChamberRow>(`/warehouses/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      })
