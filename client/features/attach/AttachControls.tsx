import { useState } from 'react'

import { placedByItsLink } from '../../../shared/card-kinds/attach.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { HeaderMenuCheck, HeaderMenuFold, HeaderMenuNote, HeaderMenuSeparator, IconButton } from '../../design/index.ts'
import { firstLineOf } from '../cards/fold/CardSummary.tsx'
import { useKindName } from '../cards/kinds/index.ts'
import { clockTime } from '../cards/time.ts'
import { useNesting } from './AttachLayer.tsx'
import { ATTACH_WORDS } from './locale/index.ts'

/** How much of a card's first line names it in the list — enough to tell two of a kind apart. */
const NAME_CHARS = 40

/**
 * **The keyboard's way to draw a card under another** (DS law 6; `scope-warden`: the existing menu, a plain list) — in
 * the card's «…» menu, after his tags: every older card it may go under (`attachRefusal`), ticked where it is. A tick
 * draws it under that card; un-ticking the one it is under takes it out, with the strip's fifteen seconds. **Folded by
 * default** (UX-10A item 1, his brief): one press opens the list — on a long day its cards no longer fill the menu.
 */
export function AttachMenuSection({ card }: { card: Card }) {
  const nesting = useNesting()
  const words = useWords(ATTACH_WORDS)
  const nameOf = useKindName()
  const [open, setOpen] = useState(false)
  if (nesting === null || placedByItsLink(card.kind)) return null
  const parents = nesting.parentsOf(card)
  return (
    <>
      <HeaderMenuSeparator />
      <HeaderMenuFold open={open} onToggle={() => { setOpen((was) => !was) }} data-attach-fold={open ? 'open' : 'folded'}>{words.menuTitle}</HeaderMenuFold>
      {open && parents.length === 0 && <HeaderMenuNote>{words.menuNone}</HeaderMenuNote>}
      {open && parents.map((parent) => (
        <HeaderMenuCheck
          key={parent.id}
          checked={card.attached_to_card_id === parent.id}
          disabled={false}
          onChange={(on) => { if (on) nesting.attach(card, parent); else nesting.detach(card) }}
          data-attach-option={parent.id}
        >
          <bdi dir="auto">{words.option(clockTime(parent.occurred_at), nameOf(parent.kind), Array.from(firstLineOf(parent.body) ?? '').slice(0, NAME_CHARS).join(''))}</bdi>
        </HeaderMenuCheck>
      ))}
    </>
  )
}

/** **«جدا کردن از کارت مادر»** — on a card drawn under another by him; a #live stays under its trade. */
export function DetachButton({ card }: { card: Card }) {
  const nesting = useNesting()
  const words = useWords(ATTACH_WORDS)
  if (nesting === null || card.attached_to_card_id === null || placedByItsLink(card.kind)) return null
  return <IconButton icon="detach" label={words.detach} onClick={() => { nesting.detach(card) }} data-card-detach />
}
