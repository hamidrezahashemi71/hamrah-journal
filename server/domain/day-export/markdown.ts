import { pnlEffectMinor } from '../../../shared/card-kinds/balance.ts'
import { getCardKind } from '../../../shared/card-kinds/index.ts'
import { hasPosition } from '../../../shared/card-kinds/position.ts'
import { formatMinorForInput } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { DayContext } from '../../../shared/schemas/day-context.ts'
import type { DayEnd } from '../../../shared/schemas/day-end.ts'
import type { DayMood } from '../../../shared/schemas/day-mood.ts'
import type { DayReview, DayReviewSnapshot, LevelMoveFact, StoredDayFacts } from '../../../shared/schemas/day-review.ts'
import type { NewsFact } from '../../../shared/schemas/day-facts.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import type { CardRevision } from '../../../shared/schemas/card-revision.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import type { TradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { sourceText } from './csv.ts'
import { closeCardFacts, closeFactLines, closeSections } from './close-text.ts'
import { tipFactLines } from './tips-text.ts'
import { headingMarks } from './heading-text.ts'
import { historyLines } from './history-text.ts'
import { liveFacts } from './live-text.ts'
import { blockedText } from './blocks-text.ts'
import { threadedSections } from './nesting-text.ts'
import { moodFactLines, moodSection, sequenceLine } from './mood-text.ts'
import { propFactLines } from './prop-text.ts'
import { contextLine, entryFactLines, execFactLines, stampLine, type ContextByCard } from './stamp-text.ts'
import { conditionFacts } from './condition-text.ts'
import { movesLine } from './moves-text.ts'
import { playLines } from './markdown-play.ts'
import { threadSection, type ThreadLine } from './thread-text.ts'
import { morningSections, type MorningExport } from './prep-text.ts'

const HUNDREDTHS = 100
const NOT_MEASURED = 'not measured'

/** Everything `day.md` is written from — its morning's fields (prep, routine, watch) are `MorningExport`'s. Read by the caller; this file reads nothing. */
export interface DayExport extends MorningExport {
  readonly day: string
  readonly accountName: string
  /** The login, already masked to its last four digits; null for an account bound to none. */
  readonly maskedLogin: string | null
  readonly currency: string
  /** The day's cards, in the order the day reads. */
  readonly cards: readonly Card[]
  /** The plans the day's trades were recorded from — for the plan-against-execution lines. */
  readonly plans: readonly Card[]
  /** Each card's image file names inside the package's `images/` folder. */
  readonly images: Readonly<Record<string, readonly string[]>>
  readonly priceScaleOf: (symbol: string | null) => number | null
  readonly setups: readonly Setup[]
  /** The trades whose play was named after they closed, by card id (SETUP-BULK-1, D-1187) — read now, as the cards are. */
  readonly namedAfterClose: ReadonlySet<string>
  /** The day's context calls, in the order he made them (CTX-1) — read now, as the cards are. */
  readonly contexts: readonly Pick<DayContext, 'context' | 'set_at' | 'note'>[]
  /** The day's moods, in the order he set them (FIELD-1F) — read now, as the contexts are. */
  readonly moods: readonly Pick<DayMood, 'mood' | 'at' | 'note'>[]
  /** The day's news as the calendar reads it now (WRAP-2) — the header's line, beside the frozen one in the review. */
  readonly news: NewsFact
  /** Each trade's stop and target moves, by card id — the facts' own rows, computed now as the cards are (STOP-HIST-1). */
  readonly moves: Readonly<Record<string, readonly LevelMoveFact[]>>
  /** His tags on each card, as they read (`tagLabel`), in his order, by card id — read now (FIELD-1D, D-597). */
  readonly tags: Readonly<Record<string, readonly string[]>>
  /** Each card's edit history, by card id, and the local clock its times are read on (FIELD-1E, D-607). */
  readonly revisions: Readonly<Record<string, readonly CardRevision[]>>
  /** What each #live of the day was born from, by its id (LIVE-1) — its event's lines, with values. */
  readonly liveEvents: Readonly<Record<string, LiveEvent>>
  /** Each trade's entry stamps, by card id — computed now, as the cards' own line is (GREEN-1, D-659). */
  readonly stamps: Readonly<Record<string, TradeStamps>>
  /** Each trade's five context answers, by card id — written once after it opened (SMB7-B, D-935); none, never asked. */
  readonly contextAnswers?: ContextByCard
  readonly localTime: (at: string) => string
  /** «پایان روز» on this day, read now (GREEN-3, D-683). */
  readonly dayEnd: DayEnd | null
  /** The plans whose state is `missed` now — the facts' reading, never the column alone (GREEN-3). */
  readonly missedIds: ReadonlySet<string>
  readonly review: DayReview | null
  readonly snapshot: DayReviewSnapshot | null
  readonly changedAfterReview: boolean
  /** The day's «گفت‌وگو», in order (AI-1C, D-828) — read now, as the cards are. */
  readonly thread: readonly ThreadLine[]
  /** The day's plans' rules that fired, in the order they fired (SIG-A engine, D-860) — read now, as the cards are. */
  readonly conditions: readonly PlanConditionEvent[]
}

/**
 * **`day.md` — one trading day, written to be read by an AI** (owner's item 9, D-542). English headings; every card's
 * text verbatim, in whatever language he wrote it. Pure: the same input is the same file, byte for byte.
 *
 * - It opens with a short, fixed instruction block — the rules the AI layer is to be held to later (observations, not
 *   advice; `n` beside every figure; one day is not a pattern).
 * - **The computed facts are the frozen snapshot's, never recomputed here.** A day with no saved review says so, and has
 *   no computed block and no answers: nothing is invented for it.
 * - Prices are printed at the instrument's own scale; a figure that does not exist is said in words, never as a zero.
 * - **No account number** (its last four digits only), no password, and no path outside the package: an image is named
 *   by its file inside `images/`.
 */
export function dayMarkdown(input: DayExport): string {
  const lines = [
    `# Trading day ${input.day} — ${input.accountName}${input.maskedLogin === null ? '' : ` (MetaTrader account ${input.maskedLogin})`}`,
    '',
    `**${newsLine(input.news)}**`,
    '',
    '> **How to read this file.** It is one day of a trading journal, exported for review.',
    '> - Give observations, not advice.',
    '> - Quote the `n` beside every figure you use; a figure marked "not measured" was not recorded and is not zero.',
    '> - One day is not a pattern: draw no rate and no trend from this file alone.',
    '> - Every number you state must match a number written here.',
    '',
    ...contextSection(input.contexts, input.localTime),
    ...moodSection(input.moods, input.localTime),
    ...morningSections(input, input.localTime), // SMB7-C's routine row, PREP-1's cross-check, WATCH-1's watch — after the mood, before the day's end
    ...closeSections(input.cards, input.missedIds, input.dayEnd, input.localTime), // GREEN-3
    ...reviewSection(input),
    '## Cards, in time order',
    '',
    ...(input.cards.length === 0 ? ['No cards.', ''] : threadedSections(input.cards, (card) => cardSection(card, input))),
    ...threadSection(input.thread, input.localTime),
    '## Files',
    '',
    '- `trades.csv` — one row per position of the day.',
    '- `images/` — the cards\' chart images, named above.',
    '',
  ]
  return lines.join('\n')
}

/** His call on the day's direction, and every change of it with its time — a fill is judged by the call in force then. */
const CONTEXT_WORDS = { UP: 'up', DOWN: 'down', RANGE: 'range' } as const
const callLine = (call: Pick<DayContext, 'context' | 'set_at' | 'note'>): string =>
  `- ${CONTEXT_WORDS[call.context]}, set ${call.set_at}${call.note === '' ? '' : ` — his reason: ${call.note}`}`

function contextSection(contexts: DayExport['contexts'], localTime: DayExport['localTime']): string[] {
  if (contexts.length === 0) return ['## Day context', '', 'Not set: he gave this day no context, so no position was weighted by one.', '']
  const final = contexts.at(-1)
  return ['## Day context', '', `The day ended as ${final === undefined ? 'not set' : CONTEXT_WORDS[final.context]}. Every call he made, in order (n=${String(contexts.length)}):`, '', ...contexts.map(callLine), '', sequenceLine(contexts, CONTEXT_WORDS, localTime), '']
}

function reviewSection({ review, snapshot, changedAfterReview, currency }: DayExport): string[] {
  if (review === null || snapshot === null) return ['## Review', '', 'Not reviewed: no review of this day has been saved, so there is no computed block and there are no answers.', '']
  const answer = (text: string): string => (text === '' ? '(no answer)' : text)
  return [
    '## Review',
    '',
    `Reviewed. Snapshot \`${snapshot.id}\`, taken ${snapshot.taken_at}${snapshot.app_commit === null ? '' : `, app \`${snapshot.app_commit}\``}.`,
    ...(changedAfterReview ? ['**Changed after review**: a card of this day was edited after this snapshot was taken. The figures below are the snapshot\'s; the cards are as they are now.'] : []),
    '',
    '### His answers',
    '',
    `- Best thing today: ${answer(review.best)}`,
    `- Biggest mistake: ${answer(review.mistake)}`,
    `- One thing for tomorrow: ${answer(review.tomorrow)}`,
    `- Discipline (1–5, his own rating): ${review.discipline === null ? 'not rated' : String(review.discipline)}`,
    '',
    '### Computed facts (frozen)',
    '',
    ...factLines(snapshot.facts, currency),
    '',
  ]
}

const money = (minor: number | null, currency: string): string => (minor === null ? NOT_MEASURED : `${formatMinorForInput(minor)} ${currency}`)
const inR = (hundredths: number): string => `${formatScaled(hundredths, HUNDREDTHS)} R`

export function factLines(facts: StoredDayFacts, currency: string): string[] {
  const { trades, process, risk, plans, time } = facts
  const n = process.n
  return [
    `- Trades: n=${String(trades.n)}, closed ${String(trades.closed_n)}; net ${trades.net_minor === null ? 'none closed' : money(trades.net_minor, currency)}; sum ${trades.r_sum_hundredths === null ? 'no R (no trade has a stop when set)' : `${inR(trades.r_sum_hundredths)} (n=${String(trades.r_n)})`}.`,
    `- Setup named: ${String(process.setup_named_n)}/${String(n)}.`,
    `- Checklist: complete ${String(process.checklist.complete)}/${String(n)}, not complete ${String(process.checklist.incomplete)}/${String(n)}, not answered ${String(process.checklist.unanswered)}/${String(n)}, no checklist ${String(process.checklist.none)}/${String(n)}.`,
    `- Followed the plan: yes ${String(process.adherence.yes)}/${String(n)}, partly ${String(process.adherence.partly)}/${String(n)}, no ${String(process.adherence.no)}/${String(n)}, not answered ${String(process.adherence.unanswered)}/${String(n)}.`,
    `- Mistake tags: ${process.mistakes.length === 0 ? 'none tagged' : process.mistakes.map((one) => `${one.tag} ×${String(one.n)}`).join(', ')}.`,
    `- Trades without a written reason: ${String(process.without_reason_n)}/${String(n)}.`,
    `- Profit lock: ${risk.profit_lock === null ? NOT_MEASURED : `reached at ${money(risk.profit_lock.trigger_day_pnl_minor, currency)}, peak ${money(risk.profit_lock.peak_day_pnl_minor, currency)}, last ${money(risk.profit_lock.last_day_pnl_minor, currency)}`}.`,
    `- Alerts (n=${String(risk.alerts_n)}): ${risk.alerts.length === 0 ? 'none logged' : risk.alerts.map((alert) => `${alert.rule} ×${String(alert.n)} (level ${String(alert.level)}, broker time ${alert.first_broker_time.slice(11)}–${alert.last_broker_time.slice(11)})`).join('; ')}.`,
    `- Daily budget: ${money(risk.daily_budget_minor, currency)}; most of it used: ${money(risk.budget_used_max_minor, currency)}; most open risk: ${money(risk.open_risk_max_minor, currency)}; balance at day start: ${money(risk.balance_at_day_start_minor, currency)}.`,
    `- Plans: written ${String(plans.n)}, filled ${String(plans.filled_n)}, not taken ${String(plans.not_taken_n)}, not filled ${String(plans.closed_n)}, open ${String(plans.open_n)}.`,
    ...plans.by_source.map((row) => `- Analysis accuracy — ${row.source.how === 'none' ? 'no analysis' : sourceText(row.source)}: plans ${String(row.plans_n)}, filled ${String(row.filled_n)}, reached target ${String(row.target_n)}, hit stop ${String(row.stop_n)}, undecided ${String(row.undecided_n)}.`),
    `- Entries: ${time.window === null ? 'no allowed hours set' : `inside allowed hours ${String(time.inside_n)}, outside ${String(time.outside_n)}`}.`,
    // v2 (CTX-1) froze the day's context too; a v1 snapshot predates it and says nothing of one.
    ...(facts.facts_version === 1 ? [] : [`- Day context: ${facts.context.final === null ? 'not set' : CONTEXT_WORDS[facts.context.final]} (calls n=${String(facts.context.changes.length)}).`]),
    // v3 (WRAP-2) froze the day's news, and every version since; an older snapshot says nothing of it.
    ...('news' in facts ? [`- ${newsLine(facts.news)}`] : []),
    ...moodFactLines(facts), // v5 (FIELD-1F)
    ...propFactLines(facts, currency), // v6 (PROP-1)
    ...entryFactLines(facts), // v7 (GREEN-1)
    ...closeFactLines(facts), // v9 (GREEN-3)
    ...execFactLines(facts), // v10 (EXEC-1)
    ...tipFactLines(facts), // v13 (MENTOR-1B)
  ]
}

/**
 * «روز خبر: CPI 16:00» in day.md's English (WRAP-2, D-566): the releases at his own time, with their currency. A day the
 * calendar does not cover is said as unknown — never as a day without news.
 */
export function newsLine(news: NewsFact): string {
  if (news.state === 'unknown') return 'News day: unknown — the recorder’s calendar does not cover this day.'
  if (news.events.length === 0) return 'News day: no — no high-impact release on this account’s currencies.'
  return `News day: ${news.events.map((event) => `${event.name} ${event.at.slice(11, 16)} (${event.currency})`).join(', ')} — the trader’s local time (n=${String(news.events.length)}).`
}

/** One card: its hashtag and time, the facts its columns hold, its text verbatim, then its images. No kind is named here. */
export function cardSection(card: Card, input: DayExport): string[] {
  const facts = cardFacts(card, input)
  return [
    `### ${card.occurred_at.slice(11, 16)} ${getCardKind(card.kind).hashtag}${card.ref === null ? '' : ` ${card.ref}`}${headingMarks(card, input.tags[card.id] ?? [], input.revisions[card.id] ?? [])}`, // its reference id (NOTE-1B, D-975)
    '',
    ...(facts.length === 0 ? [] : [...facts.map((fact) => `- ${fact}`), '']),
    ...(card.body.trim() === '' ? [] : [blockedText(card.body, card.body_marks, card.body_blocks).trim(), '']), // his marks (READ-1) and a #note's paragraphs (NOTE-1A) on it
    ...(input.images[card.id] ?? []).flatMap((file) => [`![](images/${file})`, '']),
    ...historyLines(card, input.revisions[card.id] ?? [], input.localTime),
  ]
}

