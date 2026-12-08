/**
 * Creates the first admin account.
 *
 * The plan has no public sign-up: every account is created by an admin (section
 * 6.4). That leaves one chicken-and-egg gap the plan does not name: somebody has
 * to exist before the first POST /users. This script is that somebody.
 *
 *   npm run create-admin -- --username admin --name "Mohamed Ahmed"
 *
 * The password is either --password or generated, and it is printed once, to
 * this terminal, together with the warning that it must be changed at first
 * login. Nothing about it is stored in the repository.
 */
import { parseArgs } from 'node:util'
import { hashPassword, generateTemporaryPassword, checkPasswordRules } from '../lib/passwords.js'
import { queryOne } from './pool.js'
import { closePool } from './pool.js'

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      username: { type: 'string' },
      name: { type: 'string' },
      password: { type: 'string' },
    },
  })

  const username = values.username?.toLowerCase()
  const fullName = values.name

  if (!username || !fullName) {
    console.error('Usage: npm run create-admin -- --username admin --name "Full Name" [--password ...]')
    process.exit(2)
  }

  const password = values.password ?? generateTemporaryPassword()
  checkPasswordRules(password, username)

  const passwordHash = await hashPassword(password)

  const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE username = $1', [username])
  if (existing) {
    console.error(`A user named ${username} already exists. Nothing was changed.`)
    process.exit(1)
  }

  const created = await queryOne<{ id: string }>(
    `INSERT INTO users (username, full_name, role, password_hash, must_change_password)
     VALUES ($1, $2, 'admin', $3, true)
     RETURNING id`,
    [username, fullName, passwordHash],
  )

  console.log('')
  console.log(`Admin created: ${username} (id ${created?.id})`)
  console.log(`Temporary password: ${password}`)
  console.log('It must be changed at first login, and it will not be shown again.')
  console.log('')

  await closePool()
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
