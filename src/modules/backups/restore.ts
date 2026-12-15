/**
 * Does the copy actually restore?
 *
 * A dump that opens is not a copy that restores. The only proof is to load it
 * into a database of its own and compare what came back with what went in, which
 * is what this file does: create a scratch database, restore the file into it
 * with `psql`, give the app role its grants, then compare every table's row count
 * and a content digest of its rows, every sequence, and the list of migrations.
 *
 * Three rules:
 *  1. The scratch database is not the database. A drill that restored over the
 *     live database would be the disaster it is meant to protect against, so the
 *     name is always generated here, always ends in a timestamp, and is dropped
 *     when the drill ends unless it was asked to be kept.
 *  2. The comparison is on content, not on counts alone: two tables can hold the
 *     same number of different rows. The digest is md5 over the md5 of each row,
 *     sorted, so it does not depend on the order the rows came back in.
 *  3. A drill records itself before it starts. A drill that dies leaves
 *     'running' behind, which is the truth about a check that never finished.
 */
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, openSync, readSync, closeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createGunzip } from 'node:zlib'
import pg from 'pg'
import { env } from '../../config/env.js'
import { applyGrants } from '../../db/grants.js'
import { AppError, errors } from '../../lib/errors.js'
import { digestsOf, tablesOf, type TableManifest } from './manifest.js'
import { dumpTool } from './service.js'

/** The psql to load a copy with: the one beside pg_dump unless told otherwise. */
export function psqlTool(): string {
  const fromEnv = process.env.PSQL_PATH ?? env.PSQL_PATH
  if (fromEnv !== undefined && fromEnv.length > 0) return fromEnv
  const suffix = process.platform === 'win32' ? '.exe' : ''
  const beside = join(dirname(dumpTool()), `psql${suffix}`)
  return beside === `psql${suffix}` ? `psql${suffix}` : beside
}

/** The connection that may create and drop databases. */
function adminUrl(): string {
  return env.RESTORE_ADMIN_URL ?? env.DATABASE_OWNER_URL ?? env.DATABASE_URL
}

/** The same connection pointed at another database. */
function urlFor(url: string, database: string): string {
  const parsed = new URL(url)
  parsed.pathname = `/${database}`
  return parsed.toString()
}

/** A name that cannot collide with the real database or with a second drill. */
export function scratchName(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return (
    `shaheen_restore_check_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  )
}

async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    return await work(client)
  } finally {
    await client.end()
  }
}

/** Creates the empty database the copy is restored into. */
export async function createScratch(name: string): Promise<void> {
  const role = new URL(adminUrl()).username
  try {
    await withClient(urlFor(adminUrl(), 'postgres'), async (client) => {
      await client.query(`CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8'`)
    })
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code === '42501') {
      throw errors.conflict(
        'RESTORE_NO_CREATEDB',
        `the ${role} role may not create a database, so the drill has nowhere to restore into. ` +
          `Run this once as the postgres user: ALTER ROLE ${role} CREATEDB;`,
      )
    }
    throw error
  }
}

export async function dropScratch(name: string): Promise<void> {
  await withClient(urlFor(adminUrl(), 'postgres'), async (client) => {
    // WITH (FORCE) closes the sessions still attached to the database, but it
    // needs permission over each of them, and a session that belongs to another
    // role makes it fail with "permission denied to terminate process" - which
    // is how a drill that worked a second earlier fails to clean up. So: ask
    // nicely first, then end the sessions this role may end, then force.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await client.query(`DROP DATABASE IF EXISTS "${name}"`)
        return
      } catch (error) {
        const code = (error as { code?: string }).code
        if (code !== '55006') throw error // not "being accessed by other users"
        await client.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
            WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [name],
        )
        await new Promise((done) => setTimeout(done, 250))
      }
    }
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
  })
}

/** True when the file is gzip, false when it is plain SQL. */
function isGzip(path: string): boolean {
  const buffer = Buffer.alloc(2)
  const fd = openSync(path, 'r')
  try {
    readSync(fd, buffer, 0, 2, 0)
  } finally {
    closeSync(fd)
  }
  return buffer[0] === 0x1f && buffer[1] === 0x8b
}

/**
 * Loads the file into `database` with psql, which is the tool a plain-SQL dump
 * needs. Any error stops the drill and is reported, except the one a fresh
 * database always produces: `public` already exists, and the dump creates it.
 */
