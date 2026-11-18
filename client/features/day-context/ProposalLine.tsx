import type { ReactNode } from 'react'

import type { DayContextInput } from '../../../shared/schemas/day-context.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { DAY_CONTEXT_WORDS } from './locale/index.ts'
import type { ProposalShown } from './proposal.ts'
import styles from './ContextToggle.module.css'

/**
 * **«پیشنهاد: … (ratio · ATR)» and its one-click accept** (SIG-A item 1, D-855) — the context row's last cell, on the same
 * line (BUG-2, D-569): the status before it gives way first. Quiet, as the status is; the press is a ghost button.
 * `children`: the re-check's press (UX-10B), which belongs beside the reading it measures again.
 */
export function ProposalLine({ shown, disabled, onAccept, children }: { shown: ProposalShown | null; disabled: boolean; onAccept: (input: DayContextInput) => void; children?: ReactNode }) {
  const words = useWords(DAY_CONTEXT_WORDS)
  if (shown === null) return null
  const accept = shown.state === 'proposed' ? shown.accept : null
  return (
    <span className={styles.proposal} data-context-proposal={shown.state === 'unknown' ? 'UNKNOWN' : shown.label}>
      <span className={styles.proposalText}>
        {words.proposal.lead} {shown.state === 'unknown' ? words.proposal.unknown : words.proposal.labels[shown.label]}
        {shown.state === 'proposed' && <> <bdi dir="ltr" className="tabular">{words.proposal.figures(shown.symbol, shown.ratio, shown.move)}</bdi></>}
      </span>
      {accept !== null && (
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => { onAccept(accept) }} data-context-accept>{words.proposal.accept}</Button>
      )}
      {children}
    </span>
  )
}
