/**
 * What the database held when the copy was taken.
 *
 * A copy can only be proven by comparing it with something. Comparing it with
 * the live database at drill time is not a proof: the shop keeps working, so the
 * live database has more rows than the copy, and "the restore lost three rows"
 * looks exactly like "three rows were recorded this morning".
 *
 * So the run writes down what it saw at the moment the dump finished: for every
 * table, how many rows and a digest of their contents. That manifest is the
 * baseline the drill compares the restored copy against, and it makes the
 * comparison exact in both directions: a restored copy with fewer rows than the
 * manifest lost them, one with more invented them.
 *
 * The digest is md5 over the md5 of each row, sorted, so it does not depend on
 * the order rows come back in. The manifest is a few kilobytes; it is stored on
 * the backup row, not in a table of its own.
 */
import pg from 'pg'

export type TableDigest = { rows: number; digest: string }
export type TableManifest = Record<string, TableDigest>

async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    return await work(client)
  } finally {
    await client.end()
  }
}

/** Every base table in the public schema, in a stable order. */
export async function tablesOf(url: string): Promise<string[]> {
  return await withClient(url, async (client) => {
    const result = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ORDER BY table_name`,
    )
    return result.rows.map((row) => row.table_name)
  })
}

/** The row count and content digest of each named table. */
export async function digestsOf(url: string, tables: string[]): Promise<Map<string, TableDigest>> {
  return await withClient(url, async (client) => {
    const out = new Map<string, TableDigest>()
    for (const table of tables) {
      const quoted = `"${table.replace(/"/g, '""')}"`
      const result = await client.query<{ rows: string; digest: string }>(
        `SELECT count(*)::text AS rows,
                coalesce(md5(string_agg(h, '' ORDER BY h)), '') AS digest
           FROM (SELECT md5(t::text) AS h FROM public.${quoted} t) s`,
      )
      out.set(table, { rows: Number(result.rows[0]!.rows), digest: result.rows[0]!.digest })
    }
    return out
  })
}

/** The manifest of a whole database, for the register. */
export async function manifestOf(url: string): Promise<TableManifest> {
  const tables = await tablesOf(url)
  const digests = await digestsOf(url, tables)
  const manifest: TableManifest = {}
  for (const [table, value] of digests) manifest[table] = value
  return manifest
}
