import { useRef, type MouseEvent } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'

type Linked = Pick<Card, 'id' | 'day' | 'deleted_at' | 'settles_card_id'>

/**
 * **The #trade a #result closed, when the day on screen holds it** (UX-8 B4, the owner's item of 2026-11-04, D-980) —
 * from `settles_card_id`, which the day sync writes. Same day only (scope-warden's cut 3): a trade filed on another day,
 * deleted, or one the journal cannot name gives null, and the result shows no line.
 */
export function settledTradeOf<T extends Linked>(result: Linked, dayCards: readonly T[]): T | null {
  const id = result.settles_card_id
  if (id === null) return null
  return dayCards.find((one) => one.id === id && one.day === result.day && one.deleted_at === null) ?? null
}

/**
 * Each card of the list and the cards it is paired with — a #result with the #trade it settles, both ways; a trade
 * closed in parts has several. Only pairs whose both cards are in the list: what is not drawn cannot be outlined.
 */
export function pairsOf(cards: readonly Pick<Card, 'id' | 'settles_card_id'>[]): ReadonlyMap<string, readonly string[]> {
  const listed = new Set(cards.map((one) => one.id))
  const pairs = new Map<string, string[]>()
  const add = (from: string, to: string): void => { pairs.set(from, [...(pairs.get(from) ?? []), to]) }
  for (const card of cards) {
    if (card.settles_card_id === null || !listed.has(card.settles_card_id)) continue
    add(card.id, card.settles_card_id)
    add(card.settles_card_id, card.id)
  }
  return pairs
}

/**
 * **Hovering either card outlines the other** (B4) — the list's own handlers, one pair of them for every row: the row
 * under the pointer is found by its `data-card-id`, its counterparts get `data-pair` (the list's stylesheet draws the
 * outline, `--border-strong`), and leaving the list takes them off. Nothing moves and nothing is reordered; the list
 * still names no kind (rule 7) — it reads one column every card has.
 */
export function usePairHover(cards: readonly Pick<Card, 'id' | 'settles_card_id'>[]): {
  onMouseOver: (event: MouseEvent<HTMLElement>) => void
  onMouseLeave: (event: MouseEvent<HTMLElement>) => void
} {
  const lit = useRef<string | null>(null)
  const light = (list: HTMLElement, id: string | null): void => {
    if (lit.current === id) return
    lit.current = id
    for (const one of list.querySelectorAll('[data-pair]')) one.removeAttribute('data-pair')
    for (const other of id === null ? [] : pairsOf(cards).get(id) ?? []) list.querySelector(`[data-card-id="${CSS.escape(other)}"]`)?.setAttribute('data-pair', '')
  }
  return {
    onMouseOver: (event) => {
      const row = event.target instanceof Element ? event.target.closest('[data-card-id]') : null
      light(event.currentTarget, row?.getAttribute('data-card-id') ?? null)
    },
    onMouseLeave: (event) => { light(event.currentTarget, null) },
  }
}
