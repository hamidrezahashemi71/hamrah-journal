import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { brokerMidnight } from '../../../../../../shared/broker-day.ts'
import { readPlanBlock } from '../../../../../../shared/scan/plan-block.ts'
import { seedOfBlock } from '../../../../../../shared/scan/plan-block-seed.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import type { Language } from '../../../../../app/language.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import type { CeilingRead } from '../../../../plan-build/index.ts'
import { CardFormRow } from '../../../CardFormRow.tsx'
import { CardFormSupplyContext, type CardFormSupply } from '../../../CardFormSupply.ts'
import type { RowSlots } from '../../rowSlots.ts'
import type { CardSeed } from '../../types.ts'
import { shutBy } from './shutBy.ts'

/**
 * **A plan ready from the chat, on its row** (SCAN-2, D-1271; static markup, D-034) — through the page's own component, the
 * registry and the plan form's state. Balance 19,900 at 1.00 %: 0.45 lots over a 4.40 stop, by hand. The press itself is
 * `e2e/plan-inbox.spec.ts`'s.
 *
 * Red-proofs, this file alone: the row's percent the ceiling's and not the plan's own; its grade not drawn; the press open under «پلن تازه نه»; open after the expiry; shut for an old read.
 */
const mocked = vi.hoisted((): { sends: boolean; ceiling: unknown; grade: string | null } => ({ sends: true, ceiling: null, grade: null }))
vi.mock('../../../../../design/Toast.tsx', async (original) => ({ ...(await original<object>()), useToast: () => () => undefined }))
vi.mock('../../../../plan-executor/usePlanGates.ts', async (original) => ({ ...(await original<object>()), useSendsFromJournal: () => mocked.sends }))
vi.mock('../../../../plan-build/index.ts', async (original) => {
  const real = await original<{ usePlanBuildForm: (asked: unknown) => object }>()
  return { ...real, useNewPlanCeiling: () => () => mocked.ceiling, usePlanBuildForm: (asked: unknown) => ({ ...real.usePlanBuildForm(asked), grade: mocked.grade }) }
})

const NOT_READ: CeilingRead = { said: false, why: 'NOT_READ' }
const ceiling = (over: object): CeilingRead => ({ said: true, losses: 2, ceiling: { symbol: 'XAUUSD', state: 'SIZED', money_minor: 8_800, bp: 44, limit: 'FRAME', no_plan: null, unknown: null, week_r_hundredths: null, ...over } })
const SEEN = Date.parse('2026-12-23T08:00:00.000Z') // 10:00 on the broker's clock
beforeEach(() => {
  vi.useFakeTimers({ now: SEEN + 60_000 })
  mocked.sends = true
  mocked.ceiling = NOT_READ
  mocked.grade = null
})
afterEach(() => { vi.useRealTimers() })

const ACCOUNT = '00000000-0000-4000-8000-000000000001'
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: null } as unknown as Instrument
const supply: CardFormSupply = {
  accountId: ACCOUNT, instruments: [GOLD], balanceMinor: 1_990_000, currency: 'USD', thresholds: { riskPctMaxBp: 100, rrMinHundredths: 100 },
  exposure: { openPlans: [], todayLimit: null }, imagesOf: () => [], afterWrite: () => undefined,
}
function seedOf(...lines: string[]): CardSeed {
  const read = readPlanBlock(['HAMRAH-PLAN 2', 'login: 12345678', 'symbol: XAUUSD', 'side: SHORT', 'entry: 3611.00', 'stop: 3615.40', 'target: 3606.60', ...lines, 'END'].join('\n'))
  if (read.read !== 'WHOLE') throw new Error(JSON.stringify(read))
  const judged = seedOfBlock(read.block, { instruments: [GOLD], setups: [], brokerNow: brokerMidnight('2026-12-23') + 36_000, login: '12345678', seenAt: '2026-12-23T08:00:00.000Z' })
  if (!judged.ok) throw new Error(JSON.stringify(judged.refusal))
  return {
    ...judged.seed, outsideTerms: { lots: judged.lots, expiryDay: judged.expiryDay, brokerOffsetSeconds: 7_200 },
    outside: { ...judged.outside, source: 'PLAN_FILE', format_version: 2, inbox_file: 'plan-20261223-095900-XAUUSD.txt', read_written_broker: '2026-12-23 09:58:00', age_seconds: 120 },
  }
}
const slots = (over: Partial<RowSlots> = {}): RowSlots => ({ title: 'TITLE', facts: 'FACTS', presses: createElement('i', null, 'PRESSES'), shut: null, ...over })
const row = (seed: CardSeed, over: Partial<RowSlots> = {}, language: Language = 'en'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(CardFormSupplyContext, { value: supply }, createElement(CardFormRow, { seed, day: '2026-12-23', slots: slots(over) }))))
const text = (markup: string): string => markup.replaceAll(/<[^>]+>|[\u2066-\u2069]/g, ' ').replaceAll(/\s+/g, ' ')
const press = (markup: string): string => /<button[^>]*data-ready-save[^>]*>/.exec(markup)?.[0] ?? ''
const why = (markup: string): string => text(/<div[^>]*data-ready-why[^>]*>.*?<\/div>/.exec(markup)?.[0] ?? '').trim()

