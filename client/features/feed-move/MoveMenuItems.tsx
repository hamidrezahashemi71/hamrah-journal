import { useWords } from '../../app/locale/useWords.ts'
import { HeaderMenuAction, HeaderMenuNote, HeaderMenuSeparator } from '../../design/index.ts'
import type { Neighbours } from './gap.ts'
import { FEED_MOVE_WORDS } from './locale/index.ts'
import type { MoveHold } from './offer.ts'
import { STEPS, type Step } from './steps.ts'

/** What a card's «…» offers of moving: the two gaps beside it, null at the list's end — or why it may not move. */
export type MoveOffer = { readonly hold: MoveHold } | ({ readonly hold: null } & Readonly<Record<Step, Neighbours | null>>)

/**
 * **«یک ردیف بالاتر», «یک ردیف پایین‌تر»** (FEED-MOVE-1, D-1185) — the keyboard's way to move a card, in its «…» after «زیر کارتی
 * قدیمی‌تر»: one thread per press, as drawn; shut at the list's ends. A card that may not move now says why in their place; a
 * kind that never moves says nothing. `offerOf` is asked only while the menu is open.
 */
export function MoveMenuItems({ offerOf, onMove }: { offerOf: () => MoveOffer; onMove: (gap: Neighbours) => void }) {
  const words = useWords(FEED_MOVE_WORDS)
  const offer = offerOf()
  if (offer.hold === 'NOT_HIS') return null
  return (
    <>
      <HeaderMenuSeparator />
      {offer.hold !== null ? <HeaderMenuNote>{words.refused[offer.hold]}</HeaderMenuNote> : STEPS.map((step) => {
        const gap = offer[step]
        return <HeaderMenuAction key={step} disabled={gap === null} onSelect={() => { if (gap !== null) onMove(gap) }} data-move-step={step}>{words[step]}</HeaderMenuAction>
      })}
    </>
  )
}
