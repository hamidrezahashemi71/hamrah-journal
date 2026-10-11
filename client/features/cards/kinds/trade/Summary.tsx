import { PositionLine, type CardSummaryProps } from '../../fold/CardSummary.tsx'
import { ReviewLine } from './review/ReviewLine.tsx'

/**
 * **What a folded `#trade` keeps: its position, and setup · plan · mistakes** (session 6, the brief's item 7).
 *
 * A day opens folded, so the folded row is where he scans for a tag he has not given — the same `ReviewLine` the open
 * card draws, under the same position line a plan keeps. Nothing new is said here: two existing lines, one after the
 * other (`scope-warden`'s condition for this file existing at all).
 */
export function TradeSummary({ card }: CardSummaryProps) {
  return (
    <>
      <PositionLine card={card} />
      <ReviewLine card={card} />
    </>
  )
}
