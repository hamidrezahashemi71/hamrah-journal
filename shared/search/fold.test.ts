import { describe, expect, it } from 'vitest'

import { foldForMatch, foldForSearch, foldMapped } from './fold.ts'

/**
 * **The one fold** (SEARCH-1 D2; D-1174) — every row of its table, the contract its first three callers read (the lessons',
 * Settings' and the tag menu's searches), the map the marks are drawn from, and the price it pays, pinned.
 */
const point = (code: number): string => String.fromCodePoint(code)

describe('the fold’s table, one code point at a time', () => {
  it('reads the letters he types two ways as one', () => {
    expect(foldForMatch('\u064a\u0649')).toBe('\u06cc\u06cc') // ي ى → ی
    expect(foldForMatch('\u0643')).toBe('\u06a9') // ك → ک
    expect(foldForMatch('\u0623\u0625\u0671\u0622')).toBe('\u0627\u0627\u0627\u0627') // أ إ ٱ آ → ا
    expect(foldForMatch('\u0629\u06c0')).toBe('\u0647\u0647') // ة ۀ → ه
    expect(foldForMatch('\u0624')).toBe('\u0648') // ؤ → و
    expect(foldForMatch('ئء'), '«ئ» and «ء» stay letters of their own').toBe('ئء')
  })

  it('reads Persian and Arabic-Indic digits as Latin, «٫» as «.» and «٬» as «,»', () => {
    for (let digit = 0; digit <= 9; digit += 1) {
      expect(foldForMatch(point(0x06f0 + digit)), `Persian ${String(digit)}`).toBe(String(digit))
      expect(foldForMatch(point(0x0660 + digit)), `Arabic-Indic ${String(digit)}`).toBe(String(digit))
    }
    expect(foldForMatch('۳٫۵')).toBe('3.5')
    expect(foldForMatch('۲٬۴۰۰')).toBe('2,400')
  })

  it('takes out every mark that is no letter he means', () => {
    const removed = [
      ...Array.from({ length: 0x065f - 0x064b + 1 }, (_unused, at) => 0x064b + at), // the harakat
      0x0670, 0x0640, // the superscript alef, the tatweel
      0x200b, 0x200c, 0x200d, 0x200e, 0x200f, // zero-width, the half-space among them, and the marks of direction
      0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, // bidi controls
      0xfeff, // the BOM
    ]
    for (const code of removed) expect(foldForMatch(`a${point(code)}b`), `U+${code.toString(16)}`).toBe('ab')
  })

  it('lower-cases one code point at a time, never by the locale: «I» is «i», «İ» two units, a final «Σ» «σ»', () => {
    expect(foldForMatch('London Inside')).toBe('londoninside')
    expect(foldForMatch('İ')).toBe('i\u0307')
    expect(foldForMatch('ΟΔΟΣ')).toBe('οδοσ')
  })
})

describe('foldForSearch — the contract its callers have always read', () => {
  it('collapses runs of space to one and trims, and the half-space never decides', () => {
    expect(foldForSearch('  Risk \t  Rules  ')).toBe('risk rules')
    expect(foldForSearch('هم\u200cجهت روند')).toBe('همجهت روند')
    expect(foldForSearch('تنظیمات')).toBe(foldForSearch('تنظيمات'))
    expect(foldForSearch(' \u200c ')).toBe('')
  })

  it('is wider than before: digits, «آ» and the harakat (the lessons’, Settings’ and tag menu’s searches with it)', () => {
    expect(foldForSearch('۳ برابر')).toBe('3 برابر')
    expect(foldForSearch('آخر')).toBe(foldForSearch('اخر'))
    expect(foldForSearch('م\u064eعامله')).toBe(foldForSearch('معامله'))
  })
})

describe('foldForMatch — every space gone', () => {
  it('finds «می\u200cروم», «می روم» and «میروم» as one word', () => {
    const spellings = ['می\u200cروم', 'می روم', 'میروم'].map(foldForMatch)
    expect(new Set(spellings).size).toBe(1)
  })

  it('pays the price it was chosen with: a term may match across a word boundary — «ab cd» holds «bc»', () => {
    expect(foldForMatch('ab cd').includes(foldForMatch('bc'))).toBe(true)
  })
})

describe('foldMapped — where each folded unit came from', () => {
  it('maps back over a half-space and the harakat', () => {
    const text = 'می\u200cر\u064eوم'
    const mapped = foldMapped(text)
    expect(mapped.folded).toBe('میروم')
    expect(mapped.starts).toEqual([0, 1, 3, 5, 6])
    expect(mapped.ends).toEqual([1, 2, 4, 6, 7])
  })

  it('is the same walk as foldForMatch — never another text, over the table and over «İ» and «Σ»', () => {
    for (const text of ['İx', 'ΟΔΟΣ ΟΔΟΣ', 'آخر\u0650 ۳٫۵ مي\u200cروم', `a${point(0x202b)}b${point(0xfeff)}`]) {
      const mapped = foldMapped(text)
      expect(mapped.folded).toBe(foldForMatch(text))
      expect(mapped.starts).toHaveLength(mapped.folded.length)
      expect(mapped.ends).toHaveLength(mapped.folded.length)
    }
    expect(foldMapped('İx')).toEqual({ folded: 'i\u0307x', starts: [0, 0, 1], ends: [1, 1, 2] })
  })
})
