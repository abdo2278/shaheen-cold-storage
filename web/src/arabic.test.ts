/**
 * The folding rules behind every search box.
 *
 * These are pure string functions, and the failures they prevent are the ones a
 * person notices: typing a word with a hamza and getting nothing back because
 * the office typed it without one.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arabicScore, matchesArabic, normaliseArabic } from './arabic'

test('the short vowels and the stretching dash come off', () => {
  assert.equal(normaliseArabic('دَجَاج'), 'دجاج')
  assert.equal(normaliseArabic('مـخـزن'), 'مخزن')
})

test('the alef, yeh and teh-marbuta variants fold together', () => {
  assert.equal(normaliseArabic('أحمد'), normaliseArabic('احمد'))
  assert.equal(normaliseArabic('إسماعيل'), normaliseArabic('اسماعيل'))
  assert.equal(normaliseArabic('آدم'), normaliseArabic('ادم'))
  assert.equal(normaliseArabic('مصطفى'), normaliseArabic('مصطفي'))
  assert.equal(normaliseArabic('قضية'), normaliseArabic('قضيه'))
  assert.equal(normaliseArabic('مؤونة'), normaliseArabic('مؤونه'))
})

test('the digits match whichever keyboard typed them', () => {
  assert.equal(normaliseArabic('١٢٣'), '123')
  assert.equal(normaliseArabic('۱۲۳'), '123')
  assert.equal(matchesArabic('شحنة ١٢٣', '123'), true)
})

test('a search finds a word however it was typed', () => {
  assert.equal(matchesArabic('دَجَاج طازج', 'دجاج'), true)
  assert.equal(matchesArabic('أحمد علي', 'احمد'), true)
  assert.equal(matchesArabic('مصطفى', 'مصطفي'), true)
  assert.equal(matchesArabic('دجاج', 'لحم'), false)
})

test('an empty question matches everything', () => {
  assert.equal(matchesArabic('anything', ''), true)
  assert.equal(matchesArabic('anything', '   '), true)
})

test('the score puts a name that starts with the word first', () => {
  assert.ok(arabicScore('الدفعات', 'الدف') > arabicScore('حركة دفعات', 'الدف'))
  assert.ok(arabicScore('دفعات', 'دفعات') > arabicScore('دفعات الشهر', 'دفعات'))
  assert.equal(arabicScore('أصناف', 'دفعات'), 0)
})
