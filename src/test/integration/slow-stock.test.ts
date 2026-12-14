/**
 * الأصناف الراكدة: stock that still sits with nothing leaving it, next to its
 * expiry.
 *
 * The point is the pair: a batch that has not moved for two months and expires in
 * three weeks is a decision this week. The list is read-only and never picks a
 * batch; it names what sits, and the number of days is a setting the owner tunes.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let keeperToken: string
let adminId: string
let warehouseId: string
let otherWarehouseId: string
let itemId: string
let permitNo = 3000

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

type SlowRow = {
  batchId: string
  chamberCode: string
  itemCode: string
  expiryDate: string
  qty: number
  lastOutflowDate: string | null
  daysWithoutOutflow: number
  daysToExpiry: number
}

async function readReport(token = adminToken, asOf = today()) {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/reports/slow-stock?asOf=${asOf}`,
    headers: authHeader(token),
  })
  assert.equal(response.statusCode, 200, response.body)
  return response.json() as { days: number; data: SlowRow[] }
}

/** A dispatch that posted on `date`, so the ledger holds an outflow that day. */
async function outflow(batchId: string, qty: number, date: string): Promise<void> {
  permitNo += 1
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(adminToken),
    payload: { permitNo: String(permitNo), permitDate: date, direction: 'outflow' },
  })
  assert.equal(created.statusCode, 201, created.body)
  const permitId = (created.json() as { permit: { id: string } }).permit.id

  const line = await app.inject({
    method: 'POST',
    url: `/api/v1/permits/${permitId}/lines`,
    headers: authHeader(adminToken),
    payload: { batchId, qty, direction: 'outflow' },
  })
  assert.equal(line.statusCode, 201, line.body)

  // Under the approval threshold, so submitting posts the lines in one step.
  const submitted = await app.inject({
    method: 'POST',
    url: `/api/v1/permits/${permitId}/submit`,
    headers: authHeader(adminToken),
  })
  assert.equal(submitted.statusCode, 200, submitted.body)
  assert.equal((submitted.json() as { status: string }).status, 'approved')
}