export async function restoreFile(path: string, database: string): Promise<void> {
  if (!existsSync(path)) throw errors.notFound(`copy ${path}`)
  const url = new URL(urlFor(adminUrl(), database))
  const args = [
    '--quiet',
    '--no-psqlrc',
    '--host',
    url.hostname,
    '--port',
    url.port === '' ? '5432' : url.port,
    '--username',
    decodeURIComponent(url.username),
    '--dbname',
    database,
  ]

  await new Promise<void>((done, fail) => {
    const child = spawn(psqlTool(), args, {
      env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) },
      stdio: ['pipe', 'ignore', 'pipe'],
    })
    let stderr = ''
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
      if (stderr.length > 20000) stderr = stderr.slice(-20000)
    })
    child.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        fail(errors.toolMissing('psql', psqlTool()))
        return
      }
      fail(error)
    })
    const source = createReadStream(path)
    const stream = isGzip(path) ? source.pipe(createGunzip()) : source
    stream.pipe(child.stdin)
    stream.on('error', (error: Error) => fail(new Error(`the copy could not be read: ${error.message}`)))
    child.stdin.on('error', () => {
      // psql exiting early closes the pipe; the exit code below says why.
    })
    child.on('close', (code) => {
      const problems = stderr
        .split('\n')
        .filter((line) => line.includes('ERROR:'))
        .filter((line) => !line.includes('schema "public" already exists'))
      if (code !== 0 || problems.length > 0) {
        fail(
          new Error(
            `psql exited with ${code}: ${(problems.length > 0 ? problems.join('; ') : stderr.trim()).slice(0, 900)}`,
          ),
        )
        return
      }
      done()
    })
  })
}

export type TableResult = {
  table: string
  sourceRows: number
  restoredRows: number
  sameDigest: boolean
}

export type CheckResult = {
  tables: number
  rows: number
  perTable: TableResult[]
  sequences: number
  migrations: number
  /** Things that cannot be explained by the shop working after the copy was
   *  taken: a missing table, rows the copy does not have, a sequence or a
   *  migration that disagrees. Any of these means the copy is not trustworthy. */
  mismatches: string[]
  /** Tables that hold different rows than the source, in the direction of later
   *  activity. The restore itself is sound; the copy is simply older than the
   *  database. */
  changed: string[]
  /** Tables left out on purpose, with the reason. */
  skipped: string[]
  /** True when the copy carried a record of what the database held, so the rows
   *  themselves were proven and not only the table list. */
  proven: boolean
}

/**
 * The register of the copies is written while the copy is taken, so the dump can
 * never contain its own row and the drill's own row does not exist yet. Those two
 * tables are checked for presence, not compared row for row.
 */
const NOT_COMPARABLE = ['backups', 'backup_checks']


async function sequencesOf(url: string): Promise<Map<string, string>> {
  return await withClient(url, async (client) => {
    const result = await client.query<{ sequencename: string; last_value: string | null }>(
      `SELECT sequencename::text AS sequencename, last_value::text AS last_value
         FROM pg_sequences WHERE schemaname = 'public' ORDER BY 1`,
    )
    return new Map(result.rows.map((row) => [row.sequencename, row.last_value ?? 'unused']))
  })
}

async function migrationsOf(url: string): Promise<string[]> {
  return await withClient(url, async (client) => {
    const result = await client.query<{ line: string }>(
      `SELECT filename || ':' || checksum AS line FROM schema_migrations ORDER BY 1`,
    )
    return result.rows.map((row) => row.line)
  })
}

/**
 * Compares the restored copy with the database it was taken from.
 *
 * When the copy carries a manifest (what the database held when the dump
 * finished) that is the baseline, and the comparison is exact in both
 * directions: fewer rows than the manifest means the restore lost them, more
 * means it invented them. Without one, the live database is the baseline and the
 * comparison can only report what moved since.
 */
