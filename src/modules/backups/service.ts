/**
 * النسخ الاحتياطي: a copy of the database, taken by a button and once a night.
 *
 * What a copy is: `pg_dump` of the public schema as plain SQL, gzipped, written
 * to var/backups. Plain SQL rather than a custom archive because it can be
 * opened and read with a text editor and restored with `psql`, without a second
 * tool of the same version as the server. It is the copy you can still use in
 * five years.
 *
 * Four rules this file keeps:
 *  1. A copy is a file plus a row. The row is written before the dump starts, so
 *     a run that dies leaves 'running' behind instead of a night that never
 *     happened; the health page reads the newest 'done' row.
 *  2. One copy at a time. Two dumps of the same database at once double the disk
 *     and the load for no second copy of any value.
 *  3. The tool is checked before the run, not after: a pg_dump older than the
 *     server produces a file that looks fine and cannot be restored, so the run
 *     refuses and says which two versions disagreed.
 *  4. The dump is never pointed at a database the service does not already use:
 *     the owner connection when one is configured (it can read every table),
 *     otherwise the application connection.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { createReadStream } from 'node:fs'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { env } from '../../config/env.js'
import { logger } from '../../config/logger.js'
import { query, queryOne, withTransaction } from '../../db/pool.js'
import { errors } from '../../lib/errors.js'
import { appendAudit } from '../../plugins/audit.js'
import type { AuthContext } from '../../types/fastify.js'

export type BackupKind = 'manual' | 'nightly'
export type BackupStatus = 'running' | 'done' | 'failed'

export type BackupRow = {
  id: string
  kind: BackupKind
  status: BackupStatus
  startedAt: string
  finishedAt: string | null
  byteSize: number | null
  sha256: string | null
  fileName: string | null
  error: string | null
  createdBy: string | null
  createdByName: string | null
}

const SELECT = `
  SELECT b.id, b.kind, b.status,
         b.started_at AS "startedAt",
         b.finished_at AS "finishedAt",
         b.byte_size::int AS "byteSize",
         b.sha256, b.file_name AS "fileName", b.error,
         b.created_by AS "createdBy", u.full_name AS "createdByName"
    FROM backups b
    LEFT JOIN users u ON u.id = b.created_by`

/** The newest copies, newest first. */
export async function list(limit = 20): Promise<BackupRow[]> {
  return query<BackupRow>(`${SELECT} ORDER BY b.started_at DESC LIMIT $1`, [limit])
}