async function setDays(value: number): Promise<void> {
  const response = await app.inject({
    method: 'PATCH',
    url: '/api/v1/settings',
    headers: authHeader(adminToken),
    payload: { key: 'stock.slowMovingDays', value },
  })
  assert.equal(response.statusCode, 200, response.body)
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminId = admin.id
  adminToken = (await loginAs(app, 'admin1')).accessToken
  await createUser({ username: 'keeper1', role: 'storekeeper' })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken

  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  otherWarehouseId = (await createWarehouse({ code: 'CH02' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'BEEF-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('GET /reports/slow-stock', () => {
  test('a batch with stock and nothing leaving it for the setting is named next to its expiry', async () => {
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(200),
      qty: 50,
      actorUserId: adminId,
    })
    await outflow(batch.id, 5, daysAgo(90))

    const report = await readReport()

    assert.equal(report.days, 60)
    assert.equal(report.data.length, 1)
    const row = report.data[0]!
    assert.equal(row.batchId, batch.id)
    assert.equal(row.chamberCode, 'CH01')
    assert.equal(row.qty, 45)
    assert.equal(row.lastOutflowDate, daysAgo(90))
    assert.equal(row.daysWithoutOutflow, 90)
    // The other half of the pair: the expiry, and how long is left of it.
    assert.equal(row.expiryDate, batch.expiryDate)
    assert.equal(
      row.daysToExpiry,
      Math.round((Date.parse(batch.expiryDate) - Date.parse(today())) / 86_400_000),
    )
  })

  test('a batch that moved yesterday is not named', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(100), qty: 50, actorUserId: adminId })
    await outflow(batch.id, 5, daysAgo(1))

    const report = await readReport()
    assert.equal(report.data.length, 0)
  })

  test('a batch nothing ever left counts from the day it was created', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(100), qty: 40, actorUserId: adminId })
    await appSql(`UPDATE batches SET created_at = now() - interval '70 days' WHERE id = $1`, [batch.id])

    const report = await readReport()
    assert.equal(report.data.length, 1)
    assert.equal(report.data[0]!.lastOutflowDate, null)
    // Counted in whole days off a date, so a run near midnight lands on either
    // side of the boundary; what matters is that it counts from creation.
    assert.ok(
      report.data[0]!.daysWithoutOutflow >= 69 && report.data[0]!.daysWithoutOutflow <= 70,
      `expected about 70 days, got ${report.data[0]!.daysWithoutOutflow}`,
    )
  })

  test('the number of days comes from the setting, not from the code', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(100), qty: 30, actorUserId: adminId })
    await outflow(batch.id, 2, daysAgo(10))

    // Ten days idle is not slow at sixty days.
    assert.equal((await readReport()).data.length, 0)

    await setDays(5)
    const after = await readReport()
    assert.equal(after.days, 5)
    assert.equal(after.data.length, 1)
    assert.equal(after.data[0]!.daysWithoutOutflow, 10)
  })

  test('a batch with nothing left on it is not slow-moving stock', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(200), qty: 20, actorUserId: adminId })
    await outflow(batch.id, 20, daysAgo(120))

    const report = await readReport()
    assert.equal(report.data.length, 0)
  })

  test('a storekeeper sees only his own chambers', async () => {
    const batch = await seedBatch({
      warehouseId: otherWarehouseId,
      itemId,
      productionDate: daysAgo(200),
      qty: 30,
      actorUserId: adminId,
    })
    await outflow(batch.id, 3, daysAgo(120))

    assert.equal((await readReport()).data.length, 1)
    // He is posted to no chamber yet, and an empty scope matches nothing.
    assert.equal((await readReport(keeperToken)).data.length, 0)
  })

  test('reading the list writes nothing: no movement and no audit row', async () => {
    const batch = await seedBatch({ warehouseId, itemId, productionDate: daysAgo(200), qty: 30, actorUserId: adminId })
    await outflow(batch.id, 3, daysAgo(120))

    const before = await appSql<{ movements: string; audit: string }>(
      `SELECT (SELECT count(*)::text FROM movements) AS movements,
              (SELECT count(*)::text FROM audit_log) AS audit`,
    )

    await readReport()

    const after = await appSql<{ movements: string; audit: string }>(
      `SELECT (SELECT count(*)::text FROM movements) AS movements,
              (SELECT count(*)::text FROM audit_log) AS audit`,
    )
    assert.equal(after[0]!.movements, before[0]!.movements)
    assert.equal(after[0]!.audit, before[0]!.audit)
  })
})

describe('the slow list at a past date', () => {
  test('counts the stock of the day it was read for, not the stock of today', async () => {
    // Opened 90 days ago, 10 cartons in, and 5 of them left 10 days ago. Read for
    // 70 days ago, the batch held 10 cartons: the 5 that left had not left yet.
    const batch = await seedBatch({
      warehouseId,
      itemId,
      productionDate: daysAgo(200),
      qty: 0,
      actorUserId: adminId,
    })
    await appSql(`UPDATE batches SET created_at = now() - interval '90 days' WHERE id = $1`, [batch.id])
    const arrived = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/inflow',
      headers: authHeader(adminToken),
      payload: { batchId: batch.id, qty: 10, movementDate: daysAgo(80) },
    })
    assert.equal(arrived.statusCode, 201, arrived.body)
    await outflow(batch.id, 5, daysAgo(10))
    await setDays(1)

    const past = await readReport(adminToken, daysAgo(70))
    const row = past.data.find((entry) => entry.batchId === batch.id)
    assert.ok(row !== undefined, 'the batch sat there 70 days ago too')
    assert.equal(row.qty, 10, 'the cartons it held that day')
    assert.equal(row.lastOutflowDate, null, 'nothing had left it yet')

    const now = await readReport(adminToken, daysAgo(0))
    assert.equal(now.data.find((entry) => entry.batchId === batch.id)?.qty, 5, 'and five left since')
  })
})
