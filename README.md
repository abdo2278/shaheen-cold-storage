# Shaheen Cold Storage API, Phase 1 (Foundation)

This is Phase 1 of the cold storage system build plan, built as the plan describes
it in section 14.2: repository, configuration, migrations, authentication, role
checks, the master data (users, chambers, categories, items, shelf life),
settings, the audit log, the error envelope and `/health`.

Plain SQL, no ORM. Fastify 5 and zod. PostgreSQL 17. Node 22.

## Requirements

- Node.js 22.23.5 (the version the tests ran on)
- PostgreSQL 17.12 (the version the tests ran on)
- npm

## Set up the database

Two roles, two databases (plan section 5.9). The owner role owns the schema and
runs migrations. The app role is what the API connects as, and it cannot update
or delete the audit log.

```sql
CREATE ROLE shaheen_owner LOGIN PASSWORD 'owner_dev_pw';
CREATE ROLE shaheen_app   LOGIN PASSWORD 'app_dev_pw';

CREATE DATABASE shaheen_dev  OWNER shaheen_owner;
CREATE DATABASE shaheen_test OWNER shaheen_owner;
```

## Configure

```bash
cp .env.example .env
```

Then edit two things in `.env`: the two connection strings (the example uses
port 5432 and the passwords above) and `JWT_SECRET`, which must be at least 32
characters. `src/config/env.ts` refuses to start if a value is missing or too
short, and it prints which one.

## Run it locally

```bash
npm install
npm run migrate                     # applies src/db/migrations in order
npm run db:grants                   # gives shaheen_app its privileges
npm run create-admin -- --username admin --name "Mohamed Ahmed"
npm run dev                         # tsx watch, http://127.0.0.1:3000
```

On Windows, `npm run migrate` and `npm run db:grants` need the fixed "run directly" check (it compares `pathToFileURL(process.argv[1]).href` with `import.meta.url`). Without it they exit silently and do nothing, and the database stays empty.

`create-admin` prints the temporary password once. The account is created with
`must_change_password = true`, so the first login returns
`PASSWORD_CHANGE_REQUIRED` and the only thing it can do is change the password.

Check it is up:

```bash
curl http://127.0.0.1:3000/health
```

## Tests

The tests run against a real PostgreSQL database, not mocks. Point them at the
test database (the same one `shaheen_owner` owns) and run:

```bash
export TEST_DATABASE_URL="postgresql://shaheen_app:app_dev_pw@127.0.0.1:5432/shaheen_test"
export TEST_DATABASE_OWNER_URL="postgresql://shaheen_owner:owner_dev_pw@127.0.0.1:5432/shaheen_test"
npm test
```

400 tests, 119 suites, all passing. Each suite migrates the test database, then
empties the tables between tests.

## Build

```bash
npm run typecheck     # tsc --noEmit
npm run build         # emits dist/
npm start             # node dist/server.js
```

## Project layout

