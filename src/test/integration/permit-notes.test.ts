/**
 * A permit carries a note and, when rejected, the reason: both stay on the permit
 * itself and in the audit log, and neither is printed on the paper.
 */
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildTestApp, authHeader, loginAs } from '../helpers/app.js'
import { appSql, closeTestPools, ensureSchema, resetDatabase } from '../helpers/db.js'
import { createUser, createWarehouse } from '../helpers/factories.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance
let admin: string
let keeper: string
let viewer: string

before(async () => {
  await ensureSchema()
  ;({ app } = await buildTestApp())
})
beforeEach(async () => {
  await resetDatabase()
  await createUser({ username: 'admin1', role: 'admin' })
  // A keeper works in a chamber, and the write paths check it: the note route
  // follows the permit's chamber, so he needs one to own a permit at all.
  const noteChamber = (await createWarehouse({ code: 'CH09' })).id
  await createUser({ username: 'keeper1', role: 'storekeeper', warehouseIds: [noteChamber] })
  await createUser({ username: 'viewer1', role: 'viewer' })
  admin = (await loginAs(app, 'admin1')).accessToken
  keeper = (await loginAs(app, 'keeper1')).accessToken
  viewer = (await loginAs(app, 'viewer1')).accessToken
})
after(async () => {
  await app.close()
  await closeTestPools()
  await closePool()
})

async function draft(no: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/permits',
    headers: authHeader(keeper),
    payload: { permitNo: no, permitDate: new Date().toISOString().slice(0, 10), direction: 'outflow' },
  })
  assert.equal(res.statusCode, 201, res.body)
  return (res.json() as { permit: { id: string } }).permit.id
}
const put = (id: string, token: string, note: string) =>
  app.inject({ method: 'PUT', url: `/api/v1/permits/${id}/note`, headers: authHeader(token), payload: { note } })
const read = async (id: string) =>
  ((await app.inject({ method: 'GET', url: `/api/v1/permits/${id}`, headers: authHeader(admin) })).json() as {
    permit: { notes: string | null; decisionReason: string | null; decidedByName: string | null; status: string }
  }).permit
async function audit(id: string, action: string) {
  return appSql<{ before_json: unknown; after_json: { note?: string; reason?: string } }>(
    `SELECT before_json, after_json FROM audit_log WHERE entity_id = $1 AND action = $2 ORDER BY id`,
    [id, action],
  )
}

describe('the note on a permit', () => {
  test('is saved on the permit, audited with old and new text, and can be cleared', async () => {
    const id = await draft('N-1')
    assert.equal((await put(id, keeper, '  بانتظار توقيع المستلم ')).statusCode, 200)
    assert.equal((await read(id)).notes, 'بانتظار توقيع المستلم')

    assert.equal((await put(id, admin, 'تم التسليم')).statusCode, 200)
    assert.equal((await put(id, admin, '')).statusCode, 200)
    assert.equal((await read(id)).notes, null)

    const rows = await audit(id, 'permit.note_changed')
    assert.equal(rows.length, 3)
    assert.equal(rows[0]!.after_json.note, 'بانتظار توقيع المستلم')
    assert.deepEqual(rows[1]!.before_json, { note: 'بانتظار توقيع المستلم' })
    assert.equal(rows[2]!.after_json.note, null)
  })

  test('saving the same text again writes no audit row', async () => {
    const id = await draft('N-2')
    await put(id, keeper, 'نفس الكلام')
    await put(id, keeper, 'نفس الكلام')
    assert.equal((await audit(id, 'permit.note_changed')).length, 1)
  })

  test('a viewer cannot write one and 501 characters are refused', async () => {
    const id = await draft('N-3')
    assert.equal((await put(id, viewer, 'x')).statusCode, 403)
    assert.equal((await put(id, keeper, "x".repeat(501))).statusCode, 422)
  })

  test('the printed permit does not carry it', async () => {
    const id = await draft('N-4')
    await put(id, keeper, 'INTERNAL-ONLY-NOTE-7731')
    const { permitSheetPdf } = await import('../../modules/permits/service.js')
    const { writeFileSync, mkdtempSync } = await import('node:fs')
    const { execFileSync } = await import('node:child_process')
    const dir = mkdtempSync('/tmp/note-pdf-')
    writeFileSync(`${dir}/p.pdf`, await permitSheetPdf(id))
    const text = execFileSync('pdftotext', [`${dir}/p.pdf`, '-'], { encoding: 'utf8' })
    assert.ok(text.includes('N-4'), 'the paper was read')
    assert.equal(text.includes('INTERNAL-ONLY-NOTE-7731'), false)
  })
})

describe('the reason a permit was rejected', () => {
  test('stays on the permit with who decided, and in the audit log', async () => {
    const id = await draft('R-1')
    // a permit needs a line to be submitted; one with none cannot be sent, so read the reject rule directly
    await appSql(`UPDATE permits SET status = 'pending' WHERE id = $1`, [id])
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reject`,
      headers: authHeader(admin),
      payload: { reason: 'الورقة ناقصة التوقيع' },
    })
    assert.equal(res.statusCode, 200, res.body)
    const permit = await read(id)
    assert.equal(permit.status, 'rejected')
    assert.equal(permit.decisionReason, 'الورقة ناقصة التوقيع')
    assert.equal(permit.decidedByName, 'admin1')
    const rows = await audit(id, 'permit.rejected')
    assert.equal(rows[0]!.after_json.reason, 'الورقة ناقصة التوقيع')
  })

  test('a permit that stopped on a conflict can be rejected too', async () => {
    const id = await draft('R-3')
    await appSql(`UPDATE permits SET status = 'conflict' WHERE id = $1`, [id])
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reject`,
      headers: authHeader(admin),
      payload: { reason: 'الكمية لا تكفي' },
    })
    assert.equal(res.statusCode, 200, res.body)
    assert.equal((await read(id)).decisionReason, 'الكمية لا تكفي')
  })

  test('an approved permit cannot be rejected', async () => {
    const id = await draft('R-4')
    await appSql(`UPDATE permits SET status = 'approved' WHERE id = $1`, [id])
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reject`,
      headers: authHeader(admin),
      payload: { reason: 'متأخر' },
    })
    assert.equal(res.statusCode, 409)
  })

  test('a rejection with no reason is refused', async () => {
    const id = await draft('R-2')
    await appSql(`UPDATE permits SET status = 'pending' WHERE id = $1`, [id])
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/permits/${id}/reject`,
      headers: authHeader(admin),
      payload: { reason: '' },
    })
    assert.equal(res.statusCode, 422)
  })
})