export async function compareDatabases(
  sourceUrl: string,
  restoredUrl: string,
  manifest: TableManifest | null = null,
): Promise<CheckResult> {
  const tables = await tablesOf(sourceUrl)
  const source = await digestsOf(sourceUrl, tables)
  const restored = await digestsOf(restoredUrl, tables)

  const perTable: TableResult[] = []
  const mismatches: string[] = []
  const changed: string[] = []
  const skipped: string[] = []
  let rows = 0
  let differing = 0

  for (const table of tables) {
    const from = source.get(table)!
    const to = restored.get(table)!
    rows += from.rows
    const sameDigest = from.digest === to.digest
    perTable.push({ table, sourceRows: from.rows, restoredRows: to.rows, sameDigest })
    if (NOT_COMPARABLE.includes(table)) {
      skipped.push(`${table} (the register of the copies itself)`)
      continue
    }

    const expected = manifest?.[table]
    if (expected !== undefined) {
      // The baseline is what the database held at the moment of the copy.
      if (to.rows !== expected.rows) {
        mismatches.push(
          `${table}: the copy was taken with ${expected.rows} rows and the restored copy has ${to.rows}`,
        )
      } else if (to.digest !== expected.digest) {
        mismatches.push(`${table}: ${expected.rows} rows came back but their contents are not what was copied`)
      }
      if (!sameDigest) {
        differing++
        changed.push(`${table}: the database has changed since the copy was taken`)
      }
      continue
    }

    // No manifest (a copy taken before one was recorded): the live database is
    // the only baseline there is.
    if (from.rows === to.rows && sameDigest) continue
    differing++
    if (to.rows > from.rows) {
      mismatches.push(`${table}: ${from.rows} rows in the source but ${to.rows} in the restored copy`)
    } else if (from.rows > to.rows) {
      changed.push(`${table}: ${from.rows - to.rows} rows added after the copy was taken`)
    } else {
      changed.push(`${table}: ${from.rows} rows changed after the copy was taken`)
    }
  }

  if (manifest !== null) {
    for (const table of Object.keys(manifest)) {
      if (!tables.includes(table) && !NOT_COMPARABLE.includes(table)) {
        mismatches.push(`${table}: the copy holds this table but the restored database does not`)
      }
    }
  } else {
    // Without a manifest a few tables moving is the shop working; most of them
    // moving is a restore that came back different from what went in.
    const comparable = tables.length - skipped.length
    if (comparable > 0 && differing > comparable / 2) {
      mismatches.push(
        `${differing} of ${comparable} tables differ from the source, which is not activity after the copy: ` +
          'the restored copy is not trustworthy',
      )
    }
  }

  const sourceSequences = await sequencesOf(sourceUrl)
  const restoredSequences = await sequencesOf(restoredUrl)
  for (const [name, value] of sourceSequences) {
    const other = restoredSequences.get(name)
    if (other === undefined) {
      mismatches.push(`sequence ${name} is missing from the restored copy`)
    } else if (other !== value) {
      mismatches.push(`sequence ${name}: ${value} in the source, ${other} in the restored copy`)
    }
  }

  const sourceMigrations = await migrationsOf(sourceUrl)
  const restoredMigrations = await migrationsOf(restoredUrl)
  if (sourceMigrations.join('|') !== restoredMigrations.join('|')) {
    mismatches.push('the list of applied migrations differs')
  }

  return {
    tables: tables.length,
    rows,
    perTable,
    sequences: sourceSequences.size,
    migrations: sourceMigrations.length,
    mismatches,
    changed,
    skipped,
    proven: manifest !== null,
  }
}

/**
 * The app role's own check: after a restore the tables are there but the grants
 * are not, and the app fails at sign-in with "permission denied for table
 * backups". Reading through the app connection catches that here instead of on
 * the morning it is needed.
 */
export async function appRoleCanRead(restoredDatabase: string): Promise<string | null> {
  const url = urlFor(env.DATABASE_URL, restoredDatabase)
  try {
    await withClient(url, async (client) => {
      await client.query('SELECT count(*) FROM backups')
      await client.query('SELECT count(*) FROM movements')
      await client.query('SELECT count(*) FROM settings')
    })
    return null
  } catch (error) {
    return (error as Error).message
  }
}

/** Gives the restored database the privileges the app needs. */
export async function grantOn(database: string): Promise<void> {
  await applyGrants(urlFor(adminUrl(), database))
}

export type DrillOptions = {
  /** The file to restore. Defaults to the newest finished copy. */
  path: string
  /** The backup row it came from, when it came from the register. */
  backupId?: string
  /** Keep the scratch database (for looking at it afterwards). */
  keep?: boolean
  /** Where the comparison reads the original from. */
  sourceUrl?: string
  /** What the database held when the copy was taken, when the register has it. */
  manifest?: TableManifest | null
  onProgress?: (line: string) => void
}

/** What happened to the scratch database, for a drill that threw. */
export type ScratchInfo = { scratch: string; scratchDropped: boolean; dropError: string | null }

export type DrillOutcome = {
  scratch: string
  restoredBytes: number
  result: CheckResult
  appRoleError: string | null
  passed: boolean
  /** False when the scratch database could not be dropped: it is still there. */
  scratchDropped: boolean
  dropError: string | null
}