describe('a ready plan’s row', () => {
  it('says the plan as the form would open with it — both targets, the lots R3 leaves, the block’s own beside them, and the read’s age now', () => {
    const markup = row(seedOf('target_2: 3602.20', 'lots_1: 0.40', 'lots_2: 0.40'))
    const said = text(markup)
    for (const part of ['TITLE', 'XAUUSD Short · 0.23 + 0.22', 'E 3611.00', 'SL 3615.40', 'TP 3606.60', 'TP2 3602.20', 'FACTS', 'Block 0.40 + 0.40 · journal 0.45', 'Built from a market read 3 min ago.', 'PRESSES']) expect(said).toContain(part)
    expect(markup).toContain('data-outside="PLAN_FILE"')
  })

  it('says the rest of what it saves too: the structural cancel, its reason, the invalidation and the chat’s notes', () => {
    const said = text(row(seedOf('structural_cancel: 3620.00', 'structural_cancel_reason: the range is broken', 'invalidation_kind: M5_CLOSE_BEYOND', 'invalidation_level: 3616.00', 'note: the second test of 3611'), {}, 'en'))
    for (const part of ['3620.00', 'the range is broken', 'M5 close above 3616.00', 'the second test of 3611']) expect(said).toContain(part)
    expect(row(seedOf())).not.toMatch(/data-plan-cancel-held|data-ready-notes/)
  })

  it('says the grade and the plan’s own risk percent it saves: under the ceiling’s when the block’s lots are the lower', () => {
    mocked.grade = 'B'
    mocked.ceiling = ceiling({}) // 88.00, 0.44 % of 19,900: 0.20 lots over 4.40
    const figures = (seed: CardSeed, language: Language = 'en'): string => text(/<p[^>]*data-ready-figures[^>]*>.*?<\/p>/.exec(row(seed, {}, language))?.[0] ?? '').trim()
    expect(figures(seedOf())).toBe('Plan grade: B · Risk 0.44%')
    expect(figures(seedOf('lots: 0.10'))).toBe('Plan grade: B · Risk 0.22%') // 44.00
    expect(figures(seedOf('lots: 0.10'), 'fa')).toBe('درجهٔ پلن: B · ریسک 0.22%')
    mocked.grade = null // not known yet: said nowhere, never as a grade
    expect(figures(seedOf('lots: 0.10'))).toBe('Risk 0.22%')
  })

  it('has one press, open: «ذخیره و ارسال…» where the account sends from the journal, «ذخیره» where it does not', () => {
    expect(press(row(seedOf()))).toContain('aria-disabled="false"')
    expect(why(row(seedOf()))).toBe('')
    expect(text(row(seedOf(), {}, 'fa'))).toContain('ذخیره و ارسال…')
    mocked.sends = false
    expect(text(row(seedOf(), {}, 'fa'))).not.toContain('ارسال…')
  })

  it('is shut under «پلن تازه نه», described by the ceiling’s own line', () => {
    mocked.ceiling = ceiling({ state: 'NO_PLAN', no_plan: 'DAY_STOP', money_minor: null, bp: null, limit: null })
    const markup = row(seedOf(), {}, 'fa')
    expect(press(markup)).toContain('aria-disabled="true"')
    expect(text(markup)).toContain('پلن تازه نه')
    const id = /aria-describedby="([^"]*)"/.exec(press(markup))?.[1] ?? ''
    expect(markup).toContain(`<div id="${id}"><p`)
    mocked.ceiling = ceiling({})
    expect(press(row(seedOf()))).toContain('aria-disabled="false"')
  })

  it('is shut while no new plan may be made, with that reason alone', () => {
    const seed = seedOf('expiry_broker: 2026-12-23 10:20:00')
    vi.setSystemTime(SEEN + 1_200_000) // expired as well, which goes unsaid
    const markup = row(seed, { shut: 'PAUSED TILL 14:30' })
    expect(press(markup)).toContain('aria-disabled="true"')
    expect(why(markup)).toBe('PAUSED TILL 14:30')
  })

  it('is shut from the minute its expiry passes, not before', () => {
    const seed = seedOf('expiry_broker: 2026-12-23 10:20:00')
    vi.setSystemTime(SEEN + 1_199_000)
    expect(press(row(seed))).toContain('aria-disabled="false"')
    vi.setSystemTime(SEEN + 1_200_000)
    expect(press(row(seed))).toContain('aria-disabled="true"')
    expect(why(row(seed, {}, 'fa'))).toBe('زمان انقضای این پلن گذشته است.')
  })

  it('is never shut for an old read: it warns', () => {
    vi.setSystemTime(SEEN + 7_200_000)
    const markup = row(seedOf())
    expect(markup).toContain('data-outside-age="stale"')
    expect(press(markup)).toContain('aria-disabled="false"')
  })
})

describe('why it is shut', () => {
  const open = { birth: null, paused: false, noPlan: false, expired: null, errors: [] }
  it('says each of the form’s refusals once, after the expiry; a pause says itself alone; the ceiling adds no line', () => {
    expect(shutBy(open)).toEqual({ is: false, byCeiling: false, lines: [] })
    expect(shutBy({ ...open, expired: 'over', errors: ['a', 'a', 'b'] })).toEqual({ is: true, byCeiling: false, lines: ['over', 'a', 'b'] })
    expect(shutBy({ birth: 'paused', paused: true, noPlan: true, expired: 'over', errors: ['a'] })).toEqual({ is: true, byCeiling: true, lines: ['paused'] })
    expect(shutBy({ ...open, birth: 'it was paused' }), 'a pause that has ended is a line and no lock').toEqual({ is: false, byCeiling: false, lines: ['it was paused'] })
    expect(shutBy({ ...open, noPlan: true })).toEqual({ is: true, byCeiling: true, lines: [] })
  })
})
