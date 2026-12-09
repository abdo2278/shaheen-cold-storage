/**
 * The Arabic form of a rejected row's reason.
 *
 * The reason strings are written where the rule lives, in English, and the
 * rejection code travels with them. An Arabic screen shows this version instead,
 * so a row is never explained in English in the middle of an Arabic list. The
 * offending value is the part in double quotes in the English reason (a chamber
 * name, an item name, a date, a quantity), which is the value the owner typed.
 */
import type { IssueCode } from './types.js'

/** The value the English reason put in quotes, or '' when it quoted nothing. */
function quoted(detail: string): string {
  const match = /"([^"]*)"/.exec(detail)
  return match === null ? '' : match[1]!
}

export function reasonAr(code: IssueCode, detail: string): string {
  const value = quoted(detail)
  switch (code) {
    case 'ITEM_UNKNOWN':
      return value === '' ? 'الصف بلا صنف' : `الصنف "${value}" غير موجود في ورقة الأصناف`
    case 'ITEM_ZERO':
      return 'الصنف مكتوب "0": اربط الصف بالصنف الحقيقي في إكسل أولًا'
    case 'WAREHOUSE_UNKNOWN':
    case 'CHAMBER_NOT_IN_REGISTER':
      return `العنبر "${value}" غير موجود في السجل`
    case 'TYPE_UNKNOWN':
      return `نوع الحركة "${value}" ليس واحدًا من صادر / وارد / مرتجع / تسويه`
    case 'DATE_MISSING':
      return `تاريخ الحركة "${value}" لا يُقرأ`
    case 'PRODUCTION_DATE_MISSING':
      return `تاريخ الإنتاج "${value}" لا يُقرأ`
    case 'SHELF_LIFE_MISSING':
      return `مدة الصلاحية "${value}" ليست عدد أشهر`
    case 'QTY_MISSING':
      return `الكمية "${value}" ليست رقمًا`
    case 'QTY_ZERO':
      return 'الكمية صفر: الحركة بصفر ليست حركة'
    case 'QTY_NEGATIVE':
      return `الكمية ${value} سالبة`
    case 'QTY_FRACTIONAL':
      return `الكمية ${value} كسرية`
    case 'PERMIT_AMBIGUOUS':
      return `العمودان يحملان القيمة "${value}" نفسها`
    default:
      return value === '' ? 'صف مرفوض' : `القيمة "${value}" لا تُقرأ`
  }
}

/**
 * The Arabic reason for a stored rejection, from the English sentence it was
 * written as. The staging rows keep the sentence, not the code, so the sentence
 * is matched back to its rule here. Every pattern below is one this module's own
 * rules write; anything unrecognised still says something true (the value that
 * could not be read) and never shows English on an Arabic screen.
 */
const PATTERNS: [RegExp, IssueCode][] = [
  [/^chamber ".*" is not in the register$/, 'WAREHOUSE_UNKNOWN'],
  [/^item ".*" is not in the items sheet$/, 'ITEM_UNKNOWN'],
  [/^row has no item$/, 'ITEM_UNKNOWN'],
  [/^item is literally "0"/, 'ITEM_ZERO'],
  [/^movement type "/, 'TYPE_UNKNOWN'],
  [/^movement date "/, 'DATE_MISSING'],
  [/^production date "/, 'PRODUCTION_DATE_MISSING'],
  [/^shelf life "/, 'SHELF_LIFE_MISSING'],
  [/^quantity "/, 'QTY_MISSING'],
  [/^original cartons "/, 'QTY_MISSING'],
  [/^quantity is zero/, 'QTY_ZERO'],
  [/^quantity -?[0-9.]+ is negative$/, 'QTY_NEGATIVE'],
  [/^both columns say "/, 'PERMIT_AMBIGUOUS'],
]

export function reasonArFromText(detail: string): string {
  for (const [pattern, code] of PATTERNS) {
    if (pattern.test(detail)) return reasonAr(code, detail)
  }
  const value = quoted(detail)
  return value === '' ? 'صف مرفوض' : `القيمة "${value}" لا تُقرأ`
}
