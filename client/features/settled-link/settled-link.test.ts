import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayCardsContext } from '../cards/dayCards.ts'
import { pairsOf, settledTradeOf } from './pairs.ts'
import { GoToCardContext, SettledTradeLine } from './SettledTradeLine.tsx'

/**
 * **A #result's line to its #trade, and the pair the hover outlines** (UX-8 B4, D-980; no DOM layer here, D-034).
 * Same day only: a trade on another day, deleted, or not named gives no line. Red-proof, this file alone:
 * `settledTradeOf` ignoring the day — the other-day case goes red.
 */
const DAY = '2026-11-11'
const id = (n: number): string => `11111111-0000-4000-8000-00000000000${String(n)}`
const TRADE = { id: id(1), day: DAY, deleted_at: null, settles_card_id: null, occurred_at: `${DAY}T10:55:00+03:30` }
const RESULT = { id: id(2), day: DAY, deleted_at: null, settles_card_id: id(1) }
const PART = { id: id(3), day: DAY, deleted_at: null, settles_card_id: id(1) }
const NOTE = { id: id(4), day: DAY, deleted_at: null, settles_card_id: null }

describe('the trade a result closed', () => {
  it('is the day’s own card it names — never another day’s, a deleted one, or none', () => {
    expect(settledTradeOf(RESULT, [NOTE, TRADE])).toBe(TRADE)
    expect(settledTradeOf(RESULT, [{ ...TRADE, day: '2026-11-10' }])).toBeNull()
    expect(settledTradeOf(RESULT, [{ ...TRADE, deleted_at: `${DAY}T11:00:00+03:30` }])).toBeNull()
    expect(settledTradeOf(NOTE, [TRADE])).toBeNull()
    expect(settledTradeOf(RESULT, [NOTE])).toBeNull()
  })

  it('pairs both ways — a trade closed in parts with each of its results — and only cards both in the list', () => {
    const pairs = pairsOf([TRADE, RESULT, PART, NOTE])
    expect(pairs.get(TRADE.id)).toEqual([RESULT.id, PART.id])
    expect(pairs.get(RESULT.id)).toEqual([TRADE.id])
    expect(pairs.has(NOTE.id)).toBe(false)
    expect(pairsOf([RESULT, NOTE]).size).toBe(0)
  })
})

describe('the line on the result', () => {
  const line = (dayCards: readonly Partial<Card>[], goTo: ((cardId: string) => void) | null, language: 'fa' | 'en' = 'fa'): string => {
    const tree: ReactNode = createElement(SettledTradeLine, { card: RESULT })
    return renderToStaticMarkup(createElement(LanguageContext, { value: language },
      createElement(DayCardsContext, { value: dayCards as readonly Card[] }, createElement(GoToCardContext, { value: goTo }, tree))))
  }

  it('says the trade’s time, and offers the press inside the day list', () => {
    const markup = line([TRADE], () => undefined)
    expect(markup).toContain('از معاملهٔ 10:55')
    expect(markup).toContain('رفتن به معامله')
    expect(markup).toContain(`data-settled-link="${TRADE.id}"`)
    expect(line([TRADE], () => undefined, 'en')).toContain('From the trade of 10:55')
  })

  it('outside the day list, the time alone; with the trade on another day, nothing', () => {
    expect(line([TRADE], null)).not.toContain('data-settled-go')
    expect(line([TRADE], null)).toContain('از معاملهٔ 10:55')
    expect(line([{ ...TRADE, day: '2026-11-10' }], () => undefined)).toBe('')
  })
})
