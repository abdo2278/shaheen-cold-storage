/**
 * The KPI block and the permit gap report (plan tables 49 and 50, section 5.11).
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let adminToken: string
let storeToken: string
let warehouseId: string
let storekeeperId: string
let batchId: string
let itemId: string

/**
 * The server stamps an approved movement with its own local date, not the date
 * on the phone. A window built from the UTC date is therefore a day behind the
 * data whenever the approval happens after local midnight, so this asks for the
 * local date the server will actually write.
 */
function today(): string {
  return new Date().toLocaleDateString('en-CA')
}

async function dispatch(qty: number, permitNo: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(storeToken), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty,
      movementDate: today(),
      permitNo,
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
    },
  })
}

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})

beforeEach(async () => {
  await resetDatabase()
  const admin = await createUser({ username: 'admin1', role: 'admin' })
  adminToken = (await loginAs(app, 'admin1')).accessToken
  warehouseId = (await createWarehouse({ code: 'CH-1' })).id
  const category = await createCategory()
  itemId = (await createItem({ code: 'REP-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  batchId = (await seedBatch({ warehouseId, itemId, productionDate: '2026-11-01', qty: 100, actorUserId: admin.id })).id
  storekeeperId = (await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })).id
  storeToken = (await loginAs(app, 'store1')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('GET /dashboards/kpis', () => {
  test('counts what actually moved, and says nothing when nothing has', async () => {
    const empty = await app.inject({
      method: 'GET',
      url: `/api/v1/dashboards/kpis?from=${today()}&to=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(empty.statusCode, 200, empty.body)
    const before = empty.json() as { turnover: number | null; dispatchPerDay: number }
    assert.equal(before.dispatchPerDay, 0)

    // One dispatch of 30 approved in full: one outflow movement, 30 cartons.
    const created = await dispatch(30, '1')
    assert.equal(created.statusCode, 201, created.body)
    const id = (created.json() as { submission: { id: string } }).submission.id
    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${id}/approve`,
      headers: authHeader(adminToken),
      payload: {},
    })
    assert.equal(approved.statusCode, 200, approved.body)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/dashboards/kpis?from=${today()}&to=${today()}`,
      headers: authHeader(adminToken),
    })
    const body = response.json() as { turnover: number; dispatchPerDay: number; avgAgeDays: number; expiredValueCartons: number }
    // 30 cartons out, 70 cartons left on hand.
    assert.equal(body.turnover, 0.43)
    assert.equal(body.dispatchPerDay, 1)
    assert.equal(body.expiredValueCartons, 0)
    assert.ok(body.avgAgeDays > 0)
  })
})

describe('GET /reports/permit-gaps', () => {
  test('names the numbers that are missing from a chamber sequence', async () => {
    for (const permit of ['1', '2', '5']) {
      const created = await dispatch(30, permit)
      assert.equal(created.statusCode, 201, created.body)
      const id = (created.json() as { submission: { id: string } }).submission.id
      const approved = await app.inject({
        method: 'POST',
        url: `/api/v1/submissions/${id}/approve`,
        headers: authHeader(adminToken),
        payload: {},
      })
      assert.equal(approved.statusCode, 200, approved.body)
    }

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/permit-gaps?warehouseId=${warehouseId}&year=${new Date().getFullYear()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { sequenceStart: number; sequenceEnd: number; used: number; missing: number[] }
    assert.equal(body.sequenceStart, 1)
    assert.equal(body.sequenceEnd, 5)
    assert.equal(body.used, 3)
    assert.deepEqual(body.missing, [3, 4])
  })
})

async function approveDispatch(qty: number, permitNo: string): Promise<void> {
  const created = await dispatch(qty, permitNo)
  assert.equal(created.statusCode, 201, created.body)
  const id = (created.json() as { submission: { id: string } }).submission.id
  const approved = await app.inject({
    method: 'POST',
    url: `/api/v1/submissions/${id}/approve`,
    headers: authHeader(adminToken),
    payload: {},
  })
  assert.equal(approved.statusCode, 200, approved.body)
}

describe('GET /reports/movements', () => {
  test('groups by day and totals what the ledger holds', async () => {
    await approveDispatch(30, '1')
    await approveDispatch(30, '2')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/movements?from=${today()}&to=${today()}&groupBy=day`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      rows: { key: string; inflow: number; outflow: number; net: number }[]
      totals: { inflow: number; outflow: number; net: number }
    }
    assert.equal(body.rows.length, 1)
    assert.equal(body.rows[0]!.key, today())
    // The seeded opening balance is an inflow of 100; the two approvals are 60 out.
    assert.equal(body.rows[0]!.inflow, 100)
    assert.equal(body.rows[0]!.outflow, 60)
    assert.equal(body.rows[0]!.net, 40)
    assert.deepEqual(body.totals, {
      inflow: 100,
      returned: 0,
      outflow: 60,
      adjustmentIn: 0,
      adjustmentOut: 0,
      reversal: 0,
      net: 40,
    })
  })

  test('names the group it grouped by, so no raw id reaches a table cell', async () => {
    await approveDispatch(30, '1')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/movements?from=${today()}&to=${today()}&groupBy=item`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { rows: { key: string; keyLabel: string }[] }
    assert.equal(body.rows.length, 1)
    // The key stays an id; the label is what the screen prints.
    assert.equal(body.rows[0]!.key, itemId)
    assert.match(body.rows[0]!.keyLabel, /REP-01/)
    assert.doesNotMatch(body.rows[0]!.keyLabel, /^[0-9a-f-]{36}$/)

    const byChamber = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/movements?from=${today()}&to=${today()}&groupBy=warehouse`,
      headers: authHeader(adminToken),
    })
    const chambers = byChamber.json() as { rows: { key: string; keyLabel: string }[] }
    assert.equal(chambers.rows.length, 1)
    assert.doesNotMatch(chambers.rows[0]!.keyLabel, /^[0-9a-f-]{36}$/)
  })

  test('refuses a range longer than a year', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/movements?from=2024-01-01&to=2026-01-02&groupBy=day',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 422)
  })
})

