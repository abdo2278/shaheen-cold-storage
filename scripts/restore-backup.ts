/**
 * Puts a copy back into a database. This is the recovery step, not the drill;
 * `npm run backup:check` is the drill and touches nothing that matters.
 *
 *   npm run backup:restore -- --db shaheen_restored              newest copy
 *   npm run backup:restore -- --db shaheen_restored --id <uuid>
 *   npm run backup:restore -- --db shaheen_restored --file "D:\...\shaheen-....sql.gz"
 *   npm run backup:restore -- --db shaheen_dev --replace --live  the real recovery
 *
 * A restore needs an empty database: a plain-SQL dump creates its tables, and a
 * database that already has them makes every CREATE fail. So an existing target
 * is refused unless --replace is given, and --replace drops it first. Restoring
 * over the live database also needs --live, because the service must be stopped
 * first or it fights the restore for the tables.
 *
 * The app role's privileges are applied afterwards, because a restored database
 * without them fails at sign-in with "permission denied for table backups".
 */
import { existsSync } from 'node:fs'
import { env } from '../src/config/env.js'
import { logger } from '../src/config/logger.js'
import { closePool } from '../src/db/pool.js'
import { errors } from '../src/lib/errors.js'
import { list, filePathOf } from '../src/modules/backups/service.js'
import { createScratch, dropScratch, grantOn, restoreFile } from '../src/modules/backups/restore.js'

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  return value !== undefined && !value.startsWith('--') ? value : undefined
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`)
}

/** The database this service is using, so a restore cannot quietly land on it. */
function liveDatabase(): string {
  return decodeURIComponent(new URL(env.DATABASE_OWNER_URL ?? env.DATABASE_URL).pathname.replace(/^\//, ''))
}

async function copyToRestore(): Promise<string> {
  const file = argument('file')
  if (file !== undefined) {
    if (!existsSync(file)) throw errors.notFound(`copy ${file}`)
    return file
  }
  const id = argument('id')
  if (id !== undefined) return (await filePathOf(id)).path
  const rows = await list(1)
  if (rows[0] === undefined) throw errors.conflict('NO_BACKUP', 'there is no finished copy to restore')
  return (await filePathOf(rows[0].id)).path
}

async function main(): Promise<void> {
  const database = argument('db')
  if (database === undefined) throw errors.badRequest('name the database to restore into: --db <name>')
  if (database === 'postgres') {
    throw errors.badRequest('postgres is the maintenance database, not a place to restore into')
  }

  const path = await copyToRestore()
  const isLive = database === liveDatabase()
  const replace = flag('replace')

  if (isLive && !flag('live')) {
    throw errors.conflict(
      'RESTORE_ON_LIVE',
      `${database} is the database this service is using. Stop the service and pass --live as well if that is really what you mean`,
    )
  }

  console.log(`copy      ${path}`)
  console.log(`database  ${database}${isLive ? '  (THE LIVE DATABASE)' : ''}`)

  if (replace) {
    console.log('')
    console.log(`--replace: ${database} will be dropped and rebuilt from the copy. Press Ctrl+C now to stop.`)
    await new Promise((done) => setTimeout(done, 3000))
    console.log('dropping')
    await dropScratch(database)
  }

  console.log('creating an empty database')
  await createScratch(database).catch((error: unknown) => {
    if ((error as Error).message.includes('already exists')) {
      throw errors.conflict(
        'RESTORE_TARGET_EXISTS',
        `${database} already exists. A restore needs an empty database: pass --replace to drop it and rebuild it from the copy`,
      )
    }
    throw error
  })

  console.log('restoring')
  await restoreFile(path, database)

  console.log('applying the app role privileges')
  await grantOn(database)

  console.log('')
  console.log('done.')
  console.log(`  point the service at it:  DATABASE_URL / DATABASE_OWNER_URL ... /${database}`)
  console.log('  then start the service and sign in.')
  if (!isLive) console.log(`  when you are happy with it, drop it:  DROP DATABASE "${database}";`)
}

main()
  .then(async () => {
    await closePool()
    process.exit(0)
  })
  .catch(async (error: unknown) => {
    logger.error({ err: error }, 'the restore could not run')
    await closePool()
    process.exit(1)
  })
