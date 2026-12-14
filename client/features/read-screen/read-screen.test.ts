import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { FeedCard } from '../../../shared/feed-move/order.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { nextSize, offersSmaller, pictureStep } from './pictures.ts'
import { ShotView } from './ReadShot.tsx'
import { markRange } from './selection.ts'
import { walkOrder, walkStep } from './walk.ts'

/**
 * **The read screen's two rules that are not a render** (READ-1) — no jsdom layer exists (D-034), so the walk and the
 * selection's core are pure and held here. Red-proofs, each against this file alone: the walk read flat, in the day's
 * order (the children-after-their-parent case red); the places left out of the walk alone (the moved card's); the emoji widening dropped (its case red).
 */
let minute = 0
/** Each written a minute after the one before it: the order they are named in is the day's. */
const card = (id: string, attached_to_card_id: string | null = null): FeedCard =>
  ({ id, attached_to_card_id, occurred_at: `2026-11-30T09:${String(++minute).padStart(2, '0')}:00+03:30`, sort_index: minute, moved_to_at: null, moved_to_index: null })

describe('the walk — ruling (c): a card, then the cards drawn under it, each on its own screen', () => {
  // The day's order: 09:00 trade, 09:30 note, 10:10 its #live, 10:40 a note under that #live, 11:00 a result.
  const day = [card('trade'), card('note'), card('live', 'trade'), card('deeper', 'live'), card('result')]

  it('visits the children right after their parent, depth-first, then goes on with the day', () => {
    expect(walkOrder(day, 'oldest')).toEqual(['trade', 'live', 'deeper', 'note', 'result'])
  })

  it('walks the list as drawn newest first — the threads turned, each still its parent, then its own (UX-10A item 2)', () => {
    expect(walkOrder(day, 'newest')).toEqual(['result', 'note', 'trade', 'live', 'deeper'])
  })

  // FEED-MOVE-1 (D-1180): the list and ← → are one order, so a card he moved is met where the list draws it, its own cards with it.
  it('follows a card he moved, either way round', () => {
    const result = day.at(-1)
    if (result === undefined) throw new Error('the day has no card')
    const place = { moved_to_at: new Date(Date.parse(result.occurred_at)).toISOString(), moved_to_index: result.sort_index + 0.5 }
    const moved = day.map((one) => (one.id === 'trade' ? { ...one, ...place } : one))
    expect(walkOrder(moved, 'oldest')).toEqual(['note', 'result', 'trade', 'live', 'deeper'])
    expect(walkOrder(moved, 'newest')).toEqual(['trade', 'live', 'deeper', 'result', 'note'])
  })

  it('steps one card either way, and nowhere past either end', () => {
    const order = walkOrder(day, 'oldest')
    expect(walkStep(order, 'trade', 1)).toBe('live')
    expect(walkStep(order, 'deeper', 1)).toBe('note')
    expect(walkStep(order, 'note', -1)).toBe('deeper')
    expect([walkStep(order, 'trade', -1), walkStep(order, 'result', 1), walkStep(order, 'gone', 1)]).toEqual([null, null, null])
  })
})

describe('markRange — a selection as a run of the text', () => {
  const text = 'مارکت یک کف 👍 بالاتر'

  it('puts a backwards selection right and keeps it inside the text', () => {
    expect(markRange(text, 8, 3)).toEqual({ start: 3, end: 8 })
    expect(markRange(text, -4, 400)).toEqual({ start: 0, end: text.length })
  })

  it('widens an end that falls inside an emoji, so no mark cuts one in two', () => {
    const emoji = text.indexOf('👍')
    expect(markRange(text, emoji + 1, emoji + 1 + 1)).toEqual({ start: emoji, end: emoji + 2 })
  })

  it('is nothing for an empty selection', () => {
    expect(markRange(text, 4, 4)).toBeNull()
  })
})

/**
 * UX-12 item 4 (D-1112). Red-proofs, each against this file alone: a smaller size offered AT the small width; the step
 * taken by the key and not by the direction; the step wrapping at an end; a key that is no arrow taken; the press's name
 * the same in both sizes; a picture with no smaller size left a press.
 */
describe('a picture’s sizes and its walk, on the read screen', () => {
  it('a press makes it smaller, and a second gives it back — and does nothing to a picture with no smaller size', () => {
    expect([nextSize('default', true), nextSize('small', true)]).toEqual(['small', 'default'])
    expect([nextSize('default', false), nextSize('small', false)]).toEqual(['default', 'small'])
  })

  it('offers a smaller size only to a picture drawn wider than it — and to none while the small size is not measured', () => {
    expect([offersSmaller(693, 540), offersSmaller(541, 540), offersSmaller(540, 540), offersSmaller(360, 540), offersSmaller(693, 0)]).toEqual([true, true, false, false, false])
  })

  it('the arrow toward the end edge is the next picture, in either direction, and neither passes an end', () => {
    expect(pictureStep(0, 3, 'ArrowRight', 'ltr')).toBe(1)
    expect(pictureStep(1, 3, 'ArrowLeft', 'ltr')).toBe(0)
    expect(pictureStep(0, 3, 'ArrowLeft', 'rtl')).toBe(1)
    expect(pictureStep(1, 3, 'ArrowRight', 'rtl')).toBe(0)
    expect([pictureStep(2, 3, 'ArrowRight', 'ltr'), pictureStep(0, 3, 'ArrowLeft', 'ltr'), pictureStep(0, 1, 'ArrowLeft', 'rtl')]).toEqual([2, 0, 0])
  })

  it('takes no other key', () => {
    expect(['Escape', 'Enter', 'ArrowUp', 'ArrowDown', ' '].map((key) => pictureStep(1, 3, key, 'ltr'))).toEqual([null, null, null, null, null])
  })

  const draw = (size: 'default' | 'small', offered: boolean): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(ShotView, { at: 1, src: '/media/2026/12/x.png', size, offered, marked: false, onPress: () => undefined, onFull: () => undefined })))

  it('wears its number, and names its press by what it does and its icon by what it opens', () => {
    expect(draw('default', true)).toMatch(/<li[^>]*data-read-shot="1" data-size="default">/)
    expect(draw('default', true)).toContain('aria-label="Image 2 · Smaller"')
    expect(draw('small', true)).toContain('aria-label="Image 2 · Normal size"')
    expect(draw('small', true)).toContain('data-size="small"')
    expect(draw('default', true)).toMatch(/aria-hidden="true" data-shot-number="true">Image 2</)
    expect(draw('default', true)).toMatch(/<button data-read-full="1"[^>]*aria-label="Full screen" data-icon="expand"/)
  })

  it('with no smaller size, is a picture: named, and no press of it', () => {
    const plain = draw('default', false)
    expect(plain).toMatch(/<button type="button"[^>]*aria-label="Image 2" aria-disabled="true" tabindex="-1">/)
    expect(plain).not.toContain('data-offered')
    expect(draw('default', true)).toContain('data-offered=""')
    expect(draw('default', true)).not.toMatch(/aria-label="Image 2 [^"]*" aria-disabled/)
  })

  it('is drawn with its page, not as it is scrolled to — a link to it lands on it', () => {
    expect(draw('default', false)).not.toContain('loading="lazy"')
  })
})
