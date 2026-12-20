/**
 * Items and their shelf life: the list, one item's page, and the writes.
 */
import { MOCKS_ENABLED, call, isMock } from './core'

/**
 * الأصناف: the list an admin curates, and the one place a shelf life changes.
 *
 * A shelf-life change never edits a batch that already exists. The server keeps
 * versions with an effective date and every batch keeps the months it was made
 * with, so this posts a new version instead of writing a field.
 */
export interface ItemRecord {
  id: string
  code: string
  nameAr: string
  nameEn: string | null
  unit: string
  isActive: boolean
  categoryId: string
  categoryNameAr: string
  shelfLifeMonths: number | null
  shelfLifeEffectiveFrom: string | null
  /** Cartons. Null means the bell does not watch this item. */
  minQty?: number | null
}

export interface CategoryRecord {
  id: string
  nameAr: string
  nameEn: string | null
  isActive: boolean
}

export interface ShelfLifeVersion {
  id: string
  months: number
  effectiveFrom: string
  reason: string
  createdByName: string
  createdAt: string
}

const MOCK_CATEGORIES: CategoryRecord[] = [
  { id: 'cat-1', nameAr: 'دواجن', nameEn: 'Poultry', isActive: true },
  { id: 'cat-2', nameAr: 'لحوم', nameEn: 'Meat', isActive: true },
  { id: 'cat-3', nameAr: 'أسماك', nameEn: 'Fish', isActive: true },
  { id: 'cat-4', nameAr: 'خضروات', nameEn: 'Vegetables', isActive: true },
]

const MOCK_ITEM_ROWS: ItemRecord[] = [
  { id: 'it-1', code: 'CHK-01', nameAr: 'دجاج مجمد', nameEn: 'Frozen chicken', unit: 'كرتونة', isActive: true, categoryId: 'cat-1', categoryNameAr: 'دواجن', shelfLifeMonths: 12, shelfLifeEffectiveFrom: '2026-01-01' },
  { id: 'it-2', code: 'BEEF-02', nameAr: 'لحم بقري', nameEn: 'Beef', unit: 'كرتونة', isActive: true, categoryId: 'cat-2', categoryNameAr: 'لحوم', shelfLifeMonths: 9, shelfLifeEffectiveFrom: '2026-02-15' },
  { id: 'it-3', code: 'FSH-03', nameAr: 'سمك فيليه', nameEn: 'Fish fillet', unit: 'كرتونة', isActive: true, categoryId: 'cat-3', categoryNameAr: 'أسماك', shelfLifeMonths: 6, shelfLifeEffectiveFrom: '2025-11-01' },
  { id: 'it-4', code: 'POT-04', nameAr: 'بطاطس مجمدة', nameEn: 'Frozen potatoes', unit: 'كرتونة', isActive: true, categoryId: 'cat-4', categoryNameAr: 'خضروات', shelfLifeMonths: 18, shelfLifeEffectiveFrom: '2026-03-01' },
  { id: 'it-5', code: 'ONI-05', nameAr: 'بصل مفروم', nameEn: 'Chopped onion', unit: 'كرتونة', isActive: false, categoryId: 'cat-4', categoryNameAr: 'خضروات', shelfLifeMonths: 12, shelfLifeEffectiveFrom: '2025-09-10' },
  { id: 'it-6', code: 'SHP-06', nameAr: 'لحم ضأن', nameEn: 'Lamb', unit: 'كرتونة', isActive: true, categoryId: 'cat-2', categoryNameAr: 'لحوم', shelfLifeMonths: null, shelfLifeEffectiveFrom: null },
]

const MOCK_SHELF_LIFE: Record<string, ShelfLifeVersion[]> = {
  'it-1': [
    { id: 'sl-3', months: 12, effectiveFrom: '2026-01-01', reason: 'قرار المورد للموسم الجديد', createdByName: 'admin', createdAt: '2026-01-01T08:00:00Z' },
    { id: 'sl-2', months: 9, effectiveFrom: '2025-06-01', reason: 'أول تسجيل للصنف', createdByName: 'admin', createdAt: '2025-06-01T08:00:00Z' },
  ],
  'it-2': [
    { id: 'sl-4', months: 9, effectiveFrom: '2026-02-15', reason: 'تحديث بطاقة الصنف', createdByName: 'admin', createdAt: '2026-02-15T09:30:00Z' },
  ],
}

