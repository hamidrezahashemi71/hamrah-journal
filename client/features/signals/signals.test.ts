import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Signal, SignalsDayView } from '../../../shared/schemas/signal.ts'
import { localDateTime } from '../../../shared/time.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { newestFirst, readSignalsOpen, signalRowView, SIGNALS_STORAGE_KEY, writeSignalsOpen } from './rows.ts'
import { noticeHeadOf, SignalList, SignalsBox, type SignalPlanPress } from './SignalsBox.tsx'

/**
 * **«سیگنال‌های امروز (سایه)»** (SIG-A, D-856): a row per signal on his clock, the broker's minute in its tooltip; the
 * empty and old-connector lines; folded by default. Since UX-11 item 29 (D-1052): newest first, and one press per row
 * that opens a plan where the page can open one — none on a row a plan was made from; the signal itself never changes.
 */
const SIGNAL: Signal = {
  id: 'b8a5f2a6-0e3c-4c51-9a1f-5d7d3c0e9a11', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', symbol: 'XAUUSD',
  signal_time: Date.UTC(2026, 9, 9, 10, 51) / 1000, broker_day: '2026-10-09', side: 'LONG',
  e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 180,
  context_in_force: 'NONE', news_blocked: null, status: 'SHADOW', detected_at: '2026-10-09T11:23:05+03:30',
}
const view = (signals: Signal[], reading: SignalsDayView['reading'] = 'OK', plans: SignalsDayView['plans'] = []): SignalsDayView => ({ day: '2026-10-09', signals, reading, plans, history: [], currency: 'USD', notice: false })
const html = (language: Language, shown: SignalsDayView | null, plan?: SignalPlanPress): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(SignalList, { view: shown, ...(plan === undefined ? {} : { plan }) })))
const LATER = { ...SIGNAL, id: 'c9b6a3b7-1f4d-4d62-8b2e-6e8e4d1f0b22', signal_time: SIGNAL.signal_time + 3600 }
const PRESS: SignalPlanPress = { reading: null, shut: null, press: () => undefined } // PAUSE-1: no pause in force

describe('a row', () => {
  it('is on his clock — the broker\'s 10:51 at +03:00 is the instant 07:51 UTC — with the broker\'s minute kept', () => {
    const row = signalRowView(SIGNAL)
    expect(row.time).toBe(localDateTime('2026-10-09T07:51:00.000Z').slice(11, 16))
    expect(row.brokerTime).toBe('10:51')
  })

  it('reads the prices at their own scale, and says the context and the news as stored', () => {
    expect(signalRowView(SIGNAL)).toMatchObject({ e1: '4161.815', sl: '4155.245', tp: '4174.954', context: 'NONE', news: 'UNKNOWN' })
    expect(signalRowView({ ...SIGNAL, context_in_force: 'UP', news_blocked: 1 })).toMatchObject({ context: 'WITH', news: 'BLOCKED' })
    expect(signalRowView({ ...SIGNAL, side: 'SHORT', e1_scaled: 4_157_465, sl_scaled: 4_162_220, tp_scaled: 4_147_955, context_in_force: 'DOWN' })).toMatchObject({ context: 'WITH' })
    expect(signalRowView({ ...SIGNAL, context_in_force: 'RANGE', news_blocked: 0 })).toMatchObject({ context: 'RANGE', news: 'CLEAR' })
  })
})

describe('the list', () => {
  it('draws each signal as one line, in his words, with no «ساخت پلن» where no plan can be opened', () => {
    const markup = html('fa', view([SIGNAL, { ...SIGNAL, id: 'c9b6a3b7-1f4d-4d62-8b2e-6e8e4d1f0b22', signal_time: SIGNAL.signal_time + 3600, context_in_force: 'RANGE', news_blocked: 1 }]))
    expect(markup).toContain('خرید')
    expect(markup).toContain('E1 4161.815 · SL 4155.245 · TP 4174.954')
    expect(markup).toContain('ساختار تعیین نشده')
    expect(markup).toContain('رنج')
    expect(markup).toContain('خبر ±15')
    expect(markup).toContain('خبر نامعلوم') // the first row's calendar was not read: said, never shown as clear
    expect(markup).toContain('title="کندل سیگنال 10:51 ساعت بروکر"')
    expect(markup).not.toMatch(/data-signal-plan(?!ned)/) // each row's own press opens its levels (SIG-HIST-1); no plan press
  })

  it('says what to expect when there is none yet, and to restart an old connector', () => {
    expect(html('fa', view([]))).toContain('امروز هنوز سیگنالی نیست — بازهٔ آشکارساز 10:30 تا 15:10 ساعت بروکر')
    expect(html('en', view([], 'OLD_CONNECTOR'))).toContain('Restart the MetaTrader connector once for signals')
    expect(html('en', view([SIGNAL], 'OK'))).not.toContain('No signal yet today')
    expect(html('en', null)).toBe('')
  })
})

describe('folded by default, per browser', () => {
  const storage = (stored: string | null) => {
    const saved = new Map<string, string>(stored === null ? [] : [[SIGNALS_STORAGE_KEY, stored]])
    return { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value) }, saved }
  }

  it('is folded until he opens it, and remembers either', () => {
    expect(readSignalsOpen(() => storage(null))).toBe(false)
    expect(readSignalsOpen(() => storage('open'))).toBe(true)
    const kept = storage(null)
    writeSignalsOpen(() => kept, true)
    expect(kept.saved.get(SIGNALS_STORAGE_KEY)).toBe('open')
    expect(readSignalsOpen(() => { throw new Error('blocked') })).toBe(false)
  })
})