```
.env.example
.gitignore
package-lock.json
package.json
src/app.ts
src/config/env.ts
src/config/logger.ts
src/db/create-admin.ts
src/db/grants.ts
src/db/migrate.ts
src/db/migrations/001_enums.sql
src/db/migrations/010_users.sql
src/db/migrations/015_settings.sql
src/db/migrations/016_audit_log.sql
src/db/migrations/020_master_data.sql
src/db/pool.ts
src/lib/canonical-json.ts
src/lib/capabilities.ts
src/lib/common-passwords.ts
src/lib/dates.ts
src/lib/errors.ts
src/lib/hash-chain.ts
src/lib/pagination.ts
src/lib/passwords.ts
src/lib/settings-catalogue.ts
src/lib/tokens.ts
src/lib/validate.ts
src/modules/audit/controller.ts
src/modules/audit/repository.ts
src/modules/audit/routes.ts
src/modules/audit/schema.ts
src/modules/audit/service.ts
src/modules/auth/controller.ts
src/modules/auth/repository.ts
src/modules/auth/routes.ts
src/modules/auth/schema.ts
src/modules/auth/service.ts
src/modules/categories/controller.ts
src/modules/categories/repository.ts
src/modules/categories/routes.ts
src/modules/categories/schema.ts
src/modules/categories/service.ts
src/modules/health/controller.ts
src/modules/health/routes.ts
src/modules/health/service.ts
src/modules/items/controller.ts
src/modules/items/repository.ts
src/modules/items/routes.ts
src/modules/items/schema.ts
src/modules/items/service.ts
src/modules/settings/controller.ts
src/modules/settings/repository.ts
src/modules/settings/routes.ts
src/modules/settings/schema.ts
src/modules/settings/service.ts
src/modules/users/controller.ts
src/modules/users/repository.ts
src/modules/users/routes.ts
src/modules/users/schema.ts
src/modules/users/service.ts
src/modules/warehouses/controller.ts
src/modules/warehouses/repository.ts
src/modules/warehouses/routes.ts
src/modules/warehouses/schema.ts
src/modules/warehouses/service.ts
src/plugins/audit.ts
src/plugins/auth.ts
src/plugins/error-mapper.ts
src/plugins/rbac.ts
src/plugins/request-id.ts
src/server.ts
src/test/helpers/app.ts
src/test/helpers/db.ts
src/test/helpers/env.ts
src/test/helpers/factories.ts
src/test/integration/audit.test.ts
src/test/integration/auth.test.ts
src/test/integration/health.test.ts
src/test/integration/master-data.test.ts
src/test/integration/phase-1-exit.test.ts
src/test/integration/rbac.test.ts
src/test/integration/settings.test.ts
src/test/integration/users.test.ts
src/test/unit/dates.test.ts
src/test/unit/hash-chain.test.ts
src/test/unit/pagination.test.ts
src/test/unit/passwords.test.ts
src/types/fastify.d.ts
tsconfig.build.json
tsconfig.json
```

Every module follows the same four files: `routes.ts` (URL, method, permission,
schema), `controller.ts` (HTTP in and out), `service.ts` (rules), `repository.ts`
(SQL). Plan section 3.3 asks for that split, so the tests can call a service
without HTTP, and the SQL is all in one place per module.

## Decisions the plan left open, and what I chose

These are also commented at the place in the code where each one was made.

1. **Migration numbering.** The plan lists 20 migrations for Phase 1 but only
   five tables exist in Phase 1, so the files are numbered in gaps of five:
   `001_enums`, `010_users`, `015_settings`, `016_audit_log`, `020_master_data`.
   Later phases fill the gaps. Two orderings in the plan cannot be applied as
   written: `user_warehouses` references `warehouses`, so it lives in `020`
   after `warehouses` is created (the plan puts it in the users migration), and
   `settings` and `audit_log` are numbered 070 and 080 in the plan's listing but
   Phase 1 needs them, so they moved into the 001-020 range. Migrations are
   forward-only: there is no `down` step, as the plan requires.
2. **Dates come back as `YYYY-MM-DD`.** `node-postgres` turns a `date` column
   into a JavaScript `Date` at local midnight, which then serialises as a full
   timestamp. The API contract in section 7 says `YYYY-MM-DD`, so repository
   queries cast date columns with `::text`. Look for `::text` next to any date
   column.
3. **An unknown URL answers 404, not 401.** The auth hook runs before routing
   has anything to match. It now lets a request with no route through
   (`request.is404`), so `/api/v1/nope` returns the normal error envelope with
   code `NOT_FOUND` instead of a misleading 401.
4. **The audit hash material is canonical JSON.** Postgres `jsonb` does not keep
   key order, so hashing the stored object would produce a different hash on
   read than on write. `src/lib/canonical-json.ts` sorts keys before hashing, and
   both the write and the verify path use it.
5. **Passwords: argon2id at the OWASP baseline.** 19 MiB memory, 2 iterations,
   parallelism 1, with a check against a list of common passwords and against
   the username. Parameters are in `src/lib/passwords.ts`.
