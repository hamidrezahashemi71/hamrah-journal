/**
 * **The door of «a moved card»** (C11, FEED-MOVE-1) — what the attach's layer, which owns the one drag, and the day's list draw
 * of it: the gap and its line, the offer, the route's two calls, the mark, the «…»'s two entries and the page after one. Leaves only: nothing here reads the attach or the cards.
 */
export { MoveRefused, moveCard, putBack, type PutBack } from './api.ts'
export { edgeAt, gapAt, type FeedGap, type LinePlace, type Neighbours } from './gap.ts'
export { InsertionLine } from './InsertionLine.tsx'
export { FEED_MOVE_WORDS } from './locale/index.ts'
export { MovedMark } from './MovedMark.tsx'
export { MoveMenuItems, type MoveOffer } from './MoveMenuItems.tsx'
export { moveHold, type DayMoves } from './offer.ts'
export { stepsFrom } from './steps.ts'
export { useKeepInView } from './useKeepInView.ts'
