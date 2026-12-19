/**
 * النسخ الاحتياطي: a copy of the database, taken by a button and once a night.
 *
 * What a copy is: `pg_dump` of the public schema as plain SQL, gzipped, written
 * to var/backups and, when a second location is configured, copied there too.
 * Plain SQL rather than a custom archive because it can be opened and read with
 * a text editor and restored with `psql`, without a second tool of the same
 * version as the server. It is the copy you can still use in five years.
 *
 * Six rules this file keeps:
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
 *  5. The disk is checked before the run: a dump that fills the disk takes the
 *     database down with it, so a run with too little room refuses and says how
 *     much is free.
 *  6. The file is opened before it is called a copy. A dump that was cut short
 *     gunzips to a file that ends in the middle of a table, and a hash of those
 *     bytes matches itself perfectly. So every run decompresses what it wrote and
 *     looks for the line pg_dump writes at the end; a file without it is deleted
 *     and the run is recorded as failed.
 *
 * What this file does not do: prove the copy restores. That needs a second
 * database and a real restore, which is `restore.ts` and `npm run backup:check`.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, statSync, statfsSync, unlinkSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { createGunzip, createGzip } from 'node:zlib'
import { env } from '../../config/env.js'
import { logger } from '../../config/logger.js'
import { query, queryOne, withTransaction } from '../../db/pool.js'
import { AppError, errors } from '../../lib/errors.js'
import { appendAudit } from '../../plugins/audit.js'
import { manifestOf, type TableManifest } from './manifest.js'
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
  /** The failure's code, so the screen can say it in the reader's language. */
  errorCode: string | null
  createdBy: string | null
  createdByName: string | null
  diskFreeBytes: number | null
  copyPath: string | null
  copyAt: string | null
  copyError: string | null
  /** What the database held when the dump finished; null on copies taken before
   *  this was recorded. */
  manifest: TableManifest | null
}