6. **Refresh tokens are stored hashed.** The database keeps a SHA-256 hash, so a
   dump or backup does not hand out sessions. Each use rotates the token, and
   presenting an already-used token revokes the whole family (reuse detection).
   `users.token_version` is bumped on a password change or role change, which
   invalidates every outstanding access and refresh token for that user.
7. **Settings are a code catalogue, values in the database.** The keys, types,
   defaults and validation live in `src/lib/settings-catalogue.ts` (plan
   appendix A), the values in the `settings` table. A change is written as a
   pending request that an admin approves, and both the request and the approval
   are audited.
8. **Rate limits are per route.** `@fastify/rate-limit` is registered with
   `global: false` because plan section 6.8 gives login a stricter limit than
   the rest.


## Phase 2: the ledger core

Added on top of Phase 1, in the same shape (routes, controller, service,
repository, schema per module):

- Migrations `030_batches.sql` (batches, batch_balances, the two movement enums)
  and `040_permits_and_ledger.sql` (permits, movements, indexes, the append-only
  trigger).
- `src/modules/batches` (create with an opening movement, list, read, movements),
  `src/modules/movements` (inflow, outflow, return, adjustment, reversal, list,
  read) and `src/modules/inventory` (stock, FEFO, expiry, summary, snapshot).
- `src/lib/expiry.ts`: the expiry bands, computed once in TypeScript and once in
  SQL from the same thresholds, which are read from settings on every request.
- `/health` now also reports `ledgerMismatchBatches`, the balance-versus-ledger
  check from plan section 5.8. Zero is healthy; the page turns red otherwise.

### The lock, in one paragraph

Every stock change runs inside `withTransaction()` (which sets `lock_timeout` to
2 s, `statement_timeout` to 5 s, and retries a serialisation failure twice),
locks the balance row with `SELECT ... FOR UPDATE`, re-reads the quantity from
that locked row, refuses a negative result, then writes the movement and the new
balance in the same transaction. Two phones dispatching the last carton are
serialised by that lock: the second reads the new number and gets
`409 INSUFFICIENT_STOCK` with the conflict body from plan section 7.3. Nothing is
reserved and nothing is retried behind the storekeeper's back.

### Decisions Phase 2 had to make

1. **The signed number lives in `qty_delta`.** The plan's schema says
   `qty > 0` and its integrity query says an adjustment is "signed at insert".
   Both cannot be true of one column, so `qty` stays the positive magnitude and
   `qty_delta` is what the balance moves by, with a CHECK that pins each type to
   its sign (`inflow` and `return` positive, `outflow` negative, `adjustment`
   either, `reversal` whatever undoes the original).
2. **A movement can be reversed once.** `UNIQUE (reverses_movement_id)` makes a
   second reversal a database error as well as `409 ALREADY_REVERSED`, and the
   reversal always undoes exactly the original delta rather than taking a number
   from the caller.
3. **Permits are scoped per chamber per year** (`UNIQUE (warehouse_id,
   permit_year, permit_no)`), as plan section 5.11 decides. A duplicate answers
   `409 PERMIT_DUPLICATE` and names the movement that already holds the number.
4. **The opening quantity is dated the day it is entered**, not the production
   date: it is the day the stock was counted into the system. It is written as an
   ordinary `inflow` movement, never as a bare balance.
5. **An expired batch is refused, and an admin can override with a reason.**
   `409 BATCH_EXPIRED` unless `overrideReason` is given; the reason is stored on
   the movement and audited.
6. **Bands come from settings, not constants.** `expiry.thresholds.red/orange/
   yellow` are read per request, so a change shows on the next screen refresh.
   The same numbers go into the SQL, checked to be whole days first.
7. **An adjustment is approved by the admin posting it** (the CHECK requires an
   approver). Phase 4 adds the second-person approval path; until then this is
   the honest single-person version and it is audited.
