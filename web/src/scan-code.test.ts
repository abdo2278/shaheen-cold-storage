import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isSupplierBarcode, normaliseCode, pickByCode } from './scan-code'

test('a code is read the way the app stores it', () => {
  assert.equal(normaliseCode(' chk-01 '), 'CHK-01')
  assert.equal(normaliseCode('itm 001'), 'ITM001')
  assert.equal(normaliseCode(''), '')
})

test("a supplier's barcode is not an item code", () => {
  assert.equal(isSupplierBarcode('6221031045671'), true)
  assert.equal(isSupplierBarcode('12345678'), true)
  assert.equal(isSupplierBarcode('CHK-01'), false)
  assert.equal(isSupplierBarcode('622103104567'), true)
  // An item code that happens to be digits and dashes is the app's, not a supplier's.
  assert.equal(isSupplierBarcode('12-34-5678'), false)
  assert.equal(isSupplierBarcode('1234567'), false)
})

test('the code finds its own row and nothing else', () => {
  const rows = [
    { code: 'CHK-01', nameAr: 'دجاج مجمد' },
    { code: 'ITM-001', nameAr: 'أرز 1' },
  ]
  assert.equal(pickByCode(rows, 'chk-01')?.nameAr, 'دجاج مجمد')
  assert.equal(pickByCode(rows, ' ITM-001 ')?.nameAr, 'أرز 1')
  assert.equal(pickByCode(rows, 'ITM-00'), null)
  assert.equal(pickByCode(rows, 'CHK'), null)
  assert.equal(pickByCode(rows, ''), null)
})