function toItemRecord(row: Record<string, unknown>): ItemRecord {
  const months = row.shelfLifeMonths
  return {
    id: String(row.id ?? ''),
    code: String(row.code ?? ''),
    nameAr: String(row.nameAr ?? ''),
    nameEn: (row.nameEn as string | null) ?? null,
    unit: String(row.unit ?? 'كرتونة'),
    isActive: Boolean(row.isActive ?? true),
    categoryId: String(row.categoryId ?? ''),
    categoryNameAr: String(row.categoryNameAr ?? ''),
    shelfLifeMonths: months === null || months === undefined ? null : Number(months),
    shelfLifeEffectiveFrom: (row.shelfLifeEffectiveFrom as string | null) ?? null,
    minQty: row.minQty === null || row.minQty === undefined ? null : Number(row.minQty),
  }
}

function toVersion(row: Record<string, unknown>): ShelfLifeVersion {
  return {
    id: String(row.id ?? ''),
    months: Number(row.months ?? 0),
    effectiveFrom: String(row.effectiveFrom ?? ''),
    reason: String(row.reason ?? ''),
    createdByName: String(row.createdByName ?? ''),
    createdAt: String(row.createdAt ?? ''),
  }
}

export const fetchCategories = () =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(MOCK_CATEGORIES)
    : call<{ data?: Array<Record<string, unknown>> }>('/categories').then((body) =>
        (body.data ?? []).map((row) => ({
          id: String(row.id ?? ''),
          nameAr: String(row.nameAr ?? ''),
          nameEn: (row.nameEn as string | null) ?? null,
          isActive: Boolean(row.isActive ?? true),
        })),
      )

export const fetchItems = (
  query: { search?: string; categoryId?: string; active?: boolean; limit?: number } = {},
) => {
  if (MOCKS_ENABLED && isMock()) {
    const needle = (query.search ?? '').trim().toLowerCase()
    return Promise.resolve(
      MOCK_ITEM_ROWS.filter(
        (row) =>
          (query.active === undefined || row.isActive === query.active) &&
          (query.categoryId === undefined || row.categoryId === query.categoryId) &&
          (needle === '' ||
            row.nameAr.toLowerCase().includes(needle) ||
            row.code.toLowerCase().includes(needle) ||
            (row.nameEn ?? '').toLowerCase().includes(needle)),
      ),
    )
  }
  const params = new URLSearchParams({ limit: String(query.limit ?? 200) })
  if (query.search !== undefined && query.search.trim() !== '') params.set('search', query.search.trim())
  if (query.categoryId !== undefined) params.set('categoryId', query.categoryId)
  return call<{ data?: Array<Record<string, unknown>> }>(`/items?${params.toString()}`).then((body) =>
    (body.data ?? []).map(toItemRecord),
  )
}

/**
 * One page of the items list, with the count his filters match.
 *
 * The list used to come back whole with a limit of 200, which is fine until the
 * catalogue grows past it and rows disappear with nothing on screen saying so.
 * The screen pages at 30, the way he asked for the permits list.
 */
export interface ItemPage {
  rows: ItemRecord[]
  total: number
}

export const fetchItemPage = (
  query: {
    search?: string
    categoryId?: string
    active?: boolean
    limit?: number
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page?: number
  } = {},
): Promise<ItemPage> => {
  if (MOCKS_ENABLED && isMock()) {
    const needle = (query.search ?? '').trim().toLowerCase()
    const matching = MOCK_ITEM_ROWS.filter(
      (row) =>
        (query.active === undefined || row.isActive === query.active) &&
        (query.categoryId === undefined || row.categoryId === query.categoryId) &&
        (needle === '' ||
          row.nameAr.toLowerCase().includes(needle) ||
          row.code.toLowerCase().includes(needle) ||
          (row.nameEn ?? '').toLowerCase().includes(needle)),
    )
    const limit = query.limit ?? 30
    const page = query.page ?? 1
    return Promise.resolve({
      rows: matching.slice((page - 1) * limit, page * limit),
      total: matching.length,
    })
  }
  const params = new URLSearchParams({
    limit: String(query.limit ?? 30),
    page: String(query.page ?? 1),
  })
  if (query.search !== undefined && query.search.trim() !== '') params.set('search', query.search.trim())
  if (query.categoryId !== undefined) params.set('categoryId', query.categoryId)
  if (query.active !== undefined) params.set('active', query.active ? 'true' : 'false')
  return call<{
    data?: Array<Record<string, unknown>>
    page?: { total?: number }
  }>(`/items?${params.toString()}`).then((body) => ({
    rows: (body.data ?? []).map(toItemRecord),
    total: body.page?.total ?? 0,
  }))
}

/** The server's own maximum page for items. */
export const ITEM_PAGE_LIMIT = 200

/** Twenty-five pages is five thousand items; past that a picker needs a search. */
export const ITEM_MAX_PAGES = 25

/**
 * Every item the filters match, a page at a time.
 *
 * A picker used to ask for `?items?limit=200` and take what came back, so past
 * two hundred catalogue items the two-hundred-and-first was simply not offered
 * in dispatch or on an inbound line, with nothing on screen saying so. The count
 * the same request carries is what makes the sweep terminate and what lets the
 * screen say "showing X of Y" instead of lying.
 */
