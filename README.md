# Al-Islamiya Cold Storage 1 (الإسلامية 1)

Inventory, dispatch and paperwork for Al-Islamiya Cold Storage 1. The API, the
phone app the storekeepers use in the chambers, and the desk screens the admin
works from: users, chambers, categories, items, batches, permits, movements,
inventory, stock counts, reports, documents, imports, notifications, settings,
the audit log, backups and `/health`.

Plain SQL, no ORM. Fastify 5 and zod on the server; React 19 and Vite in `web/`.
PostgreSQL 17. Node 22.

## Requirements

- Node.js 22 (22.23.5 is what everything was run on)
- PostgreSQL 17 (17.12 is what everything was run on), the Windows installer from
  postgresql.org. It must be 17: the backup job refuses to run when `pg_dump`'s
  major version differs from the server's
- npm
- Chrome or Edge, only for printing permits and reports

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

```powershell
Copy-Item .env.example .env
```

The example already points at the two roles and `shaheen_dev` on 127.0.0.1:5432
with the passwords above, and its `JWT_SECRET` is long enough, so nothing has to
be edited to start. If you change a password, change it in both places.
`src/config/env.ts` refuses to start on a missing or too-short value and names
it.

### Give the installation its own secrets

Everything above is for a laptop. The workshop machine is different: `.env.example`
is a file in a public repository, so its database passwords and its signing key
are public too, and a process that starts with `NODE_ENV=production` refuses to
run on them.

Generate this machine's own three values in PowerShell:

```powershell
node -e "const c=require('node:crypto');const k=()=>c.randomBytes(48).toString('base64url');console.log('JWT_SECRET='+k());console.log('PRINT_TOKEN_SECRET='+k());console.log('DB_PASSWORD='+c.randomBytes(24).toString('base64url'))"
```

Put the two keys in `.env` as they are printed. The third value is the password
of both database roles, so it goes in two more places: `ALTER ROLE shaheen_app
PASSWORD '...'` and `ALTER ROLE shaheen_owner PASSWORD '...'` in psql, and the
two connection strings in `.env`. Then set `NODE_ENV=production` in the service
environment, and the app starts.

`JWT_SECRET` signs the sessions. `PRINT_TOKEN_SECRET` signs the QR codes on the
printed pages, and it is a second key on purpose: a code that leaves the
building should not be signed with the key that keeps people signed in. Leaving
it empty keeps the old behaviour (the codes are signed with `JWT_SECRET`), which
is what an installation made before this key existed does, so upgrading changes
nothing until the value is filled in.

## Run it on Windows, from nothing

Every command below is run from the project folder, `C:\shaheen`, in PowerShell.
The last step needs two windows: one for the API, one for the app.

1. Install Node 22 LTS from nodejs.org (the `.msi`). `node -v` must print v22.

2. Install PostgreSQL 17 from the EDB installer linked on
   postgresql.org/download/windows. Keep port 5432 and write down the password
   you set for the `postgres` superuser; you need it in step 3.

3. Create the roles and the database. Start menu, "SQL Shell (psql)", press
   Enter four times (server 127.0.0.1, database postgres, port 5432, user
   postgres), type that password, then paste the block from "Set up the database"
   above one line at a time. `shaheen_test` is only needed to run the tests.

4. Get the code into `C:\shaheen` (Git, or the ZIP from GitHub unpacked so that
   `package.json` sits in that folder), then:

```powershell
cd C:\shaheen
Copy-Item .env.example .env
```

5. Install, build the tables, make the first account:

```powershell
npm install
npm run migrate
npm run db:grants
npm run create-admin -- --username admin --name "Mohamed Ahmed"
```

`npm run db:grants` is not optional. Without it the API connects as
`shaheen_app`, which owns nothing, and the first sign-in fails with `permission
denied`.

`create-admin` prints a temporary password once and stores it nowhere. The
account starts with `must_change_password = true`, so the first sign-in answers
`PASSWORD_CHANGE_REQUIRED` and the app opens the change-password screen.

6. Start both processes, and leave both windows open:

```powershell
npm run dev        # window 1: the API on http://127.0.0.1:3000
npm run dev:web    # window 2: the app on http://127.0.0.1:5173, proxying /api
```

Open http://127.0.0.1:5173 in the browser. That is the app. Port 3000 is only the
API and shows JSON, not a screen. There is no single command that starts both,
and the API does not serve the web app: in production Caddy serves `dist-web/` in
front of it.

7. Sign in as `admin` with the temporary password. It does not sign you in; it
   opens "اختر كلمة مرور جديدة". Set one with ten characters or more, not the
   username, not a common password, not the same as the temporary one, and the
   app signs in by itself.

What a working install looks like: the header الإسلامية 1 with the signed-in name
and a green متصل (connected), and the screens نظرة عامة, قائمة الموافقات, التقارير,
المخزون, العنابر, الأصناف, الأذون, الدفعات, الاستيراد, الحركات اليدوية, سجل التدقيق,
المستخدمون والصلاحيات, الجرد الفعلي, النسخ الاحتياطي, الإعدادات.

A new database is empty, so every number on نظرة عامة is zero and صرف كراتين says
لا توجد دفعات متاحة ("no batches available"). That is the correct first run, not a
failure: there are no chambers, items or batches yet. Add them from العنابر,
الأصناف and الدفعات, or bring the shop's workbook in through الاستيراد. Nothing
here seeds demo data.

