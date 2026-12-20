/**
 * Two posts at the same moment each get their own permit number.
 *
 * nextPermitNumber is MAX+1 inside the caller's transaction. Two callers that
 * read the maximum before either writes take the same number, and the unique
 * index on (permit_year, permit_no) then fails one of them: the warehouse sees a
 * 500 for an operation that was never wrong. A count close and a manual movement
 * arriving together is enough to do it.
 *
 * The fix takes a lock on the year for the rest of the transaction, so the second
 * caller reads after the first one's number is written. This test fires the two
 * requests together and asks for three things: both succeed, both have a number,
 * and the numbers are not the same.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse } from '../helpers/factories.js'
import { closePool, pool } from '../../db/pool.js'
import { nextPermitNumber } from '../../modules/permits/repository.js'

type TxArg = Parameters<typeof nextPermitNumber>[0]

let app: FastifyInstance
let adminToken: string
let batchId: string

const today = (): string => new Date().toISOString().slice(0, 10)

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
  const chamber = await createWarehouse({ code: 'CH01', nameAr: 'عنبر 1' })
  const category = await createCategory()
  const item = await createItem({ code: 'BEEF-01', categoryId: category.id, months: 12, effectiveFrom: '2025-01-01' })
  const batch = await app.inject({
    method: 'POST',
    url: '/api/v1/batches',
    headers: authHeader(adminToken),
    payload: { warehouseId: chamber.id, itemId: item.id, productionDate: today(), openingQty: 100 },
  })
  assert.equal(batch.statusCode, 201, batch.body)
  batchId = (batch.json() as { id: string }).id
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

function inflow(qty: number) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/movements/inflow',
    headers: authHeader(adminToken),
    payload: { batchId, qty, movementDate: today() },
  })
}

test('two posts at once both get a number, and neither is a 500', async () => {
  const [first, second] = await Promise.all([inflow(3), inflow(4)])

  assert.equal(first.statusCode, 201, first.body)
  assert.equal(second.statusCode, 201, second.body)

  const rows = await appSql<{ permitNo: string }>(
    `SELECT p.permit_no AS "permitNo"
       FROM movements m
       JOIN permits p ON p.id = m.permit_id
      ORDER BY p.permit_no::bigint`,
  )
  // The opening balance made one, and the two inflows made one each.
  assert.equal(rows.length, 3, JSON.stringify(rows))
  const numbers = rows.map((row) => row.permitNo)
  assert.equal(new Set(numbers).size, 3, `two documents share a number: ${numbers.join(', ')}`)
})

test('ten at once still hand out ten different numbers', async () => {
  const responses = await Promise.all(Array.from({ length: 10 }, (_, index) => inflow(index + 1)))
  for (const response of responses) assert.equal(response.statusCode, 201, response.body)

  const rows = await appSql<{ permitNo: string }>(
    `SELECT p.permit_no AS "permitNo" FROM permits p`,
  )
  assert.equal(rows.length, 11, 'ten movements plus the opening balance')
  assert.equal(new Set(rows.map((row) => row.permitNo)).size, 11)
})

test('the second caller waits for the first one\'s number, rather than reading the same maximum', async () => {
  // The race in its own words: two transactions, both asking for the next number
  // before either writes one. Without a lock both read the same maximum and hand
  // out the same number, and the unique index fails the second insert.
  const year = new Date().getFullYear()
  const first = await pool.connect()
  const second = await pool.connect()
  try {
    await first.query('BEGIN')
    const firstNo = await nextPermitNumber(first as unknown as TxArg, year)
    await first.query(
      `INSERT INTO permits (permit_year, permit_no, permit_date, direction, storekeeper_user_id, status, origin, decided_by, decided_at)
       VALUES ($1, $2, current_date, 'inflow', (SELECT id FROM users LIMIT 1), 'approved', 'manual', (SELECT id FROM users LIMIT 1), now())`,
      [year, firstNo],
    )

    await second.query('BEGIN')
    const pending = nextPermitNumber(second as unknown as TxArg, year)
    const early = await Promise.race([
      pending.then((value) => `answered ${value}`),
      new Promise<string>((resolve) => setTimeout(() => resolve('still waiting'), 200)),
    ])
    assert.equal(early, 'still waiting', 'the second caller is held while the first holds the year')

    await first.query('COMMIT')
    const secondNo = await pending
    assert.notEqual(secondNo, firstNo, 'the second number is a different one')
    await second.query('COMMIT')
  } finally {
    first.release()
    second.release()
  }
})