describe('GET /reports/stock', () => {
  test('rebuilds the balance from the ledger for a given date', async () => {
    await approveDispatch(30, '1')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/stock?asOf=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { data: { batchId: string; qty: number }[] }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.batchId, batchId)
    assert.equal(body.data[0]!.qty, 70)

    // A day before anything moved, the same batch held nothing.
    const earlier = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/stock?asOf=2020-01-01',
      headers: authHeader(adminToken),
    })
    assert.deepEqual((earlier.json() as { data: unknown[] }).data, [])
  })
})

describe('GET /reports/storekeeper/:id', () => {
  test('counts one person activity for a period', async () => {
    await approveDispatch(30, '1')
    await approveDispatch(30, '2')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/storekeeper/${storekeeperId}?from=${today()}&to=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      submissions: number
      approvals: number
      rejections: number
      pending: number
      conflicted: number
      adjustments: number
    }
    assert.equal(body.submissions, 2)
    assert.equal(body.approvals, 2)
    assert.equal(body.rejections, 0)
    assert.equal(body.adjustments, 0)
    assert.equal(body.pending, 0)
    assert.equal(body.conflicted, 0)
  })

  test('a permit he recorded and nobody decided yet is still his work', async () => {
    // The defect this pins: the report counted the approval queue, so a permit
    // recorded and left waiting showed as nothing at all, and the row could not
    // be reconciled by the man reading it.
    await approveDispatch(30, '1')
    await approveDispatch(30, '2')
    const waiting = await dispatch(30, '3')
    assert.equal(waiting.statusCode, 201, waiting.body)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/storekeeper/${storekeeperId}?from=${today()}&to=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      submissions: number
      approvals: number
      rejections: number
      pending: number
      conflicted: number
      adjustments: number
    }
    assert.equal(body.submissions, 3)
    assert.equal(body.approvals, 2)
    assert.equal(body.pending, 1)
    assert.equal(body.rejections, 0)
    assert.equal(body.conflicted, 0)
    // The row adds up on its face: everything recorded is approved, rejected or
    // waiting. Nothing recorded can be missing from all three.
    assert.equal(body.submissions, body.approvals + body.rejections + body.pending)

    // And the list under the number is the number: one row per permit he
    // recorded in the period, so he can check the figure against the rows.
    const listed = response.json() as { permits: { permitNo: string; status: string }[] }
    assert.equal(listed.permits.length, body.submissions)
    assert.ok(listed.permits.every((permit) => permit.permitNo.length > 0))
  })
})

