import { describe, expect, it } from 'vitest'

import { LABEL_MAX, LEVELS_CEILING, parseLevels, type LineReading, type ParsedLevel } from './parse.ts'

/**
 * **His levels, read** (CHART-1, D-1126; the plan's §2.1 and §6) — his own example of note #N-X4FHS item 2, line by line,
 * as the plan's §1.1 copied it from his journal: a TAB-separated two-column table, a heading and eight rows, nine levels
 * (two lines, three zones, one, one, and the slash pair — hand test H4's count). Farsi with ZWNJ (`‌`), «؛» and «،»;
 * the zones' dash is U+2013; «ـهٔ» is the letter and U+0654. Written with escapes so the bytes are certain.
 */
const ZWNJ = '\u200c'
const EN = '\u2013'
const HAMZA = '\u0654'
const ROWS = [
  'سطح\tمعنی',
  `3640.50\tسقف پایین${ZWNJ}تر صبح؛ مرز کانال`,
  `3631.50\tسقف پایین${ZWNJ}تر قبلی`,
  `3625.00${EN}3628.90\tناحیه${HAMZA} فروش؛ چهار تست در 90 دقیقه${HAMZA} اخیر`,
  `3619.30${EN}3620.50\tحمایت میانی M1`,
  `3612.00${EN}3613.74\tOR-L، شکسته و پس${ZWNJ}گرفته${ZWNJ}شده؛ آخرین تست 3612.00`,
  '3607.50\tکف روز',
  '3600.60\tکف دیروز صبح و RN 3600',
  `3577.20 / 3558.38\tکف پولبک دیروز / PDL و لبه${HAMZA} بالایی گپ`,
]
const GOLD = 100 // XAUUSD's multiplier on his active account; the old FeneFX ones hold it at 1000 (C4)

const line = (price: number, label: string): ParsedLevel => ({ price_scaled: price, upper_scaled: null, label, kind: null })
const zone = (price: number, upper: number, label: string): ParsedLevel => ({ price_scaled: price, upper_scaled: upper, label, kind: 'ZONE' })
const levelsOf = (readings: readonly LineReading[]): ParsedLevel[] => readings.flatMap((reading) => (reading.read === 'levels' ? reading.levels : []))
const one = (text: string, priceScale = GOLD): LineReading => {
  const [reading, ...rest] = parseLevels(text, { priceScale })
  expect(rest).toEqual([])
  if (reading === undefined) throw new Error(`nothing read of ${text}`)
  return reading
}
const read = (text: string, priceScale = GOLD): readonly ParsedLevel[] => {
  const reading = one(text, priceScale)
  if (reading.read !== 'levels') throw new Error(`${text}: ${JSON.stringify(reading)}`)
  return reading.levels
}

