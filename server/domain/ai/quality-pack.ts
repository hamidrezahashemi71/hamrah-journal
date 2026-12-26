import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { QUALITY_ITEMS_MAX } from '../../../shared/ai/quality.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { DayContextValue } from '../../../shared/schemas/day-context.ts'
import type { InvalidationKind, At1rAction, Leg2Condition } from '../../../shared/schemas/plan-rules.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'
import type { ContextProposalRow, Signal } from '../../../shared/schemas/signal.ts'

/**
 * **The blind quality call's pack** (SIG-A engine, D-860; the owner's ruling: a label from what was known before entry,
 * never with the outcome in view). Pure: what goes in is all Claude is told.
 *
 * Each shadow signal as its row was kept at the key bar's close, each #plan **as he first saved it** (its revision 0, and
 * the six columns «ساخت #plan» wrote once with it — read by the caller) with the context call in force then — and the day's 09:30 proposal, which is of 09:30. **Never**
 * a fill, a result, a closure, a rule that fired, a later edit, `day.md` or the thread: those are what a label is to be
 * measured against (STATS-1), so a label that saw them would be hindsight. Times on the broker's clock; prices at their
 * scale, Latin. At most `QUALITY_ITEMS_MAX` items, signals first, each in time order.
 */
export interface PlanAtSave {
  readonly card_id: string
  /** When it was saved, broker clock. */
  readonly written: number
  readonly symbol: string | null
  readonly direction: Direction | null
  readonly price_scale: number | null
  readonly entry_scaled: number | null
  readonly stop_scaled: number | null
  readonly target_scaled: number | null
  /** The second half's target, of a two-target plan (PLAN-PARTS-2, D-1244). */
  readonly target2_scaled: number | null
  readonly grade: string | null
  readonly entry_type: string | null
  readonly family: string | null
  readonly invalidation: { readonly rule: InvalidationKind; readonly level_scaled: number } | null
  readonly at_1r: At1rAction | null
  readonly leg2: Leg2Condition | null
  /** His exit minute, his clock, `HH:MM`. */
  readonly exit_by: string | null
  /** His context call in force when it was saved. */
  readonly context: DayContextValue | null
}

export interface QualityPackInput {
  readonly day: string
  readonly proposal: ContextProposalRow | null
  readonly signals: readonly Signal[]
  readonly plans: readonly PlanAtSave[]
}

export interface QualityItem {
  readonly ref: string
  readonly signal_id: string | null
  readonly card_id: string | null
}

export interface QualityPack {
  readonly text: string
  readonly items: readonly QualityItem[]
}

const clock = (brokerTime: number): string => brokerStampIso(brokerTime).slice(11, 16)
const SIDE = { LONG: 'buy', SHORT: 'sell' } as const
const CONTEXT = { UP: 'up', DOWN: 'down', RANGE: 'range' } as const

function proposalLine(proposal: ContextProposalRow | null): string {
  if (proposal === null) return 'No 09:30 proposal was made.'
  if (proposal.label === 'UNKNOWN' || proposal.ratio_bp === null || proposal.move_atr_hundredths === null) {
    return `09:30 proposal for ${proposal.symbol}: unknown (${String(proposal.m5_bars)} M5 bars).`
  }
  const label = proposal.label === 'RANGE' ? 'range' : `trend ${proposal.label === 'UP' ? 'up' : 'down'}`
  return `09:30 proposal for ${proposal.symbol}: ${label} — ratio ${formatScaled(proposal.ratio_bp, 10_000)}, move ${formatScaled(proposal.move_atr_hundredths, 100)} ATR, ${String(proposal.m5_bars)} M5 bars.`
}

function signalLine(ref: string, signal: Signal): string {
  const price = (scaled: number): string => formatScaled(scaled, signal.price_scale)
  const news = signal.news_blocked === null ? 'unknown' : signal.news_blocked === 1 ? 'yes' : 'no'
  const context = signal.context_in_force === 'NONE' ? 'none called' : CONTEXT[signal.context_in_force]
  return `${ref} · ${signal.symbol} ${SIDE[signal.side]} · signal bar ${clock(signal.signal_time)} · E1 ${price(signal.e1_scaled)} · SL ${price(signal.sl_scaled)} · TP ${price(signal.tp_scaled)} · ATR ${price(signal.atr_scaled)} · context in force: ${context} · high-impact news within 15 min: ${news}`
}

function planLine(ref: string, plan: PlanAtSave): string {
  const price = (scaled: number | null): string => (scaled === null ? 'none' : plan.price_scale === null ? 'unpriced' : formatScaled(scaled, plan.price_scale))
  const parts = [
    `${ref} · ${plan.symbol ?? 'no symbol'} ${plan.direction === null ? 'no side' : SIDE[plan.direction]}`,
    `written ${clock(plan.written)}`,
    `entry ${price(plan.entry_scaled)} · stop ${price(plan.stop_scaled)} · target ${price(plan.target_scaled)}${plan.target2_scaled === null ? '' : ` (first half) and ${price(plan.target2_scaled)} (second half)`}`,
    `grade ${plan.grade ?? 'none'}`,
    `context in force: ${plan.context === null ? 'none called' : CONTEXT[plan.context]}`,
    ...(plan.family === null ? [] : [`setup family ${plan.family}`]),
    ...(plan.entry_type === null ? [] : [`entry type ${plan.entry_type}`]),
    ...(plan.invalidation === null ? [] : [`invalidation: ${plan.invalidation.rule === 'M5_CLOSE_BEYOND' ? 'an M5 close' : 'a trade'} beyond ${price(plan.invalidation.level_scaled)}`]),
    ...(plan.at_1r === null ? [] : [`at 1R: ${plan.at_1r === 'BREAKEVEN' ? 'break-even' : 'partial, then break-even'}`]),
    ...(plan.leg2 === null ? [] : [`leg 2: ${plan.leg2 === 'FRESH_M5_SIGNAL' ? 'only on a fresh M5 signal in direction' : 'none'}`]),
    ...(plan.exit_by === null ? [] : [`out by ${plan.exit_by} his clock`]),
  ]
  return parts.join(' · ')
}

export function qualityPack(input: QualityPackInput): QualityPack {
  const signals = [...input.signals].sort((a, b) => a.signal_time - b.signal_time).slice(0, QUALITY_ITEMS_MAX)
  const plans = [...input.plans].sort((a, b) => a.written - b.written).slice(0, QUALITY_ITEMS_MAX - signals.length)
  const signalItems = signals.map((signal, index) => ({ ref: `S${String(index + 1)}`, signal }))
  const planItems = plans.map((plan, index) => ({ ref: `P${String(index + 1)}`, plan }))
  const text = [
    `# Setups of ${input.day}, as they stood before entry`,
    '',
    proposalLine(input.proposal),
    '',
    '## Shadow signals (SP2L on M1, broker clock)',
    '',
    ...(signalItems.length === 0 ? ['None.'] : signalItems.map(({ ref, signal }) => signalLine(ref, signal))),
    '',
    '## His #plans, as first saved (broker clock)',
    '',
    ...(planItems.length === 0 ? ['None.'] : planItems.map(({ ref, plan }) => planLine(ref, plan))),
    '',
  ].join('\n')
  return {
    text,
    items: [
      ...signalItems.map(({ ref, signal }) => ({ ref, signal_id: signal.id, card_id: null })),
      ...planItems.map(({ ref, plan }) => ({ ref, signal_id: null, card_id: plan.card_id })),
    ],
  }
}
