import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { DayLoss } from '../../../shared/live-guard/ceiling.ts'
import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayEndDialog } from './DayEndButton.tsx'
import { DayStopLine, stopOffered } from './DayStopOffer.tsx'

/**
 * **The day stop's offer** (SIZE-CEIL-1, D-1257; FARSI §187) — static markup (D-034): the line, when it is said, and the dialog
 * its press opens: «دو معامله» picked, the end still his press.
 *
 * Red-proofs, each against this file alone: the line on a day already ended; the dialog opened with no reason picked.
 */
const fa = (node: ReactNode): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, node))
const MINE = '00000000-0000-4000-8000-000000000002'
const LOSSES: readonly DayLoss[] = [
  { symbol: 'XAUUSD', direction: 'LONG', closed_broker: '2026-12-28T10:42:07', net_minor: -3_000, trades: 1 },
  { symbol: 'SPX500', direction: 'SHORT', closed_broker: '2026-12-28T12:05:00', net_minor: -2_950, trades: 2 },
]
const status = (over: object = {}, ceilings: object | undefined = { day_losses: LOSSES, closes_without_card: 0, day_stop_at: '2026-12-28T12:05:00', symbols: [] }): GuardStatus =>
  ({ state: 'watching', account_id: MINE, broker_day: '2026-12-28', ceilings, ...over }) as unknown as GuardStatus
const RULES = { day: '2026-12-28', day_end: null }

describe('the line', () => {
  it('names each losing trade by symbol and the broker’s time of its close, never its money, and asks', () => {
    const html = fa(createElement(DayStopLine, { losses: LOSSES, onPress: () => undefined }))
    expect(html.replaceAll(/<[^>]+>/g, '')).toBe('توقف روز: 2 معاملهٔ زیان‌ده (XAUUSD 10:42، SPX500 12:05)پایان روز؟')
    expect(html).toContain('<bdi dir="ltr">XAUUSD 10:42</bdi>')
    expect(html).not.toMatch(/30\.00|29\.50/)
    expect(html).toMatch(/<button(?=[^>]*aria-haspopup="dialog")(?=[^>]*data-day-stop-press)/)
  })

  it('is said only when the day has stopped, by this account’s read, on a day he has not ended', () => {
    expect(stopOffered(status(), RULES, MINE)).toEqual(LOSSES)
    expect(stopOffered(status({}, { day_losses: LOSSES.slice(0, 1), closes_without_card: 1, day_stop_at: null, symbols: [] }), RULES, MINE)).toBeNull()
    expect(stopOffered(status({ ceilings: undefined }), RULES, MINE)).toBeNull()
    expect(stopOffered(status({ state: 'starting' }), RULES, MINE)).toBeNull()
    expect(stopOffered(status({ account_id: 'another' }), RULES, MINE)).toBeNull()
    expect(stopOffered(null, RULES, MINE)).toBeNull()
    expect(stopOffered(status(), null, MINE)).toBeNull()
    expect(stopOffered(status(), { day: '2026-12-29', day_end: null }, MINE)).toBeNull()
    expect(stopOffered(status(), { day: '2026-12-28', day_end: { ended_by: 'MANUAL', at: '2026-12-28T12:10:00.000Z', note: null } }, MINE)).toBeNull()
  })
})

describe('the dialog its press opens', () => {
  // `Dialog` asks which element opened it, to give the focus back: there is none in static markup.
  beforeAll(() => { vi.stubGlobal('document', { activeElement: null }) })
  afterAll(() => { vi.unstubAllGlobals() })
  const dialog = (picked?: 'TWO_TRADES'): string => fa(createElement(DayEndDialog, { accountId: MINE, liveOrders: 1, paused: false, picked, onClose: () => undefined }))

  it('is «پایان روز»’s own, with «دو معامله» picked and its danger press open — still to be pressed', () => {
    expect(dialog('TWO_TRADES')).toContain('data-day-end-orders="1"')
    expect(dialog('TWO_TRADES')).toMatch(/<button(?=[^>]*aria-pressed="true")(?=[^>]*data-chip="TWO_TRADES")[^>]*>دو معامله</)
    expect(dialog('TWO_TRADES')).not.toMatch(/<button(?=[^>]*disabled="")(?=[^>]*data-day-end-save)/)
  })

  it('opens with nothing picked from the square, as before', () => {
    expect(dialog()).toContain('data-chips="day-end" data-value=""')
    expect(dialog()).not.toContain('aria-pressed="true"')
    expect(dialog()).toMatch(/<button(?=[^>]*disabled="")(?=[^>]*data-day-end-save)/)
  })
})