Check the API on its own:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health
```

`"status":"ok"` and `"db":"up"` mean it reached the database.

### If something does not start

- `pg_dump was not found at pg_dump`, or `pg_dump is version 14 and the database is
  version 17`: the installer does not put PostgreSQL's `bin` folder on PATH. Set
  the two lines under "pg_dump and psql must be reachable" below. The app still
  runs and signs in; only the nightly copy and the restore check fail.
- `password authentication failed for user "shaheen_app"`: the role's password and
  `.env` disagree. Run `ALTER ROLE shaheen_app PASSWORD 'app_dev_pw';` as postgres,
  or edit `.env` to the password you used.
- `Invalid environment configuration` names the variable that is missing or too
  short.
- Five wrong passwords within a quarter of an hour are answered as locked for 15
  minutes. That is the login rate limit, not a broken account.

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
.env.example              every variable the API reads, with its default
package.json              scripts: dev, dev:web, migrate, db:grants, create-admin,
                          build, build:web, test, backup:check, backup:restore
src/server.ts             the process: builds the app and listens
src/app.ts                the Fastify instance, plugins and route registration
src/config/               env parsing (zod) and the logger
src/db/                   pool, migrate, grants, create-admin
src/db/migrations/        001 to 088, applied in filename order, forward only
src/lib/                  shared rules: passwords, tokens, expiry, errors, uploads,
                          permit PDFs, the paper templates, canonical JSON
src/plugins/              auth, rbac, audit, request id, error envelope
src/modules/<name>/       routes.ts, controller.ts, service.ts, repository.ts for
                          auth, users, warehouses, categories, items, batches,
                          movements, inventory, permits, submissions, counts,
                          documents, reports, exports, import, notifications,
                          settings, audit, backups, health
web/                      the phone app: React 19 + Vite, Arabic RTL, a PWA
scripts/                  one-off jobs: import a workbook, backfill, sample paper,
                          verify and restore a copy
src/test/                 unit and integration tests against a real PostgreSQL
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
that locked row, then writes the movement and the new balance in the same
transaction. A line larger than the chamber holds is not refused (migration
`080_negative_stock.sql`, the owner's rule): the balance drops below zero and the
app shows that negative with a warning so it can be corrected with an adjustment
or a zeroing. Two phones dispatching the same batch are serialised by that lock,
so the second reads the number the first left behind. Nothing is reserved and
nothing is retried behind the storekeeper's back.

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

The first-run steps are "Run it on Windows, from nothing" above. Nothing changes
for this phase: `npm run migrate` picks up `050_workflow.sql` on a database that
already had the earlier migrations. `npm run build:web` writes the static files
into `dist-web/` for production.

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

## Updating a machine that is already running

After any pull that adds migrations, these commands, in this order, and the
service restarted afterwards:

```powershell
npm run migrate
npm run db:grants
npm run build        # the server, when the service runs dist/ (npm start)
npm run build:web    # the screens
```

`npm run db:grants` is the one that gets forgotten, and forgetting it is not a
harmless omission: the migration creates a table and the app role is left with no
privilege on it, so the feature that uses the table answers "Something went wrong
on the server" while the reason sits in the log. The app names that case
(`DB_PERMISSION_DENIED`) and says to run `npm run db:grants`.

`npm run migrate` is the one that is skipped when the build looks like it needs
nothing: a pull that adds a column writes it from the moment the new code runs,
and a database that has not had the migration refuses **every write** while every
read still works — adding a batch, the Excel import, a movement, all of them.
That is `DB_SCHEMA_OUT_OF_DATE`, it says to run `npm run migrate`, and the server
log names the missing column. The health page carries the same answer without a
login, under `schema`: `current`, `behind`, or `unknown` when it could not read
the register (which itself means `npm run db:grants` has not been run).

### Before 102 runs: see what it would change

Migration `102_reconcile_balances.sql` sets every batch balance to its ledger's
sum, because two old code paths wrote a balance that was not the ledger: one
floored it at zero, and one left a batch with no balance row at all. It is a
repair of real numbers, so look at it before it runs:

```powershell
npx tsx scripts/reconcile-preview.ts
```

It reads and writes nothing, and it prints the balances that disagree (chamber,
item, production date, what the balance says, what the ledger says, and the
change) and the batches that have no balance row at all. Run it with the same
`DATABASE_URL` the API uses, from the project folder, before `npm run migrate`.
The migration itself keeps every number it replaces in
`batch_balance_reconcile_backup`, so a row can be put back by hand afterwards.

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

### pg_dump and psql must be reachable

The copy is written by `pg_dump` and the restore check loads it with `psql`, both
from PostgreSQL 17. The Windows installer does not add its `bin` folder to PATH,
and the app says so instead of writing a copy it could not restore:
`pg_dump was not found at pg_dump`, or `pg_dump is version 14 and the database is
version 17; the copy would not restore`. Put the paths in `.env`:

    PG_DUMP_PATH=C:\Program Files\PostgreSQL\17\bin\pg_dump.exe
    PSQL_PATH=C:\Program Files\PostgreSQL\17\bin\psql.exe

`PSQL_PATH` defaults to the `psql` beside `PG_DUMP_PATH`, so the first line is
usually enough. Until they are set, the app runs and signs in normally and only
the nightly copy, the restore check and the النسخ الاحتياطي screen are affected.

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
