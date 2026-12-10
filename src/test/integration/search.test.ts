/**
 * The search box (the top bar on every screen).
 *
 * Three things it has to do, and one it must never do: find a permit by the
 * number on the paper, find an item by code or by name in either language, find
 * a batch through its item, and never show a keeper a row from a chamber that is
 * not his. It also has to read what a phone keyboard produces: Arabic-Indic
 * digits, and a name typed with a different alef than the one stored.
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
let adminId: string
let keeperToken: string
let chamberOne: string
let chamberTwo: string
let itemId: string
let batchOne: string
let batchTwo: string

type Body = {
  query: string
  permits: Array<{ id: string; permitNo: string; lineCount: number; status: string }>
  items: Array<{ id: string; code: string; nameAr: string }>
  batches: Array<{ id: string; chamberCode: string; qtyOnHand: string }>
}

async function search(query: string, token = adminToken, limit?: number): Promise<Body> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/search?q=${encodeURIComponent(query)}${limit === undefined ? '' : `&limit=${limit}`}`,
    headers: authHeader(token),
  })
  assert.equal(response.statusCode, 200, response.body)
  return response.json() as Body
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

  chamberOne = (await createWarehouse({ code: 'CH-1', nameAr: 'عنبر 1' })).id
  chamberTwo = (await createWarehouse({ code: 'CH-2', nameAr: 'عنبر 2' })).id
  const category = await createCategory({ nameAr: 'دواجن' })
  itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  // The factory names an item "صنف CHK-01"; give it a name a person would type.
  await appSql(`UPDATE items SET name_ar = 'دجاج مجمد', name_en = 'Frozen chicken' WHERE id = $1`, [itemId])

  batchOne = (
    await seedBatch({
      warehouseId: chamberOne,
      itemId,
      productionDate: '2026-11-01',
      qty: 100,
      actorUserId: admin.id,
    })
  ).id
  batchTwo = (
    await seedBatch({
      warehouseId: chamberTwo,
      itemId,
      productionDate: '2026-11-02',
      qty: 50,
      actorUserId: admin.id,
    })
  ).id

  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [chamberOne] })
  keeperToken = (await loginAs(app, 'keeper1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

/** A permit with one line, in the chamber the line's batch sits in. */
async function permitWithLine(permitNo: string, batchId: string, qty = 5): Promise<string> {
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(adminToken),
    payload: { permitNo, permitDate: '2026-12-01', direction: 'outflow' },
  })
  assert.equal(created.statusCode, 201, created.body)
  const id = (created.json() as { permit: { id: string } }).permit.id
  const line = await app.inject({
    method: 'POST',
    url: `/api/v1/permits/${id}/lines`,
    headers: authHeader(adminToken),
    payload: { batchId, qty, lineDate: '2026-12-01', direction: 'outflow' },
  })
  assert.equal(line.statusCode, 201, line.body)
  return id
}

describe('search', () => {
  test('finds a permit by the number on the paper, however the digits are typed', async () => {
    await permitWithLine('1457', batchOne)

    const western = await search('1457')
    assert.deepEqual(
      western.permits.map((permit) => permit.permitNo),
      ['1457'],
    )
    assert.equal(western.permits[0]!.lineCount, 1, 'the line count comes with it')

    const arabicIndic = await search('١٤٥٧')
    assert.deepEqual(
      arabicIndic.permits.map((permit) => permit.permitNo),
      ['1457'],
      'Arabic-Indic digits are the same number',
    )

    const persian = await search('۱۴۵۷')
    assert.deepEqual(
      persian.permits.map((permit) => permit.permitNo),
      ['1457'],
      'and so are Persian digits',
    )

    const partial = await search('14')
    assert.deepEqual(
      partial.permits.map((permit) => permit.permitNo),
      ['1457'],
      'a number typed so far finds the permit, which is what typing means',
    )
  })

  test('finds an item by its code, its Arabic name, its English name, and a different alef', async () => {
    assert.deepEqual((await search('CHK')).items.map((item) => item.code), ['CHK-01'])
    assert.deepEqual((await search('chk-01')).items.map((item) => item.code), ['CHK-01'], 'lower case too')
    assert.deepEqual((await search('دجاج')).items.map((item) => item.code), ['CHK-01'])
    assert.deepEqual((await search('frozen')).items.map((item) => item.code), ['CHK-01'])

    // The same name typed with أ instead of ا still finds it.
    await appSql(`UPDATE items SET name_ar = 'أرز مصري' WHERE id = $1`, [itemId])
    assert.deepEqual((await search('ارز')).items.map((item) => item.code), ['CHK-01'])
    assert.deepEqual((await search('أرز')).items.map((item) => item.code), ['CHK-01'])
  })

  test('finds a batch through its item, with its remaining quantity and expiry', async () => {
    const found = await search('CHK-01')
    assert.equal(found.batches.length, 2, 'both chambers hold a batch of it')
    const mine = found.batches.find((batch) => batch.id === batchOne)!
    assert.equal(mine.chamberCode, 'CH-1')
    assert.equal(Number(mine.qtyOnHand), 100, 'what is left in the batch, as a number')
  })

  test('a keeper finds only his own chambers, in every group', async () => {
    await permitWithLine('1457', batchOne)
    await permitWithLine('9001', batchTwo)

    const keeper = await search('14', keeperToken)
    assert.deepEqual(
      keeper.permits.map((permit) => permit.permitNo),
      ['1457'],
      'his chamber only',
    )

    const hisBatches = await search('CHK', keeperToken)
    assert.deepEqual(
      hisBatches.batches.map((batch) => batch.chamberCode),
      ['CH-1'],
    )

    const all = await search('CHK', adminToken)
    assert.deepEqual(
      all.batches.map((batch) => batch.chamberCode).sort(),
      ['CH-1', 'CH-2'],
      'the admin still sees both',
    )

    // And a permit whose lines are all in another chamber is not his at all.
    const foreign = await search('9001', keeperToken)
    assert.deepEqual(foreign.permits, [])
    assert.deepEqual((await search('9001', adminToken)).permits.map((permit) => permit.permitNo), ['9001'])
  })

  test('the box answers a few rows per group, not a page of them', async () => {
    for (const code of ['AAA-1', 'AAA-2', 'AAA-3']) {
      const category = await createCategory()
      await createItem({ code, categoryId: category.id, effectiveFrom: '2025-01-01' })
    }
    const three = await search('AAA', adminToken)
    assert.equal(three.items.length, 3)
    const one = await search('AAA', adminToken, 1)
    assert.equal(one.items.length, 1, 'the limit is the limit')
  })

  test('an empty box is refused rather than answered with everything', async () => {
    const empty = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=%20%20',
      headers: authHeader(adminToken),
    })
    assert.equal(empty.statusCode, 422, empty.body)
  })
})
