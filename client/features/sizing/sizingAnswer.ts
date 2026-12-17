import { openRiskRoomMinor, type PropFigures } from '../../../shared/live-guard/prop.ts'
import type { PropDrawdown } from '../../../shared/live-guard/prop-drawdown.ts'
import { legRiskMinor, qHundredths, sizeLeg } from '../../../shared/live-guard/pyramid-sizing.ts'
import type { SizingStatus, SymbolFrameStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { plannedRrHundredths, riskForVolumeMinor, type InstrumentSpec } from '../../../shared/risk.ts'
import { capLots, ceilingCaps, type CeilingCaps } from './ceilingCap.ts'

/**
 * **What the sizing panel says for one entry he is about to make** (5L-B2; Addendum B §6). Pure: the guard's last
 * status and what he typed in, the answer out. **It writes nothing and decides nothing** — the assistant never trades,
 * so this is the size he needs *before* he enters, and an alert, not this, records what he then did.
 *
 * The risk a leg may take is `pyramid-sizing.ts`'s own (the functions R11 judges by), read from the room the guard
 * last saw; the R:R is the card form's own figure, of a target **he** typed — none is ever proposed from the stop.
 *
 * **Why an entry is not allowed** is every reason that holds, never only the first: the budget used up, an earlier leg
 * not at break-even (B6), the adds already at their maximum (B8), the profit lock (B3) — and the ways the figures can
 * be missing, each said rather than sized across.
 *
 * **The prop firm's open-risk limit caps the lots** (PROP-1, D-649): the open risk after the fill — what is open now,
 * plus this leg's distance and the commission of closing it — stays within the limit. A cap, never a second formula:
 * the lots are `sizeLeg`'s own at one commission side, the smaller of the two sizes wins, and a room under the
 * symbol's minimum lot is a reason of its own («افزودن با حد ریسک باز ممکن نیست»). R11 is unchanged.
 *
 * **And so do the firm's two ceilings** (PROP-2, D-678, `ceilingCap.ts`): the tightest of the three caps wins and is
 * named; a ceiling with no room left is a reason of its own.
 *
 * **A room used up says whose** (RISK-FRAME-1 session 2's rider, D-1209; FARSI §178): R9's budget (`budget-exhausted`), the
 * symbol's own day cap (`symbol-cap-full`, «سقف ضرر روزانهٔ {symbol} پر شده است»), or both — each when its own room is gone.
 */
export type Blocked =
  | 'no-budget' | 'risk-unknown' | 'budget-exhausted' | 'symbol-cap-full' | 'earlier-leg' | 'max-adds' | 'profit-lock' | 'pyramid-unknown'
  | 'allowed-unknown' | 'open-risk-full' | 'daily-dd-full' | 'total-dd-full'

export interface SizingInput {
  readonly budget: BudgetStatus | null
  readonly sizing: SizingStatus
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  /** The symbol's row of the journal's instruments; null when it has none — nothing is priced without one (D-252). */
  readonly instrument: InstrumentSpec | null
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  readonly targetScaled: number | null
  /** The setup he chose has its own exit plan (SP2L, `shared/setups`): a first leg under the minimum R:R is then information only. */
  readonly fixedExitPlan: boolean
  /** The chosen setup version's own least R:R (CTX-1): it stands in for the account's; null — the account's is the minimum. */
  readonly setupRrMinHundredths: number | null
  /**
   * w_ctx × w_news (CTX-1, D-560) — never w_dd: `per_trade_minor` is already halved by rule 15c. Null while the
   * weight's inputs are not read: nothing is sized, rather than an unweighted size.
   */
  readonly weightBp: number | null
  /** The prop firm's two limits as the guard last measured them (`GuardStatus.prop`); null when it has none to say. */
  readonly prop: PropFigures | null
  /** The prop firm's ceilings as the guard last measured them (`GuardStatus.prop_drawdown`); absent or null when none. */
  readonly propDrawdown?: PropDrawdown | null
}

/** What is left under the open-risk limit, and the most lots it holds at this stop — null until entry and stop are typed. */
export interface OpenRiskCap {
  readonly room_minor: number
  readonly volume_lots_hundredths: number | null
}

export type Size =
  /** Entry or stop not typed yet, or nothing to size from. */
  | { readonly state: 'waiting' }
  | { readonly state: 'stop-side' }
  /** Below the minimum volume: the entry is not possible at this stop distance. */
  | { readonly state: 'too-small' }
  /** `cost_known` false: no opening deal on the symbol to read a commission from, so the lots hold the distance alone. */
  | { readonly state: 'sized'; readonly volume_lots_hundredths: number; readonly risk_minor: number; readonly cost_known: boolean }

export interface SizingAnswer {
  /** 1 for a new pyramid, n + 1 beside one with n legs; null when the deals do not say. */
  readonly leg: number | null
  readonly room_minor: number | null
  readonly allowed_minor: number | null
  /** q in hundredths: the pyramid's own once it has a first leg, otherwise the one this first leg would fix. */
  readonly q_hundredths: number | null
  readonly blocked: readonly Blocked[]
  readonly size: Size
  readonly rr_hundredths: number | null
  /** `below`: a first leg under the minimum. `below-fixed-plan`: the same, said as information. */
  readonly rr: 'ok' | 'below' | 'below-fixed-plan' | null
  /** The minimum it is compared with, and whose: the setup version's own, else the account's (owner's ruling). */
  readonly rr_min: { readonly hundredths: number; readonly source: 'setup' | 'account' } | null
  /** Null when the open-risk limit is off, or the open risk is not known (then the budget's own reason says why). */
  readonly open_risk_cap: OpenRiskCap | null
  /** Absent when neither of the firm's ceilings is set: then the open-risk cap is PROP-1's alone (`ceilingCap.ts`). */
  readonly ceiling_cap?: CeilingCaps
}

export function sizingAnswer(input: SizingInput): SizingAnswer {
  const { budget, sizing, direction } = input
  const pyramid = sizing.pyramids.find((one) => one.symbol === input.symbol && one.direction === direction) ?? null
  const leg = pyramid === null ? 1 : pyramid.legs === null ? null : pyramid.legs + 1
  const frame = sizing.symbols?.find((one) => one.symbol === input.symbol)
  const r9_minor = budget === null || budget.budget_minor === null || budget.used.state === 'unknown' ? null : budget.budget_minor - budget.used.used_minor
  const symbol_minor = symbolRoomOf(frame)
  const room_minor = r9_minor === null || symbol_minor === null ? r9_minor : Math.min(r9_minor, symbol_minor)

  const earlier = pyramid?.earlier ?? []
  // Its symbol's per-trade figure (RISK-FRAME-1, D-1207), else the account's — as R4 and R11 judge the leg it opens.
  const perTradeMinor = frame?.per_trade_minor ?? sizing.per_trade_minor
  const allowed_minor = room_minor === null || leg === null ? null : legRiskMinor({ earlier, perTradeMinor, roomMinor: room_minor })
  const [first] = earlier
  const base = first === undefined
    ? (allowed_minor === null || room_minor === null ? null : { r1_minor: allowed_minor, room0_minor: room_minor })
    : (first === null || first.allowed_risk_minor === null ? null : { r1_minor: first.allowed_risk_minor, room0_minor: first.room_before_minor })

  const blocked: Blocked[] = []
  if (budget === null || budget.budget_minor === null) blocked.push('no-budget')
  else if (budget.used.state === 'unknown') blocked.push('risk-unknown')
  else if (room_minor !== null && room_minor <= 0) {
    if (r9_minor !== null && r9_minor <= 0) blocked.push('budget-exhausted')
    if (symbol_minor !== null && symbol_minor <= 0) blocked.push('symbol-cap-full')
  }
  if (budget?.lock?.state === 'active') blocked.push('profit-lock')
  if (pyramid !== null && pyramid.at_risk > 0) blocked.push('earlier-leg')
  if (pyramid !== null && leg !== null && sizing.max_adds !== null && leg - 1 > sizing.max_adds) blocked.push('max-adds')
  if (leg === null) blocked.push('pyramid-unknown')
  else if (room_minor !== null && allowed_minor === null) blocked.push('allowed-unknown')
  const cap = openRiskCap(input)
  if (cap !== null && (cap.room_minor <= 0 || cap.volume_lots_hundredths === 0)) blocked.push('open-risk-full')
  const ceilings = ceilingCaps(input, cap === null ? null : { key: 'open-risk', ...cap })
  for (const key of ceilings?.full ?? []) blocked.push(key === 'daily-dd' ? 'daily-dd-full' : 'total-dd-full')

  const rr_hundredths = input.entryScaled === null || input.stopScaled === null || input.targetScaled === null
    ? null
    : plannedRrHundredths(input.entryScaled, input.stopScaled, input.targetScaled)
  const rr_min = input.setupRrMinHundredths !== null ? { hundredths: input.setupRrMinHundredths, source: 'setup' as const }
    : sizing.rr_min_hundredths !== null ? { hundredths: sizing.rr_min_hundredths, source: 'account' as const } : null
  const below = leg === 1 && rr_hundredths !== null && rr_min !== null && rr_hundredths < rr_min.hundredths

  return {
    leg, room_minor, allowed_minor,
    q_hundredths: base === null ? null : qHundredths(base),
    blocked,
    size: capped(sizeOf(input, blocked.length > 0 ? null : allowed_minor), ceilings?.binding ?? cap, input),
    rr_hundredths,
    rr: rr_hundredths === null ? null : below ? (input.fixedExitPlan ? 'below-fixed-plan' : 'below') : 'ok',
    rr_min,
    open_risk_cap: cap === null ? null : { room_minor: cap.room_minor, volume_lots_hundredths: cap.volume_lots_hundredths === 0 ? null : cap.volume_lots_hundredths },
    ...(ceilings === null ? {} : { ceiling_cap: ceilings }),
  }
}

/**
 * **What the symbol's day cap has left** (RISK-FRAME-1, D-1207), if every position on it stops out; the panel's room is the
 * smaller of this and R9's. No R9 room is no room, as before; a symbol's room not known (one of its legs is not) leaves R9's,
 * which is then not known either — the same legs. Only numbers narrow it: an entry from a server before the day's figures
 * has none of the three, and `undefined` must never make the room NaN (data-integrity-reviewer).
 */
function symbolRoomOf(frame: SymbolFrameStatus | undefined): number | null {
  const [cap, loss, open] = [frame?.day_cap_minor, frame?.day_loss_minor, frame?.open_risk_minor]
  return typeof cap === 'number' && typeof loss === 'number' && typeof open === 'number' ? cap - loss - open : null
}

/** The room under the limit, and the lots it holds at this stop: 0 lots below the minimum, null with no stop typed. */
function openRiskCap(input: SizingInput): OpenRiskCap | null {
  const room_minor = openRiskRoomMinor(input.prop)
  return room_minor === null ? null : { room_minor, volume_lots_hundredths: capLots(input, room_minor) }
}

/** The smaller of the leg's own size and the binding cap's. Both are floored to the step, so the smaller one is too. */
function capped(size: Size, cap: OpenRiskCap | null, input: SizingInput): Size {
  const { instrument, entryScaled, stopScaled } = input
  if (size.state !== 'sized' || cap === null || cap.volume_lots_hundredths === null || cap.volume_lots_hundredths >= size.volume_lots_hundredths) return size
  if (instrument === null || entryScaled === null || stopScaled === null) return size
  const volume = cap.volume_lots_hundredths
  return { ...size, volume_lots_hundredths: volume, risk_minor: riskForVolumeMinor({ instrument, entryScaled, stopScaled, volumeLotsHundredths: volume }) }
}

/** A size is shown only for an entry that is allowed: lots beside "no entry" would read as an invitation. */
function sizeOf(input: SizingInput, allowedMinor: number | null): Size {
  const { instrument, entryScaled, stopScaled, direction } = input
  if (instrument === null || entryScaled === null || stopScaled === null) return { state: 'waiting' }
  if (direction === 'LONG' ? stopScaled >= entryScaled : stopScaled <= entryScaled) return { state: 'stop-side' }
  if (allowedMinor === null || input.weightBp === null) return { state: 'waiting' }
  const sized = sizeLeg(instrument, entryScaled, stopScaled, allowedMinor, input.sizing.commissions[input.symbol] ?? null, input.weightBp)
  return sized.ok
    ? { state: 'sized', volume_lots_hundredths: sized.volume_lots_hundredths, risk_minor: sized.risk_actual_minor, cost_known: sized.cost_known }
    : { state: 'too-small' }
}
