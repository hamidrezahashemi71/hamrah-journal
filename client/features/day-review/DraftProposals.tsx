import { useState } from 'react'

import type { DraftTradeView, DraftView } from '../../../shared/ai/evening.ts'
import { VALUE_LABELS } from '../../../shared/card-revisions/labels.ts'
import { mistakeTagsOf } from '../../../shared/schemas/trade-review.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { updateCard } from '../cards/api.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { MISSED_PLAN_WORDS } from '../missed-plan/locale/index.ts'
import { proposalsOf, type Proposal } from './draftForm.ts'
import { DAY_REVIEW_WORDS } from './locale/index.ts'
import styles from './DayReview.module.css'

/**
 * **Claude's proposals under the answers** (AI-1C, D-827; the owner's ruling, 2026-10-30): per trade of the draft, a
 * reason for its close and mistake tags from the registry — each with its own «اعمال», the card's ordinary edit, as the
 * guard's mistake proposals are (session 6). **Nothing is applied but by that press**; one already on the card reads
 * as done. Then the plans that were not acted on, each with its «از دست رفت» verdict and Claude's line. A press that
 * did not save is a toast (D-818).
 */
export function DraftProposals({ draft, onApplied }: { draft: DraftView; onApplied: () => void }) {
  const words = useWords(DAY_REVIEW_WORDS).draft
  const mistakes = useWords(REVIEW_WORDS).mistake
  const verdicts = useWords(MISSED_PLAN_WORDS).verdict
  const language = useLanguage()
  const [busy, setBusy] = useState(false)
  const say = useToast()
  const reason = (value: string): string => VALUE_LABELS.exit_why?.[value]?.[language] ?? value

  const apply = async (trade: DraftTradeView, proposal: Proposal): Promise<void> => {
    setBusy(true)
    try {
      if (proposal.what === 'exit' && trade.closing !== null) await updateCard(trade.closing.card_id, { exit_why: trade.proposed_exit_why })
      else await updateCard(trade.card_id, { mistake_tags: mistakeTagsOf([...trade.mistake_tags, ...trade.proposed_mistakes]) })
      onApplied()
    } catch {
      say({ key: `draft-apply-${trade.card_id}-${proposal.what}`, tone: 'error', text: words.applyFailed })
    } finally {
      setBusy(false)
    }
  }

  const trades = draft.trades.map((trade) => ({ trade, proposals: proposalsOf(trade) })).filter((one) => one.proposals.length > 0)
  if (trades.length === 0 && draft.plans.length === 0) return null
  return (
    <div className={styles.proposals} data-review-draft-proposals>
      {trades.length > 0 && (
        <ul className={styles.proposalList}>
          {trades.map(({ trade, proposals }) => (
            <li key={trade.card_id} className={styles.proposal} data-draft-trade={trade.card_id}>
              <span className="tabular" dir="ltr">{trade.time} {trade.label}</span>
              {proposals.map((proposal) => (
                <span key={proposal.what} className={styles.proposalItem} data-draft-proposal={proposal.what}>
                  <span dir="auto">{proposal.what === 'exit' ? words.exit(reason(proposal.value)) : words.tags(proposal.values.map((id) => mistakes[id]).join('، '))}</span>
                  {proposal.applied
                    ? <span className={styles.quiet} data-draft-applied>{words.applied}</span>
                    : <Button size="sm" variant="ghost" disabled={busy} onClick={() => { void apply(trade, proposal) }} data-draft-apply={proposal.what}>{words.apply}</Button>}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {draft.plans.length > 0 && (
        <>
          <p className={styles.quiet}>{words.plans}</p>
          <ul className={styles.proposalList}>
            {draft.plans.map((plan) => (
              <li key={plan.card_id} className={styles.proposal} data-draft-plan={plan.card_id}>
                <span>{words.planLine(plan.time, plan.label)}</span>
                {plan.verdict !== null && <span className={styles.quiet}>{verdicts[plan.verdict]}</span>}
                <bdi dir="auto">{plan.line}</bdi>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
