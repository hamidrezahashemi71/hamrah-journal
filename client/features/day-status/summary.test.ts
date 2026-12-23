import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { NewsDay, NewsDayEvent } from '../../../shared/news/news-days.ts'
import type { DayContext } from '../../../shared/schemas/day-context.ts'
import type { LimitWorst, SurviveFacts } from '../../../shared/survive/tomorrow.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayStatus } from './DayStatus.tsx'
import { dayStatusFacts } from './summary.ts'

/** «وضعیت روز» folded (UX-6A item 1, D-809): the three facts, each from the reader the open block uses. Pure. */
const NOW = Date.parse('2026-10-29T15:48:00+03:30')

const call = (context: DayContext['context'], hhmm: string): DayContext => ({
  id: `00000000-0000-4000-8000-0000000000${hhmm.replace(':', '').slice(0, 2)}`, account_id: '00000000-0000-4000-8000-000000000001',
  day: '2026-10-29', context, set_at: `2026-10-29T${hhmm}:00+03:30`, note: '', source: 'OWNER', measured_at: null, symbol: 'XAUUSD',
})

const own = (worst_minor: number | null): LimitWorst => ({ limit: 'own-daily', limit_minor: 20_000, worst_minor, floor_minor: 0, l2_pct: 70 })
const survive = (limits: LimitWorst[], unknown: SurviveFacts['unknown'] = null): SurviveFacts => ({ limits, unknown, last_chance: false })

const release = (hhmm: string, ignored = false): NewsDayEvent => ({
  value_id: hhmm, name: 'CPI', code: 'cpi', currency: 'USD', ignored, importance: 'HIGH', at: `2026-10-29T${hhmm}:00+03:30`, at_broker_unix: 0,
})
const known = (...events: NewsDayEvent[]): NewsDay => ({ state: 'known', events })

const facts = (over: Partial<Parameters<typeof dayStatusFacts>[0]> = {}) =>
  dayStatusFacts({ calls: null, symbols: [], survive: null, news: undefined, nowMs: NOW, ...over })

describe('the context in force', () => {
  it('is the last call made, not the first', () => {
    expect(facts({ calls: [call('DOWN', '09:10'), call('RANGE', '11:30'), call('UP', '14:05')] }).context).toBe('UP')
  })

  it('is null with no call, and while the calls have not loaded', () => {
    expect(facts({ calls: [] }).context).toBeNull()
    expect(facts({ calls: null }).context).toBeNull()
  })

  /** DAY-SYMBOLS-1 (D-1218): a call is one symbol's; one from before the symbols (no symbol) applies to every one. */
  const us500 = (context: DayContext['context'], hhmm: string): DayContext => ({ ...call(context, hhmm), symbol: 'US500' })
  const CALLS = [call('DOWN', '09:10'), us500('UP', '10:20')]

  it('is the day’s own symbol’s call — another symbol’s later call is never it', () => {
    expect(facts({ calls: CALLS, symbols: ['XAUUSD'] })).toMatchObject({ context: 'DOWN', contexts: [] })
    expect(facts({ calls: CALLS, symbols: ['US500'] })).toMatchObject({ context: 'UP', contexts: [] })
  })

  it('on a day naming more symbols, is each one’s, the day’s own first; a call naming none applies to all', () => {
    expect(facts({ calls: CALLS, symbols: ['XAUUSD', 'US500', 'US30'] }).contexts).toEqual([
      { symbol: 'XAUUSD', context: 'DOWN' }, { symbol: 'US500', context: 'UP' }, { symbol: 'US30', context: null },
    ])
    expect(facts({ calls: [{ ...call('RANGE', '08:00'), symbol: null }], symbols: ['XAUUSD', 'US500'] }).contexts).toEqual([
      { symbol: 'XAUUSD', context: 'RANGE' }, { symbol: 'US500', context: 'RANGE' },
    ])
  })

  it('is said on the folded line as «XAUUSD نزولی · US500 صعودی · US30 —», each symbol isolated left to right', () => {
    const line = (symbols: string[]): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
      createElement(DayStatus, { facts: facts({ calls: CALLS, symbols }), open: false, onOpenChange: () => undefined, children: null })))
    const many = line(['XAUUSD', 'US500', 'US30'])
    expect(many.match(/data-day-status-fact="context"/g)).toHaveLength(3)
    expect(many).toContain('<bdi dir="ltr">XAUUSD</bdi> نزولی')
    expect(many).toContain('<bdi dir="ltr">US500</bdi> صعودی')
    expect(many).toContain('<bdi dir="ltr">US30</bdi> —')
    const one = line(['XAUUSD'])
    expect(one.match(/data-day-status-fact="context"/g)).toHaveLength(1)
    expect(one).not.toContain('XAUUSD')
    expect(one).toContain('>نزولی</bdi>')
  })
})

describe('«فردا: …»', () => {
  it('answers yes, at risk, and no — by the guard’s own rule', () => {
    expect(facts({ survive: survive([own(2_000)]) }).tomorrow).toBe('yes')
    expect(facts({ survive: survive([own(15_000)]) }).tomorrow).toBe('at_risk')
    expect(facts({ survive: survive([own(20_000)]) }).tomorrow).toBe('no')
  })

  it('says unknown when a worst case is, and nothing when no limit is set or the guard is not watching', () => {
    expect(facts({ survive: survive([own(null)], 'room') }).tomorrow).toBe('unknown')
    expect(facts({ survive: survive([]) }).tomorrow).toBeNull()
    expect(facts({ survive: null }).tomorrow).toBeNull()
  })
})

describe('the next release', () => {
  it('counts the minutes to the next one, rounded up', () => {
    expect(facts({ news: known(release('16:00'), release('17:30')) }).news).toEqual({ state: 'ahead', minutes: 12 })
  })

  it('is in the window for fifteen minutes after one', () => {
    expect(facts({ news: known(release('15:40'), release('17:30')) }).news).toEqual({ state: 'window' })
  })

  it('is none on a quiet day, after the last window, and when every release was set aside', () => {
    expect(facts({ news: known() }).news).toEqual({ state: 'none' })
    expect(facts({ news: known(release('10:00')) }).news).toEqual({ state: 'none' })
    expect(facts({ news: known(release('16:00', true)) }).news).toEqual({ state: 'none' })
  })

  it('is unknown when the calendar was not read — never «no news»', () => {
    expect(facts({ news: { state: 'unknown' } }).news).toEqual({ state: 'unknown' })
    expect(facts({ news: undefined }).news).toEqual({ state: 'unknown' })
  })
})
