import { formatMinorForInput } from '../../../shared/money.ts'
import { halvesText } from '../day-export/parts-text.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { AiGate } from '../../../shared/schemas/ai-thread.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import { dayMarkdown, type DayExport } from '../day-export/markdown.ts'
import { isPlan } from '../day-review/input.ts'

/**
 * **What Claude is told with every message: today, and nothing else** (AI-1A item 1, D-800). Pure: the same input is
 * the same text, byte for byte. Nothing from another day enters unless he attaches it (not in 1A).
 *
 * Three parts:
 * 1. **Now** — his local time, the gate the question is asked under, and for ALERT the plan whose price fired.
 * 2. **Rules and the guard** — the rules in force from his Settings, and what the guard measured this morning.
 * 3. **Today's levels and the day itself** — the entry, stop and target of today's #plans (the day's confirmed levels;
 *    a scenario off them is outside the contract during the session), then `day.md` as DAY-REVIEW-1's exporter writes
 *    it, for the last 10 cards, with no image named and no package footer: the screenshots he sends go beside the text.
 *
 * Never a figure that does not exist: a measure not read is said in words (day.md's rule). No account number but its
 * last four digits, and no key — the key is not anything this file is given.
 */
export const PACK_CARDS = 10

export interface PackLive {
  readonly trades: { readonly n: number; readonly max: number } | null
  readonly dayPnlMinor: number | null
  readonly balanceAtDayStartMinor: number | null
  readonly budgetMinor: number | null
}

export interface ContextPackInput {
  readonly day: string
  readonly accountName: string
  readonly currency: string
  /** His local wall-clock time now, `HH:MM`. */
  readonly localNow: string
  readonly gate: AiGate
  /** For ALERT: the plan the R24 named, and when it fired (his local `HH:MM`). */
  readonly alert: { readonly plan: Card; readonly firedAt: string } | null
  readonly settings: GuardSettings
  /** What the guard measured for this account; null when it is not watching it. */
  readonly live: PackLive | null
  /** Today's export as the exporter reads it; null when today holds no card yet. */
  readonly export: DayExport | null
}

const GATE_WORDS: Readonly<Record<AiGate, string>> = {
  MORNING: 'MORNING — before the allowed hours begin; preparation, no position open',
  ALERT: 'ALERT — a price alert on one of today\'s plans fired within the last 10 minutes; one question, answered yes or no',
  EVENING: 'EVENING — he has ended the day with «پایان روز»; review, nothing to trade',
  ANY: 'ANY — he has the time gates off; no position is open',
}

const clock = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
const percent = (bp: number | null): string => (bp === null ? 'not set' : `${formatScaled(bp, 100)}%`)
const money = (minor: number | null, currency: string): string => (minor === null ? 'not measured' : `${formatMinorForInput(minor)} ${currency}`)

/** One plan as a level line: its time, symbol, side and three prices at its own scale. */
function levelLine(plan: Card, priceScaleOf: DayExport['priceScaleOf'], missed: ReadonlySet<string> = new Set()): string {
  const scale = priceScaleOf(plan.symbol)
  const price = (scaled: number | null): string => (scaled === null ? '—' : scale === null ? 'unpriced' : formatScaled(scaled, scale))
  const halves = halvesText(plan, price) // PLAN-PARTS-2 (D-1244): never the first target alone for a plan of two
  return `- ${plan.occurred_at.slice(11, 16)} ${plan.symbol ?? '?'} ${plan.direction ?? '?'}: entry ${price(plan.entry_price_scaled)}, stop ${price(plan.stop_price_scaled)}, ${halves === null ? `target ${price(plan.target_price_scaled)}` : `two targets: ${halves}`}${missed.has(plan.id) ? ' (missed)' : ''}`
}

function nowSection(input: ContextPackInput, priceScaleOf: DayExport['priceScaleOf']): string[] {
  return [
    '## Now',
    '',
    `- His local time: ${input.localNow} on ${input.day}.`,
    `- Gate: ${GATE_WORDS[input.gate]}.`,
    '- Position: none open — the journal asks nothing while one is.',
    ...(input.alert === null ? [] : [`- The alert fired at ${input.alert.firedAt} on this plan:`, levelLine(input.alert.plan, priceScaleOf)]),
    '',
  ]
}

function rulesSection({ settings, live, currency }: ContextPackInput): string[] {
  const hours = settings.allowed_from_minute === null || settings.allowed_to_minute === null ? 'not set' : `${clock(settings.allowed_from_minute)}–${clock(settings.allowed_to_minute)} his local time`
  return [
    '## Rules in force',
    '',
    `- Allowed hours: ${hours}.`,
    `- Most trades a day: ${settings.max_trades_per_day === null ? 'not set' : String(settings.max_trades_per_day)}.`,
    `- Daily risk budget: ${percent(settings.budget_bp)} of the balance; drawdown limit ${percent(settings.drawdown_max_bp)}.`,
    `- Prop firm: daily drawdown ${percent(settings.prop_daily_dd_max_bp)}, total drawdown ${percent(settings.prop_total_dd_max_bp)}, open risk ${percent(settings.prop_open_risk_max_bp)}.`,
    '',
    '## The guard now',
    '',
    ...(live === null
      ? ['Not measured: the guard is not watching this account now.']
      : [
          `- Trades today: ${live.trades === null ? 'not measured' : `${String(live.trades.n)} of at most ${String(live.trades.max)}`}.`,
          `- Day P&L: ${money(live.dayPnlMinor, currency)}; balance at day start: ${money(live.balanceAtDayStartMinor, currency)}; risk budget today: ${money(live.budgetMinor, currency)}.`,
        ]),
    '',
  ]
}

function levelsSection(dayExport: DayExport | null): string[] {
  const plans = (dayExport?.cards ?? []).filter(isPlan)
  if (dayExport === null || plans.length === 0) {
    return ['## Today\'s levels', '', 'None: no #plan today, so there is no confirmed level — give observations only, and no scenario during the session.', '']
  }
  return ['## Today\'s levels', '', `From today's #plans (n=${String(plans.length)}) — the day's confirmed levels:`, '', ...plans.map((plan) => levelLine(plan, dayExport.priceScaleOf, dayExport.missedIds)), '']
}

/** `day.md` for today's last cards: no image named, no package footer — the rest exactly as the exporter writes it. */
function daySection(dayExport: DayExport | null): string[] {
  if (dayExport === null) return ['## Today in the journal', '', 'No cards yet today.', '']
  // The thread goes with every question as its own turns (`historyOf`); printed here too it would be sent twice.
  const markdown = dayMarkdown({ ...dayExport, cards: dayExport.cards.slice(-PACK_CARDS), images: {}, thread: [] })
  const footer = markdown.lastIndexOf('\n## Files\n')
  const shown = dayExport.cards.length > PACK_CARDS ? ` The last ${String(PACK_CARDS)} of today's ${String(dayExport.cards.length)} cards are below.` : ''
  return [`## Today in the journal${shown === '' ? '' : ` (${String(PACK_CARDS)} of ${String(dayExport.cards.length)} cards)`}`, '', ...(shown === '' ? [] : [shown.trim(), '']), (footer === -1 ? markdown : markdown.slice(0, footer)).trimEnd(), '']
}

export function contextPack(input: ContextPackInput): string {
  const priceScaleOf = input.export?.priceScaleOf ?? (() => null)
  return [
    `# Context pack — ${input.accountName}, ${input.day}`,
    '',
    ...nowSection(input, priceScaleOf),
    ...rulesSection(input),
    ...levelsSection(input.export),
    ...daySection(input.export),
  ].join('\n')
}