8. **Not built yet, on purpose:** `GET /batches/:id/drift` (needs the recompute
   rules from Phase 5), `POST /batches/recompute-expiry` and its bulk form
   (Phase 5), attachments and the permit PDF (Phase 3). The comment at the top of
   each `routes.ts` says so.

## What Phase 1 does not include

The Phase 1 endpoint list in the plan also names four routes that read tables
which arrive in later phases. They are not stubbed, because a stub that returns
zeros is worse than a route that is not there yet:

- `GET /warehouses/:id/summary` (needs batches)
- `GET /items/:id/drift` (needs stock counts)
- `POST /batches/:id/recompute-expiry` (needs batches)
- `GET /audit/export.xlsx` (needs the xlsx writer from a later phase)

Their absence is noted in the comment at the top of each module's `routes.ts`.

Nothing in this repository has been pushed anywhere.

## Phase 3: phone dispatch and approvals

The first phase with a phone app in it. A storekeeper records a dispatch in a
chamber, with or without a network; an admin approves the ones above the carton
threshold; the paper permit can be scanned onto the record and printed from it.

### What is in it

Backend (`src/modules/`):

- `submissions/` - `POST /submissions`, `GET /submissions`, `GET /submissions/:id`,
  `POST /submissions/:id/{approve,reject,cancel}`, and
  `POST /submissions/:id/attachments` for the permit scan.
- `movements/permit.ts` - `POST /movements/:id/permit.pdf` renders the permit,
  `GET` returns the last one rendered.

The phone app (`web/`): React 19 + TypeScript + Vite, Arabic RTL with an English
switch, installable as a PWA. Three screens and one that takes over:

- **Dispatch** - the storekeeper picks the batch he is drawing from, out of that
  product's batches, each row showing its own production and expiry dates and its
  own balance. Quantity is stepped with two big buttons, destination and receiver
  default to the usual ones, the permit number is the only thing typed.
- **Outbox** - what is waiting on the phone, with a count in the tab bar.
- **Approvals** - the admin's pending list, approve or reject one at a time.
- **Conflict** - shown instead of the tabs when a queued dispatch comes back 409:
  requested against current, the reason, and three actions.

### Run it

```bash
npm run migrate                      # adds 050_workflow.sql if not applied
npm run dev                          # the API on 127.0.0.1:3000
npm run dev:web                      # the app on 127.0.0.1:5173, proxying /api
npm run build:web                    # static files into dist-web/
```

Opening the app with `?mock=1` answers from fixtures instead of the API, which is
how the screens were inspected without a database. `?lang=ar` and `?lang=en` force
a language, `?tab=outbox` opens on a tab, `?screen=conflict` shows the conflict
screen from a fixture. Without those parameters the app talks to the real API.

### What the tests cover

`npm test` runs 204 tests. The ones new in this phase:

- `src/test/integration/submissions.test.ts` (13): auto-approve at or below the
  threshold writes the outflow in the same transaction; above it the stock does
  not move until approval; `client_uuid` retry returns the first submission; a
  stale `snapshotQty` stores a conflict with `BATCH_CHANGED`; a duplicate permit
  number is refused with the existing movement's id; a storekeeper is limited to
  their own chambers; a second decision is `ALREADY_DECIDED`; approving with
  insufficient stock leaves the submission pending.
- `src/test/integration/attachments.test.ts` (4): the bytes land on disk and the
  sha256 in the row is the sha256 of those bytes; before approval the scan hangs
  off the submission, after approval off the movement; another storekeeper's
  dispatch is a 404; a text file is a 400.
- `src/test/integration/permit-pdf.test.ts` (3): a real PDF comes back from the
  machine's Chrome, starts with `%PDF`, is stored, and leaves a finished
  `pdf_jobs` row; `GET` returns it; `GET` before rendering is a 404.
- `npm run test:web` (6): the outbox sends oldest first, keeps an item queued
  after a network failure, keeps a conflict with its detail and blocks later
  flushes until it is resolved, and marks a 422 failed instead of retrying it.

### Decisions this phase

