import { createContext, useContext, useState } from 'react'

import type { MistakeProposal } from '../../../../../../shared/mistakes/index.ts'
import type { MistakeSuspect } from '../../../../../../shared/mistakes/suspects/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { mistakeTagsOf } from '../../../../../../shared/schemas/trade-review.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Button, useToast } from '../../../../../design/index.ts'
import { updateCard } from '../../../api.ts'
import { REVIEW_WORDS } from './locale/index.ts'
import { isHeld, NO_HOLDS, type TagHolds } from './tagHolds.ts'

/**
 * **A mistake the live guard already measured, offered on the card in one click** (session 6, the brief's item 4).
 *
 * The server derives the proposals with the day (`mistakeProposals`): a rule that alerted on the position behind a
 * `#trade` offers its tag. **Nothing applies one but his click** — the click is the card's ordinary save with the tag
 * added, and a tag he then removes in the form is offered again, because the alert is still a fact. A click that did
 * not save is a toast (D-818). Since SMB7-A a press holds the card for every one-press tag until the day's re-read
 * (`tagHolds.ts`), so this and the journal's own suggestion never write over each other.
 */
export interface MistakeOffers {
  readonly proposals: readonly MistakeProposal[]
  /** What a closed trade's own stored facts suggest (SMB7-A, `MistakeSuggestion.tsx`) — read with the same day. */
  readonly suspects: readonly MistakeSuspect[]
  /** The cards a one-press tag is being written to (`tagHolds.ts`): held, then let go on a failed save. */
  readonly holds: TagHolds
  readonly hold: (card: Pick<Card, 'id' | 'updated_at'>) => void
  readonly release: (cardId: string) => void
  readonly onTagged: () => void
}

const NOTHING: MistakeOffers = { proposals: [], suspects: [], holds: NO_HOLDS, hold: () => undefined, release: () => undefined, onTagged: () => undefined }

export const MistakeOffersContext = createContext<MistakeOffers>(NOTHING)

/** The proposals of one card as buttons; nothing on a card no rule alerted on — which is every card but a trade. */
export function MistakeProposals({ card }: { card: Pick<Card, 'id' | 'mistake_tags' | 'updated_at'> }) {
  const words = useWords(REVIEW_WORDS)
  const { proposals, holds, hold, release, onTagged } = useContext(MistakeOffersContext)
  const [busy, setBusy] = useState(false)
  const say = useToast()
  const mine = proposals.filter((one) => one.card_id === card.id)
  if (mine.length === 0) return null

  const tag = async (proposal: MistakeProposal): Promise<void> => {
    setBusy(true)
    hold(card)
    try {
      await updateCard(card.id, { mistake_tags: mistakeTagsOf([...(card.mistake_tags ?? []), proposal.mistake]) })
      onTagged()
    } catch {
      release(card.id)
      say({ key: `mistake-proposal-${card.id}`, tone: 'error', text: words.proposeError })
    } finally {
      setBusy(false)
    }
  }
  return mine.map((proposal) => (
    <Button key={proposal.mistake} size="sm" variant="ghost" disabled={busy || isHeld(holds, card)} data-mistake-proposal={proposal.mistake} onClick={() => { void tag(proposal) }}>
      {words.propose(words.mistake[proposal.mistake], proposal.rule)}
    </Button>
  ))
}
