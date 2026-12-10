/**
 * The address a printed sheet's code should point back at.
 *
 * Taken from the request itself rather than from a setting: the browser that
 * prints the page and the phone that scans it are on the same site, so whatever
 * hostname got the print is the hostname that will answer the scan. A configured
 * hostname would be wrong the first time the warehouse moves to another domain,
 * and it would be wrong on a test server.
 *
 * The proxy headers come first because Caddy terminates HTTPS in front of the
 * API: the socket itself only ever sees http on 127.0.0.1, so `request.protocol`
 * alone would put an address on paper that no phone can reach.
 */
import type { FastifyRequest } from 'fastify'

function header(request: FastifyRequest, name: string): string {
  const raw = request.headers[name]
  const value = Array.isArray(raw) ? raw[0] : raw
  return String(value ?? '').split(',')[0]!.trim()
}

/** `https://shaheen.example`, or '' when the request carries no host at all. */
export function originOf(request: FastifyRequest): string {
  const forwardedProto = header(request, 'x-forwarded-proto')
  const forwardedHost = header(request, 'x-forwarded-host')
  const protocol = forwardedProto === '' ? request.protocol : forwardedProto
  const host = forwardedHost === '' ? header(request, 'host') : forwardedHost
  if (host === '') return ''
  return `${protocol}://${host}`
}
