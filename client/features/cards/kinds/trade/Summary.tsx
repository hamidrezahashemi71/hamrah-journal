import { PositionLine, type CardSummaryProps } from '../../fold/CardSummary.tsx'
import { MistakeSuggestions } from './review/MistakeSuggestion.tsx'
import { ReviewLine } from './review/ReviewLine.tsx'

/**
 * **What a folded `#trade` keeps: its position, and setup · plan · mistakes** (session 6, the brief's item 7).
 *
 * A day opens folded, so the folded row is where he scans for a tag he has not given — the same `ReviewLine` the open
 * card draws, under the same position line a plan keeps. Nothing new is said here: two existing lines, one after the
 * other (`scope-warden`'s condition for this file existing at all) — and, since SMB7-A (D-928), a mistake the trade's
 * own facts suggest, in its one-line `folded` layout: a suggestion only the open card showed would go unseen on a day
 * that opens folded. Where no card is drawn (`line`), its position alone: the other two are the card's, and hold presses.
 */
export function TradeSummary({ card, layout }: CardSummaryProps) {
  if (layout === 'line') return <PositionLine card={card} layout={layout} />
  return (
    <>
      <PositionLine card={card} />
      <ReviewLine card={card} />
      <MistakeSuggestions card={card} layout="folded" />
    </>
  )
}