describe('newest first, and a #plan from a row (UX-11 item 29, D-1052)', () => {
  it('puts the latest minute on top, and leaves the server\'s order alone', () => {
    const signals = [SIGNAL, LATER]
    expect(newestFirst(signals).map((signal) => signal.id)).toEqual([LATER.id, SIGNAL.id])
    expect(signals.map((signal) => signal.id)).toEqual([SIGNAL.id, LATER.id])
    const markup = html('en', view(signals))
    expect(markup.indexOf(signalRowView(LATER).time)).toBeLessThan(markup.indexOf(signalRowView(SIGNAL).time))
  })

  it('offers «ساخت پلن» on each row where the page can open a plan', () => {
    const markup = html('fa', view([SIGNAL, LATER]), PRESS)
    expect(markup.match(/data-signal-plan/g)).toHaveLength(2)
    expect(markup).toContain('ساخت پلن')
  })

  it('says «پلن ساخته شد» on a row a plan was made from, and offers no second press there', () => {
    const markup = html('fa', view([SIGNAL, LATER], 'OK', [{ signal_id: SIGNAL.id, card_id: '4e1b9c2d-7a35-4f8e-9b60-1d2c3e4f5a6b' }]), PRESS)
    expect(markup.match(/data-signal-plan(?!ned)/g)).toHaveLength(1)
    expect(markup.match(/data-signal-planned/g)).toHaveLength(1)
    expect(markup).toContain('پلن ساخته شد')
    expect(html('en', view([SIGNAL], 'OK', [{ signal_id: SIGNAL.id, card_id: '4e1b9c2d-7a35-4f8e-9b60-1d2c3e4f5a6b' }]))).toContain('Plan made')
  })

  it('says which row is reading, and holds every press while one reads', () => {
    const markup = html('en', view([SIGNAL, LATER]), { reading: SIGNAL.id, shut: null, press: () => undefined })
    expect(markup).toContain('Reading…')
    expect(markup.match(/<button[^>]*disabled=""/g)).toHaveLength(2)
  })

  // PAUSE-1 (D-1124): a new plan while the day is paused — each «ساخت پلن» aria-disabled (kept in the Tab order) as a tooltip's
  // trigger that says why. Red-proof, this file alone: `shut` ignored by the row — this case went red.
  it('draws every «ساخت پلن» shut while the day is paused, still in the Tab order', () => {
    const markup = html('en', view([SIGNAL, LATER]), { reading: null, shut: 'The day is paused — no new plan until you resume.', press: () => undefined })
    const presses = markup.match(/<button[^>]*data-signal-plan(?!ned)[^>]*>/g) ?? []
    expect(presses).toHaveLength(2)
    for (const press of presses) {
      expect(press).toContain('aria-disabled="true"')
      expect(press).toContain('data-state="closed"')
      expect(press).not.toMatch(/\sdisabled=""/)
    }
  })
})

/**
 * **The box's speaker** (DESK-NOTIFY-1 part A, D-1136; his ruling of 2026-11-23 15:23): one press in today's head — the shelf's
 * `Speaker`, its face the account's switch as the day's view reads it (off by default); a past day's box has none.
 */
describe('the box’s speaker — a new signal on the desktop', () => {
  const box = (today: boolean, notice: boolean): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' as Language },
    createElement(SignalsBox, { view: { ...view([SIGNAL]), notice }, accountId: SIGNAL.account_id, instruments: [], today })))
  const speakers = (markup: string): string[] => markup.match(/<button[^>]*data-voice="signal_notice"[^>]*>/g) ?? []
  // Today's box as he left it open — its heading drawn (a folded box draws only its rail).
  beforeEach(() => { vi.stubGlobal('window', { localStorage: { getItem: (key: string) => (key === SIGNALS_STORAGE_KEY ? 'open' : null) } }) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('today: one speaker in the head, on or off as the account’s switch, named the same in both', () => {
    for (const notice of [false, true]) {
      const [speaker, ...more] = speakers(box(true, notice))
      expect(more).toEqual([])
      expect(speaker).toContain(`aria-pressed="${String(notice)}"`)
      expect(speaker).toContain(`data-icon="${notice ? 'volume2' : 'volumeX'}"`)
      expect(speaker).toContain('aria-label="اعلان سیگنال‌های تازه روی دسکتاپ"')
    }
  })

  it('a past day: no speaker, whatever the switch; nor before the day’s view is read', () => {
    expect(noticeHeadOf(false, { ...view([SIGNAL]), notice: true }, SIGNAL.account_id)).toEqual({})
    expect(noticeHeadOf(false, view([SIGNAL]), SIGNAL.account_id)).toEqual({})
    expect(noticeHeadOf(true, null, SIGNAL.account_id)).toEqual({})
    expect(Object.keys(noticeHeadOf(true, view([SIGNAL]), SIGNAL.account_id))).toEqual(['headAction'])
    expect(speakers(box(false, true))).toEqual([])
  })
})