1. **The outbox is the idempotency layer.** A dispatch typed offline carries a
   uuid made on the phone; the server has `dispatch_submissions.client_uuid`
   UNIQUE and answers a repeat with the submission that already exists. A resend
   after a dropped response cannot post the movement twice.
2. **A conflict is a stored result, not an error.** The submission is saved with
   status `conflict` and the section 7.3 detail, so the storekeeper sees it on the
   conflict screen instead of losing the record. The outbox keeps it too, and
   refuses to flush anything behind it.
3. **The service worker is hand-written, not Workbox.** The plan names
   `vite-plugin-pwa` and Workbox. Three files are cached and one navigation is
   handled; a generated worker would have hidden the single behaviour that matters
   here, which is that the shell opens with no signal. `/api/` is never cached: a
   stale quantity is worse than no answer.
4. **No router.** The plan lists `react-router`. Three tabs and a screen that takes
   over do not need one, and a router would add a history edge case to the offline
   path. `?tab=` is read for bookmarks and screenshots.
5. **The permit PDF is printed by Chrome**, as the plan's stack table says, rather
   than drawn with a PDF library: Chromium is the only thing on the machine that
   shapes Arabic correctly without extra work. The HTML is self-contained; nothing
   is fetched. A failed render leaves a `failed` row in `pdf_jobs` with the error,
   which is the record of a permit that was never produced.
6. **The scan goes on disk under a generated name**, with the sha256 in
   `attachments`. The name the phone sent is never used as a path.
7. **A batch is its own unit, and the storekeeper names it.** The user's rule: a
   dispatch names one batch explicitly, availability is that batch's own balance,
   nothing allocates across batches, and nothing orders by age or seniority
   anywhere. So `GET /inventory/fefo` (which split a quantity across the soonest
   expiring batches) is gone, `GET /batches` returns creation order by default
   instead of expiry order, and expiry order survives only where the report is
   about expiry dates, behind an explicit `orderBy=expiry`. A shortfall stays that
   batch's conflict: nothing fills it from another batch. The batch row identity
   stays what the schema already made it, warehouse + item + production date.
8. **Twenty cartons per tap.** The plan's budget is five taps from opening the app
   to a recorded dispatch. Picking the batch costs one, so at ten cartons per tap a
   sixty-carton trip costs seven; at twenty it costs five. Twenty is a guess that
   fits the budget; the real step should come from the first month of trips.
9. **Arabic labels are provisional.** The plan is explicit that the words the
   storekeepers use have to be collected on the floor. Every string is in
   `web/src/i18n.ts` and nowhere else, so changing them is one file.

### What is not proven here

- A real dispatch in a real cold room, on a real phone, with gloves on. The tap
  sizes and contrast are in the CSS and were checked on rendered screenshots at
  phone size, but a glove is not a fingertip and -18C is not a screenshot.
- Installing the app on the workshop's actual phones (iOS needs "Add to Home
  Screen"; Android shows an install prompt). The manifest and service worker are
  in place; the install itself was not done on a device.
- The phone UI has **no camera button for the permit scan yet**. The endpoint
  exists and is tested; the capture step on the phone is still to build, because
  it needs a decision on the device (camera or file picker) that is worth taking
  with the storekeepers present.
- A real network drop mid-flush. The outbox logic is unit-tested; the browser
  path was exercised by hand, not by a device going in and out of coverage.

## The copies: what runs, and how to prove one works

A copy is a plain-SQL dump of the `public` schema, gzipped, with ownership and
privileges left out (`--no-owner --no-privileges`). Plain SQL because it can be
opened in a text editor and loaded with `psql`, with no second tool of a matching
version. A copy is only worth having if it restores, so the system also records
what the database held when each copy was taken and can prove a copy against it.

### What runs on its own

- **One copy a night**, at or after `BACKUP_HOUR` (default 02:00, local). A
  machine that was off at that hour takes its copy when it comes back. Last 30
  nights are kept; the register keeps every run.
- **A second copy** in `BACKUP_COPY_DIR`, when that is set: a USB drive, or a
  folder on another machine. The copy is checked byte for byte against the first.
