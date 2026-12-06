import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext } from '../../app/locale/useWords.ts'
import { WhenLine } from './CardWhenFields.tsx'
import { openingOf, SMALL_WINDOW, SMALL_WINDOW_QUERY, whenPairs, whenShown } from './smallWindow.ts'

/**
 * **In a small window the text is the main box** (UX-13 item 11-1, his Q2 = B; D-1172). Small is under 900 px wide or under
 * 800 px high — 1280 × 720, where every e2e runs, is one. For the #note and the #analysis the day and time fold to ONE line
 * that carries what it folds (data-integrity-reviewer's MAJOR 2 on the plan); a press opens the boxes in place, a refused
 * time opens them by itself, and once open they stay open. The layout itself is the browser's: `form-room.spec.ts`.
 */
describe('a small window', () => {
  it('is under 900 px wide or under 800 px high — one constant, one query', () => {
    expect(SMALL_WINDOW).toEqual({ width: 900, height: 800 })
    expect(SMALL_WINDOW_QUERY).toBe('(width < 900px), (height < 800px)')
  })
})

describe('the day and time of a form whose text comes first', () => {
  it('fold to one line until something opens them — and only where the text comes first', () => {
    expect(whenShown(true, null)).toBe('folded')
    expect(whenShown(true, 'press')).toBe('open')
    expect(whenShown(true, 'refusal')).toBe('open')
    expect(whenShown(false, null), 'a #plan, a #trade — or a large window').toBe('open')
  })

  it('open by themselves on a refused time, and stay open once opened — a box he is correcting never folds away', () => {
    expect(openingOf(null, null)).toBeNull()
    expect(openingOf(null, 'Enter a time as HH:MM — got "99:99"')).toBe('refusal')
    expect(openingOf('refusal', null), 'the refusal answered').toBe('refusal')
    expect(openingOf('press', 'Enter a time as HH:MM — got "99:99"')).toBe('press')
    expect(openingOf('press', null)).toBe('press')
  })

  it('carry what they fold: Day and Time — and «Happened on» beside Day whenever the card has an instant', () => {
    const words = { day: 'Day', happenedOn: 'Happened on', time: 'Time' }
    expect(whenPairs(words, '2026-12-06', null, '14:30')).toEqual([['Day', '2026-12-06'], ['Time', '14:30']])
    expect(whenPairs(words, '2026-12-06', '2026-12-05', '23:40')).toEqual([['Day', '2026-12-06'], ['Happened on', '2026-12-05'], ['Time', '23:40']])
  })
})

describe('the folded line', () => {
  const line = (language: 'en' | 'fa', instantDate: string | null): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(WhenLine, { day: '2026-12-06', instantDate, time: '14:30', onOpen: () => undefined })))

  it('is labelled values, each left to right, and one press that opens them — no box hidden behind it', () => {
    const html = line('en', '2026-12-05')
    expect(html).toContain('data-when-folded')
    expect(html).toContain('data-small-order="text-first"')
    for (const [name, value] of [['Day', '2026-12-06'], ['Happened on', '2026-12-05'], ['Time', '14:30']]) {
      expect(html).toContain(`<dt>${String(name)}</dt><dd dir="ltr">${String(value)}</dd>`)
    }
    expect(html).toMatch(/<button[^>]*data-when-change[^>]*>Change the day and time<\/button>/)
    // A hidden `required` box would refuse a save he cannot see: none is drawn while the line is folded.
    expect(html).not.toMatch(/<input/)
  })

  it('a new card has no instant yet, and the line says so by leaving «Happened on» out', () => {
    expect(line('en', null)).not.toContain('Happened on')
  })

  it('in Farsi: «روز», «ساعت», «زمان وقوع» and «تغییر روز و ساعت», the figures still left to right', () => {
    const html = line('fa', '2026-12-05')
    for (const [name, value] of [['روز', '2026-12-06'], ['زمان وقوع', '2026-12-05'], ['ساعت', '14:30']]) {
      expect(html).toContain(`<dt>${String(name)}</dt><dd dir="ltr">${String(value)}</dd>`)
    }
    expect(html).toContain('تغییر روز و ساعت')
  })
})
