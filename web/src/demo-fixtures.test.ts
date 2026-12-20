/**
 * The screenshot fixtures are not in a production bundle.
 *
 * web/src/demo.ts carries hand-written records so a screen can be opened for a
 * screenshot without a database. They answered to ?demo=1 and ?screen=conflict in
 * any build, which puts invented records one query string away from the shop's
 * own app. Both readings now sit behind MOCKS_ENABLED, which is a build-time
 * constant, so a production build folds the branch away and drops the import.
 *
 * This test is a source check on purpose: the flag has to be in front of the use,
 * and nothing else in the file may read the fixtures outside it.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

const root = import.meta.dirname

function source(path: string): string {
  return readFileSync(join(root, path), 'utf8')
}

/**
 * The files, with their comments taken out. The comments explain the flag by name,
 * so a test that reads them would pass on a file whose code no longer checks it.
 */
function code(path: string): string {
  return source(path)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
}

test('the outbox fixtures answer only when the dev flag is on', () => {
  const screen = code('app/Screen.tsx')
  // The import names the fixture too, so read its use: the last mention is the
  // branch that answers to ?demo=1.
  const at = screen.lastIndexOf('demoOutbox')
  assert.ok(at > 0, 'the outbox screen still has the fixture branch')
  const window = screen.slice(at - 300, at + 40)
  assert.match(window, /MOCKS_ENABLED/, 'the fixture is behind the build-time dev flag')
})

test('the conflict fixture answers only when the dev flag is on', () => {
  const app = code('App.tsx')
  // The import line names the fixture too, so read the use of it: the branch that
  // answers to ?screen=conflict.
  const at = app.indexOf("query.has('screen')")
  assert.ok(at > 0, 'the ?screen=conflict branch is still there')
  const window = app.slice(at - 300, at + 120)
  assert.match(window, /demoConflict/, 'the branch still reaches the fixture')
  assert.match(window, /MOCKS_ENABLED/, 'the fixture is behind the build-time dev flag')
})
