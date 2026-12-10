/**
 * Creates the two storekeeper accounts the workbook names, with all chambers in
 * scope and a temporary password that must be changed at first sign-in.
 *
 * The usernames come from the owner through the coordinator (mahmoud, shoukry);
 * they are not guessed. The temporary passwords are written to a local file that
 * is gitignored, never printed and never committed: they are handed to the two
 * men once, and the app forces a change on first use.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { closePool, query } from '../src/db/pool.js'
import { generateTemporaryPassword, hashPassword } from '../src/lib/passwords.js'

const people = [
  { username: 'mahmoud', fullName: 'محمود محمد محمود' },
  { username: 'shoukry', fullName: 'محمد شوقي' },
]

const handover: string[] = []
for (const person of people) {
  const existing = await query<{ id: string }>('SELECT id FROM users WHERE username = $1', [person.username])
  let id = existing[0]?.id
  if (id === undefined) {
    const password = generateTemporaryPassword()
    const hash = await hashPassword(password)
    const created = await query<{ id: string }>(
      `INSERT INTO users (username, full_name, role, password_hash, must_change_password)
       VALUES ($1, $2, 'storekeeper', $3, true) RETURNING id`,
      [person.username, person.fullName, hash],
    )
    id = created[0]!.id
    handover.push(`${person.username}\t${person.fullName}\t${password}`)
  } else {
    handover.push(`${person.username}\t${person.fullName}\t(existing account, password left as it was)`)
  }
  await query(
    `INSERT INTO user_warehouses (user_id, warehouse_id)
     SELECT $1, id FROM warehouses WHERE is_active = true
     ON CONFLICT DO NOTHING`,
    [id],
  )
  const scope = await query<{ n: string }>(`SELECT count(*)::text AS n FROM user_warehouses WHERE user_id = $1`, [id])
  console.log(`${person.username} ${id} chambers=${scope[0]!.n}`)
}

await writeFile(join(process.cwd(), '.storekeeper-credentials.txt'), `${handover.join('\n')}\n`, {
  mode: 0o600,
})
console.log(`Temporary passwords written to ${join(process.cwd(), '.storekeeper-credentials.txt')}`)
await closePool()
