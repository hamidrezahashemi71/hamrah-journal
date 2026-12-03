import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { isStatusFileOf, parseStatus, statusFileName } from './status.ts'

/**
 * **What «Hamrah Prep» 1.03 says about itself** (CHART-1, the plan's §2.2–2.3; D-1129) — read from the bytes the indicator
 * writes. The expected bytes are `indicator/tests/fixtures/status_96440_XAUUSD_M5.txt`, written by hand line by line, and
 * the same bytes 1.03's own `StatusText` must give in its self-test (S2): the two sides of one format. No test here can
 * run MQL5 (D-314). Red-proofs, against this file alone: the count's check dropped — "a half-written file" red; the label
 * taken as the ninth field alone — "the label last, with its commas" red.
 */
const FIXTURE = fs.readFileSync(fileURLToPath(new URL('../../indicator/tests/fixtures/status_96440_XAUUSD_M5.txt', import.meta.url)), 'latin1')
const EOL = '\r\n'
const lines = FIXTURE.split(EOL).slice(0, -1)
const file = (rows: readonly string[], head = lines[0] ?? '', count = rows.length): string => [head, ...rows, `#end,${String(count)}`, ''].join(EOL)
const rowsOf = (): string[] => lines.slice(1, -1)

describe('a chart’s status file', () => {
  it('reads the fixture whole: the chart, the version, every switch with its source, what each file drew', () => {
    const status = parseStatus(FIXTURE)
    expect(status).not.toBeNull()
    expect(status).toMatchObject({ login: 96_440, symbol: 'XAUUSD', timeframe: 'M5', version: '1.03', state: 'running' })
    expect(status?.items).toHaveLength(19)
    expect(status?.items[0]).toEqual({ key: 'day_hl', type: 'flag', value: '1', source: 'file', min: null, max: null, step: null, choices: [], label: "Today's high and low (live)" })
    expect(status?.items.find((item) => item.key === 'level_text')).toMatchObject({ type: 'choice', value: 'price', source: 'file', choices: ['typed', 'price'] })
    expect(status?.items.find((item) => item.key === 'color_plan_i')).toMatchObject({ type: 'color', value: '#9370db', source: 'input' })
    expect(status?.items.filter((item) => item.source === 'file').map((item) => item.key)).toEqual(['day_hl', 'level_text', 'alert_atr5_h', 'color_level_r'])
    expect(status?.drawn).toEqual([
      { file: 'plans', day: '2026-11-25', rows: 5, refused: 0 },
      { file: 'levels', day: '2026-11-25', rows: 10, refused: 0 },
      { file: 'settings', day: null, rows: 4, refused: 0 },
    ])
  })

  it('takes the label last, with its commas, and a hundredths switch’s bounds', () => {
    expect(parseStatus(FIXTURE)?.items.find((item) => item.key === 'alert_atr5_h')).toEqual({
      key: 'alert_atr5_h', type: 'hundredths', value: '150', source: 'file', min: 25, max: 300, step: 25, choices: [], label: 'Distance x ATR(14, M5)',
    })
  })

  it('reads «stopped» — the last thing a removed indicator writes', () => {
    expect(parseStatus(file(rowsOf(), (lines[0] ?? '').replace(',running', ',stopped')))?.state).toBe('stopped')
  })

  it('waits for a whole file: no #end, or a count that does not match, reads as nothing', () => {
    expect(parseStatus(FIXTURE.slice(0, FIXTURE.indexOf('#end')))).toBeNull()
    expect(parseStatus(file(rowsOf(), lines[0], rowsOf().length + 1))).toBeNull()
    expect(parseStatus(file(rowsOf(), lines[0], rowsOf().length - 1))).toBeNull()
  })

  it('reads nothing of a damaged file: a bad head, a bad row, a byte that is not ASCII', () => {
    expect(parseStatus(file(rowsOf(), '#hamrah-prep-status v2,96440,XAUUSD,M5,1.03,running'))).toBeNull()
    expect(parseStatus(file(rowsOf(), '#hamrah-prep-status v1,96440,XAUUSD,M5,1.03,sleeping'))).toBeNull()
    expect(parseStatus(file(['item,day_hl,flag,1,both,,,,,Today'], lines[0]))).toBeNull()
    expect(parseStatus(file(['item,Day HL,flag,1,file,,,,,Today'], lines[0]))).toBeNull()
    expect(parseStatus(file(['drawn,levels,yesterday,1,0'], lines[0]))).toBeNull()
    expect(parseStatus(file(['item,day_hl,flag,1,file,,,,,روز'], lines[0]))).toBeNull()
  })

  it('passes by what a later indicator may add: a row it does not know, a switch of a type it does not know', () => {
    const later = parseStatus(file(['item,day_hl,flag,1,input,,,,,Today', 'item,font,size,9,input,6,20,1,,Font size', 'drawn,alerts,-,0,0', 'note,anything at all']))
    expect(later?.items.map((item) => item.key)).toEqual(['day_hl'])
    expect(later?.drawn).toEqual([])
  })

  it('is named per chart, and only its own login’s files are read', () => {
    expect(statusFileName(96_440, 'XAUUSD', 'M5')).toBe('status_96440_XAUUSD_M5.txt')
    expect(isStatusFileOf(96_440, 'status_96440_XAUUSD_M5.txt')).toBe(true)
    expect(isStatusFileOf(96_440, 'status_964400_XAUUSD_M5.txt')).toBe(false)
    expect(isStatusFileOf(96_440, 'status_53238766_XAUUSD_M5.txt')).toBe(false)
    expect(isStatusFileOf(96_440, 'status_96440_XAUUSD_M5.csv')).toBe(false)
    expect(isStatusFileOf(96_440, 'status_96440_..\\XAUUSD_M5.txt')).toBe(false)
    expect(isStatusFileOf(96_440, 'levels_96440_XAUUSD.csv')).toBe(false)
  })
})