describe('his example, line by line', () => {
  const readings = parseLevels(ROWS.join('\n'), { priceScale: GOLD })

  it('reads every line, in his order \u2014 nine lines, nine results', () => {
    expect(readings.map((reading) => reading.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(readings.map((reading) => reading.text)).toEqual(ROWS)
  })

  it('takes the table’s head for a heading \u2014 no price, never a level, never dropped', () => {
    expect(readings[0]).toEqual({ line: 1, text: 'سطح\tمعنی', read: 'heading' })
  })

  it('reads the two lines with their meanings as typed, ZWNJ kept', () => {
    expect(readings[1]).toMatchObject({ read: 'levels', levels: [line(364050, `سقف پایین${ZWNJ}تر صبح؛ مرز کانال`)] })
    expect(readings[2]).toMatchObject({ read: 'levels', levels: [line(363150, `سقف پایین${ZWNJ}تر قبلی`)] })
  })

  it('reads the three en-dash ranges as zones \u2014 the numbers in a meaning (90, 3612.00) are never levels', () => {
    expect(readings[3]).toMatchObject({ read: 'levels', levels: [zone(362500, 362890, `ناحیه${HAMZA} فروش؛ چهار تست در 90 دقیقه${HAMZA} اخیر`)] })
    expect(readings[4]).toMatchObject({ read: 'levels', levels: [zone(361930, 362050, 'حمایت میانی M1')] })
    expect(readings[5]).toMatchObject({ read: 'levels', levels: [zone(361200, 361374, `OR-L، شکسته و پس${ZWNJ}گرفته${ZWNJ}شده؛ آخرین تست 3612.00`)] })
  })

  it('reads «کف روز» and «… RN 3600» as one level each \u2014 RN 3600 stays in the meaning', () => {
    expect(readings[6]).toMatchObject({ read: 'levels', levels: [line(360750, 'کف روز')] })
    expect(readings[7]).toMatchObject({ read: 'levels', levels: [line(360060, 'کف دیروز صبح و RN 3600')] })
  })

  it('reads the slash pair as two levels, the meaning split by the same slash', () => {
    expect(readings[8]).toMatchObject({ read: 'levels', levels: [line(357720, 'کف پولبک دیروز'), line(355838, `PDL و لبه${HAMZA} بالایی گپ`)] })
  })

  it('gives nine levels in all \u2014 two lines, three zones, one, one and the pair (hand test H4)', () => {
    expect(levelsOf(readings)).toHaveLength(9)
  })
})

describe('the same table copied from a rendered view \u2014 a blank line between every row', () => {
  it('reads the same levels; only the line numbers move', () => {
    const plain = parseLevels(ROWS.join('\n'), { priceScale: GOLD })
    for (const blankLines of [ROWS.join('\n\n'), ROWS.join('\r\n\r\n'), `\n${ROWS.join('\n \n')}\n\n`]) {
      const copied = parseLevels(blankLines, { priceScale: GOLD })
      expect(copied.map((reading) => ({ ...reading, line: 0 }))).toEqual(plain.map((reading) => ({ ...reading, line: 0 })))
    }
    expect(parseLevels(ROWS.join('\n\n'), { priceScale: GOLD }).map((reading) => reading.line)).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17])
  })
})

describe('a line with content is never dropped silently', () => {
  it('gives one result for every line that holds anything, whatever it holds', () => {
    const lines = ['', 'سطح', 'کف روز 3607.50', '3640.50\tسقف', '   ', '3640.505\tریز', '3625.00\u20133625.00\tیکی', '\u2014', '\u200e\u200f', 'x'.repeat(5)]
    const readings = parseLevels(lines.join('\n'), { priceScale: GOLD })
    expect(readings.map((reading) => reading.line)).toEqual([2, 3, 4, 6, 7, 8, 10])
    expect(readings.map((reading) => reading.read)).toEqual(['heading', 'unread', 'levels', 'unread', 'unread', 'heading', 'heading'])
  })

  it('says why a line was not read', () => {
    expect(one('کف روز 3607.50')).toEqual({ line: 1, text: 'کف روز 3607.50', read: 'unread', reason: 'noPrice' })
    expect(one('M1 3619.30\tحمایت')).toMatchObject({ read: 'unread', reason: 'noPrice' })
    expect(one('0.00\tصفر')).toMatchObject({ read: 'unread', reason: 'noPrice' })
    expect(one('3640.505\tریز')).toMatchObject({ read: 'unread', reason: 'finer', decimals: 2 })
    expect(read('3640.500\tسقف')).toEqual([line(364050, 'سقف')]) // zeros carry no value (D-1212)
    // A lone thousands group is never a level at 3.64 — in his digits and his own thousands mark too.
    for (const grouped of ['3,640', '۳٬۶۴۰']) expect(one(`${grouped}\tسقف`), grouped).toMatchObject({ read: 'unread', reason: 'finer', decimals: 2 })
    expect(one('3625.00\u20133625.00\tیکی')).toMatchObject({ read: 'unread', reason: 'sameEdges' })
  })
})

