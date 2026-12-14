import { useState } from 'react'

import { placedByItsLink } from '../../../shared/card-kinds/attach.ts'
import { kindsMadeUnder } from '../../../shared/card-kinds/made-under.ts'
import { compareKeys, listKey } from '../../../shared/feed-move/order.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { HeaderMenuAction, HeaderMenuCheck, HeaderMenuFold, HeaderMenuNote, HeaderMenuSeparator, IconButton } from '../../design/index.ts'
import { useDayCards } from '../cards/index.ts'
import { useKindName } from '../cards/kinds/index.ts'
import { clockTime } from '../cards/time.ts'
import { ATTACH_WORDS } from './locale/index.ts'
import { useNesting } from './nesting.ts'
import { useComposeUnder } from './under.ts'

/**
 * **«تحلیل زیر این کارت», «یادداشت زیر این کارت»** (UX-12 item 7, D-1115) — the kinds the registry offers to make under a
 * card, each its ordinary form; in the card's «…» and in its right-click menu. Any card may be the parent, a #live too.
 */
export function UnderEntries({ card, before }: { card: Card; before?: () => void }) {
  const compose = useComposeUnder()
  const words = useWords(ATTACH_WORDS)
  const nameOf = useKindName()
  if (compose === undefined) return null
  return kindsMadeUnder().map((kind) => (
    <HeaderMenuAction key={kind} onSelect={() => { before?.(); compose(kind, card) }} data-under-kind={kind}>
      {words.under(nameOf(kind))}
    </HeaderMenuAction>
  ))
}

/**
 * **The keyboard's way to draw a card under another** (DS law 6; `scope-warden`: the existing menu, a plain list) — in
 * the card's «…» menu, after his tags: every older card it may go under (`attachRefusal`), ticked where it is. A tick
 * draws it under that card; un-ticking the one it is under takes it out, with the strip's fifteen seconds. **Folded by
 * default** (UX-10A item 1, his brief): one press opens the list — on a long day its cards no longer fill the menu.
 * **Newest first, each row its time, kind and reference** (UX-11 item 4, D-1041; his answer: `11:55 · Plan · P-NKA0D`):
 * the card nearest in the list is the one he most often means, and a reference tells two cards of one minute apart.
 * **Above it, the cards he can make under this one** (UX-12 item 7) — on every card, a #live's own place left to its trade.
 */
export function AttachMenuSection({ card }: { card: Card }) {
  const nesting = useNesting()
  const words = useWords(ATTACH_WORDS)
  const nameOf = useKindName()
  const day = useDayCards()
  const [open, setOpen] = useState(false)
  if (nesting === null) return null
  const entries = <><HeaderMenuSeparator /><UnderEntries card={card} /></>
  if (placedByItsLink(card.kind)) return entries
  const parents = [...nesting.parentsOf(card)].sort((a, b) => compareKeys(listKey(b, day), listKey(a, day)))
  return (
    <>
      {entries}
      <HeaderMenuFold open={open} onToggle={() => { setOpen((was) => !was) }} data-attach-fold={open ? 'open' : 'folded'}>{words.menuTitle}</HeaderMenuFold>
      {open && parents.length === 0 && <HeaderMenuNote>{words.menuNone}</HeaderMenuNote>}
      {open && parents.map((parent) => (
        <HeaderMenuCheck
          after="stay"
          key={parent.id}
          checked={card.attached_to_card_id === parent.id}
          disabled={false}
          onChange={(on) => { if (on) nesting.attach(card, parent); else nesting.detach(card) }}
          data-attach-option={parent.id}
        >
          <bdi dir="auto">{words.option(clockTime(parent.occurred_at), nameOf(parent.kind), parent.ref)}</bdi>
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
