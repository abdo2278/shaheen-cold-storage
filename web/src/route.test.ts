/**
 * The parser and the builder behind the addresses in the bar.
 *
 * These are pure functions over a query string, which is why they are tested
 * here rather than through the screen: the rules that matter (an unknown tab is
 * Home, a route change keeps `?mock=1` and `?lang=`, a cleared record leaves no
 * `id=` behind) are exactly the rules a person would break by hand.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  TAB_IDS,
  isTab,
  listTabFor,
  parseRoute,
  routeKey,
  routeUrl,
  sameRoute,
  withQuery,
  withRoute,
} from './route'

test('a bare address is Home with no record', () => {
  assert.deepEqual(parseRoute(''), { tab: 'home', id: null })
  assert.deepEqual(parseRoute('?'), { tab: 'home', id: null })
})

test('a known tab is the route', () => {
  assert.deepEqual(parseRoute('?tab=permits'), { tab: 'permits', id: null })
  assert.deepEqual(parseRoute('tab=items&page=2'), { tab: 'items', id: null })
})

test('a tab this build does not know lands on Home', () => {
  assert.deepEqual(parseRoute('?tab=nope'), { tab: 'home', id: null })
  assert.deepEqual(parseRoute('?tab='), { tab: 'home', id: null })
})

test('a record id comes with the screen', () => {
  assert.deepEqual(parseRoute('?tab=item&id=it-1'), { tab: 'item', id: 'it-1' })
  assert.deepEqual(parseRoute('?tab=permits&id=pm-1'), { tab: 'permits', id: 'pm-1' })
})

test('an empty id is no record', () => {
  assert.deepEqual(parseRoute('?tab=item&id='), { tab: 'item', id: null })
})

test('every tab in nav.ts is a route', () => {
  for (const tab of TAB_IDS) {
    assert.deepEqual(parseRoute(`?tab=${tab}`), { tab, id: null })
    assert.equal(isTab(tab), true)
  }
  assert.equal(isTab('nope'), false)
  assert.equal(isTab(null), false)
})

test('writing a route keeps the parameters the app already reads', () => {
  const search = 'mock=1&role=viewer&lang=en&tab=home'
  assert.equal(withRoute(search, { tab: 'items', id: null }), 'mock=1&role=viewer&lang=en&tab=items')
})

test('opening a record writes its id, closing it removes the parameter', () => {
  const opened = withRoute('tab=items', { tab: 'item', id: 'it-1' })
  assert.equal(opened, 'tab=item&id=it-1')
  assert.equal(withRoute(opened, { tab: 'items', id: null }), 'tab=items')
})

test('a filter patch sets, replaces and removes', () => {
  assert.equal(withQuery('tab=permits', { status: 'pending' }), 'tab=permits&status=pending')
  assert.equal(withQuery('tab=permits&status=pending', { status: 'draft' }), 'tab=permits&status=draft')
  assert.equal(withQuery('tab=permits&status=pending&page=3', { page: 1 }), 'tab=permits&status=pending&page=1')
  assert.equal(withQuery('tab=permits&status=pending', { status: null }), 'tab=permits')
  assert.equal(withQuery('tab=permits&status=pending', { status: '' }), 'tab=permits')
})

test('a route URL is a query string with the route in it', () => {
  assert.equal(routeUrl('mock=1&tab=home', { tab: 'reports', id: null }), '?mock=1&tab=reports')
})

test('two routes are the same only when the record is the same', () => {
  assert.equal(sameRoute({ tab: 'items', id: null }, { tab: 'items', id: null }), true)
  assert.equal(sameRoute({ tab: 'items', id: null }, { tab: 'item', id: null }), false)
  assert.equal(sameRoute({ tab: 'item', id: 'a' }, { tab: 'item', id: 'b' }), false)
})

test('a route key names the screen and the record', () => {
  assert.equal(routeKey({ tab: 'items', id: null }), 'items')
  assert.equal(routeKey({ tab: 'item', id: 'it-1' }), 'item:it-1')
})

test('closing a record lands on its list', () => {
  assert.equal(listTabFor('item'), 'items')
  assert.equal(listTabFor('permits'), 'permits')
})