describe('what stands between a price and its meaning', () => {
  it('a TAB, a «|», a « · », or nothing but a space', () => {
    for (const text of ['3640.50\tسقف', '3640.50 | سقف', '3640.50|سقف', '3640.50 · سقف', '3640.50 سقف', '3640.50 - سقف', '3640.50، سقف', '  3640.50   سقف  ']) {
      expect(read(text), text).toEqual([line(364050, 'سقف')])
    }
  })

  it('a «|» or « · » inside the meaning stays in it', () => {
    expect(read('3640.50 سقف | کانال')).toEqual([line(364050, 'سقف | کانال')])
    expect(read('3640.50\tسقف · کانال')).toEqual([line(364050, 'سقف · کانال')])
  })

  it('a third column’s TAB, a run of spaces, a control character: one space each', () => {
    expect(read('3640.50\tسقف\tکانال  M5\u0007x')).toEqual([line(364050, 'سقف کانال M5 x')])
  })

  it('a price alone is a level with no meaning', () => {
    expect(read('3607.50')).toEqual([line(360750, '')])
  })

  it('the marks a copied right-to-left table puts around a number are not in the way', () => {
    expect(read('\u200e3640.50\u200f\tسقف')).toEqual([line(364050, 'سقف')])
    expect(read('\u200f3640.50 سقف')).toEqual([line(364050, 'سقف')])
  })
})

describe('the digits and the separators he may type', () => {
  it('Persian and Arabic-Indic digits, «٫» as the point; his digits in the meaning are kept', () => {
    expect(read('۳۶۴۰٫۵۰\tسقف')).toEqual([line(364050, 'سقف')])
    expect(read('٣٦٤٠٫٥٠\tسقف')).toEqual([line(364050, 'سقف')])
    expect(read('۳۶۲۵\u2013۳۶۲۸٫۹\tتست ۹۰')).toEqual([zone(362500, 362890, 'تست ۹۰')])
  })

  it('a thousands group is dropped, «٬» too; any other comma is the point, as in every price box', () => {
    expect(read('3,640.50\tسقف')).toEqual([line(364050, 'سقف')])
    expect(read('۳٬۶۴۰٫۵۰\tسقف')).toEqual([line(364050, 'سقف')])
    expect(read('1,234,567\tدور', 1)).toEqual([line(1234567, 'دور')])
    expect(read('3640,50\tسقف')).toEqual([line(364050, 'سقف')])
  })

  it('a zone between any of the four dashes, spaced or not', () => {
    for (const dash of ['-', '\u2013', '\u2014', '\u2212']) {
      for (const text of [`3625.00${dash}3628.90\tفروش`, `3625.00 ${dash} 3628.90 فروش`]) expect(read(text), text).toEqual([zone(362500, 362890, 'فروش')])
    }
  })

  it('a zone written high to low is sorted', () => {
    expect(read('3628.90\u20133625.00\tفروش')).toEqual([zone(362500, 362890, 'فروش')])
  })
})

describe('the slash: each price its own level', () => {
  it('three prices and three meanings \u2014 each its own', () => {
    expect(read('3600 / 3610 / 3620\tالف / ب / ج')).toEqual([line(360000, 'الف'), line(361000, 'ب'), line(362000, 'ج')])
  })

  it('when the meanings do not match the prices in count, each takes the whole meaning', () => {
    expect(read('3577.20 / 3558.38\tکف دیروز')).toEqual([line(357720, 'کف دیروز'), line(355838, 'کف دیروز')])
    expect(read('3577.20/3558.38 کف / PDL / گپ')).toEqual([line(357720, 'کف / PDL / گپ'), line(355838, 'کف / PDL / گپ')])
  })

  it('a line is read whole or not at all \u2014 one finer price refuses the pair', () => {
    expect(one('3577.20 / 3558.385\tکف / PDL')).toMatchObject({ read: 'unread', reason: 'finer', decimals: 2 })
  })
})

/**
 * Zeros beyond the scale became readable (D-1212), and half a number that had been refused for its decimals with it:
 * «4.100,50» gave a level at 4.10 (`data-integrity-reviewer`, 2026-12-18). A number is read to its end or not at all.
 */
