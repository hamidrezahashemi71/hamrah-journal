import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../source-files.ts'

/**
 * **Two risk measures, and each consumer reads only its own** (5L-B1; Addendum B §3).
 *
 *   recorded risk    the stop when set (D-299)          the card, its R multiple, statistics      never the daily budget
 *   live open risk   each open position's stop NOW      the daily budget and the guard's rules    never anything on a card
 *
 * A stop moved to break-even risks nothing *now* and the trade still *recorded* its full risk: read one for the other
 * and either the budget stays used by a trade that is safe, or a card records a trade that risked nothing.
 *
 * The guarantee is where each may be **named at all**, in the style of `shown-only-stops.test.ts`: the live measure's
 * functions live in `shared/live-guard/budget.ts` and are imported only by the guard; the guard names none of the
 * card's. A new file crossing either way fails here, and adding it to a list is the review's question.
 *
 * Tests are not scanned: `budget.test.ts` names both, to prove a moved stop changes one and not the other.
 *
 * Red-proofs, each run against this file alone (two): `initialRiskMinor` named in `r9-budget.ts`; `live-guard/budget.ts`
 * named in `shared/trade-outcome.ts` — each turned a case below red.
 */
const sources = SCANNED_DIRECTORIES
  .flatMap((directory) => sourceFilesUnder(directory))
  .filter((file) => !file.endsWith('.test.ts') && !file.endsWith('.test.tsx'))
  .map((file) => ({ file, text: readFileSync(join(ROOT, file), 'utf8') }))

/** The live measure: `budget.ts` itself, by its path, and the names it exports. */
const LIVE = /live-guard\/(?:budget|pyramid-sizing)\.ts|['"]\.\/budget\.ts['"]|\b(?:liveRiskMinor|exitCostMinor|dayBudget|roomMinor|startedInDrawdown|lockStops|perTradeRiskMinor|legRiskMinor|pyramidView|sizeLeg|referenceCommissions|commissionForMinor|firstLegRiskMinor|nextLegRiskMinor|qHundredths|earlierLegs)\b/

/** The files allowed to name the live measure, and what each does with it. All of them are the guard. */
const LIVE_READERS: Readonly<Record<string, string>> = {
  'shared/live-guard/budget.ts': 'the formulas',
  'shared/live-guard/evaluate.ts': 'computes the day’s budget once for every rule',
  'shared/live-guard/rule.ts': 'the context a rule reads',
  'shared/live-guard/r4-position-risk.ts': 'R4 — the per-trade risk, judged live and stored on no card',
  'shared/live-guard/symbol-day.ts': 'R33 and the panel’s symbol room — a symbol’s open legs, as R9 counts them (RISK-FRAME-1)',
  'shared/live-guard/status.ts': 'the day view’s budget line',
  'shared/live-guard/pyramid-sizing.ts': 'the sizing formulas — the room a leg is sized in, and no card’s figure',
  'shared/live-guard/pyramid-view.ts': 'sizes a leg once, from the room as it stands, for R11 and the panel',
  'shared/live-guard/r10-r12-pyramid.ts': 'R11 — a leg’s live risk against its formula, stored on no card',
  'shared/live-guard/sizing-status.ts': 'the sizing panel’s figures, carried on the guard’s status',
  'client/features/sizing/sizingAnswer.ts': 'the sizing panel — sizes the next entry from the room, and writes nothing',
  'shared/live-guard/ceiling.ts': 'the most a new plan may risk (SIZE-CEIL-1, D-1252) — the frame and what is left of the open risk, for the status alone; writes no card',
  'shared/live-guard/prop.ts': 'the prop firm’s limits (PROP-1) — the open risk the budget sums, judged against the firm’s figure, stored on no card',
  'client/features/sizing/ceilingCap.ts': 'the firm’s ceilings (PROP-2) — sizes a leg in each ceiling’s room as the panel does, and writes nothing',
  'shared/executor/send-gates.ts': 'S4–S5 (EXEC-1) — the plan’s risk with its exit cost, as the panel reserves it, against the rooms; writes no card',
  'shared/executor/risk-gate.ts': 'S3 (EXEC-1; RISK-FRAME-1, D-1207) — the plan’s risk to its stop and with its exit cost, against the per-trade limits by symbol and by account; writes no card',
  'shared/live-guard/exposure.ts': 'what MetaTrader holds waiting at a press (RISK-FRAME-1 session 2, D-1209) — each pending order priced as S3 prices a plan, through `instrumentOf`; writes no card',
  'shared/executor/waiting.ts': 'S4’s symbol clause and S5’s orders (RISK-FRAME-1 session 2, D-1209) — the orders waiting priced with S3’s commission reference, against the rooms; writes no card',
  'shared/executor/day-gates.ts': 'S4 and E-6 (EXEC-1) — R9’s room left now, against a send or a live order’s risk; writes no card',
  'shared/survive/tomorrow.ts': '«فردا معامله می‌کنم؟» (SURVIVE-1) — the budget’s worst case against each limit, frozen as a state on the leg row only; writes no card',
  'shared/survive/consistency.ts': 'finding (d) (SURVIVE-1) — a full pyramid sized by D-411’s formulas in basis points of Settings alone; reads no stop, writes no card',
}

/** The recorded measure: the stop a card holds, and the functions that turn it into a risk or an R multiple. */
const RECORDED = /\b(?:stop_price_scaled|initialRiskMinor|tradeOutcome|plannedRrHundredths|balance_at_plan_minor)\b|trade-outcome\.ts|stop-evidence\.ts|cards\/risk\/(?:recompute|PositionSummary)/

describe('the live open risk', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('is named only by the guard', () => {
    expect(sources.filter(({ file, text }) => LIVE.test(text) && !(file in LIVE_READERS)).map(({ file }) => file)).toEqual([])
  }, 60_000)

  it('is still named by every file on the list, so the list cannot rot into a blanket pass', () => {
    const naming = sources.filter(({ text }) => LIVE.test(text)).map(({ file }) => file)
    expect(Object.keys(LIVE_READERS).filter((file) => !naming.includes(file))).toEqual([])
  }, 60_000)

  it('is never read by a card, a card kind, the day sync, the stop evidence or the statistics a card feeds', () => {
    const cardSide = sources.filter(({ file }) =>
      file.startsWith('client/features/cards/') || file.startsWith('shared/card-kinds/') || file.startsWith('shared/day-sync/')
      || file.startsWith('shared/stops/') || file === 'shared/trade-outcome.ts' || file === 'shared/risk.ts')
    expect(cardSide.length).toBeGreaterThan(20)
    expect(cardSide.filter(({ text }) => /live-guard\//.test(text)).map(({ file }) => file)).toEqual([])
  }, 60_000)
})

describe('the recorded risk', () => {
  it('is never named by the guard: no rule and no budget figure reads the stop a card holds', () => {
    const guard = sources.filter(({ file }) => file.startsWith('shared/live-guard/') || file.startsWith('server/live/') || file.startsWith('client/features/live-guard/'))
    expect(guard.length).toBeGreaterThan(20)
    expect(guard.filter(({ text }) => RECORDED.test(text)).map(({ file }) => file)).toEqual([])
  }, 60_000)
})
