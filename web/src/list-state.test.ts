/**
 * The rules that turn an address into a list, and a list back into an address.
 *
 * These are the failures a person notices: a page number that becomes NaN, a
 * sort column that no longer exists, a filter that survives into a screen that
 * does not understand it, or `?mock=1` disappearing because somebody typed in a
 * search box.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  EMPTY_LIST_STATE,
  isEmptyListState,
  openingListState,
  readListState,
  recallListState,
  rememberListState,
  withListState,
  type ListMemory,
  type ListSpec,
} from './list-state'

const SPEC: ListSpec = { filters: ['q', 'chamber', 'from'], sortable: ['date', 'qty'] }

function memory(): ListMemory & { store: Map<string, string> } {
  const store = new Map<string, string>()
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value)
    },
  }
}

test('an empty address is everything, on the first page, unsorted', () => {
  assert.deepEqual(readListState('', SPEC), EMPTY_LIST_STATE)
  assert.deepEqual(readListState('?', SPEC), EMPTY_LIST_STATE)
})

test('only the filters the list declares are read', () => {
  const state = readListState('?q=دجاج&chamber=CH-1&whatever=1', SPEC)
  assert.deepEqual(state.filters, { q: 'دجاج', chamber: 'CH-1' })
})

test('an empty filter is not a filter', () => {
  assert.deepEqual(readListState('?q=&chamber=CH-1', SPEC).filters, { chamber: 'CH-1' })
})

test('a page that is not a number is the first page', () => {
  assert.equal(readListState('?page=abc', SPEC).page, 1)
  assert.equal(readListState('?page=0', SPEC).page, 1)
  assert.equal(readListState('?page=-4', SPEC).page, 1)
  assert.equal(readListState('?page=3', SPEC).page, 3)
})

test('a sort on a column the table does not have is no sort', () => {
  assert.equal(readListState('?sort=colour:asc', SPEC).sort, null)
  assert.deepEqual(readListState('?sort=date:asc', SPEC).sort, { key: 'date', direction: 'asc' })
  assert.deepEqual(readListState('?sort=qty', SPEC).sort, { key: 'qty', direction: 'desc' })
})

test('writing keeps the rest of the address', () => {
  const written = withListState('?mock=1&lang=en&tab=movements', { filters: { q: 'دجاج' }, sort: null, page: 2 }, SPEC)
  const params = new URLSearchParams(written.slice(1))
  assert.equal(params.get('mock'), '1')
  assert.equal(params.get('lang'), 'en')
  assert.equal(params.get('tab'), 'movements')
  assert.equal(params.get('q'), 'دجاج')
  assert.equal(params.get('page'), '2')
})

test('writing then reading gives the same list back', () => {
  const state = { filters: { q: 'دجاج', from: '2026-12-01' }, sort: { key: 'date' as const, direction: 'desc' as const }, page: 4 }
  assert.deepEqual(readListState(withListState('?mock=1', state, SPEC), SPEC), state)
})

test('the first page and no sort leave nothing behind', () => {
  assert.equal(withListState('?mock=1', { filters: {}, sort: null, page: 1 }, SPEC), '?mock=1')
})

test('a list remembers what it showed, and forgets an empty one', () => {
  const store = memory()
  rememberListState('movements', { filters: { q: 'دجاج' }, sort: null, page: 3 }, store)
  assert.deepEqual(recallListState('movements', SPEC, store), { filters: { q: 'دجاج' }, sort: null, page: 3 })
  rememberListState('movements', EMPTY_LIST_STATE, store)
  assert.equal(recallListState('movements', SPEC, store), null)
})

test('a memory from an older screen cannot inject a filter', () => {
  const store = memory()
  store.setItem('shaheen.list.permits', JSON.stringify({ filters: { gone: 'x', q: 'دجاج' }, sort: { key: 'gone', direction: 'asc' }, page: 2 }))
  assert.deepEqual(recallListState('permits', SPEC, store), { filters: { q: 'دجاج' }, sort: null, page: 2 })
})

test('a broken memory is no memory', () => {
  const store = memory()
  store.setItem('shaheen.list.items', '{not json')
  assert.equal(recallListState('items', SPEC, store), null)
})

test('the address wins over the memory, and the memory fills an empty address', () => {
  const store = memory()
  rememberListState('items', { filters: { q: 'لحم' }, sort: null, page: 2 }, store)
  assert.deepEqual(openingListState('items', '?q=دجاج', SPEC, store).filters, { q: 'دجاج' })
  assert.deepEqual(openingListState('items', '', SPEC, store).filters, { q: 'لحم' })
  assert.equal(openingListState('items', '', SPEC, null), EMPTY_LIST_STATE)
})

test('a list showing everything is the empty state', () => {
  assert.equal(isEmptyListState(EMPTY_LIST_STATE), true)
  assert.equal(isEmptyListState({ filters: {}, sort: null, page: 2 }), false)
})
