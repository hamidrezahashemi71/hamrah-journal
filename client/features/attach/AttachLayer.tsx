import { useEffect, useState, type ReactNode } from 'react'

import { attachRefusal, type AttachFacts } from '../../../shared/attach/rules.ts'
import { placedByItsLink } from '../../../shared/card-kinds/attach.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast, type MenuPoint } from '../../design/index.ts'
import { OWN_CLICK_SELECTOR, useDayCards } from '../cards/index.ts'
import { DELETE_WINDOW_MS } from '../cards/deletion/deletionWindow.ts'
import strip from '../cards/deletion/UndoDeleteStrip.module.css'
import { AttachRefused, attachCard, detachCard } from './api.ts'
import { chainOf } from './chain.ts'
import { ATTACH_WORDS } from './locale/index.ts'
import { NestingContext, type Nesting } from './nesting.ts'
import { journalMenuOn, useComposeUnder } from './under.ts'
import { UnderMenu } from './UnderMenu.tsx'

export { useNesting } from './nesting.ts'

/**
 * **Drawing a card under an older one, and taking it back out** (LIVE-1 AMENDMENT A) — what the day's list needs for it,
 * in one place: the card being dragged and the row it is over, whether a row may take it (`attachRefusal`, the server's
 * own rule, against the day the list holds), the «…» menu's list, and the fifteen seconds after a detach.
 *
 * - **Onto an older card only**: a row takes a drop only when its card is older — above it in the day as it happened,
 *   below it when the day is drawn newest first (UX-10A item 2): the rule is the day's reading order (`listKey`, D-1180),
 *   never the side on screen, and it reads the whole day, whatever a filter leaves of it. Anywhere else nothing is
 *   prevented, so the browser shows its own "no", and the drop never happens.
 * - **A detach is at once, with fifteen seconds to undo** (P5's deletion window — the same constant, the same strip's
 *   look): undo draws it back under the same card, which restores the link the detach cleared.
 * - Every press says what it did (S4): an attach a toast, a detach the strip, a refusal its reason.
 * - **A right click on a card's ground** opens its own small menu — the cards he can make under it (UX-12 item 7,
 *   `UnderMenu`); the browser's stays wherever it matters (`journalMenuOn`). One card's at a time.
 */
/** What has a menu of its own: what has a press of its own, and a picture («Copy image»). */
const OWN_MENU_SELECTOR = `${OWN_CLICK_SELECTOR}, img`

const UNDO_TICK_MS = 250

export function AttachLayer({ cards, enabled, children }: { cards: readonly Card[]; enabled: boolean; children: ReactNode }) {
  const words = useWords(ATTACH_WORDS)
  const say = useToast()
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [undo, setUndo] = useState<{ readonly cardId: string; readonly parentId: string; readonly endsAt: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [menu, setMenu] = useState<{ readonly card: Card; readonly at: MenuPoint } | null>(null)
  const composes = useComposeUnder() !== undefined
  const day = useDayCards()

  useEffect(() => {
    if (undo === null) return undefined
    const timer = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= undo.endsAt) setUndo(null)
    }, UNDO_TICK_MS)
    return () => { clearInterval(timer) }
  }, [undo])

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
      onContextMenu: (event) => {
        const own = !(event.target instanceof Element) || event.target.closest(OWN_MENU_SELECTOR) !== null
        const selection = window.getSelection()?.isCollapsed === false
        // Not ours: nothing is prevented, and the browser's own menu shows.
        if (!enabled || !composes || !journalMenuOn({ shift: event.shiftKey, selection, own })) return
        event.preventDefault()
        setMenu({ card, at: { x: event.clientX, y: event.clientY } })
      },
      ...(over === card.id ? { 'data-drop-target': '' as const } : {}),
    }),
    parentsOf: (card) => cards.filter((parent) => parent.id === card.attached_to_card_id || refusal(card, parent) === null),
    attach,
    detach,
  }

  const undone = day.find((card) => card.id === undo?.cardId)
  return (
    <NestingContext value={enabled ? nesting : null}>
      {children}
      {menu !== null && <UnderMenu card={menu.card} at={menu.at} onClose={() => { setMenu(null) }} />}
      {undo !== null && (
        <div className={strip.strip} data-detach-strip>
          <p className={strip.text} role="status">{words.detached(Math.max(0, Math.ceil((undo.endsAt - now) / 1000)))}</p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setUndo(null)
              const parent = day.find((card) => card.id === undo.parentId)
              if (undone !== undefined && parent !== undefined) put(undone, parent, 'undo')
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
