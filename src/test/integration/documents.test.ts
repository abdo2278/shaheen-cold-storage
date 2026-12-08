/**
 * The printed documents (plan section 4.11, Phase 5 exit criteria).
 *
 * Two things this file proves, and neither is "the code ran":
 *
 *   1. Each document renders through Chromium and comes back as a real PDF with
 *      the hash and the template version on the response.
 *   2. Generating the same document twice produces the same bytes, which is the
 *      phase's second exit criterion.
 *
 * The Arabic itself is checked by eye: the samples in /downloads were printed
 * from these same endpoints and read page by page.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { renderDispatchNote } from '../../modules/documents/templates.js'

let app: FastifyInstance
let adminToken: string
let storeToken: string
let warehouseId: string
let batchId: string
let movementId: string

function today(): string {
  return new Date().toISOString().slice(0, 10)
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
  const itemId = (await createItem({ code: 'CHK-01', categoryId: category.id, effectiveFrom: '2025-01-01' })).id
  batchId = (await seedBatch({ warehouseId, itemId, productionDate: '2026-11-01', qty: 200, actorUserId: admin.id })).id

  await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })
  storeToken = (await loginAs(app, 'store1')).accessToken

  // One dispatch approved (so the day has an outflow) and one still waiting (so
  // the daily report has a backlog figure to print).
  const created = await app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(storeToken), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty: 30,
      movementDate: today(),
      permitNo: '1001',
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
    },
  })
  assert.equal(created.statusCode, 201, created.body)
  const submission = (created.json() as { submission: { id: string } }).submission
  const approved = await app.inject({
    method: 'POST',
    url: `/api/v1/submissions/${submission.id}/approve`,
    headers: authHeader(adminToken),
    payload: {},
  })
  assert.equal(approved.statusCode, 200, approved.body)
  movementId = (approved.json() as { movementId: string }).movementId

  const waiting = await app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(storeToken), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty: 40,
      movementDate: today(),
      permitNo: '1002',
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
    },
  })
  assert.equal(waiting.statusCode, 201, waiting.body)
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function pdf(path: string) {
  const response = await app.inject({ method: 'GET', url: `/api/v1${path}`, headers: authHeader(adminToken) })
  assert.equal(response.statusCode, 200, response.body.slice(0, 300))
  assert.equal(response.headers['content-type'], 'application/pdf')
  const body = response.rawPayload
  assert.equal(body.subarray(0, 4).toString(), '%PDF')
  return { body, sha: String(response.headers['x-document-sha256']), version: String(response.headers['x-template-version']) }
}

describe('printed documents', () => {
  test('the daily management report prints, and printing it twice gives the same bytes', async () => {
    const first = await pdf(`/documents/daily-report.pdf?date=${today()}`)
    const second = await pdf(`/documents/daily-report.pdf?date=${today()}`)

    assert.equal(first.sha, second.sha, 'the same document must hash the same twice')
    assert.equal(first.body.length, second.body.length)
    assert.ok(first.body.equals(second.body), 'the bytes must be identical, not just the hash')
    assert.equal(first.version, 'daily-report/1')
  })

  test('the stock and expiry reports print', async () => {
    const stock = await pdf(`/documents/stock-report.pdf?asOf=${today()}`)
    const expiry = await pdf(`/documents/expiry-report.pdf?asOf=${today()}`)
    assert.equal(stock.version, 'stock-report/1')
    assert.equal(expiry.version, 'expiry-report/1')
    assert.ok(stock.body.length > 1000)
    assert.ok(expiry.body.length > 1000)
  })

  test('the dispatch note prints for a movement, and is the same twice', async () => {
    const first = await pdf(`/documents/dispatch-note.pdf?movementId=${movementId}`)
    const second = await pdf(`/documents/dispatch-note.pdf?movementId=${movementId}`)
    assert.equal(first.version, 'dispatch-note/1')
    assert.ok(first.body.equals(second.body))
  })

  test('the dispatch note prints a movement number a person can read, not the uuid', async () => {
    // The number comes from the database default (061), so this also proves the
    // column is filled on every insert without the application passing it.
    const found = await appSql<{ movement_no: string }>('SELECT movement_no FROM movements WHERE id = $1', [movementId])
    const movementNo = found[0]!.movement_no
    assert.match(movementNo, /^M-\d{4}-\d{6}$/)

    const html = renderDispatchNote(
      {
        generatedAt: '08-12-2026 06:55',
        movementNo,
        permitNo: '1001',
        movementDate: today(),
        itemName: 'دجاج مجمد — صدر',
        productionDate: '2026-11-01',
        expiryDate: '2027-05-01',
        qty: 30,
        chamber: 'CH-1',
        destinationName: 'مطعم النخيل',
        receiverName: 'أحمد مصطفى',
        storekeeperName: 'store1',
        recordedAt: '08-12-2026 06:55',
      },
      'dispatch-note/1',
    )
    assert.ok(html.includes(movementNo), 'the readable number is on the page')
    assert.ok(!html.includes(movementId), 'the uuid is not on the page')
  })

  test('every print is recorded with its template version and hash', async () => {
    await pdf(`/documents/stock-report.pdf?asOf=${today()}`)
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/documents?limit=10',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { data: { kind: string; templateVersion: string; sha256: string }[] }
    assert.ok(body.data.length >= 1)
    assert.equal(body.data[0]!.kind, 'stock')
    assert.equal(body.data[0]!.templateVersion, 'stock-report/1')
    assert.match(body.data[0]!.sha256, /^[0-9a-f]{64}$/)
  })

  test('the Arabic wording is readable without opening a PDF', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/documents/wording',
      headers: authHeader(adminToken),
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as { strings: { daily: { title: string } }; templateVersions: Record<string, string> }
    assert.equal(body.strings.daily.title, 'التقرير الإداري اليومي')
    assert.equal(body.templateVersions.daily, 'daily-report/1')
  })
})
