/**
 * Arabic, as somebody types it, matched against Arabic as it is stored.
 *
 * The same word is written several ways on a phone keyboard: with or without
 * the short vowels, with أ or ا, with ة or ه at the end, with ى or ي, with the
 * Arabic-Indic digits or the Latin ones. A storekeeper looking for "دجاج" should
 * find "دَجَاج" and "دجاجه", and he should not have to know which one the office
 * typed when the item was entered.
 *
 * The rule is one-way and cheap: both sides are folded to the same shape and
 * compared. Folding never changes what is stored or shown, only what is matched.
 */

/** The marks that sit above and below a letter: fatha, damma, kasra, sukun… */
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g
/** Tatweel, the letter-stretching dash that is invisible in a name. */
const TATWEEL = /\u0640/g
/** Arabic-Indic and extended Arabic-Indic digits. */
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g

const LETTERS: Array<[RegExp, string]> = [
  [/[\u0622\u0623\u0625\u0627\u0671]/g, '\u0627'], // آ أ إ ا ٱ -> ا
  [/\u0649/g, '\u064A'], // ى -> ي
  [/\u0626/g, '\u064A'], // ئ -> ي
  [/\u0624/g, '\u0648'], // ؤ -> و
  [/\u0629/g, '\u0647'], // ة -> ه
]

/**
 * The same text, folded for comparison.
 *
 * Letters that are the same letter to a reader become the same character, the
 * marks come off, the digits become Latin so a number typed either way matches,
 * and runs of whitespace collapse to one space.
 */
export function normaliseArabic(text: string): string {
  let out = text.normalize('NFC')
  out = out.replace(MARKS, '')
  out = out.replace(TATWEEL, '')
  out = out.replace(ARABIC_DIGITS, (digit) => {
    const code = digit.charCodeAt(0)
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660
    return String(code - base)
  })
  for (const [pattern, replacement] of LETTERS) out = out.replace(pattern, replacement)
  return out.replace(/\s+/g, ' ').trim()
}

/**
 * Whether `text` contains `asked`, both folded.
 *
 * An empty question matches everything, which is what a search box with nothing
 * typed in it should do.
 */
export function matchesArabic(text: string, asked: string): boolean {
  const needle = normaliseArabic(asked)
  if (needle === '') return true
  return normaliseArabic(text).includes(needle)
}

/**
 * How well `text` matches `asked`, for ordering a list of results.
 *
 * 3 when the text starts with what was typed, 2 when a word in it does, 1 when
 * it only appears inside a word, 0 when it is not there at all. The command
 * palette uses it to put the screen called "الدفعات" above the one that merely
 * mentions batches.
 */
export function arabicScore(text: string, asked: string): number {
  const needle = normaliseArabic(asked)
  if (needle === '') return 1
  const hay = normaliseArabic(text)
  if (hay === needle) return 4
  if (hay.startsWith(needle)) return 3
  if (hay.includes(` ${needle}`)) return 2
  if (hay.includes(needle)) return 1
  return 0
}
