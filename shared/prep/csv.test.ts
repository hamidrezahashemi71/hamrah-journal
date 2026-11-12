import { describe, expect, it } from 'vitest'

import { parsePrepFile, prepFileName, prepFileNameOf, PREP_HEADER, scalePrep, type PrepFile } from './csv.ts'

/**
 * **The indicator's file, read whole or not at all** (PREP-1, spec §6 as amended, D-937). F1's day as the owner read it
 * by hand (spec §8): RANGE, ratio 0.4257, 8.01 ATR, PDH 4107.05, PDL 4025.89, OR-H 4134.19, OR-L 4053.82, RN 4100/4050.
 */
const NAME = '53238766_XAUUSD_20261109.csv'
const AT = '2026-11-09T09:30:00'
const line = (kind: string, price = '', touches = '', label = ''): string => `2026-11-09,XAUUSD,${kind},${price},${touches},${label},${AT}`
const CTX = 'RANGE;ratio=0.4257;move_atr=8.01;atr5=4.27;atr1=1.62;m5_bars=102'
const F1 = [
  line('CTX', '', '', CTX),
  line('PDH', '4107.05', '2'),
  line('PDL', '4025.89', '0'),
  line('OR-H', '4134.19', '2'),
  line('OR-L', '4053.82', '1'),
  line('RN', '4100.00', '', 'above'),
  line('RN', '4050.00', '', 'below'),
]
const fileOf = (body: readonly string[], end = body.length): string => [PREP_HEADER, ...body, `#end,${String(end)}`, ''].join('\r\n')

const read = (text: string, name = NAME): PrepFile => {
  const result = parsePrepFile(name, text)
  if (!result.ok) throw new Error(`${result.reason}: ${result.detail}`)
  return result.file
}

describe('the file name', () => {
  it('names the login, the symbol and the broker day — a suffixed symbol too, and round-trips', () => {
    expect(prepFileNameOf(NAME)).toEqual({ login: 53_238_766, symbol: 'XAUUSD', broker_day: '2026-11-09' })
    expect(prepFileNameOf('96938_XAUUSD.m_20261109.csv')).toEqual({ login: 96_938, symbol: 'XAUUSD.m', broker_day: '2026-11-09' })
    expect(prepFileName(53_238_766, 'XAUUSD', '2026-11-09')).toBe(NAME)
  })

  it.each(['XAUUSD_20261109.csv', '0_XAUUSD_20261109.csv', '1234567890123456_XAUUSD_20261109.csv', '53238766_XAUUSD_2026119.csv', '53238766_XAUUSD_20261109.txt', 'selftest'])('refuses %s', (name) => {
    expect(parsePrepFile(name, fileOf(F1))).toEqual({ ok: false, reason: 'NAME', detail: name })
  })
})

describe('a whole file', () => {
  it('reads F1 as the indicator wrote it, CRLF and all', () => {
    expect(read(fileOf(F1))).toEqual({
      login: 53_238_766, symbol: 'XAUUSD', broker_day: '2026-11-09', label: 'RANGE', ratio_bp: 4257, move_atr_hundredths: 801,
      atr5: '4.27', atr1: '1.62', m5_bars: 102, close: null, computed_at_broker: AT,
      levels: [
        { kind: 'PDH', price: '4107.05', touches_48h: 2 }, { kind: 'PDL', price: '4025.89', touches_48h: 0 },
        { kind: 'OR-H', price: '4134.19', touches_48h: 2 }, { kind: 'OR-L', price: '4053.82', touches_48h: 1 },
        { kind: 'RN-ABOVE', price: '4100.00', touches_48h: null }, { kind: 'RN-BELOW', price: '4050.00', touches_48h: null },
      ],
    })
  })

  it('reads a trend day with its MM, a negative ratio exactly, and LF line ends', () => {
    const down = [line('CTX', '', '', 'TREND_DOWN;ratio=-0.8200;move_atr=12.40;atr5=4.27;atr1=1.62;m5_bars=102'), ...F1.slice(1), line('MM', '3972.68')]
    const file = read([PREP_HEADER, ...down, '#end,8'].join('\n'))
    expect([file.label, file.ratio_bp, file.move_atr_hundredths]).toEqual(['DOWN', -8200, 1240])
    expect(file.levels.at(-1)).toEqual({ kind: 'MM', price: '3972.68', touches_48h: null })
  })

  // UX-8 A4 (D-979): a later indicator says its 09:30 close; a file without it reads as before, the close unknown.
  it('reads the 09:30 close a later indicator writes, at the scale', () => {
    const later = fileOf([line('CTX', '', '', `${CTX};close=4100.13`), ...F1.slice(1)])
    expect(read(later).close).toBe('4100.13')
    expect(scalePrep(read(later), 100)).toMatchObject({ ok: true, close_scaled: 410_013 })
  })
})

