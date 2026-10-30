import { EVENING_MARK } from '../../../shared/ai/evening.ts'
import { MISTAKE_IDS } from '../../../shared/mistakes/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { DayFacts } from '../../../shared/schemas/day-facts.ts'
import { EXIT_WHYS } from '../../../shared/schemas/exit-why.ts'
import { dayMarkdown, factLines, type DayExport } from '../day-export/markdown.ts'

/**
 * **What Claude is given for the evening draft: today's export, and nothing else** (AI-1C, D-827). Pure: the caller
 * reads the day and hands it in; the same input is the same text, byte for byte.
 *
 * 1. **The refs** Claude names things by: each of the day's trades `T1…` and each plan not acted on `P1…`, with what
 *    the journal already holds for them — so a proposal is about a card the server can find, and never a guess.
 * 2. **The counts**, stated, so a count Claude quotes is one the text holds (every figure of the draft must be).
 * 3. **The allowed values** — the nine reasons for a close and the registry's mistake tags. No other word is a tag.
 * 4. **The facts computed now** — the review's own lines (`factLines`), not frozen: no review is saved yet.
 * 5. **`day.md`** as the exporter writes it — every card, the day's «گفت‌وگو» thread — with no image and no footer.
 */
export interface EveningPackInput {
  readonly export: DayExport
  readonly facts: DayFacts
  /** His local wall-clock time of «پایان روز», `HH:MM`. */
  readonly endedAt: string
}

export interface PackTrade {
  readonly ref: string
  readonly card: Card
  /** The card that closed it — its last settling card — or null while it is open. */
  readonly closing: Card | null
}

export interface PackPlan {
  readonly ref: string
  readonly card: Card
  readonly state: DayFacts['plans']['rows'][number]['state']
}

export interface EveningPack {
  /** What Claude is sent. */
  readonly text: string
  /**
   * The same text with the thread cut to his own questions — what a draft's figures are checked against. Claude's earlier
   * answers and drafts are its words, not measurements: a figure copied from one is not a figure of the day
   * (`data-integrity-reviewer`, AI-1C M1).
   */
  readonly measured: string
  readonly trades: readonly PackTrade[]
  readonly plans: readonly PackPlan[]
}

const time = (card: Card): string => card.occurred_at.slice(11, 16)
const side = (card: Card): string => `${card.symbol ?? '?'} ${card.direction ?? '?'}`

/** The day's trades, in the facts' order, each with its last settling card. */
function tradesOf(dayExport: DayExport, facts: DayFacts): PackTrade[] {
  return facts.trades.rows.flatMap((row, index): PackTrade[] => {
    const card = dayExport.cards.find((one) => one.id === row.card_id)
    if (card === undefined) return []
    const closing = dayExport.cards.filter((one) => one.settles_card_id === card.id).at(-1) ?? null
    return [{ ref: `T${String(index + 1)}`, card, closing }]
  })
}

/** The plans not acted on: every plan of the day that did not fill. */
function plansOf(dayExport: DayExport, facts: DayFacts): PackPlan[] {
  return facts.plans.rows
    .filter((row) => row.state !== 'filled')
    .flatMap((row, index): PackPlan[] => {
      const card = dayExport.cards.find((one) => one.id === row.card_id)
      return card === undefined ? [] : [{ ref: `P${String(index + 1)}`, card, state: row.state }]
    })
}

function tradeLine({ ref, card, closing }: PackTrade): string {
  const tags = card.mistake_tags === null || card.mistake_tags.length === 0 ? 'none' : card.mistake_tags.join(', ')
  const exit = closing === null ? 'still open — propose no exit reason (null)' : `his exit reason ${closing.exit_why ?? 'not given'}`
  return `- \`${ref}\` — ${time(card)} ${side(card)}: ${exit}; mistake tags ${tags}.`
}

const VERDICT_WORDS = { TARGET: 'would have reached its target', STOP: 'would have hit its stop', NEITHER: 'reached neither by the day’s end', AMBIGUOUS: 'unknown (both levels in one bar)' } as const

function planLine({ ref, card, state }: PackPlan): string {
  const verdict = state !== 'missed' ? '' : card.hypo_outcome === null ? ' — verdict not read' : ` — verdict: ${VERDICT_WORDS[card.hypo_outcome]}`
  return `- \`${ref}\` — ${time(card)} ${side(card)}: ${state.replace('_', ' ')}${verdict}.`
}

export function eveningPack(input: EveningPackInput): EveningPack {
  const { export: dayExport, facts } = input
  const trades = tradesOf(dayExport, facts)
  const plans = plansOf(dayExport, facts)
  const missed = plans.filter((plan) => plan.state === 'missed').length
  const body = (thread: DayExport['thread']): string => {
    const markdown = dayMarkdown({ ...dayExport, images: {}, thread })
    const footer = markdown.lastIndexOf('\n## Files\n')
    return (footer === -1 ? markdown : markdown.slice(0, footer)).trimEnd()
  }
  const head = [
    `# Evening pack — ${dayExport.accountName}, ${dayExport.day}`,
    '',
    '## Now',
    '',
    `- He ended the day with «پایان روز» at ${input.endedAt} his local time. No position is open. This is the evening draft of his review.`,
    '',
    '## Counts',
    '',
    `- Trades: ${String(trades.length)}; closed: ${String(facts.trades.closed_n)}.`,
    `- Plans written: ${String(facts.plans.n)}; not acted on: ${String(plans.length)}; marked missed: ${String(missed)}.`,
    '',
    '## Trades to review',
    '',
    ...(trades.length === 0 ? ['None: no trade today — the "trades" list is empty.'] : trades.map(tradeLine)),
    '',
    '## Plans not acted on',
    '',
    ...(plans.length === 0 ? ['None: every plan filled, or none was written — the "plans" list is empty.'] : plans.map(planLine)),
    '',
    '## Allowed values',
    '',
    `- exit_why: ${EXIT_WHYS.join(', ')}, or null.`,
    `- mistakes: ${MISTAKE_IDS.join(', ')}.`,
    '',
    '## Computed facts (computed now, not frozen — no review is saved yet)',
    '',
    ...factLines(facts, dayExport.currency),
    '',
  ]
  const his = dayExport.thread.filter((message) => message.role === 'USER' && message.body !== EVENING_MARK)
  return {
    text: [...head, body(dayExport.thread), ''].join('\n'),
    measured: [...head, body(his), ''].join('\n'),
    trades,
    plans,
  }
}
