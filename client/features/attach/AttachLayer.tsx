import { createContext, useContext, useEffect, useState, type DragEvent, type ReactNode } from 'react'

import { attachRefusal } from '../../../shared/attach/rules.ts'
import { placedByItsLink } from '../../../shared/card-kinds/attach.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast, type ChipDrag } from '../../design/index.ts'
import { DELETE_WINDOW_MS } from '../cards/deletion/deletionWindow.ts'
import strip from '../cards/deletion/UndoDeleteStrip.module.css'
import { AttachRefused, attachCard, detachCard } from './api.ts'
import { chainOf } from './chain.ts'
import { ATTACH_WORDS } from './locale/index.ts'

/**
 * **Drawing a card under an older one, and taking it back out** (LIVE-1 AMENDMENT A) — what the day's list needs for it,
 * in one place: the card being dragged and the row it is over, whether a row may take it (`attachRefusal`, the server's
 * own rule, against the day the list holds), the «…» menu's list, and the fifteen seconds after a detach.
 *
 * - **Onto an older card only**: a row takes a drop only when its card is older — above it in the day as it happened,
 *   below it when the day is drawn newest first (UX-10A item 2): the rule is time, never the place on screen. Anywhere
 *   else nothing is prevented, so the browser shows its own "no", and the drop never happens.
 * - **A detach is at once, with fifteen seconds to undo** (P5's deletion window — the same constant, the same strip's
 *   look): undo draws it back under the same card, which restores the link the detach cleared.
 * - Every press says what it did (S4): an attach a toast, a detach the strip, a refusal its reason.
 */
interface Nesting {
  /** The kind chip's drag handlers for a card he may move, or nothing — a #live is placed by its trade. */
  readonly dragOf: (card: Card) => ChipDrag | undefined
  /** A row's drop handlers, and its mark while a card it may take is over it. */
  readonly rowOf: (card: Card) => RowDrop
  /** The older cards this one may go under — the one it is under included. */
  readonly parentsOf: (card: Card) => readonly Card[]
  readonly attach: (card: Card, parent: Card) => void
  readonly detach: (card: Card) => void
}

export interface RowDrop {
  readonly onDragOver: (event: DragEvent<HTMLElement>) => void
  readonly onDragLeave: (event: DragEvent<HTMLElement>) => void
  readonly onDrop: (event: DragEvent<HTMLElement>) => void
  readonly 'data-drop-target'?: ''
}

const NestingContext = createContext<Nesting | null>(null)

/** The day's nesting, or null outside a list that offers it (a mechanical day, SIM-4). */
export const useNesting = (): Nesting | null => useContext(NestingContext)

const UNDO_TICK_MS = 250

export function AttachLayer({ cards, enabled, children }: { cards: readonly Card[]; enabled: boolean; children: ReactNode }) {
  const words = useWords(ATTACH_WORDS)
  const say = useToast()
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ readonly cardId: string; readonly parentId: string; readonly endsAt: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (undo === null) return undefined
    const timer = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= undo.endsAt) setUndo(null)
    }, UNDO_TICK_MS)
    return () => { clearInterval(timer) }
  }, [undo])

  const refusal = (child: Card, parent: Card) => attachRefusal(child, parent, chainOf(cards, parent.id))
  const failed = (cause: unknown): void => {
    const text = cause instanceof AttachRefused ? words.refused[cause.refusal] : words.saveError
    say({ key: 'card-attach', tone: 'error', text })
  }
  const attach = (card: Card, parent: Card): void => {
    attachCard(card.id, parent.id).then(() => { say({ key: 'card-attach', tone: 'success', text: words.attached }) }, failed)
  }
  const detach = (card: Card): void => {
    detachCard(card.id).then((parentId) => {
      const at = Date.now()
      setNow(at)
      setUndo({ cardId: card.id, parentId, endsAt: at + DELETE_WINDOW_MS })
    }, failed)
  }
  const takes = (target: Card): boolean => {
    const child = cards.find((card) => card.id === dragged)
    return child !== undefined && refusal(child, target) === null
  }

  const nesting: Nesting = {
    dragOf: (card) => (placedByItsLink(card.kind) ? undefined : {
      onDragStart: (event) => {
        event.dataTransfer.setData('text/plain', card.id)
        event.dataTransfer.effectAllowed = 'move'
        const whole = event.currentTarget.closest('article')
        if (whole !== null) event.dataTransfer.setDragImage(whole, 0, 0)
        setDragged(card.id)
      },
      onDragEnd: () => { setDragged(null); setOver(null) },
    }),
    rowOf: (card) => ({
      onDragOver: (event) => {
        if (!takes(card)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        if (over !== card.id) setOver(card.id)
      },
      onDragLeave: (event) => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
        setOver((current) => (current === card.id ? null : current))
      },
      onDrop: (event) => {
        event.preventDefault()
        const child = cards.find((one) => one.id === dragged)
        setDragged(null)
        setOver(null)
        if (child !== undefined && refusal(child, card) === null) attach(child, card)
      },
      ...(over === card.id ? { 'data-drop-target': '' as const } : {}),
    }),
    parentsOf: (card) => cards.filter((parent) => parent.id === card.attached_to_card_id || refusal(card, parent) === null),
    attach,
    detach,
  }

  const undone = cards.find((card) => card.id === undo?.cardId)
  return (
    <NestingContext value={enabled ? nesting : null}>
      {children}
      {undo !== null && (
        <div className={strip.strip} data-detach-strip>
          <p className={strip.text} role="status">{words.detached(Math.max(0, Math.ceil((undo.endsAt - now) / 1000)))}</p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setUndo(null)
              const parent = cards.find((card) => card.id === undo.parentId)
              if (undone !== undefined && parent !== undefined) attach(undone, parent)
            }}
          >
            {words.undo}
          </Button>
          <Button variant="ghost" size="sm" aria-label={words.dismiss} onClick={() => { setUndo(null) }}>
            ×
          </Button>
        </div>
      )}
    </NestingContext>
  )
}
