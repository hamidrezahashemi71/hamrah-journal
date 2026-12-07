/**
 * **The position feed's door** (opened by GUARD-BOX-1 C5, D-1143): what another feature may use of it — a trade's #NN as
 * the feed writes it, and a line's press to its card. Not the feed box itself: it reads the day's guard, which reads this
 * door's first user (`mt-read`), so the box stays behind it.
 */
export { feedNumber } from './FeedLine.tsx'
export { useGoToCard } from './useGoToCard.ts'
// The same flash for a lesson's row, landed on from «جست‌وجو» (SEARCH-1 commit 4, D-1178): one mechanism, never a second.
export { useFlashTarget } from './useGoToCard.ts'
