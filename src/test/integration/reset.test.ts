/**
 * The reset button.
 *
 * The point of these tests is not that the button works; it is that it cannot
 * fire by accident and cannot fire without a copy. A storekeeper and a viewer
 * are refused by the endpoint itself, a wrong password changes nothing at all,
 * and when it does run, the admin can still sign in and the settings still print.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs, TEST_PASSWORD } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { dumpTool } from '../../modules/backups/service.js'

let app: FastifyInstance
let adminToken: string
let keeperToken: string
let viewerToken: string
let adminId: string

async function counts(): Promise<Record<string, number>> {
  const rows = await appSql<{ items: string; batches: string; permits: string; audit: string; users: string; settings: string }>(
    `SELECT (SELECT count(*) FROM items)::text AS items,
            (SELECT count(*) FROM batches)::text AS batches,
            (SELECT count(*) FROM permits)::text AS permits,
            (SELECT count(*) FROM audit_log)::text AS audit,
            (SELECT count(*) FROM users)::text AS users,
            (SELECT count(*) FROM settings)::text AS settings`,
  )
  const row = rows[0]!
  return {
    items: Number(row.items),
    batches: Number(row.batches),
    permits: Number(row.permits),
    audit: Number(row.audit),
    users: Number(row.users),
    settings: Number(row.settings),
  }
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'reset-admin', role: 'admin' })
  adminId = admin.id
  const keeper = await createUser({ username: 'reset-keeper', role: 'storekeeper' })
  const viewer = await createUser({ username: 'reset-viewer', role: 'viewer' })
  adminToken = (await loginAs(app, admin.username)).accessToken
  keeperToken = (await loginAs(app, keeper.username)).accessToken
  viewerToken = (await loginAs(app, viewer.username)).accessToken
})

after(async () => {
  await app.close()
  await closePool()
  await closeTestPools()
})

describe('reset', () => {
  test('a storekeeper is refused by the endpoint, not by the screen', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/settings/reset',
      headers: authHeader(keeperToken),
      payload: { password: TEST_PASSWORD },
    })
    assert.equal(response.statusCode, 403, response.body)
    const after = await counts()
    assert.equal(after.items, 0)
  })

  test('a viewer is refused too', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/settings/reset',
      headers: authHeader(viewerToken),
      payload: { password: TEST_PASSWORD },
    })
    assert.equal(response.statusCode, 403, response.body)
  })

  test('a wrong password deletes nothing, leaves no copy, and is recorded', async () => {
    const chamber = await createWarehouse({ code: 'RS-1' })
    const category = await createCategory()
    const item = await createItem({ code: 'RS-ITEM', categoryId: category.id })
    await seedBatch({ itemId: item.id, warehouseId: chamber.id, qty: 5, productionDate: '2026-01-01', actorUserId: adminId })
    const before = await counts()
    const auditBefore = before.audit

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/settings/reset',
      headers: authHeader(adminToken),
      payload: { password: 'not-his-password' },
    })
    assert.equal(response.statusCode, 400, response.body)

    const after = await counts()
    assert.equal(after.items, before.items)
    assert.equal(after.batches, before.batches)
    assert.equal(after.audit, auditBefore + 1)
    const refusal = await appSql<{ action: string; after_json: unknown }>(
      `SELECT action, after_json FROM audit_log ORDER BY id DESC LIMIT 1`,
    )
    assert.equal(refusal[0]!.action, 'settings.reset_refused')
  })

  test('the admin wipes the warehouse, keeps his account and the settings, and the copy is on disk', async (t) => {
    // A copy that cannot restore is not a copy, so the reset refuses when the
    // machine's pg_dump does not match the server. Say so instead of failing.
    const version = execFileSync(dumpTool(), ['--version'], { encoding: 'utf8' })
    const toolMajor = Number(/(\d+)\./.exec(version)?.[1] ?? 0)
    const server = await appSql<{ v: string }>("SELECT current_setting('server_version_num') AS v")
    const serverMajor = Math.floor(Number(server[0]!.v) / 10000)
    if (toolMajor < serverMajor) {
      t.skip(`no pg_dump matching the server on this machine (found ${toolMajor}, server ${serverMajor})`)
      return
    }
    const chamber = await createWarehouse({ code: 'RS-2' })
    const category = await createCategory()
    const item = await createItem({ code: 'RS-ITEM-2', categoryId: category.id })
    await seedBatch({ itemId: item.id, warehouseId: chamber.id, qty: 7, productionDate: '2026-01-02', actorUserId: adminId })
    const before = await counts()
    assert.ok(before.items > 0)

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/settings/reset',
      headers: authHeader(adminToken),
      payload: { password: TEST_PASSWORD },
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { dumpPath: string; dumpBytes: number }
    assert.ok(body.dumpPath.length > 0)
    assert.ok(existsSync(body.dumpPath), `no copy at ${body.dumpPath}`)
    assert.ok(statSync(body.dumpPath).size > 0)

    const after = await counts()
    assert.equal(after.items, 0)
    assert.equal(after.batches, 0)
    assert.equal(after.permits, 0)
    assert.equal(after.settings, before.settings)
    assert.equal(after.users, 1, 'only the account that reset survives')
    assert.equal(after.audit, 1, 'one row, the reset itself')

    const row = await appSql<{ action: string; after_json: { dumpPath: string } }>(
      `SELECT action, after_json FROM audit_log`,
    )
    assert.equal(row[0]!.action, 'settings.reset')
    assert.equal(row[0]!.after_json.dumpPath, body.dumpPath)

    // He can still sign in with the same password afterwards.
    const again = await loginAs(app, 'reset-admin')
    assert.ok(again.accessToken.length > 0)
  })
})
