/**
 * Building rows for tests, and logging in through the real API.
 *
 * Users are inserted with SQL rather than through POST /users, because most
 * tests need a user to exist and are not about creating one. The password hash is
 * computed once and reused: argon2 is deliberately slow, and hashing the same
 * password fifty times would add seconds to every run for no benefit.
 */
import './env.js'
import type { FastifyInstance } from 'fastify'
import { hashPassword } from '../../lib/passwords.js'
import { appSql } from './db.js'
import type { Role } from '../../lib/capabilities.js'

/** Every factory user has this password unless a test says otherwise. */
export const TEST_PASSWORD = 'test-password-123'

let cachedHash: string | null = null

export async function testPasswordHash(): Promise<string> {
  cachedHash ??= await hashPassword(TEST_PASSWORD)
  return cachedHash
}

export async function createUser(input: {
  username: string
  role: Role
  fullName?: string
  mustChangePassword?: boolean
  isActive?: boolean
  warehouseIds?: string[]
  password?: string
}): Promise<{ id: string; username: string }> {
  const passwordHash = input.password ? await hashPassword(input.password) : await testPasswordHash()
  const mustChange = input.mustChangePassword ?? false
  const isActive = input.isActive ?? true

  const rows = await appSql<{ id: string }>(
    `INSERT INTO users (username, full_name, role, password_hash, must_change_password, is_active, deactivated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      input.username,
      input.fullName ?? input.username,
      input.role,
      passwordHash,
      mustChange,
      isActive,
      isActive ? null : new Date(),
    ],
  )

  const id = rows[0]!.id

  for (const warehouseId of input.warehouseIds ?? []) {
    await appSql('INSERT INTO user_warehouses (user_id, warehouse_id) VALUES ($1, $2)', [
      id,
      warehouseId,
    ])
  }

  return { id, username: input.username }
}

export async function createWarehouse(input: { code: string; nameAr?: string }): Promise<{ id: string; code: string }> {
  const rows = await appSql<{ id: string; code: string }>(
    `INSERT INTO warehouses (code, name_ar) VALUES ($1, $2) RETURNING id, code`,
    [input.code, input.nameAr ?? `Anbar ${input.code}`],
  )
  return rows[0]!
}

export async function createCategory(input: { nameAr?: string } = {}): Promise<{ id: string }> {
  const rows = await appSql<{ id: string }>(
    `INSERT INTO categories (name_ar) VALUES ($1) RETURNING id`,
    [input.nameAr ?? 'لحوم'],
  )
  return rows[0]!
}

export async function createItem(input: {
  code: string
  categoryId: string
  months?: number
  effectiveFrom?: string
}): Promise<{ id: string; code: string }> {
  const rows = await appSql<{ id: string }>(
    `INSERT INTO items (code, name_ar, category_id) VALUES ($1, $2, $3) RETURNING id`,
    [input.code, `صنف ${input.code}`, input.categoryId],
  )
  const id = rows[0]!.id

  await appSql(
    `INSERT INTO item_shelf_life (item_id, months, effective_from, reason, created_by)
     SELECT $1, $2, COALESCE($3::date, CURRENT_DATE), 'initial version', id FROM users WHERE role = 'admin' LIMIT 1`,
    [id, input.months ?? 12, input.effectiveFrom ?? null],
  )

  return { id, code: input.code }
}

export type LoggedInUser = {
  accessToken: string
  refreshCookie: string | null
  userId: string
}

/**
 * Logs in through POST /auth/login, so the tests exercise the real cookie and
 * token path. Returns the access token and the raw refresh cookie value.
 */
export async function loginAs(
  app: FastifyInstance,
  username: string,
  password: string = TEST_PASSWORD,
): Promise<LoggedInUser> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { username, password },
  })

  if (response.statusCode !== 200) {
    throw new Error(`login failed for ${username}: ${response.statusCode} ${response.body}`)
  }

  const body = response.json() as { accessToken: string; user: { id: string } }
  const setCookie = response.headers['set-cookie']
  const cookieHeader = Array.isArray(setCookie) ? setCookie[0] : setCookie
  const refreshCookie = cookieHeader?.match(/shaheen_refresh=([^;]+)/)?.[1] ?? null

  return { accessToken: body.accessToken, refreshCookie, userId: body.user.id }
}

export function authHeader(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` }
}

/**
 * A batch with an opening balance, written the way the service writes it: the
 * movement first, then the balance. Used by the tests that are about something
 * else (inventory reads, races) and do not want to create it over HTTP.
 */
export async function seedBatch(input: {
  warehouseId: string
  itemId: string
  productionDate: string
  months?: number
  qty?: number
  actorUserId: string
}): Promise<{ id: string; expiryDate: string }> {
  const rows = await appSql<{ id: string; expiryDate: string }>(
    `INSERT INTO batches
       (warehouse_id, item_id, production_date, expiry_date,
        shelf_life_months_at_creation, created_by)
     VALUES ($1, $2, $3::date,
             ($3::date + make_interval(months => $4::int))::date, $4, $5)
     RETURNING id, expiry_date::text AS "expiryDate"`,
    [input.warehouseId, input.itemId, input.productionDate, input.months ?? 12, input.actorUserId],
  )

  const batch = rows[0]!
  await appSql('INSERT INTO batch_balances (batch_id, qty_on_hand) VALUES ($1, 0)', [batch.id])

  if ((input.qty ?? 0) > 0) {
    await appSql(
      `INSERT INTO movements (batch_id, type, qty, qty_delta, movement_date, storekeeper_user_id, reason)
       VALUES ($1, 'inflow', $2, $2, CURRENT_DATE, $3, 'seed')`,
      [batch.id, input.qty, input.actorUserId],
    )
    await appSql('UPDATE batch_balances SET qty_on_hand = $2 WHERE batch_id = $1', [batch.id, input.qty])
  }

  return { id: batch.id, expiryDate: batch.expiryDate }
}