describe('GET /reports/expiry and /reports/reconciliation', () => {
  test('the expiry report reads a past date and bands from settings', async () => {
    await approveDispatch(30, '1')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/expiry?asOf=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { data: { qty: number; daysRemaining: number; band: string }[] }
    assert.equal(body.data.length, 1)
    assert.equal(body.data[0]!.qty, 70)
    assert.ok(body.data[0]!.daysRemaining > 0)

    const filtered = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/expiry?asOf=${today()}&band=red`,
      headers: authHeader(adminToken),
    })
    assert.deepEqual((filtered.json() as { data: unknown[] }).data, [])
  })

  test('a batch past its expiry is its own band, and the row names its chamber and item', async () => {
    await approveDispatch(30, '1')
    // A second batch of the same item that expired before today.
    await seedBatch({ warehouseId, itemId, productionDate: '2024-11-01', months: 12, qty: 5, actorUserId: (await createUser({ username: 'admin2', role: 'admin' })).id })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/expiry?asOf=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      data: { band: string; daysRemaining: number; chamberCode: string; itemCode: string; itemNameAr: string }[]
    }
    const expired = body.data.filter((row) => row.band === 'expired')
    assert.equal(expired.length, 1, JSON.stringify(body.data))
    assert.ok(expired[0]!.daysRemaining < 0)
    // A row says what it is, so it can be acted on without another lookup.
    assert.equal(expired[0]!.chamberCode, 'CH-1')
    assert.equal(expired[0]!.itemCode, 'REP-01')
    assert.ok(expired[0]!.itemNameAr.length > 0)
    // And nothing expired is labelled as merely near expiry.
    assert.ok(body.data.every((row) => row.daysRemaining >= 0 || row.band === 'expired'))
  })

  test('the daily reconciliation adds up: opening + inflow + returned - outflow + adjustmentIn - adjustmentOut + reversal = closing', async () => {
    await approveDispatch(30, '1')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/reconciliation?date=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      rows: {
        opening: number
        inflow: number
        returned: number
        outflow: number
        adjustmentIn: number
        adjustmentOut: number
        reversal: number
        closing: number
      }[]
      totals: {
        opening: number
        inflow: number
        returned: number
        outflow: number
        adjustmentIn: number
        adjustmentOut: number
        reversal: number
        closing: number
      }
    }
    assert.equal(body.rows.length, 1)
    const row = body.rows[0]!
    assert.equal(row.inflow, 100)
    assert.equal(row.outflow, 30)
    assert.equal(row.closing, 70)
    assert.equal(
      row.opening +
        row.inflow +
        row.returned -
        row.outflow +
        row.adjustmentIn -
        row.adjustmentOut +
        row.reversal,
      row.closing,
    )
    assert.equal(body.totals.closing, 70)
  })

  test('a تسوية that adds and a تسوية that takes are two figures, not a net', async () => {
    const up = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/adjustment',
      headers: authHeader(adminToken),
      payload: { batchId, qtyDelta: 5, reason: 'جرد زائد', movementDate: today() },
    })
    assert.ok([200, 201].includes(up.statusCode), up.body)
    const down = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/adjustment',
      headers: authHeader(adminToken),
      payload: { batchId, qtyDelta: -3, reason: 'جرد ناقص', movementDate: today() },
    })
    assert.ok([200, 201].includes(down.statusCode), down.body)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/reconciliation?date=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      rows: { adjustmentIn: number; adjustmentOut: number; closing: number }[]
    }
    const row = body.rows[0]!
    // Both are cartons the ledger really moved, and neither hides the other.
    assert.equal(row.adjustmentIn, 5)
    assert.equal(row.adjustmentOut, 3)
    assert.equal(row.closing, 102)

    const report = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/movements?from=${today()}&to=${today()}&groupBy=day`,
      headers: authHeader(adminToken),
    })
    assert.equal(report.statusCode, 200, report.body)
    const totals = (report.json() as { totals: { adjustmentIn: number; adjustmentOut: number; net: number } }).totals
    assert.equal(totals.adjustmentIn, 5)
    assert.equal(totals.adjustmentOut, 3)
    // Net is the whole day: the seeded opening of 100, then +5 and -3.
    assert.equal(totals.net, 102)
  })
})