describe('a file not yet whole is waited for', () => {
  it.each([
    ['no #end line', [PREP_HEADER, ...F1].join('\r\n')],
    ['a count that is not its own', fileOf(F1, 6)],
    ['cut mid-line', fileOf(F1).slice(0, 120)],
    ['empty', ''],
  ])('%s → PARTIAL', (_label, text) => {
    expect(parsePrepFile(NAME, text)).toMatchObject({ ok: false, reason: 'PARTIAL' })
  })
})

describe('a file of another shape is refused whole, saying what was wrong', () => {
  const swap = (index: number, replacement: string): string[] => F1.map((one, at) => (at === index ? replacement : one))
  it.each([
    ['a header of another shape', 'HEADER', [`${PREP_HEADER},extra`, ...F1, '#end,7'].join('\r\n')],
    ['another day than its name', 'MISMATCH', fileOf(swap(1, line('PDH', '4107.05', '2').replace('2026-11-09,', '2026-11-08,')))],
    ['another symbol than its name', 'MISMATCH', fileOf(swap(1, line('PDH', '4107.05', '2').replace('XAUUSD', 'EURUSD')))],
    ['two freeze times', 'MISMATCH', fileOf(swap(2, line('PDL', '4025.89', '0').replace('09:30:00', '09:35:02')))],
    ['an unknown label', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', CTX.replace('RANGE', 'UNKNOWN'))))],
    ['fewer than 60 window bars', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', CTX.replace('m5_bars=102', 'm5_bars=59'))))],
    ['a context missing a figure', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', CTX.replace(';atr1=1.62', ''))))],
    ['a context with an extra key', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', `${CTX};x=1`)))],
    ['a ratio beyond one', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', CTX.replace('0.4257', '1.4257'))))],
    ['a ratio written to two decimals', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', CTX.replace('0.4257', '0.43'))))],
    ['a close that is no price', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', `${CTX};close=4100.1x`)))],
    ['a close said twice', 'CONTEXT', fileOf(swap(0, line('CTX', '', '', `${CTX};close=4100.13;close=4100.13`)))],
    ['a tradable level without touches', 'LINE', fileOf(swap(1, line('PDH', '4107.05')))],
    ['a round number with touches', 'LINE', fileOf(swap(5, line('RN', '4100.00', '1', 'above')))],
    ['a round number on no side', 'LINE', fileOf(swap(5, line('RN', '4100.00')))],
    ['an unknown kind', 'LINE', fileOf(swap(1, line('PDX', '4107.05', '2')))],
    ['a price that is no price', 'LINE', fileOf(swap(1, line('PDH', '4,107.05', '2')))],
    ['a level twice', 'KINDS', fileOf(swap(2, line('PDH', '4025.89', '0')))],
    ['a missing level', 'KINDS', fileOf(F1.slice(0, -1))],
    ['no context line', 'KINDS', fileOf(F1.slice(1))],
    ['an MM on a range day', 'KINDS', fileOf([...F1, line('MM', '4134.60')])],
    ['a trend day without its MM', 'KINDS', fileOf(swap(0, line('CTX', '', '', CTX.replace('RANGE', 'TREND_UP'))))],
  ])('%s → %s', (_label, reason, text) => {
    expect(parsePrepFile(NAME, text)).toMatchObject({ ok: false, reason })
  })
})

describe('scaled by the instrument', () => {
  it('reads every figure at the scale, as digits', () => {
    expect(scalePrep(read(fileOf(F1)), 100)).toEqual({
      ok: true, atr5_scaled: 427, atr1_scaled: 162, close_scaled: null,
      levels: [
        { kind: 'PDH', price_scaled: 410_705, touches_48h: 2 }, { kind: 'PDL', price_scaled: 402_589, touches_48h: 0 },
        { kind: 'OR-H', price_scaled: 413_419, touches_48h: 2 }, { kind: 'OR-L', price_scaled: 405_382, touches_48h: 1 },
        { kind: 'RN-ABOVE', price_scaled: 410_000, touches_48h: null }, { kind: 'RN-BELOW', price_scaled: 405_000, touches_48h: null },
      ],
    })
    expect(scalePrep(read(fileOf(F1)), 1000)).toMatchObject({ ok: true, atr5_scaled: 4270, atr1_scaled: 1620 })
  })

  it('refuses a figure quoted finer than the instrument, naming it', () => {
    expect(scalePrep(read(fileOf(F1)), 10)).toEqual({ ok: false, figure: '4.27' })
  })

  it('refuses a zero figure', () => {
    expect(scalePrep(read(fileOf(F1.map((one) => (one.startsWith('2026-11-09,XAUUSD,CTX') ? line('CTX', '', '', CTX.replace('atr1=1.62', 'atr1=0.00')) : one)))), 100)).toEqual({ ok: false, figure: '0' })
  })
})
