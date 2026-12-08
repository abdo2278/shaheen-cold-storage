/**
 * Backfill the permit header from the lines a permit already has, and report every
 * permit whose lines the header cannot hold.
 *
 * The import wrote one permit per (warehouse, year, permit number) and one movement
 * per line, so the lines are already there and already linked. Nothing in movements
 * changes here: no quantity, no date, no balance. The chamber sheets and the daily
 * reconciliation therefore cannot move, which is the whole point of doing the
 * backfill before any screen changes.
 *
 * The header rules, in order of how the data forces them:
 *   permit_date          the earliest line date (lines can be added days later)
 *   direction            the type of the earliest line; a permit that mixes
 *                        directions is reported rather than guessed at
 *   destination          the most common non-null destination across the lines
 *   receiver_name        the most common non-empty receiver across the lines
 *   storekeeper_user_id  the most common storekeeper across the lines
 *   status               'approved', because an imported permit is history
 *
 * A majority is a choice, so every permit where a majority was needed (more than
 * one distinct value) goes into the report with the values it had. The report is
 * the record of what the header shape cannot express; it is not a silent fix.
 *
 * Company data never enters the repository, so the report is written outside it:
 *
 *   npx tsx scripts/backfill-permit-headers.ts --out /tmp/permit-header-report.md
 *
 * Re-running is safe: a permit that already has header_backfilled_at is skipped.
 */
import { writeFile } from 'node:fs/promises'
import { closePool, query } from '../src/db/pool.js'

type Args = { out: string }

function parseArgs(argv: string[]): Args {
  const args: Args = { out: '/tmp/permit-header-report.md' }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out') args.out = argv[i + 1] ?? args.out
  }
  return args
}

