/**
 * The two lookup lists the item screens pick from: destinations and
 * categories.
 */
import { MOCKS_ENABLED, call, isMock } from './core'

/** A destination: where the goods went, as one row the admin curates. */
export interface DestinationRecord {
  id: string
  nameAr: string
  nameEn: string | null
  isActive: boolean
  /** How many movements already name it, which is why it is retired, not deleted. */
  movementCount: number
}

const MOCK_DESTINATIONS: DestinationRecord[] = [
  { id: 'dst-1', nameAr: 'محمد عبد الرحمن', nameEn: 'Mohamed Abdelrahman', isActive: true, movementCount: 12 },
  { id: 'dst-2', nameAr: 'سوق العبور', nameEn: 'Obour market', isActive: true, movementCount: 7 },
  { id: 'dst-3', nameAr: 'محل قديم', nameEn: null, isActive: false, movementCount: 3 },
]

/**
 * @param active `true` is the list a form offers; nothing is the admin's list,
 *        retired destinations included.
 */
export const fetchDestinations = (active?: boolean): Promise<DestinationRecord[]> =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve(active === undefined ? MOCK_DESTINATIONS : MOCK_DESTINATIONS.filter((row) => row.isActive === active))
    : call<{ data?: Array<Record<string, unknown>> }>(
        `/destinations${active === undefined ? '' : `?active=${active ? 'true' : 'false'}`}`,
      ).then((body) =>
        (body.data ?? []).map((row) => ({
          id: String(row.id ?? ''),
          nameAr: String(row.nameAr ?? ''),
          nameEn: (row.nameEn as string | null) ?? null,
          isActive: Boolean(row.isActive ?? true),
          movementCount: Number(row.movementCount ?? 0),
        })),
      )

/** Adds a category. A fresh install has none, and items cannot be made without one. */
export const createDestination = (input: { nameAr: string; nameEn?: string }) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({})
    : call<unknown>('/destinations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      })

export const updateDestination = (
  id: string,
  patch: { nameAr?: string; nameEn?: string | null; isActive?: boolean },
) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({})
    : call<unknown>(`/destinations/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      })

export const createCategory = (nameAr: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({})
    : call<unknown>('/categories', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nameAr }),
      })