/**
 * The whole drill: restore the file into a scratch database, compare it with the
 * source, and drop the scratch database.
 */
export async function drill(options: DrillOptions): Promise<DrillOutcome> {
  const say = options.onProgress ?? (() => {})
  const sourceUrl = options.sourceUrl ?? env.DATABASE_OWNER_URL ?? env.DATABASE_URL

  // A drill that was killed leaves its scratch database behind. They are swept
  // before a new one is made, so a machine that has crashed in the middle of a
  // few drills does not slowly fill its disk with old copies of the database.
  const swept = await sweepOldScratch().catch(() => 0)
  if (swept > 0) say(`dropped ${swept} scratch database(s) left by earlier drills`)

  const scratch = scratchName()
  say(`creating ${scratch}`)
  await createScratch(scratch)

  let outcome: DrillOutcome | null = null
  let failure: unknown
  // Tracked outside `outcome` because a drill that threw never set one, and the
  // screen was then told the scratch database had been left behind when it had
  // been dropped: an instruction to go and clean up something that is not there
  // (owner, 2026-12-14).
  let scratchDropped = false
  let dropError: string | null = null

  try {
    say(`restoring ${options.path} into ${scratch}`)
    await restoreFile(options.path, scratch)

    // Everything from here to the comparison reads the restored copy. A failure
    // in this block is the copy's business, not the live database's: a dump that
    // came back without the tables this build expects is an unusable copy, and
    // naming it "run npm run migrate" would send the operator to the wrong
    // problem (owner, 2026-12-14).
    let result: CheckResult
    let appRoleError: string | null
    try {
      say('applying the app role privileges')
      await grantOn(scratch)

      say('comparing the two databases')
      const restoredUrl = urlFor(adminUrl(), scratch)
      result = await compareDatabases(sourceUrl, restoredUrl, options.manifest ?? null)
      appRoleError = await appRoleCanRead(scratch)
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError(
        'RESTORE_COPY_INCOMPLETE',
        409,
        `the restored copy could not be read: ${(error as Error).message}`,
      )
    }
    if (appRoleError !== null) result.mismatches.push(`the app role cannot read the restored copy: ${appRoleError}`)

    outcome = {
      scratch,
      restoredBytes: result.rows,
      result,
      appRoleError,
      passed: result.mismatches.length === 0,
      scratchDropped: false,
      dropError: null,
    }
  } catch (error) {
    failure = error
  } finally {
    // The drop runs whatever happened above: a restore that failed halfway has
    // already created tables, and leaving the database behind would fill the
    // disk one drill at a time.
    if (options.keep === true) {
      say(`keeping ${scratch}`)
    } else {
      say(`dropping ${scratch}`)
      try {
        await dropScratch(scratch)
        scratchDropped = true
      } catch (error) {
        dropError = (error as Error).message
        say(`could not drop ${scratch}: ${dropError}`)
      }
    }
  }

  if (outcome === null) {
    // The caller needs to know what happened to the scratch database even when
    // the drill itself failed, so it travels on the error.
    const error = failure instanceof Error ? failure : new Error(String(failure))
    ;(error as Error & { scratchInfo?: ScratchInfo }).scratchInfo = { scratch, scratchDropped, dropError }
    throw error
  }

  outcome.scratchDropped = scratchDropped
  outcome.dropError = dropError
  return outcome
}

/**
 * Scratch databases are named with the minute they were made. One older than a
 * day is a drill that never finished; it is dropped so repeated runs cannot fill
 * the disk with copies of the database.
 */
export async function scratchDatabases(): Promise<string[]> {
  return await withClient(urlFor(adminUrl(), 'postgres'), async (client) => {
    const result = await client.query<{ datname: string }>(
      `SELECT datname FROM pg_database WHERE datname LIKE 'shaheen_restore_check_%' ORDER BY 1`,
    )
    return result.rows.map((row) => row.datname)
  })
}

export async function sweepOldScratch(): Promise<number> {
  const stale = await scratchDatabases()
  const cutoff = Date.now() - 86_400_000
  let dropped = 0
  for (const name of stale) {
    const stamp = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/.exec(name.replace('shaheen_restore_check_', ''))
    if (stamp === null) continue
    const made = new Date(
      Number(stamp[1]),
      Number(stamp[2]) - 1,
      Number(stamp[3]),
      Number(stamp[4]),
      Number(stamp[5]),
      Number(stamp[6]),
    )
    if (made.getTime() > cutoff) continue
    await dropScratch(name)
    dropped++
  }
  return dropped
}
