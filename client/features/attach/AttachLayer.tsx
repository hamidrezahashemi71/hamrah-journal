import { useState, type DragEvent, type ReactNode } from 'react'

import { attachRefusal, type AttachFacts } from '../../../shared/attach/rules.ts'
import type { CardOrder } from '../../../shared/attach/thread.ts'
import { placedByItsLink } from '../../../shared/card-kinds/attach.ts'
import { feedThreads } from '../../../shared/feed-move/order.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useToast, type MenuPoint } from '../../design/index.ts'
import { DELETE_WINDOW_MS, OWN_CLICK_SELECTOR, useDayCards } from '../cards/index.ts'
import {
  edgeAt, FEED_MOVE_WORDS, gapAt, moveCard, moveHold, MoveRefused, putBack, stepsFrom, useKeepInView,
  type DayMoves, type FeedGap, type LinePlace, type Neighbours, type PutBack,
} from '../feed-move/index.ts'
import { AttachRefused, attachCard, detachCard } from './api.ts'
import { chainOf } from './chain.ts'
import { ATTACH_WORDS } from './locale/index.ts'
import { NestingContext, type Nesting } from './nesting.ts'
import { journalMenuOn, useComposeUnder } from './under.ts'
import { UnderMenu } from './UnderMenu.tsx'
import { UndoStrip } from './UndoStrip.tsx'

export { useNesting } from './nesting.ts'

/**
 * **Drawing a card under an older one, taking it back out, and moving it in the list** (LIVE-1 AMENDMENT A; FEED-MOVE-1,
 * D-1184) — what the day's list needs for them, in one place, because they are one drag: the card being dragged and what it
 * is over, whether a row may take it (`attachRefusal`, the server's own rule, against the day the list holds), the «…» menu's
 * list, and the fifteen seconds after a detach or a move.
 *
 * - **Onto an older card only**: a row takes a drop only when its card is older — above it in the day as it happened,
 *   below it when the day is drawn newest first (UX-10A item 2): the rule is the day's reading order (`listKey`, D-1180),
 *   never the side on screen, and it reads the whole day, whatever a filter leaves of it. Anywhere else nothing is
 *   prevented, so the browser shows its own "no", and the drop never happens.
 * - **Or between two threads** (FEED-MOVE-1): at a row's 8-px edge the target is the gap beside it (`gapAt`) and its sign the
 *   insertion line — one target at a time, so the dashed box and the line are never drawn together. Only for a card he may
 *   move now (`moveHold`); for any other the edge belongs to the card, as before.
 * - **A detach or a move is at once, with fifteen seconds to undo** (P5's deletion window — the same constant, the same
 *   strip's look), and the newer replaces the older: undo draws a card back under the same card, which restores the link the
 *   detach cleared — or puts it back where the move said it was.
 * - Every press says what it did (S4): an attach a toast, a detach or a move the strip, a refusal its reason.
 * - **A right click on a card's ground** opens its own small menu — the cards he can make under it (UX-12 item 7,
 *   `UnderMenu`); the browser's stays wherever it matters (`journalMenuOn`). One card's at a time.
 */
/** What has a menu of its own: what has a press of its own, and a picture («Copy image»). */
const OWN_MENU_SELECTOR = `${OWN_CLICK_SELECTOR}, img`

/** What the drag is over: an older card that takes it, or a gap — and the sign for it, on one row: the box or the line. */
type Target = { readonly on: 'card'; readonly parent: Card } | { readonly on: 'gap'; readonly gap: FeedGap }
interface Sign { readonly cardId: string; readonly as: 'box' | LinePlace }
const signOf = (target: Target): Sign => (target.on === 'card' ? { cardId: target.parent.id, as: 'box' } : { cardId: target.gap.line.cardId, as: target.gap.line.place })

type Undo = { readonly cardId: string; readonly endsAt: number } & ({ readonly of: 'detach'; readonly parentId: string } | { readonly of: 'move'; readonly back: PutBack })

