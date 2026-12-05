import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { levelsText, type LevelsRow } from './file.ts'
import { parseLevels } from './parse.ts'

/**
 * **A level typed as a price alone is drawn — with its price as its text** (CHART-FIX-1, D-1149; the owner's screenshot of
 * 2026-12-04 21:56: «سطوح» held 3762.00 with no meaning beside «3750.00 با متن», the panel said «کشیده‌شده 1 از 2», and only
 * 3750 was on the chart). The two sides disagreed: the journal keeps a level with an empty meaning, and indicator 1.03
 * refuses a levels row whose label is empty (`indicator/HamrahChartFiles.mqh`, `LevelRowOf`: `if(label == "") return(false);`).
 * Fixed on the journal's side only (his ruling): the FILE carries the price text as the row's label — the indicator's own
 * `line.price`, `P` or a zone's `P-U` — so 1.03 draws it as it is, with no new version. The table keeps the empty meaning.
 *
 * `readBy103` is 1.03's levels reading copied from `HamrahChartFiles.mqh` (`ChartEnvelope`, `LevelsParse`, `LevelRowOf`,
 * `LevelTextOf`) and `HamrahPlanLines.mqh` (`PlanLinesOf`, `PlanIdOk`, `PlanPointsOf`), as `tolerance-102.test.ts` copies
 * 1.02's — no test here can run MQL5 (D-314). The price-alone bytes are a fixture of their own OUTSIDE `indicator/`: his
 * installed 1.03's self-test reads the six files there, and none of them changes.
 */
const fixture = (name: string): Buffer => fs.readFileSync(fileURLToPath(new URL(name, import.meta.url)))
const indicatorFixture = (name: string): string => fixture(`../../indicator/tests/fixtures/${name}`).toString('utf8')
const bytes = (text: string): Buffer => Buffer.from(new TextEncoder().encode(text))

interface Drawn {
  readonly id: string
  readonly kind: string
  /** `line.price` — the price, or a zone's `lo-hi`, as the file spells it. */
  readonly price: string
  /** What 1.03 writes on the chart with `level_text` = typed (its default): the row's label. */
  readonly text: string
}

/** 1.03's `PlanPointsOf`: digits and at most one inner point, no more decimals than the symbol's, above zero. */
function pointsOf(text: string, digits: number): number | null {
  if (text.length === 0 || text.length > 20) return null
  const at = text.indexOf('.')
  if (at !== text.lastIndexOf('.') || at === 0 || at === text.length - 1 || !/^[0-9.]+$/.test(text)) return null
  const [whole = '', frac = ''] = text.split('.')
  if (frac.length > digits) return null
  const points = Number(whole) * 10 ** digits + Number(frac.padEnd(digits, '0') || '0')
  return points > 0 ? points : null
}

/** 1.03's `LevelsParse` with `LevelRowOf` and `LevelTextOf` (typed): the rows it draws and how many it refuses. */
function readBy103(text: string, login: number, symbol: string, day: string, digits: number): { readonly whole: boolean; readonly drawn: readonly Drawn[]; readonly refused: number } {
  const lines = text.split('\n').map((line) => line.replace(/\r/g, '')).filter((line) => line !== '')
  const last = (lines.at(-1) ?? '').split(',')
  const head = (lines[0] ?? '').split(',')
  const whole = lines.length >= 3 && last.length === 2 && last[0] === '#end' && last[1] === String(lines.length - 3)
    && head.length === 4 && head[0] === '#hamrah-levels v1' && lines[1] === 'level_id,kind,price,upper,label'
    && head[1] === String(login) && head[2] === symbol && head[3] === day
  if (!whole) return { whole, drawn: [], refused: 0 }
  const drawn: Drawn[] = []
  let refused = 0
  for (const row of lines.slice(2, -1)) {
    const f = row.split(',')
    const [id = '', kind = '', price = '', upper = ''] = f
    const lo = pointsOf(price, digits)
    const hi = upper === '' ? 0 : pointsOf(upper, digits)
    const label = f.slice(4).join(',')
    const ok = f.length >= 5 && /^[0-9A-Za-z-]{1,40}$/.test(id) && kind.length === 1 && '-RSZN'.includes(kind)
      && lo !== null && hi !== null && (upper === '' || hi > lo) && label !== ''
    if (!ok) {
      refused++
      continue
    }
    drawn.push({ id, kind, price: upper === '' ? price : `${price}-${upper}`, text: label })
  }
  return { whole, drawn, refused }
}

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const row = (n: number, kind: LevelsRow['kind'], price: number, upper: number | null, label: string): LevelsRow => ({ id: id(n), kind, price_scaled: price, upper_scaled: upper, price_scale: 100, label })
const FILE = { login: 96_440, symbol: 'XAUUSD', brokerDay: '2026-12-04', priceScale: 100 }
const read = (text: string) => readBy103(text, FILE.login, FILE.symbol, FILE.brokerDay, 2)

