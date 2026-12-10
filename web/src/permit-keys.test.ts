import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decideKey, matchItems, missingLine, wrapCursor, type KeyContext } from './permit-keys.ts'

const items = [
  { itemCode: 'CHK-01', itemName: 'دجاج مجمد', itemNameEn: 'Frozen chicken' },
  { itemCode: 'ITM-001', itemName: 'أرز', itemNameEn: 'Rice' },
  { itemCode: 'CHK-02', itemName: 'دجاج طازج', itemNameEn: 'Fresh chicken' },
]
const base: KeyContext = {
  key: '', ctrl: false, inText: false, onItemField: false, itemBoxEmpty: false, lineCount: 3, stepRows: 0,
}
const k = (over: Partial<KeyContext>) => decideKey({ ...base, ...over })

describe('item list', () => {
  it('opens nothing for an empty box', () => assert.deepEqual(matchItems(items, '  '), []))
  it('matches a code from its start, any case', () => {
    assert.deepEqual(matchItems(items, 'chk').map((i) => i.itemCode), ['CHK-01', 'CHK-02'])
    assert.deepEqual(matchItems(items, 'K-01'), [])
  })
  it('matches the first letters of an Arabic or English name', () => {
    assert.deepEqual(matchItems(items, 'دجاج').length, 2)
    assert.deepEqual(matchItems(items, 'rice').map((i) => i.itemCode), ['ITM-001'])
  })
  it('caps the list at eight', () => {
    const many = Array.from({ length: 20 }, (_, n) => ({ itemCode: `A${n}`, itemName: 'x', itemNameEn: 'x' }))
    assert.equal(matchItems(many, 'a').length, 8)
  })
  it('wraps the cursor at both ends', () => {
    assert.equal(wrapCursor(2, 3, 1), 0)
    assert.equal(wrapCursor(0, 3, -1), 2)
    assert.equal(wrapCursor(0, 0, 1), 0)
  })
})

describe('keys', () => {
  it('Ctrl+Enter saves, even from a field', () => assert.equal(k({ key: 'Enter', ctrl: true, inText: true }), 'save'))
  it('F8 reaches the header, and Ctrl+H does not (it is History in every browser)', () => {
    assert.equal(k({ key: 'F8' }), 'header')
    assert.equal(k({ key: 'F8', inText: true }), 'header')
    assert.equal(k({ key: 'h', ctrl: true, inText: true }), 'none')
  })
  it('Shift+Tab from the item field reaches the header, from nowhere else', () => {
    assert.equal(k({ key: 'Tab', shift: true, inText: true, onItemField: true }), 'header')
    assert.equal(k({ key: 'Tab', shift: true, inText: true }), 'none')
    assert.equal(k({ key: 'Tab', inText: true, onItemField: true }), 'none')
  })
  it('Esc leaves a field for the item field, but not from the item field', () => {
    assert.equal(k({ key: 'Escape', inText: true }), 'toItemField')
    assert.equal(k({ key: 'Escape', inText: true, onItemField: true }), 'none')
  })
  it('F2 edits the line under the cursor', () => assert.equal(k({ key: 'F2' }), 'editLine'))
  it('Delete removes a line outside a field and in the empty item box only', () => {
    assert.equal(k({ key: 'Delete' }), 'removeLine')
    assert.equal(k({ key: 'Delete', inText: true, onItemField: true, itemBoxEmpty: true }), 'removeLine')
    assert.equal(k({ key: 'Delete', inText: true }), 'none')
    assert.equal(k({ key: 'Delete', lineCount: 0 }), 'none')
  })
  it('typing in a field is left alone', () => {
    assert.equal(k({ key: 'ArrowDown', inText: true }), 'none')
    assert.equal(k({ key: 'Enter', inText: true }), 'none')
  })
  it('chamber and batch lists answer arrows and Enter', () => {
    assert.equal(k({ key: 'ArrowDown', stepRows: 2 }), 'stepNext')
    assert.equal(k({ key: 'ArrowUp', stepRows: 2 }), 'stepPrev')
    assert.equal(k({ key: 'Enter', stepRows: 2 }), 'stepChoose')
  })
  it('with no list showing, arrows walk the lines', () => {
    assert.equal(k({ key: 'ArrowDown' }), 'lineNext')
    assert.equal(k({ key: 'ArrowUp' }), 'linePrev')
    assert.equal(k({ key: 'ArrowDown', lineCount: 0 }), 'none')
  })
})

describe('an unfinished line is named, not dropped', () => {
  it('names a zero quantity', () => assert.equal(missingLine({ hasBatch: true, qty: 0, qtyTyped: false, over: false }), 'qty'))
  it('names more than the batch has, not "zero"', () =>
    assert.equal(missingLine({ hasBatch: true, qty: 5, qtyTyped: true, over: true }), 'over'))
  it('names a quantity with no item', () =>
    assert.equal(missingLine({ hasBatch: false, qty: 0, qtyTyped: true, over: false }), 'item'))
  it('says nothing about a complete or empty row', () => {
    assert.equal(missingLine({ hasBatch: true, qty: 2, qtyTyped: true, over: false }), '')
    assert.equal(missingLine({ hasBatch: false, qty: 0, qtyTyped: false, over: false }), '')
  })
})