/** What a card's columns say, asked column by column — so a kind that gains a column gains a line, and none is named. */
function cardFacts(card: Card, input: DayExport): string[] {
  const scale = input.priceScaleOf(card.symbol)
  const price = (scaled: number | null): string => (scaled === null ? '—' : scale === null ? 'unpriced' : formatScaled(scaled, scale))
  const net = pnlEffectMinor(card)
  const plan = card.from_plan_card_id === null ? null : (input.plans.find((one) => one.id === card.from_plan_card_id) ?? null)
  const settles = card.settles_card_id !== null
  return [
    ...(card.timeframe === null ? [] : [`Timeframe: ${card.timeframe}`]),
    ...(card.author === null ? [] : ['Written with an AI']),
    ...(hasPosition(card) ? [`Position: ${card.symbol ?? '?'} ${card.direction ?? '?'}, entry ${price(card.entry_price_scaled)}, stop ${price(card.stop_price_scaled)}, target ${price(card.target_price_scaled)}, lots ${card.volume_lots_hundredths === null ? '—' : formatScaled(card.volume_lots_hundredths, HUNDREDTHS)}`] : []),
    // The card's stamp line (GREEN-1) and its five context answers (SMB7-B): only a trade has either, so no kind is named here.
    ...stampLine(input.stamps[card.id]), ...contextLine(input.contextAnswers?.[card.id]),
    ...(card.scenario_label === null ? [] : [`Scenario: ${card.scenario_label}`]),
    ...playLines(card, input),
    ...(card.pyramid_id === null ? [] : [`Pyramid ${card.pyramid_id}, leg ${String(card.leg_index)}`]),
    ...(['SL', 'TP'] as const).flatMap((kind) => { const line = movesLine(input.moves[card.id] ?? [], kind); return line === null ? [] : [line] }),
    ...(plan === null ? [] : [`Plan against execution: ${planAgainst(plan, card, price)}`]),
    ...(card.plan_adherence === null ? [] : [`Followed the plan: ${card.plan_adherence}`]),
    ...(card.mistake_tags === null ? [] : [`Mistake tags: ${card.mistake_tags.join(', ')}`]),
    ...(settles && net !== null ? [`Net: ${formatMinorForInput(net)} ${input.currency}`] : []),
    ...(card.exit_price_scaled === null || card.exit_price_scale === null ? [] : [`Exit price: ${formatScaled(card.exit_price_scaled, card.exit_price_scale)}${card.exit_reason === null ? '' : ` (${card.exit_reason})`}`]),
    ...closeCardFacts(card, plan, input.missedIds), // GREEN-3: entry type, missed and its verdict, his exit reason
    ...conditionFacts(input.conditions.filter((event) => event.card_id === card.id)), // SIG-A engine: the plan's rules that fired
    ...liveFacts(card, input.liveEvents[card.id], input), // LIVE-1: what the #live's save changed, with its values
  ]
}

/** Each price as planned and as executed, with the difference where both exist — same symbol, so the same scale. */
function planAgainst(plan: Card, trade: Card, price: (scaled: number | null) => string): string {
  const pair = (label: string, planned: number | null, executed: number | null): string =>
    `${label} planned ${price(planned)} / executed ${price(executed)}${planned === null || executed === null ? '' : ` (difference ${price(Math.abs(executed - planned))}${executed === planned ? '' : executed > planned ? ' higher' : ' lower'})`}`
  return [pair('entry', plan.entry_price_scaled, trade.entry_price_scaled), pair('stop', plan.stop_price_scaled, trade.stop_price_scaled), pair('target', plan.target_price_scaled, trade.target_price_scaled)].join('; ')
}
