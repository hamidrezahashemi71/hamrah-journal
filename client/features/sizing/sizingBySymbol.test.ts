import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { SizingStatus, SymbolFrameStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { sizingAnswer } from './sizingAnswer.ts'

/**
 * **«پنل» sizes a symbol by its own per-trade figure** (RISK-FRAME-1, D-1207; the plan's §2.3) — the one R4 and R11 judge it
 * by, so the panel and the form never disagree. On `sizingAnswer.test.ts`' account: 2,000.00 of room, the account's
 * 1,000.00 per trade; gold 100.00 per 1.00 of price per lot. The figures are test numbers, not his (C14).
 *
 * And its room is the smaller of R9's and what the symbol's day cap has left (commit 5; the plan's §2.3).
 *
 * Red-proofs, against this file alone: the panel sizing by the account's figure where its symbol has its own; its room R9's
 * alone where the symbol's day has less left; the budget's reason standing in for the symbol's (session 2's rider, D-1209);
 * one reason only where both rooms are gone.
 */
const GOLD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const BUDGET: BudgetStatus = {
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 },
  lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } },
}
const sizing = (symbols?: SizingStatus['symbols']): SizingStatus => ({
  per_trade_minor: 100_000, rr_min_hundredths: null, max_adds: 2, pyramids: [], lock_stops: null, commissions: {}, ...(symbols === undefined ? {} : { symbols }),
})
/** A symbol's status: its per-trade figure, and its day — none unless a cap is given. */
const frame = (symbol: string, per_trade_minor: number, day: { cap: number; loss: number; open: number | null } | null = null) => ({
  symbol, per_trade_minor, day_cap_minor: day?.cap ?? null, day_loss_minor: day === null ? null : day.loss, open_risk_minor: day === null ? null : day.open,
})
const answer = (status: SizingStatus, symbol = 'XAUUSD', budget: BudgetStatus = BUDGET) => sizingAnswer({
  budget, sizing: status, symbol, direction: 'LONG', instrument: GOLD, entryScaled: 415_000, stopScaled: 414_000, targetScaled: null,
  fixedExitPlan: false, setupRrMinHundredths: null, weightBp: 10_000, prop: null,
})
const allowed = (status: SizingStatus, symbol = 'XAUUSD') => answer(status, symbol).allowed_minor

describe('the panel’s per-trade figure', () => {
  it('is its symbol’s own where the status carries one, else the account’s', () => {
    const framed = sizing([frame('XAUUSD', 50_000), frame('US500', 100_000)])
    expect(allowed(framed)).toBe(50_000)
    expect(allowed(framed, 'EURUSD')).toBe(100_000)
    expect(allowed(sizing())).toBe(100_000)
  })
})

describe('the panel’s room on a symbol with a day cap', () => {
  it('is what the cap has left when that is less than R9’s room: cap less the day’s loss less the open risk', () => {
    const tight = sizing([frame('XAUUSD', 50_000, { cap: 150_000, loss: 60_000, open: 50_000 })])
    expect(answer(tight).room_minor).toBe(40_000)
    // A first leg takes the smaller of the per-trade figure and half the room (R11's formula): 20,000, not R9's 50,000.
    expect(allowed(tight)).toBe(20_000)
  })

  it('is R9’s where the cap has more left, or the symbol has no cap, or its open risk is not known', () => {
    expect(answer(sizing([frame('XAUUSD', 50_000, { cap: 500_000, loss: 0, open: 0 })])).room_minor).toBe(200_000)
    expect(answer(sizing([frame('XAUUSD', 50_000)])).room_minor).toBe(200_000)
    expect(answer(sizing([frame('XAUUSD', 50_000, { cap: 150_000, loss: 0, open: null })])).room_minor).toBe(200_000)
  })

  it('is R9’s for an entry from a server before the day’s figures — never NaN', () => {
    const older = { symbol: 'XAUUSD', per_trade_minor: 50_000 } as unknown as SymbolFrameStatus
    const said = answer(sizing([older]))
    expect(said.room_minor).toBe(200_000)
    expect(said.allowed_minor).toBe(50_000)
  })

  it('is used up once the symbol has lost its cap — no entry on it, and the reason is the symbol’s, not the budget’s (the rider)', () => {
    const spent = answer(sizing([frame('XAUUSD', 50_000, { cap: 150_000, loss: 150_000, open: 0 })]))
    expect(spent.room_minor).toBe(0)
    expect(spent.blocked).toEqual(['symbol-cap-full'])
    expect(spent.size).toEqual({ state: 'waiting' })
  })

  it('says each room that is gone: R9’s alone, or both', () => {
    const r9Spent: BudgetStatus = { ...BUDGET, used: { state: 'known', open_risk_minor: 0, used_minor: 200_000 } }
    expect(answer(sizing([frame('XAUUSD', 50_000, { cap: 150_000, loss: 0, open: 0 })]), 'XAUUSD', r9Spent).blocked).toEqual(['budget-exhausted'])
    expect(answer(sizing([frame('XAUUSD', 50_000, { cap: 150_000, loss: 100_000, open: 60_000 })]), 'XAUUSD', r9Spent).blocked).toEqual(['budget-exhausted', 'symbol-cap-full'])
  })
})

describe('the symbol’s reason, in words (FARSI §178, APPROVED 2026-12-17 22:35)', () => {
  const text = (node: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node))
  it('names the symbol, isolated left to right in Farsi', () => {
    expect(text(fa.symbolCapFull('XAUUSD'))).toBe('سقف ضرر روزانهٔ <bdi dir="ltr">XAUUSD</bdi> پر شده است')
    expect(text(en.symbolCapFull('XAUUSD'))).toBe('XAUUSD’s daily loss cap is full')
  })
})
