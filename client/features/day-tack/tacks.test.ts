import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { ATTACH_WORDS } from '../attach/index.ts'
import { GoToCardContext } from '../settled-link/index.ts'
import { heldIn } from './api.ts'
import { DayTacks } from './DayTacks.tsx'
import { DAY_TACK_WORDS } from './locale/index.ts'
import { isTacked, pressStill, tackedOf, type Pressed } from './tacks.ts'
import { TackToggle } from './TackToggle.tsx'

/**
 * «سنجاق» on the page (DAY-PIN-1, D-1118) — the pure rules, and static markup (D-034). Red-proofs, each against this file alone:
 * the day's top in the list's order instead of his; an untacked card drawn there; his press kept after the day's re-read moved
 * on; a top row drawn as a card (`data-card-id`); a press outside the day's list; the block drawn on a day with none; the pressed
 * state turned over; the press named by its state instead of what it does; the refusal's two swapped; a 409 of another shape
 * read as the refusal; a press kept once the re-read moved the card (it says its word again when the place comes back).
 */
const card = (id: string, day_tack: 1 | 2 | null, more: Partial<Card> = {}): Card =>
  ({ id, kind: 'PLAN', occurred_at: '2026-11-23T10:42:00+03:30', ref: 'P-NKA0D', day_tack, ...more }) as Card
const chipOf = (id: CardKindId) => ({ id, name: `name of ${id}`, accent: 'kind-plan' as const })
const html = (tree: ReactNode, language: Language = 'en', goTo: ((id: string) => void) | null = () => undefined): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(GoToCardContext, { value: goTo }, tree)))

describe('the day’s top', () => {
  it('is the tacked cards in the order he tacked them, whatever the list’s', () => {
    const [a, b, c, d] = [card('a', 2), card('b', null), card('c', 1), card('d', null)]
    expect(tackedOf([a, b, c, d])).toEqual([c, a])
    expect(tackedOf([d, c, b, a])).toEqual([c, a])
    expect(tackedOf([b, a])).toEqual([a])
    expect(tackedOf([b, d])).toEqual([])
  })

  const top = (cards: readonly Card[], language: Language = 'en', goTo: ((id: string) => void) | null = () => undefined): string =>
    html(createElement(DayTacks, { cards, chipOf, lineOf: (one: Card) => `line of ${one.id}` }), language, goTo)

  it('draws nothing on a day with no tacked card: no heading, no height', () => {
    expect(top([])).toBe('')
  })

  it('draws one row a card, in the order handed: its tack, its time, its kind and its one line — a reference, never a card', () => {
    const markup = top([card('c', 1, { occurred_at: '2026-11-23T09:05:00+03:30' }), card('a', 2)])
    expect(markup).toContain('aria-label="Tacked"')
    expect([...markup.matchAll(/data-day-tack-row="(\w)"/g)].map((match) => match[1])).toEqual(['c', 'a'])
    expect(markup).toMatch(/data-day-tack-row="c">.*aria-pressed="true".*>09:05<.*name of PLAN.*line of c.*data-day-tack-row="a"/)
    expect([...markup.matchAll(/data-day-tack-go/g)]).toHaveLength(2)
    expect(markup).not.toContain('data-card-id')
    expect(markup).not.toContain('<article')
  })

  it('offers no press outside the day’s list, and says the same words', () => {
    const markup = top([card('a', 1)], 'fa', null)
    expect(markup).not.toContain('data-day-tack-go')
    expect(markup).toContain('line of a')
    expect(markup).toContain('aria-label="سنجاق‌شده‌ها"')
  })
})

