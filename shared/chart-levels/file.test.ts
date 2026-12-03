import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { PLAN_LINES_HEAD } from '../plan-lines/file.ts'
import { emptiedLevelsText, levelsFileName, levelsText, type LevelsRow } from './file.ts'

/**
 * **The levels file, byte for byte** (CHART-1, D-1128; the plan's §2.3 and scope-warden's never-cut: `#end,<n>` and the
 * UTF-8 bytes pinned). The expected bytes are `indicator/tests/fixtures/` — written by hand, line by line, never by this
 * writer (`-text` in `.gitattributes`: a checkout never converts them), and the same files indicator 1.03's self-test reads
 * from the other side (session 2). No test here can run MQL5 (D-314).
 */
const fixture = (name: string): Buffer => fs.readFileSync(fileURLToPath(new URL(`../../indicator/tests/fixtures/${name}`, import.meta.url)))
const bytes = (text: string): Buffer => Buffer.from(new TextEncoder().encode(text))
const ZWNJ = '\u200c'
const HAMZA = '\u0654'
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const row = (n: number, kind: LevelsRow['kind'], price: number, upper: number | null, label: string): LevelsRow => ({ id: id(n), kind, price_scaled: price, upper_scaled: upper, price_scale: 100, label })

/** His example of note #N-X4FHS item 2 as the parser reads it, a kind of each letter, a comma in a label, one kept. */
const HIS = [
  row(1, null, 364_050, null, `سقف پایین${ZWNJ}تر صبح؛ مرز کانال`),
  row(2, null, 363_150, null, `سقف پایین${ZWNJ}تر قبلی`),
  row(3, 'ZONE', 362_500, 362_890, `ناحیه${HAMZA} فروش؛ چهار تست در 90 دقیقه${HAMZA} اخیر`),
  row(4, 'ZONE', 361_930, 362_050, 'حمایت میانی M1'),
  row(5, 'ZONE', 361_200, 361_374, `OR-L، شکسته و پس${ZWNJ}گرفته${ZWNJ}شده؛ آخرین تست 3612.00`),
  row(6, 'SUPPORT', 360_750, null, 'کف روز'),
  row(7, null, 360_060, null, 'کف دیروز صبح و RN 3600'),
  row(8, null, 357_720, null, 'کف پولبک دیروز'),
  row(9, 'RESISTANCE', 355_838, null, `PDL و لبه${HAMZA} بالایی گپ`),
  row(10, 'NOTE', 365_000, null, 'a note, with a comma, kept from yesterday'),
]
const FILE = { login: 96_440, symbol: 'XAUUSD', brokerDay: '2026-11-25', priceScale: 100 }

describe('the levels file', () => {
  it('is his levels, byte for byte: UTF-8 with no BOM, CRLF, the label last with its commas, #end,10', () => {
    const { text, skipped } = levelsText({ ...FILE, rows: HIS })
    expect(skipped).toEqual([])
    expect(bytes(text).equals(fixture('levels_96440_XAUUSD.csv'))).toBe(true)
    expect(bytes(text).subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(false)
  })

  it('is still a file with no level \u2014 its envelope and #end,0, the day said', () => {
    expect(bytes(levelsText({ ...FILE, rows: [] }).text).equals(fixture('levels_96440_XAUUSD_empty.csv'))).toBe(true)
  })

  it('leaves out a row it cannot carry and says which \u2014 never a thrown file, the others drawn and counted', () => {
    const { text, skipped } = levelsText({
      ...FILE,
      rows: [{ ...HIS[0], price_scale: 1000 } as LevelsRow, { ...HIS[1], label: 'a\nb' } as LevelsRow, { ...HIS[2], id: 'a,b' } as LevelsRow, ...HIS.slice(3)],
    })
    expect(skipped).toEqual([{ id: id(1), why: 'scale' }, { id: id(2), why: 'label' }, { id: 'a,b', why: 'id' }])
    expect(text.split('\r\n').filter((line) => line.startsWith('00000000-'))).toHaveLength(7)
    expect(text.endsWith('#end,7\r\n')).toBe(true)
  })

  it('throws only on a header no file could carry \u2014 a defect of its caller', () => {
    expect(() => levelsText({ ...FILE, symbol: 'XAU,USD', rows: [] })).toThrow(/cannot be written/)
    expect(() => levelsText({ ...FILE, brokerDay: '25/11/2026', rows: [] })).toThrow(/cannot be written/)
    expect(() => levelsText({ ...FILE, login: 0, rows: [] })).toThrow(/cannot be written/)
  })

  it('is levels_<login>_<SYMBOL>.csv, and empties to its own envelope \u2014 never another kind of file', () => {
    expect(levelsFileName(96_440, 'XAUUSD')).toBe('levels_96440_XAUUSD.csv')
    expect(emptiedLevelsText(fixture('levels_96440_XAUUSD.csv').toString('utf8'))).toBe(fixture('levels_96440_XAUUSD_empty.csv').toString('utf8'))
    expect(emptiedLevelsText(`${PLAN_LINES_HEAD},96440,XAUUSD,2026-11-25\r\nplan_id,label,side,kind,price,source\r\n#end,0\r\n`)).toBeNull()
  })
})
