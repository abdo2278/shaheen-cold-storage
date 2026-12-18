/**
 * The values a new install starts from, and the ones production refuses.
 *
 * `.env.example` is a file in a public repository, and the install guide says to
 * copy it and start. That is fine on one PC and wrong on the workshop machine:
 * the same JWT secret would sign every installation's sessions, and the same
 * database password would open every installation's database. The example's
 * secret is also the key the permit QR codes are signed with, so a published
 * value would let anyone holding the repository mint a code that verifies.
 *
 * The rule the tests pin: those values are for development, and a process that
 * says NODE_ENV=production refuses to start on them, naming the variable and
 * what to do about it. A local install keeps working exactly as before.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import '../helpers/env.js'
import {
  EXAMPLE_DB_PASSWORDS,
  EXAMPLE_JWT_SECRET,
  EXAMPLE_PRINT_TOKEN_SECRET,
  parseEnv,
  printKeyWarning,
} from '../../config/env.js'

/** The variables every environment needs, with values a production install would use. */
function base(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://shaheen_app:9f3c1c7a5b2e4d6f@127.0.0.1:5432/shaheen_dev',
    DATABASE_OWNER_URL: 'postgresql://shaheen_owner:7a1d9e4b6c2f8a3d@127.0.0.1:5432/shaheen_dev',
    JWT_SECRET: 'q8Zr2Nf5Lw0Tb3Yc6Vx9Kg1Hs4Md7Pe0Rj5Uk8Ah',
    PRINT_TOKEN_SECRET: 'm3Kp7Vy1Qt9Xn4Bc6Df0Gh2Js5Lr8Zw3Ea6Ui9Ol',
  }
}

/** The example file's own values, as a person copying it would get them. */
function fromExample(): NodeJS.ProcessEnv {
  const source = readFileSync(resolve(process.cwd(), '.env.example'), 'utf8')
  const values: Record<string, string> = {}
  for (const line of source.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const at = trimmed.indexOf('=')
    if (at === -1) continue
    values[trimmed.slice(0, at)] = trimmed.slice(at + 1)
  }
  return { ...values, NODE_ENV: 'production' }
}

function refuses(source: NodeJS.ProcessEnv): string {
  try {
    parseEnv(source)
  } catch (error) {
    return String((error as Error).message)
  }
  assert.fail('this configuration should have refused to start')
}

test('a production install will not start on the example JWT secret', () => {
  const message = refuses({ ...base(), JWT_SECRET: EXAMPLE_JWT_SECRET })
  assert.match(message, /JWT_SECRET/)
  assert.match(message, /example/i, 'the message says the value is the example one')
})

test('a production install will not start on the example print key', () => {
  const message = refuses({ ...base(), PRINT_TOKEN_SECRET: EXAMPLE_PRINT_TOKEN_SECRET })
  assert.match(message, /PRINT_TOKEN_SECRET/)
})

test('a production install will not start on the example database passwords', () => {
  for (const password of EXAMPLE_DB_PASSWORDS) {
    const message = refuses({
      ...base(),
      DATABASE_URL: `postgresql://shaheen_app:${password}@127.0.0.1:5432/shaheen_dev`,
    })
    assert.match(message, /DATABASE_URL/)
    assert.match(message, /example/i)
  }
})

test('the whole example file, copied as it is, is refused in production', () => {
  const message = refuses(fromExample())
  assert.match(message, /JWT_SECRET|DATABASE_URL|PRINT_TOKEN_SECRET/)
})

test('the example values the guard knows are the ones the file ships', () => {
  const example = fromExample()
  assert.equal(example.JWT_SECRET, EXAMPLE_JWT_SECRET)
  assert.equal(example.PRINT_TOKEN_SECRET, EXAMPLE_PRINT_TOKEN_SECRET)
  for (const password of EXAMPLE_DB_PASSWORDS) {
    const urls = [String(example.DATABASE_URL), String(example.DATABASE_OWNER_URL)]
    assert.ok(
      urls.some((url) => url.includes(`:${password}@`)),
      `.env.example still carries ${password} in one of its two connection strings`,
    )
  }
})

test('a local install still starts on the example values', () => {
  const parsed = parseEnv({ ...fromExample(), NODE_ENV: 'development' })
  assert.equal(parsed.JWT_SECRET, EXAMPLE_JWT_SECRET)
})

test('production with generated values starts, and the print key is its own', () => {
  const parsed = parseEnv(base())
  assert.equal(parsed.printTokenSecret, 'm3Kp7Vy1Qt9Xn4Bc6Df0Gh2Js5Lr8Zw3Ea6Ui9Ol')
  assert.notEqual(parsed.printTokenSecret, parsed.JWT_SECRET)
})

test('an install that predates the print key keeps signing with the one it has', () => {
  const source = base()
  delete source.PRINT_TOKEN_SECRET
  const parsed = parseEnv(source)
  assert.equal(parsed.printTokenSecret, parsed.JWT_SECRET, 'nothing changes for an existing install')
})

test('that install is told once, at startup, that it is sharing the key', () => {
  const source = base()
  delete source.PRINT_TOKEN_SECRET
  const warning = printKeyWarning(source)
  assert.ok(warning !== null, 'a production start with no print key says so')
  assert.match(warning, /PRINT_TOKEN_SECRET/)
  assert.match(warning, /README/)
})

test('nothing is said when the key is its own, or outside production', () => {
  assert.equal(printKeyWarning(base()), null, 'a separate key needs no warning')
  assert.equal(printKeyWarning({ NODE_ENV: 'development' }), null, 'a laptop is not warned')
})