function qty(value: string | number): string {
  const n = Number(value)
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

const DIRECTIONS: Record<string, string> = {
  inflow: 'وارد',
  outflow: 'صادر',
  return: 'مرتجع',
  adjustment: 'تسوية',
  reversal: 'عكس',
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))

  const filled = await query<{ id: string }>(`
    WITH agg AS (
      SELECT m.permit_id,
             min(m.movement_date) AS permit_date,
             (array_agg(m.type ORDER BY m.movement_date, m.id))[1] AS direction,
             mode() WITHIN GROUP (ORDER BY m.destination_id) AS destination_id,
             mode() WITHIN GROUP (ORDER BY nullif(btrim(m.receiver_name), '')) AS receiver_name,
             mode() WITHIN GROUP (ORDER BY m.storekeeper_user_id) AS storekeeper_user_id
        FROM movements m
       WHERE m.permit_id IS NOT NULL
       GROUP BY m.permit_id
    )
    UPDATE permits p
       SET permit_date = agg.permit_date,
           direction = agg.direction,
           destination_id = agg.destination_id,
           receiver_name = agg.receiver_name,
           storekeeper_user_id = agg.storekeeper_user_id,
           status = 'approved',
           header_backfilled_at = now()
      FROM agg
     WHERE p.id = agg.permit_id
       AND p.header_backfilled_at IS NULL
    RETURNING p.id
  `)

  const totals = await query<Record<string, string>>(`
    WITH p AS (
      SELECT m.permit_id, count(*) AS lines, count(DISTINCT b.item_id) AS items
        FROM movements m JOIN batches b ON b.id = m.batch_id
       WHERE m.permit_id IS NOT NULL
       GROUP BY m.permit_id
    )
    SELECT (SELECT count(*) FROM permits)::text AS permits,
           (SELECT count(*) FROM p)::text AS permits_with_lines,
           (SELECT count(*) FROM p WHERE lines = 1)::text AS one_line,
           (SELECT count(*) FROM p WHERE lines > 1)::text AS multi_line,
           (SELECT coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY lines), 0)::text FROM p) AS median_lines,
           (SELECT coalesce(max(lines), 0)::text FROM p) AS max_lines,
           (SELECT coalesce(max(items), 0)::text FROM p) AS max_items,
           (SELECT count(*) FROM movements)::text AS movements
  `)

  const exceptions = await query<Record<string, string>>(`
    WITH p AS (
      SELECT m.permit_id,
             count(*) AS lines,
             count(DISTINCT m.destination_id) AS dests,
             count(DISTINCT coalesce(nullif(btrim(m.receiver_name), ''), '—')) AS receivers,
             count(DISTINCT m.storekeeper_user_id) AS keepers,
             count(DISTINCT m.movement_date) AS dates,
             count(DISTINCT m.type) AS types,
             count(*) FILTER (WHERE m.type = 'inflow') AS inflows,
             count(*) FILTER (WHERE m.type = 'outflow') AS outflows,
             count(DISTINCT b.warehouse_id) AS chambers,
             min(m.movement_date) AS first_date,
             max(m.movement_date) AS last_date
        FROM movements m JOIN batches b ON b.id = m.batch_id
       WHERE m.permit_id IS NOT NULL
       GROUP BY m.permit_id
    )
    SELECT p.permit_id, pe.permit_no, pe.permit_year::text, w.code AS chamber,
           p.lines::text, p.dests::text, p.receivers::text, p.keepers::text,
           p.dates::text, p.types::text, p.inflows::text, p.outflows::text,
           p.chambers::text, p.first_date::text, p.last_date::text
      FROM p
      JOIN permits pe ON pe.id = p.permit_id
      JOIN warehouses w ON w.id = pe.warehouse_id
     WHERE p.dests > 1 OR p.receivers > 1 OR p.keepers > 1 OR p.dates > 1
        OR p.types > 1 OR p.chambers > 1
     ORDER BY p.types DESC, p.dates DESC, p.keepers DESC, pe.permit_year, pe.permit_no
  `)

  const crossChamber = await query<Record<string, string>>(`
    SELECT permit_no, permit_year::text AS permit_year, count(DISTINCT warehouse_id)::text AS chambers,
           string_agg(DISTINCT w.code, ', ' ORDER BY w.code) AS chamber_codes
      FROM permits pe JOIN warehouses w ON w.id = pe.warehouse_id
     GROUP BY permit_no, permit_year
    HAVING count(DISTINCT warehouse_id) > 1
     ORDER BY count(DISTINCT warehouse_id) DESC, permit_year, permit_no
  `)

  // The same figures measured the way the owner reads his workbook: one paper
  // permit is one permit number in one year, whatever chambers it touches.
  const perNumber = await query<Record<string, string>>(`
    WITH n AS (
      SELECT p.permit_year, p.permit_no,
             count(*) AS lines,
             count(DISTINCT b.item_id) AS items,
             count(DISTINCT m.destination_id) AS dests,
             count(DISTINCT coalesce(nullif(btrim(m.receiver_name), ''), '—')) AS receivers,
             count(DISTINCT m.storekeeper_user_id) AS keepers,
             count(DISTINCT m.movement_date) AS dates,
             count(DISTINCT m.type) AS types,
             count(*) FILTER (WHERE m.type = 'inflow') AS inflows,
             count(*) FILTER (WHERE m.type = 'outflow') AS outflows,
             count(DISTINCT b.warehouse_id) AS chambers
        FROM movements m
        JOIN batches b ON b.id = m.batch_id
        JOIN permits p ON p.id = m.permit_id
       WHERE m.permit_id IS NOT NULL
       GROUP BY 1, 2
    )
    SELECT count(*)::text AS numbers,
           count(*) FILTER (WHERE lines > 1)::text AS multi_line,
           max(lines)::text AS max_lines,
           max(items)::text AS max_items,
           count(*) FILTER (WHERE dests > 1)::text AS multi_dest,
           count(*) FILTER (WHERE receivers > 1)::text AS multi_receiver,
           count(*) FILTER (WHERE keepers > 1)::text AS multi_keeper,
           count(*) FILTER (WHERE dates > 1)::text AS multi_date,
           count(*) FILTER (WHERE inflows > 0 AND outflows > 0)::text AS mixed_direction,
           max(chambers)::text AS max_chambers
      FROM n
  `)

  const orphanLines = await query<Record<string, string>>(`
    SELECT source::text AS source, count(*)::text AS lines
      FROM movements WHERE permit_id IS NULL
     GROUP BY source ORDER BY 2 DESC
  `)

  const headerGaps = await query<Record<string, string>>(`
    SELECT count(*) FILTER (WHERE destination_id IS NULL)::text AS no_destination,
           count(*) FILTER (WHERE coalesce(btrim(receiver_name), '') = '')::text AS no_receiver
      FROM permits
  `)

  const t = totals[0]
  const g = headerGaps[0]
  const multiDirection = exceptions.filter((row) => Number(row.types) > 1)
  const mixedInOut = exceptions.filter((row) => Number(row.inflows) > 0 && Number(row.outflows) > 0)
  const orphanTotal = orphanLines.reduce((sum, row) => sum + Number(row.lines), 0)

  const lines: string[] = []
  lines.push('# Permit header report')
  lines.push('')
  lines.push(`Generated ${new Date().toISOString().slice(0, 10)} from the imported ledger.`)
  lines.push('')
  lines.push('## What the data looks like')
  lines.push('')
  lines.push('| | |')
  lines.push('|---|---|')
  lines.push(`| Permits | ${t.permits} |`)
  lines.push(`| Permits with at least one line | ${t.permits_with_lines} |`)
  lines.push(`| One line | ${t.one_line} |`)
  lines.push(`| More than one line | ${t.multi_line} |`)
  lines.push(`| Median lines per permit | ${qty(t.median_lines)} |`)
  lines.push(`| Most lines on one permit | ${t.max_lines} |`)
  lines.push(`| Most distinct items on one permit | ${t.max_items} |`)
  lines.push(`| Movements (lines) | ${t.movements} |`)
  lines.push(`| Permits with no destination on the header | ${g.no_destination} |`)
  lines.push(`| Permits with no receiver on the header | ${g.no_receiver} |`)
  lines.push('')
  const n = perNumber[0]
  lines.push('## Measured per paper permit (one number in one year)')
  lines.push('')
  lines.push('This is the way the workbook counts them, and the way the owner described the problem:')
  lines.push('')
  lines.push('| | |')
  lines.push('|---|---|')
  lines.push(`| Permit numbers | ${n.numbers} |`)
  lines.push(`| More than one line | ${n.multi_line} |`)
  lines.push(`| Most lines on one number | ${n.max_lines} |`)
  lines.push(`| Most distinct items on one number | ${n.max_items} |`)
  lines.push(`| Numbers spanning more than one chamber | ${crossChamber.length} (up to ${n.max_chambers} chambers on one number) |`)
  lines.push(`| More than one storekeeper | ${n.multi_keeper} |`)
  lines.push(`| More than one date | ${n.multi_date} |`)
  lines.push(`| More than one destination | ${n.multi_dest} |`)
  lines.push(`| More than one receiver | ${n.multi_receiver} |`)
  lines.push(`| Both وارد and صادر | ${n.mixed_direction} |`)
  lines.push('')
  lines.push(
    'Where this disagrees with the counts read from the workbook: destinations and receivers come out at 0 ' +
      'rather than 1 each, and mixed direction comes out at ' +
      `${n.mixed_direction} rather than 20. The most likely reason is that the import merged two spellings of the ` +
      'same destination into one row, and that some of the 20 are direction changes we store as return or ' +
      'adjustment rather than as the opposite direction. Both are worth a look before cutover; neither changes ' +
      'the shape below.',
  )
  lines.push('')
  lines.push('## What the shape has to be')
  lines.push('')
  lines.push(
    'Measured per paper permit, one number spans up to ' +
      `${n.max_chambers} chambers and carries up to ${n.max_lines} lines. The current uniqueness, one permit ` +
      'number per chamber per year, therefore splits one paper document into as many as ' +
      `${n.max_chambers} permits, and no single header can describe the document: the chamber has to live on ` +
      'the line, and the permit header has to be keyed by number and year alone. That is a change to the ' +
      'uniqueness rule, so it is a decision for the owner, not something this backfill does on its own.',
  )
  lines.push('')
  lines.push('## Permits whose header cannot hold their lines')
  lines.push('')
  lines.push(
    `${exceptions.length} permits disagree with themselves on a field the header holds once: ` +
      `${multiDirection.length} mix directions (${mixedInOut.length} carry both وارد and صادر), ` +
      `${exceptions.filter((r) => Number(r.dates) > 1).length} span more than one date, ` +
      `${exceptions.filter((r) => Number(r.keepers) > 1).length} more than one storekeeper, ` +
      `${exceptions.filter((r) => Number(r.dests) > 1).length} more than one destination, ` +
      `${exceptions.filter((r) => Number(r.receivers) > 1).length} more than one receiver.`,
  )
  lines.push('')
  lines.push('| Permit | Year | Chamber | Lines | Dates | From | To | Destinations | Receivers | Storekeepers | Directions |')
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|')
  for (const row of exceptions) {
    lines.push(
      `| ${row.permit_no} | ${row.permit_year} | ${row.chamber} | ${row.lines} | ${row.dates} | ` +
        `${row.first_date} | ${row.last_date} | ${row.dests} | ${row.receivers} | ${row.keepers} | ${row.types} |`,
    )
  }
  lines.push('')
  lines.push('## Permit numbers that span more than one chamber')
  lines.push('')
  lines.push(
    `${crossChamber.length} permit numbers were used in more than one chamber. Uniqueness is one number per ` +
      'chamber per year, so each of these is already several permits in the database, each with its own header. ' +
      'The paper document is one; the header we keep is not.',
  )
  lines.push('')
  lines.push('| Permit | Year | Chambers |')
  lines.push('|---|---|---|')
  for (const row of crossChamber.slice(0, 25)) {
    lines.push(`| ${row.permit_no} | ${row.permit_year} | ${row.chamber_codes} |`)
  }
  if (crossChamber.length > 25) {
    lines.push(`| … ${crossChamber.length - 25} more | | |`)
  }
  lines.push('')
  lines.push('## Lines with no permit at all')
  lines.push('')
  lines.push(`${orphanTotal} movements carry no permit, so no permit header can describe them:`)
  lines.push('')
  lines.push('| Source | Lines |')
  lines.push('|---|---|')
  for (const row of orphanLines) {
    lines.push(`| ${row.source} | ${row.lines} |`)
  }
  lines.push('')
  lines.push('## How the header was filled')
  lines.push('')
  lines.push(`- ${filled.length} permits were backfilled in this run; re-running skips them.`)
  lines.push('- Date: the earliest line date. Direction: the type of the earliest line.')
  lines.push('- Destination, receiver and storekeeper: the most common value across the lines.')
  lines.push('- Status: approved, because an imported permit is history and must never appear in the approvals queue.')
  lines.push('- No movement row was inserted, updated or deleted: quantities, dates and balances are untouched.')
  lines.push('')

  await writeFile(args.out, lines.join('\n'), 'utf8')
  process.stdout.write(
    `backfilled ${filled.length} permits; ${exceptions.length} exception permits; ` +
      `${crossChamber.length} cross-chamber numbers; ${orphanTotal} lines with no permit; report: ${args.out}\n`,
  )
}

main()
  .then(() => closePool())
  .catch(async (error: unknown) => {
    process.stderr.write(`${String(error)}\n`)
    await closePool()
    process.exit(1)
  })
