import { describe, expect, it } from 'vitest'

import { barsCsv } from './bars-csv.ts'
import { EXAMPLE_ON_DISK } from './example-look.ts'

/**
 * **`bars_<login>_<SYMBOL>.csv`'s bytes** (SCAN-1, D-1193; the plan's §4.3, §4.7): `research:sigc bars`' form, pinned whole.
 * Red-proof, against this file alone: a CRLF.
 */
const NOON = Date.UTC(2026, 11, 9, 12) / 1000

describe('bars.csv', () => {
  it('is the header, one row per closed minute at the symbol’s digits, LF, a trailing newline, no BOM', () => {
    expect(barsCsv(EXAMPLE_ON_DISK, 100)).toBe([
      'time,open,high,low,close',
      '2026-12-08 01:00:00,3655.10,3656.42,3654.87,3656.05',
      '2026-12-09 12:10:00,3680.40,3681.37,3680.12,3681.09',
      '2026-12-09 12:11:00,3681.10,3681.55,3680.88,3681.22',
      '',
    ].join('\n'))
  })

  it('prints three digits at a scale of 1000, and none at 1', () => {
    expect(barsCsv([{ time: NOON, open: 151_234, high: 151_300, low: 151_200, close: 151_250 }], 1000)).toBe('time,open,high,low,close\n2026-12-09 12:00:00,151.234,151.300,151.200,151.250\n')
    expect(barsCsv([{ time: NOON, open: 44_512, high: 44_530, low: 44_500, close: 44_520 }], 1)).toBe('time,open,high,low,close\n2026-12-09 12:00:00,44512,44530,44500,44520\n')
  })

  it('is the header alone with no bar, and never carries a CR or a BOM', () => {
    expect(barsCsv([], 100)).toBe('time,open,high,low,close\n')
    const text = barsCsv(EXAMPLE_ON_DISK, 100)
    expect(text.includes('\r')).toBe(false)
    expect(text.charCodeAt(0)).not.toBe(0xfeff)
  })
})
