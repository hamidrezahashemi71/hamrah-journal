import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * **The send dialog's ten rows, S1–S10** (EXEC-1; S10 RISK-FRAME-1, D-1209) — one half of `en.ts` and its own file since EXEC-SENT-1 (its session 3's
 * pay-off: the pair stood at 231 / 228 lines), in `plan-executor`'s table as `gates`. Figures arrive formatted;
 * money and R:R are isolated left to right (`ltr`, GUARD-BOX-1's ask): in a Farsi sentence «52.00 USD» read «USD 52.00».
 */
/** A two-target plan's R:R as figures: each half's, and their average by lots — null while a half has no lots. */
export interface RrOfHalves { readonly first: string; readonly second: string; readonly average: string | null }
const rrOfHalves = ({ first, second, average }: RrOfHalves): readonly ReactNode[] => ['R:R of the first half ', ltr(first), ', the second ', ltr(second), ...(average === null ? [] : [' (average ', ltr(average), ')'])]

const gates = {
  complete: '✓ The plan is complete',
  incomplete: (missing: string) => `✖ The plan is not complete: ${missing}`,
  stopSide: '✖ The stop is on the wrong side of the entry',
  targetSide: '✖ The target is on the wrong side of the entry',
  notToday: (day: string) => `✖ This plan is from ${day}, not today`,
  notOpen: '✖ This plan is not open',
  awaitingTrigger: '✖ Waiting for the trigger — press «Triggered» first',
  rrOk: (rr: string, min: string, source: string): ReactNode => sentence('✓ ', ltr(`R:R ${rr}`), ` — the ${source}’s minimum is `, ltr(min)),
  rrBelow: (rr: string, min: string, source: string): ReactNode => sentence('✖ ', ltr(`R:R ${rr}`), ` is below the ${source}’s minimum `, ltr(min)),
  rrUnset: (rr: string | null): ReactNode => (rr === null ? '✓ No minimum R:R is set' : sentence('✓ ', ltr(`R:R ${rr}`), ' — no minimum is set')),
  // PLAN-PARTS-2 (D-1237), FARSI §184 — a two-target plan: each half on its own target and lots; the average is information only.
  half: { 1: 'first half', 2: 'second half' },
  target2Side: '✖ The second target is not beyond the first',
  halfEmpty: (half: string) => `✖ The ${half} has no volume`,
  halfBelowMin: (half: string, lots: string, min: string): ReactNode => sentence(`✖ The ${half}, `, ltr(lots), ' lots, is below the minimum lot ', ltr(min)),
  halfOffStep: (half: string, lots: string, step: string): ReactNode => sentence(`✖ The ${half}, `, ltr(lots), ' lots, is not on the lot step ', ltr(step)),
  rrPartsOk: (rr: RrOfHalves, min: string, source: string): ReactNode => sentence('✓ ', ...rrOfHalves(rr), ` — the ${source}’s minimum is `, ltr(min)),
  rrPartsBelow: (rr: RrOfHalves, min: string, source: string): ReactNode => sentence('✖ ', ...rrOfHalves(rr), ` — each half must reach the ${source}’s minimum `, ltr(min)),
  rrPartsUnset: (rr: RrOfHalves): ReactNode => sentence('✓ ', ...rrOfHalves(rr), ' — no minimum is set'),
  source: { setup: 'play', account: 'account' },
  riskOk: (risk: string, cap: string): ReactNode => sentence('✓ Risk ', ltr(risk), ' within the per-trade cap ', ltr(cap)),
  riskAbove: (risk: string, cap: string): ReactNode => sentence('✖ Risk ', ltr(risk), ' is above the per-trade cap ', ltr(cap)),
  riskUnset: (risk: string): ReactNode => sentence('✓ Risk ', ltr(risk), ' — no per-trade cap is set'),
  // RISK-FRAME-1 (D-1207), FARSI §177 rows 8–9 — a framed symbol: to the stop against its cap; with commissions against the account's.
  riskAboveSymbol: (distance: string, symbol: string, cap: string): ReactNode => sentence('✖ To the stop ', ltr(distance), ', above ', ltr(symbol), '’s cap per trade ', ltr(cap)),
  riskOkSymbol: (distance: string, symbol: string, cap: string, full: string, limit: string | null): ReactNode => (limit === null
    ? sentence('✓ To the stop ', ltr(distance), ' within ', ltr(symbol), '’s ', ltr(cap))
    : sentence('✓ To the stop ', ltr(distance), ' within ', ltr(symbol), '’s ', ltr(cap), '; with commissions ', ltr(full), ' within the account’s ', ltr(limit))),
  unpriced: '✖ This symbol has no price definition here',
  exitCostUnknown: '✖ The exit cost is not known — no commission to size from yet',
  budgetOk: (room: string, risk: string): ReactNode => sentence('✓ The day’s budget has ', ltr(room), ' for ', ltr(risk)),
  budgetLow: (room: string, risk: string): ReactNode => sentence('✖ The day’s budget has ', ltr(room), ', less than the plan’s ', ltr(risk)),
  budgetUnset: '✓ No daily budget is set',
  budgetUnknown: '✖ The day’s budget is not known',
  // RISK-FRAME-1 session 2 (D-1209), FARSI §178 rows 10–16, APPROVED 2026-12-17 22:35 — what MetaTrader holds waiting.
  symbolLow: (symbol: string, room: string, risk: string): ReactNode => sentence('✖ ', ltr(symbol), '’s room today ', ltr(room), ', below the plan’s risk ', ltr(risk)),
  pendingLow: (n: number, sum: string, risk: string, limit: string): ReactNode => sentence(`✖ Open risk with ${String(n)} pending ${n === 1 ? 'order' : 'orders'}: `, ltr(sum), ' + this plan ', ltr(risk), ' above the limit ', ltr(limit)),
  pendingUnread: '✖ Unknown — the pending orders were not read from MetaTrader',
  pendingNoStop: (ticket: string): ReactNode => sentence('✖ Unknown — pending order ', ltr(ticket), ' has no stop'),
  pendingUnpriced: (symbol: string): ReactNode => sentence('✖ Unknown — ', ltr(symbol), ' has no price definition here'),
  pendingScale: (ticket: string, symbol: string): ReactNode => sentence('✖ Unknown — order ', ltr(ticket), '’s price scale differs from ', ltr(symbol), '’s definition'),
  positionsMoved: '✖ Unknown — a position opened since the guard’s last read; open this again in a few seconds',
  // S10 (D-1209), FARSI §178 rows 18–20, APPROVED: one leg at a time on a symbol and side until break-even. `side` is `sides`'.
  stackOk: (side: string, symbol: string): ReactNode => sentence(`✓ No ${side} `, ltr(symbol), ' leg or order before break-even'),
  legBeforeBe: (side: string, symbol: string, ticket: string): ReactNode => sentence(`✖ ${side} `, ltr(symbol), ' leg ', ltr(ticket), ' is not at break-even'),
  orderLive: (side: string, symbol: string, ticket: string): ReactNode => sentence(`✖ A ${side} `, ltr(symbol), ' order is live (', ltr(ticket), ') — one leg at a time until break-even'),
  sides: { LONG: 'buy', SHORT: 'sell' },
  sidesTitle: { LONG: 'Buy', SHORT: 'Sell' },
  dailyLimit: '✖ The daily loss limit is reached',
  propOk: '✓ The prop firm’s limits have room',
  propUnset: '✓ No prop firm limit is set',
  propLow: (which: string, room: string, risk: string): ReactNode => sentence(`✖ ${which}: `, ltr(room), ' of room, less than the plan’s ', ltr(risk)),
  propUnknown: (which: string) => `✖ ${which}: room not known`,
  prop: { 'open-risk': 'Prop open risk', daily: 'Prop daily drawdown', total: 'Prop total drawdown' },
  dayOk: '✓ The day’s rules allow it',
  dayEnded: '✖ The day is ended',
  /** PAUSE-1 — `FARSI_COPY_REVIEW.md` §156 row 2, APPROVED 2026-12-02: S6 while «مکث» is in force, timed / open. */
  paused: (until: string) => `✖ The day is paused — until ${until} broker`,
  pausedOpen: '✖ The day is paused — until you resume',
  moodGate: (mood: string) => `✖ The mood gate is closed (Q1: ${mood})`,
  maxTrades: (n: number, max: number) => `✖ Trade ${String(n)} of ${String(max)} — today’s limit is reached`,
  revenge: (until: string) => `✖ The window after a loss runs until ${until} broker time`,
  hours: '✖ Outside your allowed hours',
  nearRollover: '✖ Less than 15 minutes to the end of the trading day',
  noLive: '✓ No live order for this plan',
  // UX-9 item 1 (D-1013): sent again after an unfilled end; never beside a live order, never after a fill.
  resend: (how: string) => `✓ This plan’s last order ${how} — it can be sent again`,
  // NOT_PLACED: FARSI_COPY_REVIEW §152 (EXEC-SENT-1, D-1102), APPROVED — a doubt settled not placed.
  ended: { REMOVED: 'was removed', EXPIRED: 'expired', REFUSED: 'was refused', WOULD_PLACE: 'was a dry run', UNSENT: 'was not sent', NOT_PLACED: 'was not placed' },
  // §152 string 6 (EXEC-SENT-1), APPROVED 2026-11-30 — in place of §128's.
  planWaiting: (time: string) => `✖ The executor has not answered since ${time} — if MetaTrader is closed, open it: its answer comes when it starts`,
  planLive: (until: string) => `✖ This plan’s order is in MetaTrader (until ${until} broker time) — cancel it first`,
  planCancelling: '✖ Its cancel was sent — waiting for the order to be removed',
  // §152 string 1 (EXEC-SENT-1), APPROVED 2026-11-30 — in place of §128's; his two presses are under it.
  planUnknown: (why: string, read: string) => `✖ MetaTrader gave no clear answer (${why}) — the order may have been placed. The journal is looking for it (${read}).`,
  planFilled: '✖ This plan’s order filled — a filled plan is not sent again',
  // §152, APPROVED: after a «not placed», until a read after it shows no trace of the order (EXEC-SENT-1).
  settleRead: '✖ The journal reads MetaTrader once more before this plan is sent again — a few seconds',
  siblingLive: '✖ The other alternative of this scenario has a live order',
  // FARSI_COPY_REVIEW §191 A1–A3 (D-1273), APPROVED 2026-12-28.
  siblingFilled: '✖ The other alternative of this scenario has filled',
  siblingUnread: '✖ The other alternative’s order has ended, and MetaTrader’s deals have not been read since — wait a few seconds',
  byHand: '✖ This plan is marked «Placed by hand» — an order of your own may be in MetaTrader',
  // §191 A4, A5 (D-1274) — PROPOSED.
  ticketed: '✖ This plan holds a MetaTrader ticket — an order or a position of its own is there, or was',
  siblingByHand: '✖ The other alternative is marked «Placed by hand» — an order of your own may be in MetaTrader',
  healthy: (mode: string, version: string) => `✓ The executor is running (${mode}, ${version})`,
  guardStale: '✖ The guard is not reading this account',
  heartbeatStale: '✖ The executor is not running in MetaTrader',
  eaDisabled: '✖ The executor in MetaTrader is switched off',
  algoOff: '✖ Algo Trading is off in MetaTrader (Ctrl+E)',
  wrongLogin: (login: string) => `✖ MetaTrader has another account open (${login})`,
  switchOn: '✓ Plan execution from the journal is on',
  switchOff: '✖ Plan execution from the journal is off',
  noToken: '✖ No token is set',
  noLogin: '✖ This account has no MetaTrader login',
  noFacts: '✖ Not known — the guard has not read the day',
}

export default gates
