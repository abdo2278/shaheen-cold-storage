/**
 * Master data: categories, items with versioned shelf life, chambers
 * (plan sections 7.6 and 7.8, tables 39 and 41).
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { todayInCairo } from '../../lib/dates.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('categories', () => {
  test('creates, lists and renames', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers: authHeader(adminToken),
      payload: { nameAr: 'لحوم', nameEn: 'Meat', sortOrder: 1 },
    })

    assert.equal(created.statusCode, 201)
    const category = created.json() as { id: string; nameAr: string; itemCount: number }
    assert.equal(category.nameAr, 'لحوم')
    assert.equal(category.itemCount, 0)

    const renamed = await app.inject({
      method: 'PATCH',
      url: `/api/v1/categories/${category.id}`,
      headers: authHeader(adminToken),
      payload: { nameEn: 'Red meat' },
    })
    assert.equal(renamed.statusCode, 200)
    assert.equal((renamed.json() as { nameEn: string }).nameEn, 'Red meat')

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/categories',
      headers: authHeader(adminToken),
    })
    assert.equal((list.json() as { data: unknown[] }).data.length, 1)
  })

  test('an unknown id is a 404', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/categories/00000000-0000-4000-8000-000000000000',
      headers: authHeader(adminToken),
      payload: { nameAr: 'x' },
    })
    assert.equal(response.statusCode, 404)
  })
})

describe('items', () => {
  test('creating an item also creates its first shelf-life version', async () => {
    const category = await createCategory()

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      headers: authHeader(adminToken),
      payload: {
        code: 'beef-liver-01',
        nameAr: 'كبد بقري',
        nameEn: 'Frozen beef liver',
        categoryId: category.id,
        shelfLifeMonths: 12,
      },
    })

    assert.equal(response.statusCode, 201)
    const body = response.json() as {
      item: { code: string; shelfLifeMonths: number; shelfLifeEffectiveFrom: string }
      shelfLife: Array<{ months: number; reason: string }>
    }

    // The code is stored uppercase so a search cannot miss it on case alone.
    assert.equal(body.item.code, 'BEEF-LIVER-01')
    assert.equal(body.item.shelfLifeMonths, 12)
    assert.equal(body.item.shelfLifeEffectiveFrom, todayInCairo())
    assert.equal(body.shelfLife.length, 1)
    assert.equal(body.shelfLife[0]!.reason, 'initial version')
  })

  test('a taken code is 409 ITEM_CODE_TAKEN', async () => {
    const category = await createCategory()
    await createItem({ code: 'BEEF-LIVER-01', categoryId: category.id })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      headers: authHeader(adminToken),
      payload: {
        code: 'beef-liver-01',
        nameAr: 'كبد بقري',
        categoryId: category.id,
        shelfLifeMonths: 12,
      },
    })

    assert.equal(response.statusCode, 409)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'ITEM_CODE_TAKEN')
  })

  test('an unknown category is a field-level 422', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      headers: authHeader(adminToken),
      payload: {
        code: 'ITEM-1',
        nameAr: 'صنف',
        categoryId: '00000000-0000-4000-8000-000000000000',
        shelfLifeMonths: 12,
      },
    })

    assert.equal(response.statusCode, 422)
    const body = response.json() as { error: { details: { fields: Array<{ path: string }> } } }
    assert.equal(body.error.details.fields[0]!.path, 'categoryId')
  })

  test('shelf life outside 1..60 months is refused', async () => {
    const category = await createCategory()

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/items',
      headers: authHeader(adminToken),
      payload: { code: 'ITEM-1', nameAr: 'صنف', categoryId: category.id, shelfLifeMonths: 0 },
    })

    assert.equal(response.statusCode, 422)
  })

  test('a second version with the same effective date is 409 SHELF_LIFE_OVERLAP', async () => {
    const category = await createCategory()
    const item = await createItem({ code: 'ITEM-1', categoryId: category.id, effectiveFrom: '2026-01-01' })

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/items/${item.id}/shelf-life`,
      headers: authHeader(adminToken),
      payload: { months: 18, effectiveFrom: '2026-01-01', reason: 'corrected' },
    })

    assert.equal(response.statusCode, 409)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'SHELF_LIFE_OVERLAP')
  })

  test('a new version is added, never edited, and the history keeps both', async () => {
    const category = await createCategory()
    const item = await createItem({ code: 'ITEM-1', categoryId: category.id, months: 12, effectiveFrom: '2026-01-01' })

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/items/${item.id}/shelf-life`,
      headers: authHeader(adminToken),
      payload: { months: 18, effectiveFrom: '2026-06-01', reason: 'supplier changed the label' },
    })

    assert.equal(response.statusCode, 201)

    const history = await app.inject({
      method: 'GET',
      url: `/api/v1/items/${item.id}/shelf-life`,
      headers: authHeader(adminToken),
    })

    const versions = (history.json() as { data: Array<{ months: number; effectiveFrom: string }> }).data
    assert.equal(versions.length, 2)
    // Newest first.
    assert.equal(versions[0]!.effectiveFrom, '2026-06-01')
    assert.equal(versions[1]!.effectiveFrom, '2026-01-01')

    // The item now reports the version in force today.
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/items/${item.id}`,
      headers: authHeader(adminToken),
    })
    const body = detail.json() as { item: { shelfLifeMonths: number }; shelfLife: unknown[] }
    assert.equal(body.shelfLife.length, 2)

    // A future version does not change what is in force today.
    const future = await app.inject({
      method: 'POST',
      url: `/api/v1/items/${item.id}/shelf-life`,
      headers: authHeader(adminToken),
      payload: { months: 24, effectiveFrom: '2099-01-01', reason: 'planned change' },
    })
    assert.equal(future.statusCode, 201)

    const after = await app.inject({
      method: 'GET',
      url: `/api/v1/items/${item.id}`,
      headers: authHeader(adminToken),
    })
    assert.equal((after.json() as { item: { shelfLifeMonths: number } }).item.shelfLifeMonths, 18)
  })

  test('the list filters by category and searches by name or code', async () => {
    const meat = await createCategory({ nameAr: 'لحوم' })
    const other = await createCategory({ nameAr: 'خضار' })
    await createItem({ code: 'BEEF-1', categoryId: meat.id })
    await createItem({ code: 'PEA-1', categoryId: other.id })

    const byCategory = await app.inject({
      method: 'GET',
      url: `/api/v1/items?categoryId=${meat.id}`,
      headers: authHeader(adminToken),
    })
    assert.equal((byCategory.json() as { data: unknown[] }).data.length, 1)

    const bySearch = await app.inject({
      method: 'GET',
      url: '/api/v1/items?search=pea',
      headers: authHeader(adminToken),
    })
    const body = bySearch.json() as { data: Array<{ code: string }> }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.code, 'PEA-1')
  })

  test('pages with the true count, and a second page holds different items', async () => {
    const category = await createCategory({ nameAr: 'معلبات' })
    for (const code of ['CAN-01', 'CAN-02', 'CAN-03', 'CAN-04', 'CAN-05']) {
      await createItem({ code, categoryId: category.id })
    }

    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/items?limit=2&page=1',
      headers: authHeader(adminToken),
    })
    const second = await app.inject({
      method: 'GET',
      url: '/api/v1/items?limit=2&page=2',
      headers: authHeader(adminToken),
    })

    const firstBody = first.json() as {
      data: Array<{ id: string }>
      page: { total: number; hasMore: boolean; page: number }
    }
    const secondBody = second.json() as { data: Array<{ id: string }>; page: { total: number } }

    assert.equal(first.statusCode, 200)
    // The count is every item the filter matches, not just the two on the page.
    assert.equal(firstBody.page.total, 5)
    assert.equal(firstBody.page.page, 1)
    assert.equal(firstBody.page.hasMore, true)
    assert.equal(firstBody.data.length, 2)
    assert.equal(secondBody.data.length, 2)
    assert.equal(secondBody.page.total, 5)

    const firstIds = firstBody.data.map((row) => row.id)
    for (const row of secondBody.data) assert.ok(!firstIds.includes(row.id))
  })

  test('an item with stock in a chamber cannot be switched off', async () => {
    const category = await createCategory()
    const item = await createItem({ code: 'MILK-02', categoryId: category.id, effectiveFrom: '2025-01-01' })
    const warehouse = await createWarehouse({ code: 'CH01' })

    const batch = await app.inject({
      method: 'POST',
      url: '/api/v1/batches',
      headers: authHeader(adminToken),
      payload: {
        warehouseId: warehouse.id,
        itemId: item.id,
        productionDate: '2025-06-01',
        openingQty: 12.5,
      },
    })
    assert.equal(batch.statusCode, 201)

    const refused = await app.inject({
      method: 'PATCH',
      url: `/api/v1/items/${item.id}`,
      headers: authHeader(adminToken),
      payload: { isActive: false },
    })
    assert.equal(refused.statusCode, 409)
    assert.match(JSON.stringify(refused.json()), /ITEM_HAS_STOCK/)
  })

  test('an unknown item id is a 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/items/00000000-0000-4000-8000-000000000000',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 404)
  })
})

describe('chambers', () => {
  test('creates a chamber with a supervisor and lists it back', async () => {
    const supervisor = await createUser({ username: 'store1', role: 'storekeeper', fullName: 'Mahmoud Saleh' })

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/warehouses',
      headers: authHeader(adminToken),
      payload: {
        code: 'ch03',
        nameAr: 'عنبر 3',
        nameEn: 'Chamber 3',
        supervisorUserId: supervisor.id,
        sortOrder: 3,
      },
    })

    assert.equal(created.statusCode, 201)
    const chamber = created.json() as { id: string; code: string; supervisorName: string }
    assert.equal(chamber.code, 'CH03')
    assert.equal(chamber.supervisorName, 'Mahmoud Saleh')

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses',
      headers: authHeader(adminToken),
    })
    const rows = (list.json() as { data: Array<{ code: string; supervisorName: string }> }).data
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.code, 'CH03')
  })

  test('a taken code is 409 WAREHOUSE_CODE_TAKEN', async () => {
    await createWarehouse({ code: 'CH01' })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/warehouses',
      headers: authHeader(adminToken),
      payload: { code: 'CH01', nameAr: 'عنبر 1' },
    })

    assert.equal(response.statusCode, 409)
    assert.equal((response.json() as { error: { code: string } }).error.code, 'WAREHOUSE_CODE_TAKEN')
  })

  test('a supervisor who is not an active user is refused', async () => {
    const gone = await createUser({ username: 'gone1', role: 'storekeeper', isActive: false })

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/warehouses',
      headers: authHeader(adminToken),
      payload: { code: 'CH02', nameAr: 'عنبر 2', supervisorUserId: gone.id },
    })

    assert.equal(response.statusCode, 422)
  })

  test('a chamber can be deactivated without being deleted', async () => {
    const chamber = await createWarehouse({ code: 'CH01' })

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/v1/warehouses/${chamber.id}`,
      headers: authHeader(adminToken),
      payload: { isActive: false },
    })
    assert.equal(response.statusCode, 200)
    assert.equal((response.json() as { isActive: boolean }).isActive, false)

    const rows = await appSql<{ count: number }>(
      'SELECT count(*)::int AS count FROM warehouses WHERE id = $1',
      [chamber.id],
    )
    assert.equal(rows[0]!.count, 1)

    const activeOnly = await app.inject({
      method: 'GET',
      url: '/api/v1/warehouses?active=true',
      headers: authHeader(adminToken),
    })
    assert.deepEqual((activeOnly.json() as { data: unknown[] }).data, [])
  })
})
