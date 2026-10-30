import { describe, expect, it } from 'vitest'

import { judgeMorningAnswer, priceFiguresOf } from './morning-card.ts'
import type { MorningPack } from './morning-pack.ts'

/**
 * **Every price in the card exists in the bar pack, within one tick** (the owner's rule, AI-1B). Red-proofs, each
 * against this file alone: `inPack` made to answer true turned the invented-level, two-ticks and narrative cases red.
 */
const PACK: MorningPack = {
  symbol: 'XAUUSD',
  priceScale: 100,
  nowBroker: 0,
  d1: [{ start: 0, high: 406_225, low: 406_005 }],
  h1: [{ start: 0, high: 406_225, low: 406_215 }, { start: 3600, high: 406_015, low: 406_005 }],
  candidates: [
    { source: 'PREV_DAY_HIGH', n: null, level: 406_225, low: 406_215, high: 406_225 },
    { source: 'PREV_DAY_LOW', n: null, level: 406_005, low: 406_005, high: 406_015 },
    { source: 'TESTED_HIGH', n: 3, level: 406_225, low: 406_215, high: 406_225 },
  ],
  prices: new Set([406_225, 406_005, 406_215, 406_015]),
  atrScaled: null,
}

const HIGH = { source: 'PREV_DAY_HIGH', level: '4062.25', low: '4062.15', high: '4062.25' }
const LOW = { source: 'PREV_DAY_LOW', level: '4060.05', low: '4060.05', high: '4060.15' }
const answer = (block: unknown, prose = 'ساختار: دیروز رنج بود.'): string => `${prose}\n\`\`\`morning\n${JSON.stringify(block)}\n\`\`\``
const NARRATIVE = 'روند D1 خنثی است؛ سقف دیروز 4062.25 و کف 4060.05. امروز تا ساعت 07:00 داخل رنج دیروز.'

describe('judging a morning answer', () => {
  it('takes zones and a narrative whose every price is in the pack, and writes the card', () => {
    const verdict = judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [HIGH, LOW] }), PACK)
    expect(verdict.ok).toBe(true)
    if (!verdict.ok) return
    expect(verdict.body).toBe([
      NARRATIVE,
      '',
      'نواحی امروز — XAUUSD:',
      '1. سقف دیروز: 4062.25 (4062.15–4062.25)',
      '2. کف دیروز: 4060.05 (4060.05–4060.15)',
      '',
      'پیشنهاد کانتکست: —',
      'حداکثر دو ناحیه را تأیید کنید.',
    ].join('\n'))
  })

  it('rejects a card that invents a level', () => {
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [HIGH, { ...LOW, level: '4061.00', low: '4061.00', high: '4061.00' }] }), PACK))
      .toEqual({ ok: false, reason: 'INVENTED', figure: '4061.00' })
  })

  it('takes a price one tick off the pack, and refuses one two ticks off', () => {
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [{ ...HIGH, level: '4062.24' }, LOW] }), PACK).ok).toBe(true)
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [{ ...HIGH, level: '4062.23' }, LOW] }), PACK)).toEqual({ ok: false, reason: 'INVENTED', figure: '4062.23' })
  })

  it('rejects an invented price in the narrative — in Persian digits too — and leaves counts, dates and times alone', () => {
    expect(judgeMorningAnswer(answer({ narrative: 'مقاومت 4070.50', zones: [HIGH, LOW] }), PACK)).toEqual({ ok: false, reason: 'INVENTED', figure: '4070.50' })
    expect(judgeMorningAnswer(answer({ narrative: 'مقاومت ۴۰۷۰٫۵۰', zones: [HIGH, LOW] }), PACK)).toMatchObject({ ok: false, reason: 'INVENTED' })
    expect(priceFiguresOf('آزموده ×3 در 48 ساعت، 2026-10-27 ساعت 13:00، 30 روز')).toEqual([])
  })

  it('refuses no block, one zone or four, a source twice, a source the pack has no candidate for, a level outside its band', () => {
    expect(judgeMorningAnswer('فقط متن.', PACK)).toEqual({ ok: false, reason: 'NO_BLOCK' })
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [HIGH] }), PACK)).toEqual({ ok: false, reason: 'NO_BLOCK' })
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [HIGH, LOW, HIGH, LOW] }), PACK)).toEqual({ ok: false, reason: 'NO_BLOCK' })
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [HIGH, HIGH] }), PACK)).toEqual({ ok: false, reason: 'ZONES' })
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [HIGH, { ...LOW, source: 'SESSION_LOW' }] }), PACK)).toEqual({ ok: false, reason: 'ZONES' })
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [HIGH, { ...LOW, level: '4062.25' }] }), PACK)).toEqual({ ok: false, reason: 'ZONES' })
  })

  it('refuses a zone whose prices are in the pack but are not its source’s — «سقف دیروز» is yesterday’s high or nothing', () => {
    const mislabelled = { source: 'PREV_DAY_HIGH', level: '4060.05', low: '4060.05', high: '4060.15' }
    expect(judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [mislabelled, LOW] }), PACK)).toEqual({ ok: false, reason: 'ZONES' })
  })

  it('reads a grouped or comma-decimal figure whole, and leaves percentages and ×N alone', () => {
    expect(priceFiguresOf('سطح 4,070.50 و 4٬062.25')).toEqual(['4070.50', '4062.25'])
    expect(judgeMorningAnswer(answer({ narrative: 'مقاومت 4,070.50', zones: [HIGH, LOW] }), PACK)).toEqual({ ok: false, reason: 'INVENTED', figure: '4070.50' })
    expect(priceFiguresOf('دامنه 0.5% و ۱٫۵٪، آزموده x3 و ×12')).toEqual([])
    expect(priceFiguresOf('max 2400.50, index 2400, box 2400.5')).toEqual(['2400.50', '2400', '2400.5'])
  })

  it('names a tested level’s touches on the card', () => {
    const verdict = judgeMorningAnswer(answer({ narrative: NARRATIVE, zones: [{ ...HIGH, source: 'TESTED_HIGH' }, LOW] }), PACK)
    expect(verdict.ok && verdict.body).toContain('1. سقف آزموده‌شده روی H1 ×3: 4062.25 (4062.15–4062.25)')
  })
})
