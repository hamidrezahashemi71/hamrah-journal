import { parseEveningAnswer, type EveningAnswer, type EveningDraft } from '../../../shared/ai/evening.ts'
import type { EveningPack } from './evening-pack.ts'
import { figuresOf, latinDigits, measuredFiguresOf } from './figures.ts'

/**
 * **An evening answer, judged before it can become a draft** (AI-1C, D-827). Pure.
 *
 * The owner's rule: **every figure in the draft exists in the export** — every date, clock time and number of every
 * line, the small ones too («2 trades» needs a 2 the pack holds), compared exactly after one spelling (`figuresOf`).
 * A draft that would need a figure the pack does not print is refused whole, naming the first one: a review he saves
 * from it must not carry a number nobody measured. Over-refusal is fixed in the pack and the prompt, never here.
 *
 * The figures are those the journal measured: his cards, his questions, the facts — never an earlier answer or draft of
 * Claude's in the thread, and never the digits of an id (`EveningPack.measured`, `measuredFiguresOf`).
 *
 * Then the refs: each trade and plan named once, each one the pack offered, and no reason for the close of a trade
 * that is still open. The registry's tags and the nine reasons are the schema's (`shared/ai/evening.ts`).
 */
export type EveningVerdict =
  | { readonly ok: true; readonly draft: EveningDraft }
  | { readonly ok: false; readonly reason: 'UNREADABLE' } // no `evening` block, or one of another shape
  | { readonly ok: false; readonly reason: 'REFS' } // a ref twice, a ref the pack has not, a close reason for an open trade
  | { readonly ok: false; readonly reason: 'INVENTED'; readonly figure: string }

/** Every line of the answer a figure may hide in, in the form's order. */
const linesOf = (answer: EveningAnswer): string[] => [answer.best, answer.mistake, answer.tomorrow, ...answer.plans.map((plan) => plan.line)]

const once = (refs: readonly string[]): boolean => new Set(refs).size === refs.length

export function judgeEveningAnswer(text: string, pack: EveningPack): EveningVerdict {
  const answer = parseEveningAnswer(latinDigits(text))
  if (answer === null) return { ok: false, reason: 'UNREADABLE' }

  const known = new Set(measuredFiguresOf(pack.measured))
  for (const line of linesOf(answer)) {
    const orphan = figuresOf(line).find((figure) => !known.has(figure))
    if (orphan !== undefined) return { ok: false, reason: 'INVENTED', figure: orphan }
  }

  if (!once(answer.trades.map((trade) => trade.ref)) || !once(answer.plans.map((plan) => plan.ref))) return { ok: false, reason: 'REFS' }
  const trades: EveningDraft['trades'][number][] = []
  for (const proposal of answer.trades) {
    const trade = pack.trades.find((one) => one.ref === proposal.ref)
    if (trade === undefined || (trade.closing === null && proposal.exit_why !== null)) return { ok: false, reason: 'REFS' }
    trades.push({ card_id: trade.card.id, exit_why: proposal.exit_why, mistakes: proposal.mistakes })
  }
  const plans: EveningDraft['plans'][number][] = []
  for (const proposal of answer.plans) {
    const plan = pack.plans.find((one) => one.ref === proposal.ref)
    if (plan === undefined) return { ok: false, reason: 'REFS' }
    plans.push({ card_id: plan.card.id, line: proposal.line })
  }
  return { ok: true, draft: { best: answer.best, mistake: answer.mistake, tomorrow: answer.tomorrow, trades, plans } }
}
