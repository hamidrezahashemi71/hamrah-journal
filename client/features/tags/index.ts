/**
 * **The tags feature's door** (C11; TAG-2, D-1084) — what another feature may take from it: the chips and the «…» menu
 * of his tags, and the set's tick handling, so a lesson shows and ticks his tags with the card's own components, not a
 * copy. The card's own callers (`CardList`, `ReadScreen`) predate the door and reach the files as the baseline records.
 */
export { TagChipList } from './TagChips.tsx'
export { TagPicker, useTagTicks } from './TagMenu.tsx'
export type { TagSection } from './tagRows.ts'
export { TAG_WORDS } from './locale/index.ts'
