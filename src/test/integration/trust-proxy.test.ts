/**
 * What the API believes about the connection in front of it.
 *
 * Caddy terminates HTTPS and forwards the request to 127.0.0.1:3000. Two things
 * in the API are decided from the connection and both are wrong behind a proxy
 * that is not trusted:
 *
 *   - the refresh cookie is marked Secure only when the request says it came over
 *     HTTPS, so behind Caddy it was sent without the flag;
 *   - the rate limiter counts per client address, so every request looked like it
 *     came from Caddy itself and the shop floor shared one bucket.
 *
 * The fix is to trust the loopback proxy and nothing else. These tests build the
 * real app and add one probe route, because the address Fastify hands a route is
 * what both of those decisions are made from.
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import type { FastifyInstance } from 'fastify'
import '../helpers/env.js'
import { buildApp } from '../../app.js'
import { closePool } from '../../db/pool.js'

let app: FastifyInstance

before(async () => {
  app = await buildApp({ logging: false })

  // The probe answers with what the rest of the app reads: the client address and
  // the protocol. It is public so the test needs no token to ask.
  app.get('/probe/connection', { config: { public: true } }, async (request) => ({
    ip: request.ip,
    protocol: request.protocol,
  }))

  await app.ready()
})

after(async () => {
  await app.close()
  await closePool()
})

type Probe = { ip: string; protocol: string }

describe('behind the Caddy in front of it', () => {
  test('the forwarded address is the client, not the proxy', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/probe/connection',
      headers: { 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https' },
    })
    assert.equal(response.statusCode, 200, response.body)
    const body = response.json() as Probe
    assert.equal(body.ip, '203.0.113.9', 'the rate limit counts the phone, not Caddy')
    assert.equal(body.protocol, 'https', 'the cookie is marked Secure because the browser used HTTPS')
  })

  test('a direct request with no proxy header is still itself', async () => {
    const response = await app.inject({ method: 'GET', url: '/probe/connection' })
    const body = response.json() as Probe
    assert.equal(body.ip, '127.0.0.1')
    assert.equal(body.protocol, 'http')
  })

  test('a forwarded header from a machine that is not the proxy is ignored', async () => {
    // Only the loopback address is trusted. A header arriving from anywhere else
    // would otherwise let a caller pick its own address and its own rate limit.
    const response = await app.inject({
      method: 'GET',
      url: '/probe/connection',
      remoteAddress: '10.1.2.3',
      headers: { 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https' },
    })
    const body = response.json() as Probe
    assert.equal(body.ip, '10.1.2.3')
    assert.equal(body.protocol, 'http')
  })
})
