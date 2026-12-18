/**
 * The accounts and what each one did.
 */
import { MOCKS_ENABLED, call, isMock } from './core'
import type { Role } from './core'

// ---------------------------------------------------------------------------
// Accounts (plan section 7.5). The API has had these endpoints since phase 1;
// until now the only way to create an account was the script.
// ---------------------------------------------------------------------------

export interface UserRow {
  id: string
  username: string
  fullName: string
  role: Role
  isActive: boolean
  mustChangePassword: boolean
  lockedUntil: string | null
  warehouses: Array<{ id: string; code: string; nameAr: string }>
}

export interface UserActivity {
  movements: number
  approvals: number
  lastSeenAt: string | null
  lastLoginAt: string | null
}

const MOCK_USERS: UserRow[] = [
  {
    id: 'u-1',
    username: 'sara.demo',
    fullName: 'سارة ع. (تجريبي)',
    role: 'admin',
    isActive: true,
    mustChangePassword: false,
    lockedUntil: null,
    warehouses: [],
  },
  {
    id: 'u-2',
    username: 'store1',
    fullName: 'محمد س. (تجريبي)',
    role: 'storekeeper',
    isActive: true,
    mustChangePassword: false,
    lockedUntil: null,
    warehouses: [
      { id: 'w-3', code: 'CH-3', nameAr: 'عنبر 3' },
      { id: 'w-5', code: 'CH-5', nameAr: 'عنبر 5' },
    ],
  },
  {
    id: 'u-3',
    username: 'store2',
    fullName: 'هدى ف. (تجريبي)',
    role: 'storekeeper',
    isActive: false,
    mustChangePassword: true,
    lockedUntil: null,
    warehouses: [{ id: 'w-7', code: 'CH-7', nameAr: 'عنبر 7' }],
  },
  {
    id: 'u-4',
    username: 'viewer.demo',
    fullName: 'كريم ن. (تجريبي)',
    role: 'viewer',
    isActive: true,
    mustChangePassword: false,
    lockedUntil: null,
    warehouses: [],
  },
]

/**
 * One page of the users list, with the count his filters match.
 *
 * The list used to ask for 100 in one go, so the hundred-and-first account
 * would have vanished with nothing on screen saying so. The screen pages at 30.
 */
export const fetchUsers = (
  params: {
    role?: Role
    active?: boolean
    search?: string
    limit?: number
    /** Which page of the list, counted from 1. The screen pages at 30. */
    page?: number
  } = {},
): Promise<{ data: UserRow[]; page: { total: number } }> => {
  if (MOCKS_ENABLED && isMock()) {
    const matching = MOCK_USERS.filter(
      (row) =>
        (params.role === undefined || row.role === params.role) &&
        (params.active === undefined || row.isActive === params.active) &&
        (params.search === undefined ||
          row.fullName.includes(params.search) ||
          row.username.includes(params.search.toLowerCase())),
    )
    const limit = params.limit ?? 30
    const page = params.page ?? 1
    return Promise.resolve({
      data: matching.slice((page - 1) * limit, page * limit),
      page: { total: matching.length },
    })
  }
  const search = new URLSearchParams({
    limit: String(params.limit ?? 30),
    page: String(params.page ?? 1),
  })
  if (params.role) search.set('role', params.role)
  if (params.active !== undefined) search.set('active', String(params.active))
  if (params.search) search.set('search', params.search)
  return call<{ data: UserRow[]; page?: { total?: number } }>(`/users?${search.toString()}`).then(
    (body) => ({ data: body.data, page: { total: body.page?.total ?? 0 } }),
  )
}

export const createUser = (input: {
  username: string
  fullName: string
  role: Role
  warehouseIds: string[]
}) =>
  call<{ user: UserRow; temporaryPassword?: string }>('/users', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })

export const updateUser = (
  id: string,
  input: { fullName?: string; role?: Role; isActive?: boolean; warehouseIds?: string[] },
) =>
  call<UserRow>(`/users/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })

export const resetUserPassword = (id: string, temporaryPassword?: string) =>
  call<{ temporaryPassword: string }>(`/users/${id}/reset-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(temporaryPassword === undefined ? {} : { temporaryPassword }),
  })

export const deactivateUser = (id: string, reason: string) =>
  call<UserRow>(`/users/${id}/deactivate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reason }),
  })

export const reactivateUser = (id: string) =>
  call<UserRow>(`/users/${id}/reactivate`, { method: 'POST' })

export const fetchUserActivity = (id: string) =>
  MOCKS_ENABLED && isMock()
    ? Promise.resolve({
        movements: 41,
        approvals: 3,
        lastSeenAt: new Date(Date.now() - 600_000).toISOString(),
        lastLoginAt: new Date(Date.now() - 3_600_000).toISOString(),
      })
    : call<UserActivity>(`/users/${id}/activity`)
