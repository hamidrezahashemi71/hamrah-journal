import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { HeaderMenuAction, HeaderMenuSeparator } from '../../design/index.ts'
import { READ_WORDS } from './locale/index.ts'
import { ReadScreen } from './ReadScreen.tsx'

/**
 * **Reading a card of the day** (READ-1) — which card is open on the read screen, held around the day's list. A click
 * on a card's surface opens it (`CardList`), and so does «خواندن» in its «…» menu, the keyboard's way (DS law 6); ←/→
 * and a swipe walk the day inside it. On close the page is put back where it was — the card he opened at the same height
 * on the screen, though the day's re-read after a mark changed a card above it — and the keyboard is given back the «…».
 */
export type ReadFrom = 'surface' | 'menu'

interface Reading {
  readonly read: (card: Card, from: ReadFrom) => void
}

const ReadingContext = createContext<Reading | null>(null)

/** The way to open the read screen — null where cards are not read (the simulator player's, SIM-4). */
export const useReading = (): Reading | null => use(ReadingContext)

interface ReadLayerProps {
  /** The day's cards as the list draws them: the walk's order, and what stays open while the day re-reads. */
  cards: readonly Card[]
  images: Readonly<Record<string, readonly CardImage[]>>
  liveEvents: Readonly<Record<string, LiveEvent>> | undefined
  instruments: readonly Instrument[]
  enabled: boolean
  children: ReactNode
}

export function ReadLayer({ cards, images, liveEvents, instruments, enabled, children }: ReadLayerProps) {
  const [open, setOpen] = useState<string | null>(null)
  const back = useRef<{ readonly scrollY: number; readonly top: number | null; readonly cardId: string; readonly from: ReadFrom } | null>(null)
  const card = open === null ? undefined : cards.find((one) => one.id === open)

  // A card that left the day while open (deleted in another window) closes the screen, and the page is put back.
  useEffect(() => {
    if (open !== null && card === undefined) setOpen(null)
  }, [open, card])

  useEffect(() => {
    const to = back.current
    if (open !== null || to === null) return
    back.current = null
    // After the dialog has gone, and its own focus restore with it: the card he opened where it stood on the screen —
    // the window's offset alone when it is gone.
    const frame = requestAnimationFrame(() => {
      const top = rowOf(to.cardId)?.getBoundingClientRect().top
      window.scrollTo({ top: top === undefined || to.top === null ? to.scrollY : window.scrollY + top - to.top, behavior: 'instant' })
      if (to.from === 'menu') rowOf(to.cardId)?.querySelector<HTMLElement>('[data-card-menu]')?.focus({ preventScroll: true })
    })
    return () => { cancelAnimationFrame(frame) }
  }, [open])

  const reading = useMemo<Reading | null>(() => (enabled ? {
    read: (opened, from) => {
      back.current = { scrollY: window.scrollY, top: rowOf(opened.id)?.getBoundingClientRect().top ?? null, cardId: opened.id, from }
      setOpen(opened.id)
    },
  } : null), [enabled])

  const event = card === undefined ? undefined : liveEvents?.[card.id]
  return (
    <ReadingContext value={reading}>
      {children}
      {card !== undefined && (
        <ReadScreen
          card={card}
          cards={cards}
          // Its own screenshots, and a #live's — the ones its trade's save pasted — after them, all large (P4: no thumbnails here).
          images={[...(images[card.id] ?? []), ...(event?.images ?? [])]}
          event={event}
          instruments={instruments}
          onWalk={setOpen}
          onClose={() => { setOpen(null) }}
        />
      )}
    </ReadingContext>
  )
}

/** The card's row in the day's list (`CardList`'s `data-card-id`). */
const rowOf = (cardId: string): HTMLElement | null => document.querySelector<HTMLElement>(`li[data-card-id="${CSS.escape(cardId)}"]`)

/** **«خواندن»** in a card's «…» menu — the keyboard's way to the read screen (DS law 6; READ-1). */
export function ReadMenuItem({ card }: { card: Card }) {
  const reading = useReading()
  const words = useWords(READ_WORDS)
  if (reading === null) return null
  return (
    <>
      <HeaderMenuSeparator />
      <HeaderMenuAction onSelect={() => { reading.read(card, 'menu') }} data-card-read="">
        {words.read}
      </HeaderMenuAction>
    </>
  )
}
