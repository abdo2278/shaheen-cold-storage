/**
 * Both languages, or neither.
 *
 * A key that exists in Arabic and not in English does not fail loudly: i18next
 * falls back, so an English screen shows Arabic, or shows the key itself. That is
 * the kind of wrong a person notices and a build does not, so the build checks it.
 */
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { resources } from './index'

type Tree = Record<string, unknown>

/** Every leaf path in a tree, with dots between the keys. */
function paths(tree: Tree, prefix = ''): string[] {
  const out: string[] = []
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === '' ? key : `${prefix}.${key}`
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) out.push(...paths(value as Tree, path))
    else out.push(path)
  }
  return out
}

/**
 * Arabic has six plural forms and English two, so the same key legitimately
 * exists as `count_one`, `count_two`, `count_few`… in one language and as
 * `count_one`, `count_other` in the other. The suffix is dropped before the two
 * lists are compared: what has to match is the key, not how many ways a language
 * can count.
 */
function withoutPlural(path: string): string {
  return path
    .replace(/_(zero|one|two|few|many|other)(\.|$)/g, '')
    .replace(/\.(zero|one|two|few|many|other)$/g, '')
    .replace(/\.$/, '')
}

const ar = [...new Set(paths(resources.ar.translation as unknown as Tree).map(withoutPlural))].sort()
const en = [...new Set(paths(resources.en.translation as unknown as Tree).map(withoutPlural))].sort()

test('the two languages hold the same keys', () => {
  const onlyArabic = ar.filter((key) => !en.includes(key))
  const onlyEnglish = en.filter((key) => !ar.includes(key))
  assert.deepEqual(onlyArabic, [], `keys only in Arabic: ${onlyArabic.slice(0, 10).join(', ')}`)
  assert.deepEqual(onlyEnglish, [], `keys only in English: ${onlyEnglish.slice(0, 10).join(', ')}`)
})

test('a label is filled in both languages or in neither', () => {
  // A blank is allowed where the screen treats it as "there is no hint" (the
  // settings catalogue has several). What is not allowed is text in one language
  // and nothing in the other, which is a screen with a missing line.
  const blanks = (tree: Tree): Set<string> => {
    const out = new Set<string>()
    const walk = (node: Tree, prefix = '') => {
      for (const [key, value] of Object.entries(node)) {
        const path = prefix === '' ? key : `${prefix}.${key}`
        if (value !== null && typeof value === 'object') walk(value as Tree, path)
        else if (typeof value !== 'string' || value.trim() === '') out.add(withoutPlural(path))
      }
    }
    walk(tree, '')
    return out
  }
  const arBlank = blanks(resources.ar.translation as unknown as Tree)
  const enBlank = blanks(resources.en.translation as unknown as Tree)
  const oneSided = [...arBlank].filter((key) => !enBlank.has(key)).concat([...enBlank].filter((key) => !arBlank.has(key)))
  assert.deepEqual(oneSided, [], `blank in one language only: ${oneSided.slice(0, 10).join(', ')}`)
})

test('every error code the API can send has a sentence in both languages', async () => {
  const { ERROR_CODES } = await import('../error-messages')
  const errors = resources.en.translation as unknown as { errors: Record<string, string> }
  for (const code of ERROR_CODES) {
    assert.equal(typeof errors.errors[code], 'string', `${code} has no English sentence`)
  }
})
