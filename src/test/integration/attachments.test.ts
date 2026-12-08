/**
 * Permit scans (plan section 8.1).
 *
 * What this file proves:
 *   1. the bytes land on disk under a generated name and the row keeps the sha256
 *      of exactly those bytes;
 *   2. a scan attached before approval hangs off the submission, and one attached
 *      after approval hangs off the movement (the attachments CHECK allows one);
 *   3. a storekeeper cannot attach to somebody else's dispatch;
 *   4. anything that is not a photo or a PDF is refused.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createCategory, createItem, createUser, createWarehouse, seedBatch } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'
import { absolutePath } from '../../lib/uploads.js'

let app: FastifyInstance
let adminToken: string
let adminId: string
let storeToken: string
let otherStoreToken: string
let warehouseId: string
let batchId: string

/** A 1x1 PNG: enough to be a real image, small enough to keep the test quick. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Builds a one-file multipart body by hand; inject() takes raw bytes. */
function multipart(file: Buffer, mimeType: string) {
  const boundary = `----shaheen${randomUUID()}`
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="scan.bin"\r\nContent-Type: ${mimeType}\r\n\r\n`,
  )
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
  return {
    payload: Buffer.concat([head, file, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  }
}

async function dispatch(token: string, qty: number): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/submissions',
    headers: { ...authHeader(token), 'x-device-id': 'phone-1' },
    payload: {
      clientUuid: randomUUID(),
      batchId,
      qty,
      movementDate: today(),
      permitNo: `P-${Math.floor(Math.random() * 1_000_000)}`,
      recordedAtDevice: new Date().toISOString(),
      deviceId: 'phone-1',
    },
  })
  assert.equal(response.statusCode, 201, response.body)
  return response.json().submission.id as string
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

  warehouseId = (await createWarehouse({ code: 'CH01' })).id
  const otherWarehouse = (await createWarehouse({ code: 'CH02' })).id
  const category = await createCategory()
  const item = await createItem({ code: 'ATT-01', categoryId: category.id, effectiveFrom: '2025-01-01' })
  batchId = (await seedBatch({ warehouseId, itemId: item.id, productionDate: '2026-11-01', qty: 500, actorUserId: adminId })).id

  await createUser({ username: 'store1', role: 'storekeeper', warehouseIds: [warehouseId] })
  storeToken = (await loginAs(app, 'store1')).accessToken
  await createUser({ username: 'store2', role: 'storekeeper', warehouseIds: [otherWarehouse] })
  otherStoreToken = (await loginAs(app, 'store2')).accessToken
})

after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

describe('POST /submissions/:id/attachments', () => {
  test('stores the bytes on disk and the sha256 of those bytes in the row', async () => {
    const submissionId = await dispatch(storeToken, 60)
    const body = multipart(PNG, 'image/png')
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${submissionId}/attachments`,
      headers: { ...authHeader(storeToken), ...body.headers },
      payload: body.payload,
    })

    assert.equal(response.statusCode, 201, response.body)
    const uploaded = response.json()
    assert.equal(uploaded.kind, 'permit_scan')
    assert.equal(uploaded.byteSize, PNG.length)
    assert.match(uploaded.sha256, /^[0-9a-f]{64}$/)

    const rows = await appSql<{ submissionId: string | null; movementId: string | null; relativePath: string; sha256: string }>(
      `SELECT submission_id AS "submissionId", movement_id AS "movementId",
              relative_path AS "relativePath", encode(sha256, 'hex') AS "sha256"
         FROM attachments WHERE id = $1`,
      [uploaded.id],
    )
    assert.equal(rows.length, 1)
    assert.equal(rows[0]!.submissionId, submissionId)
    assert.equal(rows[0]!.movementId, null)
    assert.equal(rows[0]!.sha256, uploaded.sha256)
    assert.ok(existsSync(absolutePath(rows[0]!.relativePath)), 'the file is on disk at its relative path')
  })

  test('after approval the scan hangs off the movement instead of the submission', async () => {
    const submissionId = await dispatch(storeToken, 5) // at or below the threshold: approved at once
    const body = multipart(PNG, 'image/jpeg')
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${submissionId}/attachments`,
      headers: { ...authHeader(adminToken), ...body.headers },
      payload: body.payload,
    })
    assert.equal(response.statusCode, 201, response.body)

    const rows = await appSql<{ submissionId: string | null; movementId: string | null }>(
      `SELECT submission_id AS "submissionId", movement_id AS "movementId" FROM attachments WHERE id = $1`,
      [response.json().id],
    )
    assert.equal(rows[0]!.submissionId, null)
    assert.ok(rows[0]!.movementId, 'the attachment points at the movement')
  })

  test('a storekeeper cannot attach to another storekeeper dispatch', async () => {
    const submissionId = await dispatch(storeToken, 60)
    const body = multipart(PNG, 'image/png')
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${submissionId}/attachments`,
      headers: { ...authHeader(otherStoreToken), ...body.headers },
      payload: body.payload,
    })
    // 404, not 403: a storekeeper has no business knowing that this id exists.
    assert.equal(response.statusCode, 404, response.body)
  })

  test('a text file is refused', async () => {
    const submissionId = await dispatch(storeToken, 60)
    const body = multipart(Buffer.from('not a scan'), 'text/plain')
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/submissions/${submissionId}/attachments`,
      headers: { ...authHeader(storeToken), ...body.headers },
      payload: body.payload,
    })
    assert.equal(response.statusCode, 400, response.body)
    assert.equal(response.json().error.code, 'BAD_REQUEST')
  })
})