describe('a number that goes on after the price is not a price', () => {
  it('a point for thousands, three groups, a dotted date \u2014 the whole line is unread', () => {
    for (const [text, scale] of [
      ['4.100,50\tسقف', GOLD], ['4.100.000\tسقف', GOLD], ['4.100,50 سقف', GOLD], ['3640.50.1\tسقف', GOLD],
      ['45.000,5\tسقف', 10], ['2026.10.05 4100.5\tسقف', 10], ['2026.12.05 4100.50\tسقف', GOLD],
    ] as const) expect(one(text, scale), text).toMatchObject({ read: 'unread', reason: 'noPrice' })
  })

  it('a zone or a slash pair is not cut to the part that reads', () => {
    for (const text of ['4.100,50 - 4.120,00\tفروش', '3625.00\u20133.628,90\tفروش', '3577.20 / 3.558,38\tکف']) {
      expect(one(text), text).toMatchObject({ read: 'unread', reason: 'noPrice' })
    }
  })

  it('what only follows a whole number is still its meaning', () => {
    expect(read('3640.50. سقف')).toEqual([line(364050, '. سقف')])
    expect(read('3640.50, 3 تست')).toEqual([line(364050, '3 تست')])
    expect(read('3640.50 3 تست')).toEqual([line(364050, '3 تست')])
  })
})

describe('at the symbol’s own scale (C4) \u2014 never a literal, never rounded', () => {
  it('the same price on the old FeneFX accounts’ 1000 and an index at 10', () => {
    expect(read('3640.505\tسقف', 1000)).toEqual([line(3640505, 'سقف')])
    expect(read('3640.50\tسقف', 1000)).toEqual([line(3640500, 'سقف')])
    expect(read('44512.5\tسقف', 10)).toEqual([line(445125, 'سقف')])
    expect(one('44512.55\tسقف', 10)).toMatchObject({ read: 'unread', reason: 'finer', decimals: 1 })
  })
})

describe('the ceilings', () => {
  it(`a meaning of ${String(LABEL_MAX)} characters is kept; one more is a line not read`, () => {
    expect(read(`3640.50\t${'س'.repeat(LABEL_MAX)}`)).toEqual([line(364050, 'س'.repeat(LABEL_MAX))])
    expect(one(`3640.50\t${'س'.repeat(LABEL_MAX + 1)}`)).toMatchObject({ read: 'unread', reason: 'longLabel', max: LABEL_MAX })
    expect(one(`3625\u20133628\t${'س'.repeat(LABEL_MAX + 1)}`)).toMatchObject({ read: 'unread', reason: 'longLabel', max: LABEL_MAX })
  })

  it(`the ${String(LEVELS_CEILING + 1)}st level is not read \u2014 nor any after it`, () => {
    const lines = Array.from({ length: LEVELS_CEILING + 2 }, (_, index) => `${String(3600 + index)}\tسطح ${String(index)}`)
    const readings = parseLevels(lines.join('\n'), { priceScale: GOLD })
    expect(levelsOf(readings)).toHaveLength(LEVELS_CEILING)
    expect(readings.slice(LEVELS_CEILING)).toEqual([
      { line: LEVELS_CEILING + 1, text: lines[LEVELS_CEILING], read: 'unread', reason: 'tooMany', max: LEVELS_CEILING },
      { line: LEVELS_CEILING + 2, text: lines[LEVELS_CEILING + 1], read: 'unread', reason: 'tooMany', max: LEVELS_CEILING },
    ])
  })

  it('counts what the file already carries \u2014 a pair with room for one is not read, never half of it', () => {
    expect(parseLevels('3577.20 / 3558.38\tکف / PDL', { priceScale: GOLD, room: 1 })).toEqual([
      { line: 1, text: '3577.20 / 3558.38\tکف / PDL', read: 'unread', reason: 'tooMany', max: LEVELS_CEILING },
    ])
    expect(levelsOf(parseLevels('3577.20 / 3558.38\tکف / PDL', { priceScale: GOLD, room: 2 }))).toHaveLength(2)
  })
})
