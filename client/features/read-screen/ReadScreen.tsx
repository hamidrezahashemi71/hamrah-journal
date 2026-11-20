import { useDirection } from '@radix-ui/react-direction'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react'

import { splitBody } from '../../../shared/ai/scenario.ts'
import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import { applyMark, type MarkChange, type Marks } from '../../../shared/text-marks/marks.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { Dialog, useToast } from '../../design/index.ts'
import { kindNameOf } from '../cards/kinds/index.ts'
import { dayStepOf } from '../cards/keymap.ts'
import { useCardOrder } from '../cards/order/useCardOrder.ts'
import { clockTime } from '../cards/time.ts'
import { TagChips } from '../tags/TagChips.tsx'
import { saveMarks } from './api.ts'
import { FormatBar } from './FormatBar.tsx'
import { READ_WORDS } from './locale/index.ts'
import { ReadPage } from './ReadPage.tsx'
import { markRange, selectIn, selectionIn } from './selection.ts'
import { walkOrder, walkStep } from './walk.ts'
import styles from './ReadScreen.module.css'

/**
 * **The read screen** (READ-1, the brief's item 2) — one card, full-screen, to READ: one quiet meta line at the top,
 * the text at reading size, the screenshots large, and the formatting bar docked at the foot. Esc and × close it back
 * to the same place on the page (`ReadLayer`); the pencil on the card is still the way to edit.
 *
 * ←/→ and a swipe walk the day in the feed's own order (`walk.ts`): a card, then each card drawn under it on its own
 * screen — never inline; the meta line says «N کارت متصل» instead (ruling (c)). The keys go by the page's direction,
 * as the screenshot viewer's do: the one toward the end edge is the next card.
 *
 * Nothing names a kind: the hashtag and its accent come from the registry, and only a kind that may hold a scenario has
 * its block left out of the text (`scenario: 'offered'`), as its card does.
 */
interface ReadScreenProps {
  card: Card
  cards: readonly Card[]
  images: readonly CardImage[]
  event: LiveEvent | undefined
  instruments: readonly Instrument[]
  onWalk: (cardId: string) => void
  onClose: () => void
}

export function ReadScreen({ card, cards, images, event, instruments, onWalk, onClose }: ReadScreenProps) {
  const direction = useDirection() === 'rtl' ? 'rtl' : 'ltr'
  const language = useLanguage()
  const kind = getCardKind(card.kind)
  const prose = kind.scenario === 'offered' ? splitBody(card.body).text : card.body
  const text = useRef<HTMLElement>(null)
  // Marks are offsets in the stored body: a text that is not its start (a scenario block cut from the middle) takes none.
  const markable = prose !== '' && card.body.startsWith(prose)
  const marks = useHeldMarks(card)
  const range = useSelectedRange(text, card.id, markable ? prose : null)

  // His selection, put back after a mark re-drew the runs it was in — so a size and a colour go on the same words.
  const keep = useRef<{ readonly start: number; readonly end: number } | null>(null)
  useLayoutEffect(() => {
    const to = keep.current
    if (to === null || text.current === null) return
    keep.current = null
    selectIn(text.current, to.start, to.end)
  })

  const order = useCardOrder() // the list's own order, so the next card is the one below it on screen (UX-10A item 2)
  const walk = (step: 1 | -1): void => {
    const next = walkStep(walkOrder(cards, order), card.id, step)
    if (next !== null) onWalk(next)
  }

  function onKeyDown(key: KeyboardEvent<HTMLDialogElement>): void {
    if (key.altKey || key.shiftKey) return
    // Ctrl+A selects his text and nothing else, so the bar can be used with the keyboard alone (DS law 6).
    if ((key.ctrlKey || key.metaKey) && key.key.toLowerCase() === 'a' && text.current !== null) {
      key.preventDefault()
      window.getSelection()?.selectAllChildren(text.current)
      return
    }
    if (key.ctrlKey || key.metaKey) return
    const step = dayStepOf(key.key, direction)
    if (step === null) return
    key.preventDefault()
    walk(step)
  }

  return (
    <Dialog
      open
      size="reader"
      title={<ReadMeta card={card} attached={cards.filter((one) => one.attached_to_card_id === card.id).length} />}
      label={`${kindNameOf(card.kind, language)} ${clockTime(card.occurred_at)}`}
      onClose={onClose}
      onKeyDown={onKeyDown}
      footer={(
        <FormatBar
          marks={marks.shown}
          range={range}
          onApply={(change) => {
            if (range === null) return
            keep.current = range
            marks.apply(range, change)
          }}
        />
      )}
    >
      <ReadPage key={card.id} card={card} prose={prose} marks={marks.shown} images={images} event={event} instruments={instruments} text={text} direction={direction} onStep={walk} />
    </Dialog>
  )
}

