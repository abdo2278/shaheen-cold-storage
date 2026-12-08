/**
 * Starts the API (plan section 3.8: Node on 127.0.0.1:3000, behind Caddy).
 *
 * Startup order matters: if the database is not reachable the API still starts,
 * because a running API that answers /health with "db down" is far more useful
 * than one that crashed and left the phone guessing.
 */
import { buildApp } from './app.js'
import { env } from './config/env.js'
import { logger } from './config/logger.js'
import { checkDatabase, closePool } from './db/pool.js'

async function main(): Promise<void> {
  const app = await buildApp()

  const db = await checkDatabase()
  if (db.ok) {
    logger.info({ version: db.version?.split(' ').slice(0, 2).join(' ') }, 'database reachable')
  } else {
    logger.warn('database is not reachable; /health will report it until it is')
  }

  await app.listen({ host: env.HOST, port: env.PORT })

  // A Windows service stop sends SIGTERM through NSSM; Ctrl+C sends SIGINT.
  // Closing the server first stops accepting connections, then the pool drains.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      logger.info({ signal }, 'shutting down')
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