/** His screenshot's two, a zone with no meaning, and two prices pasted on one line with none (each its own level). */
const PRICE_ALONE = [
  row(1, null, 376_200, null, ''),
  row(2, null, 375_000, null, 'با متن'),
  row(3, 'ZONE', 362_500, 362_890, ''),
  row(4, null, 357_720, null, ''),
  row(5, 'SUPPORT', 355_838, null, ''),
]

describe('a level with no meaning, on the chart', () => {
  it('is a row 1.03 draws — none refused, so «کشیده‌شده n از m» counts every level', () => {
    const { text, skipped } = levelsText({ ...FILE, rows: PRICE_ALONE })
    expect(skipped).toEqual([])
    const reading = read(text)
    expect(reading.whole).toBe(true)
    expect(reading.refused).toBe(0)
    expect(reading.drawn).toHaveLength(PRICE_ALONE.length)
  })

  it('says its price on the chart — a line its price, a zone its two edges — and his meaning where he wrote one', () => {
    const { drawn } = read(levelsText({ ...FILE, rows: PRICE_ALONE }).text)
    expect(drawn.map((one) => one.text)).toEqual(['3762.00', 'با متن', '3625.00-3628.90', '3577.20', '3558.38'])
    // The text is exactly 1.03's own `line.price` — what `level_text` = price would draw: one spelling, never a second.
    for (const one of drawn.filter((level) => level.id !== id(2))) expect(one.text).toBe(one.price)
  })

  it('is these bytes — a fixture of its own outside indicator/, so 1.03’s six self-test files stay as they are', () => {
    const { text } = levelsText({ ...FILE, rows: PRICE_ALONE })
    expect(bytes(text).equals(fixture('fixtures/levels_96440_XAUUSD_price_alone.csv'))).toBe(true)
  })

  it('leaves every row that has a meaning byte for byte as before — his ten levels still read whole by 1.03', () => {
    const his = indicatorFixture('levels_96440_XAUUSD.csv')
    const reading = readBy103(his, 96_440, 'XAUUSD', '2026-11-25', 2)
    expect(reading).toMatchObject({ whole: true, refused: 0 })
    expect(reading.drawn).toHaveLength(10)
    // The twin refuses what 1.03 refuses: a row with an empty label, a kind it does not know, a zone upside down.
    const refused = his.replace('#end,10', '#end,13').replace(
      '#end,13',
      `${id(11)},-,3700.00,,\r\n${id(12)},Q,3700.00,,x\r\n${id(13)},Z,3700.00,3600.00,x\r\n#end,13`,
    )
    expect(readBy103(refused, 96_440, 'XAUUSD', '2026-11-25', 2)).toMatchObject({ whole: true, refused: 3 })
  })
})

describe('every way a level comes to have no meaning — each drawn with its price', () => {
  it.each([
    ['a price alone', '3762.00', ['3762.00']],
    ['a zone alone', '3625.00 - 3628.90', ['3625.00-3628.90']],
    ['several prices on one line', '3577.20 / 3558.38', ['3577.20', '3558.38']],
    ['a price and only what joins it', '3640.50 -', ['3640.50']],
    ['a price and a tab with nothing after it', '3640.50\t', ['3640.50']],
    ['a meaning of only spaces', '3640.50\t   ', ['3640.50']],
  ])('%s', (_label, typed, texts) => {
    const levels = parseLevels(typed, { priceScale: 100 }).flatMap((line) => (line.read === 'levels' ? line.levels : []))
    // The parser keeps his meaning as he gave it — none; the table keeps it so, the panel shows it so.
    expect(levels.map((level) => level.label).every((label) => label === '')).toBe(true)
    const rows = levels.map((level, index) => row(index + 1, level.kind, level.price_scaled, level.upper_scaled, level.label))
    const { drawn, refused } = read(levelsText({ ...FILE, rows }).text)
    expect(refused).toBe(0)
    expect(drawn.map((one) => one.text)).toEqual(texts)
  })
})