export interface ItemSweep {
  rows: ItemRecord[]
  /** How many items the same filters match, as the server counts them. */
  total: number
  complete: boolean
}

export async function fetchItemSweep(
  query: { search?: string; categoryId?: string; active?: boolean } = {},
  options: { pageLimit?: number; maxPages?: number } = {},
): Promise<ItemSweep> {
  const pageLimit = options.pageLimit ?? ITEM_PAGE_LIMIT
  const maxPages = options.maxPages ?? ITEM_MAX_PAGES
  const rows: ItemRecord[] = []
  let total = 0
  for (let page = 1; page <= maxPages; page += 1) {
    const answer = await fetchItemPage({ ...query, limit: pageLimit, page })
    total = Math.max(total, answer.total)
    rows.push(...answer.rows)
    // A short page is the last page, whatever the count says: the rows are the
    // truth, and a wrong count must not send this into another request.
    if (answer.rows.length < pageLimit) return { rows, total, complete: true }
    if (rows.length >= total) return { rows, total, complete: true }
  }
  return { rows, total, complete: rows.length >= total }
}

export const fetchItemDetail = (id: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({
        item: MOCK_ITEM_ROWS.find((row) => row.id === id) ?? MOCK_ITEM_ROWS[0]!,
        shelfLife: MOCK_SHELF_LIFE[id] ?? [],
      })
    : call<{ item: Record<string, unknown>; shelfLife?: Array<Record<string, unknown>> }>(`/items/${id}`).then(
        (body) => ({
          item: toItemRecord(body.item),
          shelfLife: (body.shelfLife ?? []).map(toVersion),
        }),
      )

export const createItem = (body: {
  code: string
  nameAr: string
  nameEn?: string
  categoryId: string
  shelfLifeMonths: number
  effectiveFrom?: string
}) => {
  if (MOCKS_ENABLED && isMock()) {
    const category = MOCK_CATEGORIES.find((row) => row.id === body.categoryId) ?? MOCK_CATEGORIES[0]!
    const created: ItemRecord = {
      id: `it-${Date.now()}`,
      code: body.code,
      nameAr: body.nameAr,
      nameEn: body.nameEn ?? null,
      unit: 'كرتونة',
      isActive: true,
      categoryId: category.id,
      categoryNameAr: category.nameAr,
      shelfLifeMonths: body.shelfLifeMonths,
      shelfLifeEffectiveFrom: body.effectiveFrom ?? null,
    }
    MOCK_ITEM_ROWS.unshift(created)
    MOCK_SHELF_LIFE[created.id] = [
      {
        id: `sl-${Date.now()}`,
        months: body.shelfLifeMonths,
        effectiveFrom: body.effectiveFrom ?? '',
        reason: 'أول تسجيل للصنف',
        createdByName: 'admin',
        createdAt: new Date().toISOString(),
      },
    ]
    return Promise.resolve({ item: created, shelfLife: MOCK_SHELF_LIFE[created.id]! })
  }
  return call<{ item: Record<string, unknown>; shelfLife?: Array<Record<string, unknown>> }>('/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((result) => ({ item: toItemRecord(result.item), shelfLife: (result.shelfLife ?? []).map(toVersion) }))
}

export const updateItem = (
  id: string,
  patch: {
    nameAr?: string
    nameEn?: string | null
    categoryId?: string
    isActive?: boolean
    minQty?: number | null
  },
) => {
  if (MOCKS_ENABLED && isMock()) {
    const row = MOCK_ITEM_ROWS.find((entry) => entry.id === id)
    if (row !== undefined) {
      if (patch.nameAr !== undefined) row.nameAr = patch.nameAr
      if (patch.nameEn !== undefined) row.nameEn = patch.nameEn
      if (patch.isActive !== undefined) row.isActive = patch.isActive
      if (patch.minQty !== undefined) row.minQty = patch.minQty
      if (patch.categoryId !== undefined) {
        row.categoryId = patch.categoryId
        row.categoryNameAr = MOCK_CATEGORIES.find((c) => c.id === patch.categoryId)?.nameAr ?? row.categoryNameAr
      }
    }
    return Promise.resolve(row ?? MOCK_ITEM_ROWS[0]!)
  }
  return call<Record<string, unknown>>(`/items/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  }).then(toItemRecord)
}

export const addShelfLife = (id: string, body: { months: number; effectiveFrom: string; reason: string }) => {
  if (MOCKS_ENABLED && isMock()) {
    const row = MOCK_ITEM_ROWS.find((entry) => entry.id === id)
    if (row !== undefined) {
      row.shelfLifeMonths = body.months
      row.shelfLifeEffectiveFrom = body.effectiveFrom
    }
    const versions = [
      {
        id: `sl-${Date.now()}`,
        months: body.months,
        effectiveFrom: body.effectiveFrom,
        reason: body.reason,
        createdByName: 'admin',
        createdAt: new Date().toISOString(),
      },
      ...(MOCK_SHELF_LIFE[id] ?? []),
    ]
    MOCK_SHELF_LIFE[id] = versions
    return Promise.resolve(versions)
  }
  return call<{ data?: Array<Record<string, unknown>> }>(`/items/${id}/shelf-life`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((result) => (result.data ?? []).map(toVersion))
}

/** One item, everything about it: chambers, batches, movements. */
export interface ItemPageBody {
  item: { id: string; code: string; nameAr: string; nameEn: string | null; categoryName: string; unit: string }
  from: string | null
  to: string | null
  chambers: Array<{ warehouseId: string; code: string; nameAr: string; qty: number; batchCount: number }>
  batches: Array<{ batchId: string; chamberCode: string; productionDate: string; expiryDate: string; qty: number; daysRemaining: number; band: string }>
  movements: Array<{
    id: string
    movementDate: string
    type: string
    qty: number
    qtyDelta: number
    chamberCode: string
    productionDate: string
    expiryDate: string
    permitNo: string | null
    /** The permit this movement came from, so the row can open it. */
    permitId: string | null
    destinationName: string | null
    reason: string | null
  }>
  totals: { qty: number; batches: number; chambers: number }
}

/**
 * One item's page for the mock: the same shape the server answers with, built
 * from the fixtures above so the screen can be opened, screenshotted and read
 * by a screen reader without a database. It answers for any id, because the
 * mock has no ids of its own for the detail call.
 */
const MOCK_ITEM_PAGE: ItemPageBody = {
  item: { id: 'it-1', code: 'CHK-01', nameAr: 'دجاج مجمد', nameEn: 'Frozen chicken', categoryName: 'دواجن', unit: 'كرتونة' },
  from: null,
  to: null,
  chambers: [
    { warehouseId: 'w-3', code: 'CH-3', nameAr: 'عنبر ٣', qty: 173, batchCount: 2 },
    { warehouseId: 'w-1', code: 'CH-1', nameAr: 'عنبر ١', qty: 252, batchCount: 2 },
  ],
  batches: [
    { batchId: 'bt-1', chamberCode: 'CH-3', productionDate: '2026-11-01', expiryDate: '2027-11-01', qty: 180, daysRemaining: 318, band: 'green' },
    { batchId: 'bt-2', chamberCode: 'CH-3', productionDate: '2025-12-20', expiryDate: '2026-12-20', qty: -7, daysRemaining: 2, band: 'red' },
    { batchId: 'bt-5', chamberCode: 'CH-1', productionDate: '2026-11-01', expiryDate: '2027-11-01', qty: 240, daysRemaining: 318, band: 'green' },
    { batchId: 'bt-6', chamberCode: 'CH-1', productionDate: '2026-01-05', expiryDate: '2027-01-05', qty: 12, daysRemaining: 18, band: 'red' },
  ],
  movements: [
    {
      id: 'mv-1', movementDate: '2026-12-01', type: 'outflow', qty: 30, qtyDelta: -30,
      chamberCode: 'CH-1', productionDate: '2026-11-01', expiryDate: '2027-11-01',
      permitNo: '1043', permitId: 'pm-1', destinationName: 'مستلم تجريبي', reason: null,
    },
    {
      id: 'mv-2', movementDate: '2026-11-24', type: 'return', qty: 5, qtyDelta: 5,
      chamberCode: 'CH-3', productionDate: '2026-11-01', expiryDate: '2027-11-01',
      permitNo: '1044', permitId: 'pm-2', destinationName: 'عميل تجريبي', reason: null,
    },
    {
      id: 'mv-3', movementDate: '2026-11-20', type: 'adjustment', qty: 2, qtyDelta: -2,
      chamberCode: 'CH-1', productionDate: '2026-01-05', expiryDate: '2027-01-05',
      permitNo: null, permitId: null, destinationName: null, reason: 'تسوية جرد',
    },
  ],
  totals: { qty: 425, batches: 4, chambers: 2 },
}

export async function fetchItemOverview(id: string, from?: string, to?: string): Promise<ItemPageBody> {
  if (MOCKS_ENABLED && isMock()) return MOCK_ITEM_PAGE
  const query = new URLSearchParams()
  if (from !== undefined) query.set('from', from)
  if (to !== undefined) query.set('to', to)
  const tail = query.toString() === '' ? '' : `?${query.toString()}`
  return call<ItemPageBody>(`/items/${id}/detail${tail}`)
}
