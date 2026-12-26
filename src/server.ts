/**
 * Starts the API (plan section 3.8: Node on 127.0.0.1:3000, behind Caddy).
 *
 * Startup order matters: if the database is not reachable the API still starts,
 * because a running API that answers /health with "db down" is far more useful
 * than one that crashed and left the phone guessing.
 */
import { buildApp } from './app.js'
import { env, printKeyWarning } from './config/env.js'
import { logger } from './config/logger.js'
import { checkDatabase, closePool } from './db/pool.js'
import { schemaState, schemaWarning } from './db/schema.js'
import { startNightly, stopNightly } from './modules/backups/service.js'

async function main(): Promise<void> {
  // Said once, at startup, not on every print: an installation that upgrades and
  // sets nothing keeps working, and the operator still hears that the QR codes
  // are being signed with the session key.
  const printKey = printKeyWarning(process.env)
  if (printKey !== null) logger.warn(printKey)

  const app = await buildApp()

  const db = await checkDatabase()
  if (db.ok) {
    logger.info({ version: db.version?.split(' ').slice(0, 2).join(' ') }, 'database reachable')

    // The database and the build have to be the same generation: a build that
    // writes a column its database does not have fails every write while every
    // read works, and the person at the screen only sees "a server error".
    // Said once, at startup, in the words that fix it.
    const warning = schemaWarning(await schemaState())
    if (warning !== null) logger.error(warning)
  } else {
    logger.warn('database is not reachable; /health will report it until it is')
  }

  await app.listen({ host: env.HOST, port: env.PORT })

  // The nightly database copy. It checks every fifteen minutes and takes one a
  // day at or after BACKUP_HOUR, so a machine that was off at that hour still
  // takes its copy when it comes back.
  startNightly()

  // A Windows service stop sends SIGTERM through NSSM; Ctrl+C sends SIGINT.
  // Closing the server first stops accepting connections, then the pool drains.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      logger.info({ signal }, 'shutting down')
      stopNightly()
      app
        .close()
        .then(() => closePool())
        .then(() => process.exit(0))
        .catch((error: unknown) => {
          logger.error({ err: error }, 'shutdown failed')
          process.exit(1)
        })
    })
  }
}

main().catch((error: unknown) => {
  logger.error({ err: error }, 'the API failed to start')
  process.exit(1)
})