describe('the press beside ★', () => {
  const press = (place: 1 | 2 | null, language: Language = 'en'): string => html(createElement(TackToggle, { card: card('a', place), chipOf }), language)

  it('is off, and named by what a press does — in both languages', () => {
    expect(press(null)).toMatch(/aria-pressed="false"[^>]*data-day-tack="off"[^>]*aria-label="Tack to the top of the day"[^>]*data-icon="tack"/)
    expect(press(null, 'fa')).toContain('aria-label="سنجاق به بالای روز"')
  })

  it('is on at either place, and lets go', () => {
    for (const place of [1, 2] as const) expect(press(place)).toMatch(/aria-pressed="true"[^>]*data-day-tack="on"[^>]*aria-label="Remove the tack"/)
    expect(press(1, 'fa')).toContain('aria-label="برداشتن سنجاق"')
  })

  it('shows what he pressed until the day’s re-read says otherwise', () => {
    expect([isTacked(null, null), isTacked(1, null), isTacked(2, null)]).toEqual([false, true, true])
    expect([isTacked(null, { from: null, to: true }), isTacked(1, { from: 1, to: false })]).toEqual([true, false])
    // Re-read since: the card holds a place now, or lost it — what it says wins over the press.
    expect([isTacked(2, { from: null, to: true }), isTacked(null, { from: 1, to: false }), isTacked(1, { from: 2, to: false })]).toEqual([true, false, true])
  })
})

describe('one card, two presses — its own and its top row’s', () => {
  /** What the card's own press says, read after read of the day, with what he pressed on it before the first. */
  const says = (pressed: Pressed | null, places: readonly (1 | 2 | null)[]): boolean[] => {
    let held = pressed
    return places.map((place) => {
      held = pressStill(held, place)
      return isTacked(place, held)
    })
  }

  it('tacked here and let go from the top: it says off, and not his press of before', () => {
    expect(says({ from: null, to: true }, [null, null, 1, null])).toEqual([true, true, true, false])
  })

  it('let go here and tacked again elsewhere: it says on, at whichever place', () => {
    expect(says({ from: 1, to: false }, [1, null, 1])).toEqual([false, false, true])
    expect(says({ from: 2, to: false }, [2, null, 1, 2])).toEqual([false, false, true, true])
  })

  it('renumbered under his finger: the place it holds is what it says', () => {
    expect(says({ from: 2, to: false }, [2, 1])).toEqual([false, true])
  })
})

describe('a refused third', () => {
  const held = [
    { id: '11111111-0000-4000-8000-000000000001', occurred_at: '2026-11-23T10:42:00+03:30', kind: 'PLAN', ref: 'P-NKA0D' },
    { id: '11111111-0000-4000-8000-000000000002', occurred_at: '2026-11-23T11:05:00+03:30', kind: 'ANALYSIS', ref: 'A-7K3QM' },
  ]
  const answer = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status })

  it('is read off the 409 alone, and only off one that names cards', async () => {
    expect(await heldIn(answer(409, { error: 'two cards of this day are tacked already', held }))).toEqual(held)
    expect(await heldIn(answer(200, { held }))).toBeNull()
    expect(await heldIn(answer(400, { error: 'no', held }))).toBeNull()
    expect(await heldIn(answer(409, { error: 'no', refusal: 'DELETED' }))).toBeNull()
    for (const some of [[], held.slice(1)]) expect(await heldIn(answer(409, { held: some })), 'two, or it is another answer').toBeNull()
    expect(await heldIn(new Response('not json', { status: 409 }))).toBeNull()
  })

  it('names the two as the attach list names a card, in their order', () => {
    const named = (language: Language): string => {
      const [first, second] = held.map((one) => ATTACH_WORDS[language].option(one.occurred_at.slice(11, 16), one.kind, one.ref))
      return renderToStaticMarkup(createElement('p', null, DAY_TACK_WORDS[language].full(first, second))).replaceAll(/<[^>]+>/g, '')
    }
    expect(named('en')).toBe('Only two cards a day can be tacked — remove one tack first: 10:42 · PLAN · P-NKA0D and 11:05 · ANALYSIS · A-7K3QM')
    expect(named('fa')).toBe('در هر روز فقط دو کارت سنجاق می‌شود — اول سنجاق یکی را بردارید: 10:42 · PLAN · P-NKA0D و 11:05 · ANALYSIS · A-7K3QM')
  })
})