const SELECT = `
  SELECT b.id, b.kind, b.status,
         b.started_at AS "startedAt",
         b.finished_at AS "finishedAt",
         b.byte_size::int AS "byteSize",
         b.sha256, b.file_name AS "fileName", b.error, b.error_code AS "errorCode",
         b.disk_free_bytes::double precision AS "diskFreeBytes",
         b.copy_path AS "copyPath", b.copy_at AS "copyAt", b.copy_error AS "copyError",
         b.manifest,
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

/** The second location, or null when none is configured. Created if missing. */
function copyDirectory(): string | null {
  if (env.BACKUP_COPY_DIR === undefined) return null
  const dir = resolve(process.cwd(), env.BACKUP_COPY_DIR)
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
        fail(errors.toolMissing(basename(cmd).replace(/\.exe$/i, ''), cmd))
        return
      }
      fail(error)
    })
    child.on('close', (code) => done({ code: code ?? -1, out, err }))
  })
}

/**
 * Where PostgreSQL's own programs are installed on this machine.
 *
 * The configured default is the bare name, which only resolves when the database's
 * bin folder is on the PATH the API runs with. A Windows service does not get the
 * PATH the installer wrote for the desktop, so the bare name found nothing and
 * every copy failed with "pg_dump was not found at pg_dump" (owner, 2026-12-12).
 * So the bare name is looked up where PostgreSQL actually installs to, newest
 * major version first, before the run gives up and asks for PG_DUMP_PATH.
 */
function installedTool(tool: 'pg_dump' | 'psql'): string | null {
  const candidates: string[] = []
  if (process.platform === 'win32') {
    for (const root of [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)']]) {
      if (root === undefined || root === '') continue
      for (let major = 18; major >= 12; major -= 1) {
        candidates.push(join(root, 'PostgreSQL', String(major), 'bin', `${tool}.exe`))
      }
    }
  } else {
    candidates.push(`/usr/bin/${tool}`, `/usr/local/bin/${tool}`, `/opt/homebrew/bin/${tool}`)
    for (let major = 18; major >= 12; major -= 1) {
      candidates.push(`/usr/lib/postgresql/${major}/bin/${tool}`)
    }
    candidates.push(`/Applications/Postgres.app/Contents/Versions/latest/bin/${tool}`)
  }
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

/**
 * The pg_dump to run. `PG_DUMP_PATH` in the environment wins over the configured
 * value, so a machine where the matching tool lives somewhere else (a versioned
 * install folder, for instance) needs a restart, not a rebuild. A bare default
 * means "find it", not "the PATH has it".
 */
export function dumpTool(): string {
  const fromEnv = process.env.PG_DUMP_PATH
  const configured = fromEnv !== undefined && fromEnv.length > 0 ? fromEnv : env.PG_DUMP_PATH
  if (configured !== 'pg_dump') return configured
  return installedTool('pg_dump') ?? configured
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

/** A copy already running is not started twice, and a drill does not run beside
 *  one: both write and read the same folder and the same server. */
export async function assertNotRunning(): Promise<void> {
  const running = await queryOne<{ id: string }>(
    `SELECT id FROM backups WHERE status = 'running' AND started_at > now() - interval '1 hour'`,
  )
  if (running !== undefined) {
    throw errors.conflict('BACKUP_RUNNING', 'A copy is already being written')
  }
}

/** Free bytes on the volume that holds `dir`, or null where the platform cannot say. */
export function freeBytes(dir: string): number | null {
  try {
    const stat = statfsSync(dir)
    return Number(stat.bavail) * Number(stat.bsize)
  } catch {
    // Windows without the call, or a path that is not there yet: "unknown" is
    // the honest answer and the run goes ahead.
    return null
  }
}

/** How much room a run needs: the floor, or three times the last copy if larger. */
export function requiredBytes(lastCopyBytes: number | null): number {
  const floor = env.BACKUP_MIN_FREE_MB * 1024 * 1024
  const threeCopies = lastCopyBytes === null ? 0 : lastCopyBytes * 3
  return Math.max(floor, threeCopies)
}

/**
 * Refuses a run that would fill the disk. The dump is written beside the
 * database, so a full disk stops the database as well as the copy.
 */
async function assertDiskSpace(dir: string): Promise<number | null> {
  const last = await queryOne<{ bytes: string | null }>(
    `SELECT max(byte_size)::text AS bytes FROM backups WHERE status = 'done'`,
  )
  const lastBytes = last?.bytes === null || last?.bytes === undefined ? null : Number(last.bytes)
  const free = freeBytes(dir)
  if (free === null) return null
  const need = requiredBytes(lastBytes)
  if (free < need) {
    const mb = (value: number) => Math.floor(value / (1024 * 1024))
    throw errors.conflict(
      'DISK_LOW',
      `only ${mb(free)} MB free where the copies are written and a copy needs ${mb(need)} MB; ` +
        'free some space or move BACKUP_DIR to a bigger disk',
    )
  }
  return free
}

/**
 * Opens the file that was just written and looks for the line pg_dump prints
 * last. Anything else means the dump was cut short, whatever its hash says.
 *
 * Returns the number of bytes the file expands to, which is also the check that
 * the gzip itself is intact (zlib refuses a stream whose CRC does not match).
 */
export async function assertDumpComplete(path: string): Promise<number> {
  let total = 0
  let tail = ''
  try {
    for await (const chunk of createReadStream(path).pipe(createGunzip())) {
      const text = chunk.toString('utf8')
      total += Buffer.byteLength(text, 'utf8')
      tail = (tail + text).slice(-8192)
    }
  } catch (error) {
    throw new Error(`the copy does not open as gzip: ${(error as Error).message}`)
  }
  if (total === 0) throw new Error('the copy is empty')
  if (!tail.includes('-- PostgreSQL database dump complete')) {
    throw new Error('the copy stops before the end of the dump, so it is incomplete')
  }
  return total
}

/**
 * Writes the finished file to the second location and checks the copy byte for
 * byte. A copy that cannot be written is recorded, not thrown: the copy beside
 * the database is still good, and the health report is where the missing second
 * location shows up.
 */
async function copyOffsite(
  path: string,
  sha256: string,
): Promise<{ path: string; at: string; error: string | null } | null> {
  const dir = copyDirectory()
  if (dir === null) return null
  const destination = join(dir, basename(path))
  try {
    await copyFile(path, destination)
    const hash = createHash('sha256')
    await new Promise<void>((done, fail) => {
      createReadStream(destination)
        .on('data', (chunk: string | Buffer) => hash.update(chunk))
        .on('end', () => done())
        .on('error', fail)
    })
    const got = hash.digest('hex')
    if (got !== sha256) {
      unlinkSync(destination)
      return { path: destination, at: new Date().toISOString(), error: 'the second copy did not match the first' }
    }
    return { path: destination, at: new Date().toISOString(), error: null }
  } catch (error) {
    return { path: destination, at: new Date().toISOString(), error: (error as Error).message.slice(0, 500) }
  }
}

/**
 * Takes a copy and records it. `actor` is null for the nightly run, which has no
 * person behind it.
 */
export async function runBackup(actor: AuthContext | null, kind: BackupKind): Promise<BackupRow> {
  await assertNotRunning()

  const dir = directory()
  // A pre-flight failure is written down before it is thrown. The nightly run has
  // nobody reading the log, so a copy that never started used to leave the page
  // looking exactly like a copy that was never due: nothing at all.
  let free: number | null
  try {
    await assertToolMatches()
    free = await assertDiskSpace(dir)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await query(
      `INSERT INTO backups (kind, status, created_by, finished_at, error, error_code)
       VALUES ($1, 'failed', $2, now(), $3, $4)`,
      [kind, actor?.userId ?? null, message.slice(0, 500), error instanceof AppError ? error.code : null],
    )
    logger.error({ kind, message }, 'the database copy could not start')
    throw error
  }

  const at = new Date()
  const fileName = fileNameFor(kind, at)
  const path = join(dir, fileName)
  // The dump is written under a name that cannot be mistaken for a finished copy
  // and renamed only once it has been opened and found complete.
  const part = `${path}.part`
  const started = await queryOne<{ id: string }>(
    `INSERT INTO backups (kind, status, created_by, disk_free_bytes) VALUES ($1, 'running', $2, $3) RETURNING id`,
    [kind, actor?.userId ?? null, free],
  )
  const id = started!.id

  // A failure arrives either as a plain sentence or as the AppError that says
  // which code it was. It used to be typed as a string while an AppError was
  // passed in, so a missing pg_dump crashed on `.slice` instead of recording why
  // the copy never started.
  const fail = async (failure: string | Error): Promise<BackupRow> => {
    const message = typeof failure === 'string' ? failure : failure.message
    const code = failure instanceof AppError ? failure.code : null
    for (const leftover of [part, `${part}.gz`]) {
      if (existsSync(leftover)) unlinkSync(leftover)
    }
    await query(
      `UPDATE backups SET status = 'failed', finished_at = now(), error = $2, error_code = $3 WHERE id = $1`,
      [id, message.slice(0, 500), code],
    )
    logger.error({ kind, message }, 'the database copy failed')
    const failed = await queryOne<BackupRow>(`${SELECT} WHERE b.id = $1`, [id])
    return failed!
  }

  const connection = target()
  const child = spawn(dumpTool(), [...connection.args, '--file', part], {
    env: { ...process.env, PGPASSWORD: connection.password },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString()
    if (stderr.length > 4000) stderr = stderr.slice(-4000)
  })

  const code = await new Promise<number>((done) => {
    child.on('error', () => done(-1))
    child.on('close', (exit) => done(exit ?? -1))
  })

  if (code !== 0 || !existsSync(part)) {
    return await fail(stderr.trim() || `pg_dump exited with ${code}`)
  }

  // What the database held the moment the dump finished. This is the baseline
  // the drill compares against; without it a restore that lost rows is
  // indistinguishable from a morning of new ones. A failure here is not a
  // failed copy, so it is logged and the copy goes ahead without a baseline.
  let manifest: TableManifest | null = null
  try {
    manifest = await manifestOf(env.DATABASE_OWNER_URL ?? env.DATABASE_URL)
    await query(`UPDATE backups SET manifest = $2::jsonb, manifest_at = now() WHERE id = $1`, [
      id,
      JSON.stringify(manifest),
    ])
  } catch (error) {
    logger.warn({ err: error }, 'the copy was written but its manifest was not recorded')
  }

  // Gzipped afterwards rather than through the dump's own stream, so the hash is
  // over the exact bytes the owner downloads and can check.
  const gz = `${part}.gz`
  await new Promise<void>((done, rejected) => {
    const source = createReadStream(part)
    const sink = createWriteStream(gz)
    source.pipe(createGzip({ level: 6 })).pipe(sink)
    sink.on('finish', () => done())
    sink.on('error', rejected)
    source.on('error', rejected)
  })
  unlinkSync(part)

  try {
    await assertDumpComplete(gz)
  } catch (error) {
    return await fail((error as Error).message)
  }

  renameSync(gz, path)

  const hash = createHash('sha256')
  await new Promise<void>((done, rejected) => {
    createReadStream(path)
      .on('data', (chunk: string | Buffer) => hash.update(chunk))
      .on('end', () => done())
      .on('error', rejected)
  })
  const digest = hash.digest('hex')
  const size = statSync(path).size

  const offsite = await copyOffsite(path, digest)

  await query(
    `UPDATE backups
        SET status = 'done', finished_at = now(), byte_size = $2, sha256 = $3, file_name = $4,
            copy_path = $5, copy_at = $6, copy_error = $7
      WHERE id = $1`,
    [id, size, digest, fileName, offsite?.path ?? null, offsite?.at ?? null, offsite?.error ?? null],
  )
  if (actor !== null) {
    await withTransaction((tx) =>
      appendAudit(tx, {
        actorUserId: actor.userId,
        roleAtTime: actor.role,
        action: 'backup.taken',
        entity: 'backup',
        entityId: id,
        after: { kind, byteSize: size, fileName, copyPath: offsite?.path ?? null },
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

/** The path of a finished copy on disk, for the drill. Throws when it is missing. */
export async function filePathOf(id: string): Promise<{ row: BackupRow; path: string }> {
  return await openFile(id)
}

/** Hours since the newest finished copy, for the health page. */
export async function latestAgeHours(): Promise<number | null> {
  const row = await queryOne<{ hours: number | null }>(
    `SELECT floor(extract(epoch FROM now() - max(finished_at)) / 3600)::int AS hours
       FROM backups WHERE status = 'done'`,
  )
  return row?.hours ?? null
}

/**
 * Nightly copies are kept for 30 days, in both locations; the register keeps
 * every row. A half-written file left by a crash is removed after a day, so a
 * dead run cannot fill the folder one attempt at a time.
 */
async function pruneNightly(): Promise<void> {
  const cutoff = Date.now() - 30 * 86_400_000
  const stalePart = Date.now() - 86_400_000
  const folders = [resolve(process.cwd(), env.BACKUP_DIR), copyDirectory()].filter(
    (value): value is string => value !== null,
  )
  for (const folder of folders) {
    try {
      for (const name of readdirSync(folder)) {
        const path = join(folder, name)
        if (name.endsWith('.part') || name.endsWith('.part.gz')) {
          if (statSync(path).mtimeMs < stalePart) unlinkSync(path)
          continue
        }
        if (!name.includes('-nightly.sql.gz')) continue
        if (statSync(path).mtimeMs < cutoff) unlinkSync(path)
      }
    } catch (error) {
      // Pruning is housekeeping: a full disk is worth a log line, not a failed run.
      logger.warn({ err: error, folder }, 'could not prune old copies')
    }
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

/** A restore drill, as the backup screen reads it. */
export type CheckRow = {
  id: string
  backupId: string | null
  status: 'running' | 'passed' | 'failed'
  startedAt: string
  finishedAt: string | null
  scratchDatabase: string | null
  tablesCompared: number | null
  rowsCompared: number | null
  mismatchedTables: string[]
  detail: string | null
}

const CHECK_SELECT = `
  SELECT c.id, c.backup_id AS "backupId", c.status,
         c.started_at AS "startedAt", c.finished_at AS "finishedAt",
         c.scratch_database AS "scratchDatabase",
         c.tables_compared AS "tablesCompared", c.rows_compared::double precision AS "rowsCompared",
         c.mismatched_tables AS "mismatchedTables", c.detail
    FROM backup_checks c`

/** The newest restore drills, newest first. */
export async function listChecks(limit = 5): Promise<CheckRow[]> {
  return query<CheckRow>(`${CHECK_SELECT} ORDER BY c.started_at DESC LIMIT $1`, [limit])
}

/**
 * The state of the copies, in one object: how old the newest one is, whether the
 * run after it failed, where the second copy went, and when the last drill
 * passed. `warnings` is a list of short tokens, so a monitor and the screen can
 * both read it without parsing sentences.
 */
export type BackupState = {
  state: 'ok' | 'stale' | 'missing' | 'failing'
  ageHours: number | null
  lastDoneAt: string | null
  /**
   * The last run that failed. `code` is what the screen speaks; `message` is the
   * machine's English sentence, kept for the log and for support, and never
   * printed on a screen (owner, 2026-12-14).
   */
  lastError: { at: string; code: string | null; message: string } | null
  copy: {
    state: 'ok' | 'stale' | 'missing' | 'failed' | 'not_configured'
    ageHours: number | null
    sameDevice: boolean | null
    path: string | null
  }
  check: CheckRow | null
  diskFreeBytes: number | null
  warnings: string[]
  config: {
    backupDir: string
    copyDir: string | null
    nightlyHour: number
    minFreeMb: number
    toolPath: string
    toolFound: boolean
  }
}

export async function state(): Promise<BackupState> {
  const newest = await queryOne<{
    finishedAt: string
    ageHours: number
    copyPath: string | null
    copyAt: string | null
    copyError: string | null
  }>(
    `SELECT finished_at AS "finishedAt",
            floor(extract(epoch FROM now() - finished_at) / 3600)::int AS "ageHours",
            copy_path AS "copyPath", copy_at AS "copyAt", copy_error AS "copyError"
       FROM backups WHERE status = 'done' ORDER BY finished_at DESC LIMIT 1`,
  )
  const failure = await queryOne<{ startedAt: string; errorCode: string | null; message: string }>(
    `SELECT started_at AS "startedAt", error_code AS "errorCode",
            coalesce(error, 'no reason recorded') AS message
       FROM backups
      WHERE status = 'failed'
        AND started_at > coalesce((SELECT max(finished_at) FROM backups WHERE status = 'done'), '-infinity'::timestamptz)
      ORDER BY started_at DESC LIMIT 1`,
  )
  const check = (await listChecks(1))[0] ?? null

  let backupState: BackupState['state']
  if (failure !== undefined) backupState = 'failing'
  else if (newest === undefined) backupState = 'missing'
  else if (newest.ageHours > env.BACKUP_MAX_AGE_HOURS) backupState = 'stale'
  else backupState = 'ok'

  let copyState: BackupState['copy'] = { state: 'not_configured', ageHours: null, sameDevice: null, path: null }
  if (env.BACKUP_COPY_DIR !== undefined) {
    if (newest === undefined) {
      copyState = { state: 'missing', ageHours: null, sameDevice: null, path: null }
    } else if (newest.copyError !== null) {
      copyState = { state: 'failed', ageHours: null, sameDevice: null, path: newest.copyPath }
    } else if (newest.copyPath === null) {
      copyState = { state: 'missing', ageHours: null, sameDevice: null, path: null }
    } else {
      const copyAge = Math.floor((Date.now() - new Date(newest.copyAt ?? newest.finishedAt).getTime()) / 3_600_000)
      copyState = {
        state: copyAge > env.BACKUP_MAX_AGE_HOURS ? 'stale' : 'ok',
        ageHours: copyAge,
        sameDevice: sameDevice(newest.copyPath, resolve(process.cwd(), env.BACKUP_DIR)),
        path: newest.copyPath,
      }
    }
  }

  const warnings: string[] = []
  if (backupState === 'missing') warnings.push('backup_missing')
  if (backupState === 'stale') warnings.push('backup_stale')
  if (backupState === 'failing') warnings.push('backup_failed')
  if (copyState.state === 'missing') warnings.push('copy_missing')
  if (copyState.state === 'stale') warnings.push('copy_stale')
  if (copyState.state === 'failed') warnings.push('copy_failed')
  if (copyState.sameDevice === true) warnings.push('copy_same_disk')
  if (check === null) warnings.push('check_missing')
  else if (check.status === 'failed') warnings.push('check_failed')
  else if (
    check.status === 'passed' &&
    Date.now() - new Date(check.startedAt).getTime() > env.BACKUP_CHECK_MAX_AGE_DAYS * 86_400_000
  ) {
    warnings.push('check_stale')
  }

  const resolvedDir = resolve(process.cwd(), env.BACKUP_DIR)
  const free = freeBytes(resolvedDir)
  if (free !== null && free < env.BACKUP_MIN_FREE_MB * 1024 * 1024) warnings.push('disk_low')

  const toolPath = dumpTool()
  const toolFound = await run(toolPath, ['--version'])
    .then((result) => result.code === 0)
    .catch(() => false)
  if (!toolFound) warnings.push('tool_missing')

  return {
    state: backupState,
    ageHours: newest?.ageHours ?? null,
    lastDoneAt: newest?.finishedAt ?? null,
    lastError:
      failure === undefined
        ? null
        : { at: failure.startedAt, code: failure.errorCode ?? null, message: failure.message },
    copy: copyState,
    check,
    diskFreeBytes: free,
    warnings,
    config: {
      backupDir: resolvedDir,
      copyDir: env.BACKUP_COPY_DIR === undefined ? null : resolve(process.cwd(), env.BACKUP_COPY_DIR),
      nightlyHour: env.BACKUP_HOUR,
      minFreeMb: env.BACKUP_MIN_FREE_MB,
      toolPath,
      toolFound,
    },
  }
}

/** Whether two paths sit on the same volume, or null when that cannot be told. */
function sameDevice(a: string, b: string): boolean | null {
  try {
    return statSync(a).dev === statSync(b).dev
  } catch {
    return null
  }
}
