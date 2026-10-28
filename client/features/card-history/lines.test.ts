import { describe, expect, it } from 'vitest'

import { localDateTime } from '../../../shared/time.ts'
import { changeLine, CUT, cut, EMPTY_SIDE, LONG_TEXT, revisionStamp, valueText, type ValueContext } from './lines.ts'

/**
 * **A line of a card's history, as words** (FIELD-1E, D-606): the form's label, each side as the card shows such a
 * value, «—» for an empty side, and long text cut at 120 characters with «…» — the whole of it kept for the tooltip.
 */
const fa: ValueContext = { priceScale: 100, setupName: (id) => (id === 'SP2L@1.0' ? 'SP2L v1.0' : null), language: 'fa' }

describe('a change line', () => {
  it('names the field by the form’s label — the text box by its kind’s own word', () => {
    expect(changeLine({ field: 'stop_price_scaled', from: 438_941, to: 439_000 }, 'TRADE', fa)).toMatchObject({ label: 'حد ضرر', from: { shown: '4389.41' }, to: { shown: '4390.00' } })
    expect(changeLine({ field: 'body', from: 'a', to: 'b' }, 'TRADE', fa).label).toBe('توضیحات')
    expect(changeLine({ field: 'body', from: 'a', to: 'b' }, 'NOTE', fa).label).toBe('یادداشت')
    expect(changeLine({ field: 'body', from: 'a', to: 'b' }, 'ANALYSIS', fa).label).toBe('متن')
  })

  it('reads an empty side as «—», an open plan as «باز», a setup by its name and a direction in words', () => {
    expect(valueText('stop_price_scaled', null, fa)).toBe(EMPTY_SIDE)
    expect(valueText('body', '', fa)).toBe(EMPTY_SIDE)
    expect(valueText('plan_closure', null, fa)).toBe('باز')
    expect(valueText('plan_closure', 'WITHDRAWN', fa)).toBe('کنار گذاشته شد')
    expect(valueText('setup_id', 'SP2L@1.0', fa)).toBe('SP2L v1.0')
    expect(valueText('direction', 'LONG', fa)).toBe('خرید')
    expect(valueText('commission_minor', -700, fa)).toBe('-7.00')
    expect(valueText('volume_lots_hundredths', 5, fa)).toBe('0.05')
  })

  it('cuts text over 120 characters to its first 120 and «…», keeping the whole for the tooltip', () => {
    const long = 'ب'.repeat(LONG_TEXT + 5)
    expect(cut(long)).toEqual({ shown: `${'ب'.repeat(LONG_TEXT)}${CUT}`, full: long })
    expect(cut('ب'.repeat(LONG_TEXT))).toEqual({ shown: 'ب'.repeat(LONG_TEXT), full: null })
    // Counted in characters, not UTF-16 units: an emoji is one.
    expect(cut('📰'.repeat(LONG_TEXT)).full).toBeNull()
  })
})

describe('a save’s stamp', () => {
  it('names the day and the time, and the time alone while a random SIM day is played (§86)', () => {
    const at = '2026-10-21T14:05:00+03:30'
    expect(revisionStamp(at, false)).toBe(localDateTime(at))
    expect(revisionStamp(at, true)).toBe(localDateTime(at).slice(11))
    expect(revisionStamp(at, true)).toMatch(/^\d{2}:\d{2}$/)
  })
})