- **A check before each run**: `pg_dump` must match the server's major version,
  and the disk must have room for the copy (three times the last copy, or
  `BACKUP_MIN_FREE_MB`, whichever is larger).
- **A check after each run**: the file is opened and must end where `pg_dump`
  ends. A dump cut short by a full disk is deleted and the night is recorded as
  failed, because its hash would match itself perfectly.
- **What the database held** is written down with each copy: per table, the row
  count and a content digest. That is the baseline the restore check compares
  against, so a restore that lost rows cannot hide behind "the shop kept working".

### Seeing that it happened

The screen النسخ الاحتياطي shows three things: the last copy and how old it is,
whether there is a second copy and where, and the last restore check with what it
compared. `GET /health` carries the same facts as `backup` and a `warnings` list
(`backup_missing`, `backup_stale`, `backup_failed`, `copy_missing`, `copy_stale`,
`copy_failed`, `copy_same_disk`, `check_missing`, `check_failed`, `check_stale`,
`disk_low`). `GET /api/v1/backups/status` is the admin's version with the paths.

### Proving a copy restores

    npm run backup:check

It takes the newest finished copy, creates a scratch database, loads the copy
into it with `psql`, gives the app role its grants, then compares every table's
row count and content digest, every sequence, and the list of migrations against
what was recorded when the copy was taken. The scratch database is dropped at the
end. Exit code 0 means it matched; 1 means it did not, and the differences are
printed.

    npm run backup:check -- --id <uuid>        one row from the register
    npm run backup:check -- --file <path>      a copy you downloaded and copied back
    npm run backup:check -- --keep             leave the scratch database to look at

Run it once a week, at night when the warehouse is quiet. A copy taken before
this change carries no record of what it held; the check still loads it and
compares the live database, but it says `proven NO`, because only the tables were
checked, not the rows.

The check needs to create a database. If the role cannot, it says so and the fix
is one line, run once as the postgres user:

    ALTER ROLE shaheen_owner CREATEDB;

### Putting a copy back

    npm run backup:restore -- --db shaheen_restored            # newest copy
    npm run backup:restore -- --db shaheen_restored --id <uuid>
    npm run backup:restore -- --db shaheen_restored --file "D:\...\shaheen-....sql.gz"

That creates the database, loads the copy, and applies the app role's grants. Point
the service at it (`DATABASE_URL` and `DATABASE_OWNER_URL`) and start it.

A restore needs an empty database, because the dump creates its tables. To restore
over the live one, stop the service first, then:

    npm run backup:restore -- --db shaheen_dev --replace --live

`--replace` drops the database and rebuilds it from the copy; `--live` is the
second confirmation that the database named is the one the service uses.

### What these copies do not protect against

- A copy in `BACKUP_DIR` sits on the same disk as the database: it survives a bad
  query, a dropped table or a wrong import, not a dead disk. Set
  `BACKUP_COPY_DIR` to a USB drive or another machine; the screen says
  `copy_same_disk` when both are on the same disk.
- A copy on a machine that is stolen, flooded or burned is gone. Take the USB
  drive home, or copy `BACKUP_COPY_DIR` to cloud storage, once a month.
- `var/backups` is not in the repository and never should be.

### Setting the second location on Windows

The service reads its environment from the Windows service (NSSM). Add these two
to it and restart the service:

    BACKUP_COPY_DIR=E:\shaheen-backups
    BACKUP_MAX_AGE_HOURS=36

`E:` is whatever the USB drive or the network share is mounted as. The folder is
created if it is not there. If the drive is unplugged the copy still succeeds and
the screen shows the second copy as missing, which is the truth.

### What the copy is not

- `psql` prints `schema "public" already exists` once while loading, because a
  fresh database already has it. The restore check ignores that one line and
  fails on any other error.
- Without the grants step the app fails at sign-in with `permission denied for
  table backups`. That is the missing privileges, not the copy; both commands
  above apply them for you.