/** The one quiet line at the top: `kind · HH:MM · symbol · ★ · tags` (the kind by its name, UX-11 item 5), and «N کارت متصل» when cards are drawn under it. */
function ReadMeta({ card, attached }: { card: Card; attached: number }) {
  const words = useWords(READ_WORDS)
  const language = useLanguage()
  const kind = getCardKind(card.kind)
  const parts = [
    <bdi key="kind" dir="auto" className={styles.hashtag}>{kindNameOf(card.kind, language)}</bdi>,
    <bdi key="time" dir="ltr">{clockTime(card.occurred_at)}</bdi>,
    card.symbol === null ? null : <bdi key="symbol" dir="ltr">{card.symbol}</bdi>,
    card.starred === 1 ? <span key="star" className={styles.star}>★</span> : null,
    attached > 0 ? <span key="attached" data-read-attached={attached}>{words.attached(attached)}</span> : null,
  ].filter((part) => part !== null)
  return (
    <span className={styles.meta} style={{ '--kind-accent': `var(--${kind.accent})` } as CSSProperties} data-read-meta>
      {parts.flatMap((part, index) => (index === 0 ? [part] : [<span key={`dot-${String(index)}`} aria-hidden="true">·</span>, part]))}
      <TagChips cardId={card.id} />
    </span>
  )
}

/**
 * The marks shown: what he pressed, while the card still carries what it carried then — the day's re-read after the
 * save then wins (as ★'s and the tags'). A save that fails puts them back and says so (D-818).
 */
function useHeldMarks(card: Card): { shown: Marks; apply: (range: { readonly start: number; readonly end: number }, change: MarkChange) => void } {
  const words = useWords(READ_WORDS)
  const say = useToast()
  const [held, setHeld] = useState<{ readonly id: string; readonly from: string; readonly to: Marks } | null>(null)
  const stored = JSON.stringify(card.body_marks)
  const shown = held !== null && held.id === card.id && held.from === stored ? held.to : (card.body_marks ?? [])
  return {
    shown,
    apply: (range, change) => {
      const next = applyMark(shown, range, change)
      setHeld({ id: card.id, from: stored, to: next })
      saveMarks(card.id, next, card.body).catch(() => {
        setHeld(null)
        say({ key: `card-marks-${card.id}`, tone: 'error', text: words.saveError })
      })
    },
  }
}

/** The run of his text he has selected, as stored offsets — read on every change of the page's selection. */
function useSelectedRange(text: RefObject<HTMLElement | null>, cardId: string, prose: string | null) {
  const [selected, setSelected] = useState<{ readonly cardId: string; readonly start: number; readonly end: number } | null>(null)
  useEffect(() => {
    const read = (): void => {
      const box = text.current
      const points = box === null || prose === null ? null : selectionIn(box)
      const range = points === null || prose === null ? null : markRange(prose, points.anchor, points.focus)
      setSelected(range === null ? null : { cardId, ...range })
    }
    document.addEventListener('selectionchange', read)
    return () => { document.removeEventListener('selectionchange', read) }
  }, [text, cardId, prose])
  return selected !== null && selected.cardId === cardId ? { start: selected.start, end: selected.end } : null
}
