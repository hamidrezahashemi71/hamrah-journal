import { createContext, useContext, useState } from 'react'

import type { MistakeProposal } from '../../../../../../shared/mistakes/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { mistakeTagsOf } from '../../../../../../shared/schemas/trade-review.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Button, useToast } from '../../../../../design/index.ts'
import { updateCard } from '../../../api.ts'
import { REVIEW_WORDS } from './locale/index.ts'

/**
 * **A mistake the live guard already measured, offered on the card in one click** (session 6, the brief's item 4).
 *
 * The server derives the proposals with the day (`mistakeProposals`): a rule that alerted on the position behind a
 * `#trade` offers its tag. **Nothing applies one but his click** — the click is the card's ordinary save with the tag
 * added, and a tag he then removes in the form is offered again, because the alert is still a fact. A click that did
 * not save is a toast (D-818).
 */
export interface MistakeOffers {
  readonly proposals: readonly MistakeProposal[]
  readonly onTagged: () => void
}

const NOTHING: MistakeOffers = { proposals: [], onTagged: () => undefined }

export const MistakeOffersContext = createContext<MistakeOffers>(NOTHING)

/** The proposals of one card as buttons; nothing on a card no rule alerted on — which is every card but a trade. */
export function MistakeProposals({ card }: { card: Pick<Card, 'id' | 'mistake_tags'> }) {
  const words = useWords(REVIEW_WORDS)
  const { proposals, onTagged } = useContext(MistakeOffersContext)
  const [busy, setBusy] = useState(false)
  const say = useToast()
  const mine = proposals.filter((one) => one.card_id === card.id)
  if (mine.length === 0) return null

  const tag = async (proposal: MistakeProposal): Promise<void> => {
    setBusy(true)
    try {
      await updateCard(card.id, { mistake_tags: mistakeTagsOf([...(card.mistake_tags ?? []), proposal.mistake]) })
      onTagged()
    } catch {
      say({ key: `mistake-proposal-${card.id}`, tone: 'error', text: words.proposeError })
    } finally {
      setBusy(false)
    }
  }
  return mine.map((proposal) => (
    <Button key={proposal.mistake} size="sm" variant="ghost" disabled={busy} data-mistake-proposal={proposal.mistake} onClick={() => { void tag(proposal) }}>
      {words.propose(words.mistake[proposal.mistake], proposal.rule)}
    </Button>
  ))
}
