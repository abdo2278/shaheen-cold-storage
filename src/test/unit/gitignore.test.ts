/**
 * What the repository refuses to accept.
 *
 * The install guide tells a person to copy `.env.example` to `.env`, so `.env`
 * is where the real database passwords and signing keys end up on the machine.
 * One file of exceptions is the only thing keeping them out of a public
 * repository, and the mistake it is guarding against is silent: a committed
 * secret looks exactly like a committed file.
 *
 * The check is behavioural rather than a copy of the file's text: it applies the
 * patterns the way git applies them (the last matching line wins, `!` puts a
 * path back) and asks what happens to the paths that matter.
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'

const root = process.cwd()

function globToRegExp(pattern: string): RegExp {
  // Only the shapes .gitignore uses here: a name, or a name with `*` in it.
  const body = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*')
  return new RegExp(`^${body}$`)
}

/** Git's rule: every matching line counts, and the last one decides. */
function ignoredBy(path: string, lines: string[]): boolean {
  let ignored = false
  for (const raw of lines) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) continue
    const negated = line.startsWith('!')
    const pattern = negated ? line.slice(1) : line
    if (pattern.endsWith('/')) continue
    if (globToRegExp(pattern).test(path)) ignored = !negated
  }
  return ignored
}

function gitignoreLines(): string[] {
  return readFileSync(resolve(root, '.gitignore'), 'utf8').split('\n')
}

test('every environment file is ignored, whatever it is called', () => {
  const lines = gitignoreLines()
  for (const path of ['.env', '.env.local', '.env.production', '.env.development.local', '.env.test']) {
    assert.equal(ignoredBy(path, lines), true, `${path} must never be committed`)
  }
})

test('the example file is the one exception, and it exists', () => {
  const lines = gitignoreLines()
  assert.equal(ignoredBy('.env.example', lines), false, '.env.example is the file a person copies')
  assert.equal(existsSync(resolve(root, '.env.example')), true, 'the example the README points at is here')
})