export function AttachLayer({ cards, enabled, order, moves, children }: { cards: readonly Card[]; enabled: boolean; order: CardOrder; moves: DayMoves; children: ReactNode }) {
  const words = useWords(ATTACH_WORDS)
  const moveWords = useWords(FEED_MOVE_WORDS)
  const say = useToast()
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<Sign | null>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const [menu, setMenu] = useState<{ readonly card: Card; readonly at: MenuPoint } | null>(null)
  const composes = useComposeUnder() !== undefined
  const day = useDayCards()
  const keepInView = useKeepInView(day)

  const refusal = (child: Card, parent: Card) => attachRefusal(child, parent, { parentChain: chainOf(day, parent.id), day, asked: 'whole' })
  const failed = (cause: unknown): void => {
    const text = cause instanceof AttachRefused ? words.refused[cause.refusal] : words.saveError
    say({ key: 'card-attach', tone: 'error', text })
  }
  const put = (card: Card, parent: Card, asked: AttachFacts['asked']): void => {
    attachCard(card.id, parent.id, asked).then(() => { say({ key: 'card-attach', tone: 'success', text: words.attached }) }, failed)
  }
  const attach = (card: Card, parent: Card): void => { put(card, parent, 'whole') }
  const detach = (card: Card): void => {
    detachCard(card.id).then((parentId) => { setUndo({ of: 'detach', cardId: card.id, parentId, endsAt: Date.now() + DELETE_WINDOW_MS }) }, failed)
  }
  const moveFailed = (cause: unknown): void => {
    const text = cause instanceof MoveRefused && cause.refusal !== 'NOT_HIS' ? moveWords.refused[cause.refusal] : words.saveError
    say({ key: 'card-move', tone: 'error', text })
  }
  const move = (card: Card, gap: Neighbours, by: 'drag' | 'menu'): void => {
    moveCard(card.id, gap).then((back) => {
      setUndo({ of: 'move', cardId: card.id, back, endsAt: Date.now() + DELETE_WINDOW_MS })
      if (by === 'menu') keepInView(card.id, back.instead_of)
    }, moveFailed)
  }
  const takeBack = (done: Undo): void => {
    setUndo(null)
    if (done.of === 'move') {
      putBack(done.cardId, done.back).then(() => { say({ key: 'card-move', tone: 'success', text: moveWords.undone }) }, moveFailed)
      return
    }
    const [card, parent] = [done.cardId, done.parentId].map((id) => day.find((one) => one.id === id))
    if (card !== undefined && parent !== undefined) put(card, parent, 'undo')
  }

  const child = cards.find((card) => card.id === dragged)
  /** What a release here would do — asked again at the drop, so the act is the one the sign is drawn for. */
  const targetAt = (row: Card, event: DragEvent<HTMLElement>): Target | null => {
    if (child === undefined) return null
    const gap = moveHold(child, day, moves) !== null ? null
      : gapAt(feedThreads(cards, order), row.id, edgeAt(event.clientY, event.currentTarget.getBoundingClientRect()), child.id, order)
    if (gap === 'own') return null
    if (gap !== null) return { on: 'gap', gap }
    return refusal(child, row) === null ? { on: 'card', parent: row } : null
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
        const target = targetAt(card, event)
        const sign = target === null ? null : signOf(target)
        setOver((current) => (current?.cardId === sign?.cardId && current?.as === sign?.as ? current : sign))
        if (target === null) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
      },
      onDragLeave: (event) => {
        // Within the list the next row says its own target itself: the line between two rows stays as he crosses from one to the other.
        if (event.relatedTarget instanceof Node && event.currentTarget.parentElement?.contains(event.relatedTarget) === true) return
        setOver(null)
      },
      onDrop: (event) => {
        event.preventDefault()
        const target = targetAt(card, event)
        setDragged(null)
        setOver(null)
        if (child === undefined || target === null) return
        if (target.on === 'gap') move(child, target.gap, 'drag')
        else attach(child, target.parent)
      },
      onContextMenu: (event) => {
        const own = !(event.target instanceof Element) || event.target.closest(OWN_MENU_SELECTOR) !== null
        const selection = window.getSelection()?.isCollapsed === false
        // Not ours: nothing is prevented, and the browser's own menu shows.
        if (!enabled || !composes || !journalMenuOn({ shift: event.shiftKey, selection, own })) return
        event.preventDefault()
        setMenu({ card, at: { x: event.clientX, y: event.clientY } })
      },
      ...(over?.cardId !== card.id ? {} : over.as === 'box' ? { 'data-drop-target': '' as const } : { 'data-insertion': '' as const }),
    }),
    lineOf: (card) => (over?.cardId === card.id && over.as !== 'box' ? over.as : null),
    parentsOf: (card) => cards.filter((parent) => parent.id === card.attached_to_card_id || refusal(card, parent) === null),
    attach,
    detach,
    stepsOf: (card) => {
      const hold = moveHold(card, day, moves)
      return hold !== null ? { hold } : { hold, ...stepsFrom(feedThreads(cards, order), card.id, order) }
    },
    step: (card, gap) => { move(card, gap, 'menu') },
  }

  return (
    <NestingContext value={enabled ? nesting : null}>
      {children}
      {menu !== null && <UnderMenu card={menu.card} at={menu.at} onClose={() => { setMenu(null) }} />}
      {undo !== null && <UndoStrip key={undo.endsAt} of={undo.of} endsAt={undo.endsAt} onUndo={() => { takeBack(undo) }} onClose={() => { setUndo(null) }} />}
    </NestingContext>
  )
}