function directory(): string {
  const dir = resolve(process.cwd(), env.BACKUP_DIR)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

/** Where a copy is written: the date and hour are in the name, so it sorts. */
function fileNameFor(kind: BackupKind, at: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}`
  return `shaheen-${stamp}-${kind}.sql.gz`
}

/** The connection the dump reads from: the owner when there is one. */
function target(): { args: string[]; password: string } {
  const raw = env.DATABASE_OWNER_URL ?? env.DATABASE_URL
  const url = new URL(raw)
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  return {
    args: [
      '--format=plain',
      '--no-owner',
      '--no-privileges',
      '--schema=public',
      '--host',
      url.hostname,
      '--port',
      url.port === '' ? '5432' : url.port,
      '--username',
      decodeURIComponent(url.username),
      '--dbname',
      database,
    ],
    password: decodeURIComponent(url.password),
  }
}

function run(cmd: string, args: string[], password?: string): Promise<{ code: number; out: string; err: string }> {
  return new Promise((done, fail) => {
    const child = spawn(cmd, args, {
      env: password === undefined ? process.env : { ...process.env, PGPASSWORD: password },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      err += chunk.toString()
    })
    child.on('error', (error: NodeJS.ErrnoException) => {
      // A missing binary is not a failed dump: say which tool is missing.
      if (error.code === 'ENOENT') {
        fail(errors.badRequest(`pg_dump was not found at ${cmd}`))
        return
      }
      fail(error)
    })
    child.on('close', (code) => done({ code: code ?? -1, out, err }))
  })
}

/**
 * The pg_dump to run. `PG_DUMP_PATH` in the environment wins over the configured
 * value, so a machine where the matching tool lives somewhere else (a versioned
 * install folder, for instance) needs a restart, not a rebuild.
 */
function dumpTool(): string {
  const fromEnv = process.env.PG_DUMP_PATH
  return fromEnv !== undefined && fromEnv.length > 0 ? fromEnv : env.PG_DUMP_PATH
}

/** The tool that was checked, so a changed path is checked again rather than trusted. */
let checked: { tool: string } | null = null

/**
 * Refuses to run a tool older than the server: that pair produces a file that
 * looks complete and will not restore.
 */
async function assertToolMatches(): Promise<void> {
  const tool = dumpTool()
  if (checked !== null && checked.tool === tool) return
  const version = await run(tool, ['--version'])
  if (version.code !== 0) throw errors.badRequest(`pg_dump could not be run: ${version.err.trim()}`)
  const major = Number(/\(PostgreSQL\)\s+(\d+)/.exec(version.out)?.[1] ?? NaN)
  const server = await queryOne<{ major: number }>(
    `SELECT (current_setting('server_version_num')::int / 10000) AS major`,
  )
  const serverMajor = server?.major ?? 0
  if (Number.isNaN(major)) throw errors.badRequest(`pg_dump reported an unknown version: ${version.out.trim()}`)
  if (major < serverMajor) {
    // The pair produces a file that looks complete and will not restore, so the
    // run refuses and names both versions.
    throw errors.conflict(
      'PG_DUMP_VERSION',
      `pg_dump is version ${major} and the database is version ${serverMajor}; the copy would not restore`,
    )
  }
  checked = { tool }
}

/** A copy already running is not started twice. */
async function assertNotRunning(): Promise<void> {
  const running = await queryOne<{ id: string }>(
    `SELECT id FROM backups WHERE status = 'running' AND started_at > now() - interval '1 hour'`,
  )
  if (running !== undefined) {
    throw errors.conflict('BACKUP_RUNNING', 'A copy is already being written')
  }
}

/**
 * Takes a copy and records it. `actor` is null for the nightly run, which has no
 * person behind it.
 */
export async function runBackup(actor: AuthContext | null, kind: BackupKind): Promise<BackupRow> {
  await assertNotRunning()
  await assertToolMatches()

  const at = new Date()
  const fileName = fileNameFor(kind, at)
  const path = join(directory(), fileName)
  const started = await queryOne<{ id: string }>(
    `INSERT INTO backups (kind, status, created_by) VALUES ($1, 'running', $2) RETURNING id`,
    [kind, actor?.userId ?? null],
  )
  const id = started!.id

  const connection = target()
  const child = spawn(
    dumpTool(),
    [...connection.args, '--file', path],
    { env: { ...process.env, PGPASSWORD: connection.password }, stdio: ['ignore', 'ignore', 'pipe'] },
  )
  let stderr = ''
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString()
    if (stderr.length > 4000) stderr = stderr.slice(-4000)
  })

  const code = await new Promise<number>((done) => {
    child.on('error', () => done(-1))
    child.on('close', (exit) => done(exit ?? -1))
  })

  if (code !== 0 || !existsSync(path)) {
    await query(
      `UPDATE backups SET status = 'failed', finished_at = now(), error = $2 WHERE id = $1`,
      [id, (stderr.trim() || `pg_dump exited with ${code}`).slice(0, 500)],
    )
    logger.error({ kind, code }, 'the database copy failed')
    const failed = await queryOne<BackupRow>(`${SELECT} WHERE b.id = $1`, [id])
    return failed!
  }

  // Gzipped afterwards rather than through the dump's own stream, so the hash is
  // over the exact bytes the owner downloads and can check.
  await pipeline(createReadStream(path), createGzip({ level: 6 }), createWriteStream(`${path}.gz.tmp`))
  unlinkSync(path)
  const gz = `${path}.gz.tmp`
  const { renameSync } = await import('node:fs')
  renameSync(gz, path)

  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  const size = statSync(path).size

  await query(
    `UPDATE backups SET status = 'done', finished_at = now(), byte_size = $2, sha256 = $3, file_name = $4 WHERE id = $1`,
    [id, size, hash.digest('hex'), fileName],
  )
  if (actor !== null) {
    await withTransaction((tx) =>
      appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'backup.taken',
        entity: 'backup',
        entityId: id,
        after: { kind, byteSize: size, fileName },
        requestId: actor.requestId,
        deviceId: actor.deviceId,
      }),
    )
  }
  await pruneNightly()
  const done = await queryOne<BackupRow>(`${SELECT} WHERE b.id = $1`, [id])
  return done!
}

/** The copy's bytes, for the download. */
export async function openFile(id: string): Promise<{ row: BackupRow; path: string }> {
  const row = await queryOne<BackupRow>(`${SELECT} WHERE b.id = $1`, [id])
  if (row === undefined) throw errors.notFound('Backup')
  if (row.status !== 'done' || row.fileName === null) {
    throw errors.conflict('BACKUP_NOT_READY', 'This copy did not finish, so there is no file')
  }
  const dir = resolve(process.cwd(), env.BACKUP_DIR)
  const path = resolve(dir, row.fileName)
  // The name comes from the database, but a path is still checked to stay inside
  // the backup folder before it is streamed.
  if (!path.startsWith(dir) || !existsSync(path)) throw errors.notFound('Backup file')
  return { row, path }
}

/** Hours since the newest finished copy, for the health page. */
export async function latestAgeHours(): Promise<number | null> {
  const row = await queryOne<{ hours: number | null }>(
    `SELECT floor(extract(epoch FROM now() - max(finished_at)) / 3600)::int AS hours
       FROM backups WHERE status = 'done'`,
  )
  return row?.hours ?? null
}

/** Nightly copies are kept for 30 days; the register keeps every row. */
async function pruneNightly(): Promise<void> {
  try {
    const dir = resolve(process.cwd(), env.BACKUP_DIR)
    const cutoff = Date.now() - 30 * 86_400_000
    for (const name of readdirSync(dir)) {
      if (!name.includes('-nightly.sql.gz')) continue
      const path = join(dir, name)
      if (statSync(path).mtimeMs < cutoff) unlinkSync(path)
    }
  } catch (error) {
    // Pruning is housekeeping: a full disk is worth a log line, not a failed run.
    logger.warn({ err: error }, 'could not prune old nightly copies')
  }
}

let timer: NodeJS.Timeout | null = null

/**
 * The nightly copy. One check every fifteen minutes, and it runs once a day at
 * or after BACKUP_HOUR: a machine that was off at 02:00 still takes its copy when
 * it comes back, and a restart does not take a second one because the register
 * already holds today's.
 */
export function startNightly(now: () => Date = () => new Date()): void {
  if (timer !== null) return
  const tick = async (): Promise<void> => {
    try {
      const at = now()
      if (at.getHours() < env.BACKUP_HOUR) return
      const recent = await queryOne<{ id: string }>(
        `SELECT id FROM backups WHERE kind = 'nightly' AND status IN ('done', 'running')
           AND started_at > now() - interval '20 hours'`,
      )
      if (recent !== undefined) return
      await runBackup(null, 'nightly')
      logger.info('the nightly database copy finished')
    } catch (error) {
      logger.error({ err: error }, 'the nightly database copy failed')
    }
  }
  timer = setInterval(() => void tick(), 15 * 60 * 1000)
  timer.unref()
  void tick()
}

/** Stops the timer (the tests start and stop it). */
export function stopNightly(): void {
  if (timer !== null) clearInterval(timer)
  timer = null
}