/**
 * The pages the owner adds up himself.
 *
 * Every one of these was a figure the sheet could not produce: a مرتجع that
 * reached the closing balance without a line of its own, a batch the ledger holds
 * below zero that no report showed, a period nobody could have read answered with
 * an empty sheet, and a عكس whose sign contradicted the net beside it.
 */
describe('the reports add up', () => {
  /** One movement in the ledger, so a test can reverse it. */
  async function movementIdOf(type: 'inflow' | 'outflow'): Promise<string> {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/movements?batchId=${batchId}&type=${type}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { data: Array<{ id: string }> }
    assert.ok(body.data.length > 0, `the ledger holds a ${type} to work with`)
    return body.data[0]!.id
  }

  test('a مرتجع is a line of its own on the daily page, and the page reaches its own closing', async () => {
    await approveDispatch(30, '1')
    const back = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/return',
      headers: authHeader(adminToken),
      payload: { batchId, qty: 4, movementDate: today() },
    })
    assert.equal(back.statusCode, 201, back.body)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/reconciliation?date=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      rows: Array<Record<string, number>>
      totals: Record<string, number>
    }
    const row = body.rows[0]!
    assert.equal(row.returned, 4, 'the cartons that came back are a figure on the page')
    assert.equal(row.closing, 74)
    assert.equal(
      row.opening! +
        row.inflow! +
        row.returned! -
        row.outflow! +
        row.adjustmentIn! -
        row.adjustmentOut! +
        row.reversal!,
      row.closing,
      'the lines add up to the closing figure the page prints',
    )
    assert.equal(body.totals.returned, 4)
  })

  test('a batch below zero is a row on the stock sheet, not a missing one', async () => {
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/outflow',
      headers: authHeader(adminToken),
      payload: { batchId, qty: 130, movementDate: today(), permitNo: '9001' },
    })
    assert.equal(out.statusCode, 201, out.body)

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/stock?asOf=${today()}`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { data: Array<{ batchId: string; qty: number }> }
    assert.equal(body.data.length, 1, 'the batch is still on the sheet')
    assert.equal(body.data[0]!.qty, -30, 'and it says what the ledger says')
  })

  test('a period that ends before it starts is refused, not answered with an empty sheet', async () => {
    const paths = [
      `/api/v1/reports/movements?from=${today()}&to=2020-01-01&groupBy=day`,
      `/api/v1/dashboards/kpis?from=${today()}&to=2020-01-01`,
      `/api/v1/reports/storekeeper/${storekeeperId}?from=${today()}&to=2020-01-01`,
    ]
    for (const url of paths) {
      const response = await app.inject({ method: 'GET', url, headers: authHeader(adminToken) })
      assert.equal(response.statusCode, 422, `${url} -> ${response.body}`)
    }
  })

  test('the movement columns add up to the net beside them, a عكس of an inflow included', async () => {
    await approveDispatch(30, '1')
    const back = await app.inject({
      method: 'POST',
      url: '/api/v1/movements/return',
      headers: authHeader(adminToken),
      payload: { batchId, qty: 4, movementDate: today() },
    })
    assert.equal(back.statusCode, 201, back.body)

    // A reversal undoes what it points at: the outflow comes back in, and the
    // inflow the batch opened with goes back out. The two have opposite signs.
    for (const type of ['outflow', 'inflow'] as const) {
      const id = await movementIdOf(type)
      const reversed = await app.inject({
        method: 'POST',
        url: `/api/v1/movements/${id}/reverse`,
        headers: authHeader(adminToken),
        payload: { reason: 'خطأ في التسجيل' },
      })
      assert.equal(reversed.statusCode, 201, reversed.body)
    }

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/movements?from=${today()}&to=${today()}&groupBy=type`,
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as {
      rows: Array<{ key: string; reversal: number }>
      totals: Record<string, number>
    }
    const reversalRow = body.rows.find((row) => row.key === 'reversal')
    assert.ok(reversalRow !== undefined, 'the reversal is a group of its own')
    assert.equal(reversalRow.reversal, -70, '+30 back in from the outflow, -100 out again from the inflow')

    const t = body.totals
    assert.equal(
      t.inflow! + t.returned! - t.outflow! + t.adjustmentIn! - t.adjustmentOut! + t.reversal!,
      t.net,
      'the columns add up to the net printed beside them',
    )
    assert.equal(t.net, 4, 'what the balance really moved by')
  })
})
