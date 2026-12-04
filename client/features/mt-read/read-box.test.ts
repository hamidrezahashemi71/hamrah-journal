import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext } from '../../app/locale/useWords.ts'
import type { Language } from '../../app/language.ts'
import type { ReadState } from './freshness.ts'
import { UNKNOWN_CHANGE, type DayChange, type LastChange } from './lastChange.ts'
import { MtReadBox } from './MtReadBox.tsx'
import { MtReadLine } from './MtReadLine.tsx'
import { MtReadContext } from './MtReadScope.tsx'

/**
 * **«آخرین خواندن از متاتریدر», drawn** (GUARD-BOX-1 §2.6; D-1143) — static markup, as every component test here (D-034):
 * the box in the start column and the line in the guard's now, from one read. A read that is not fresh is NEVER in the
 * fresh ink — the warning rust with its ⚠, named; the silence in the warning ink with the last answer seen; the guard's own
 * words while it reads no account of his; nothing with the guard off; no press to read again (none drawn, not a disabled
 * one — Q1 = A); no change line at all until the day in hand is known to be his. Red-proofs, against this file alone: a
 * stale read drawn in the fresh ink; its mark dropped; a press drawn; an unknown day said as «no change today».
 */
const AT = '2026-12-04T15:26:05+03:30'
const CHANGE: LastChange = { time: '14:22', number: 3, what: 'fill', cardId: 'trade-3' }
const KNOWN: DayChange = { known: true, last: CHANGE }
const NO_CHANGE: DayChange = { known: true, last: null }

function drawn(component: typeof MtReadBox | typeof MtReadLine, read: ReadState | null, change: DayChange = KNOWN, language: Language = 'en'): string {
  const host: ReactNode = component === MtReadBox
    ? createElement(MtReadBox, { quiet: createElement('span', { 'data-quiet-slot': '' }, 'Starting'), onGo: () => undefined })
    : createElement(MtReadLine)
  const inScope = read === null ? host : createElement(MtReadContext.Provider, { value: { read, change } }, host)
  return renderToStaticMarkup(createElement(LanguageContext.Provider, { value: language }, inScope))
}
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')

const FRESH: ReadState = { shows: 'read', at: AT, fresh: true, ageMs: 3_400 }
const STALE: ReadState = { shows: 'read', at: AT, fresh: false, ageMs: 21_000 }
const WOKE: ReadState = { shows: 'read', at: AT, fresh: false, ageMs: null }

describe('the box', () => {
  it('fresh: the time prominent in the ordinary ink, its age faint beside it, the last change a press to its card', () => {
    const box = drawn(MtReadBox, FRESH)
    expect(box).toContain('data-mt-read="box"')
    expect(box).toContain('data-mt-read-state="fresh"')
    expect(text(box)).toBe('Last read from MetaTrader15:26:05 3 s agoLast change 14:22 · #03 filled')
    expect(box).toMatch(/class="_time_\w+ _fresh_\w+" data-mt-read-time="true"><bdi dir="ltr">15:26:05<\/bdi>/)
    expect(box).not.toContain('data-mt-read-mark')
    expect(box).toMatch(/<button type="button" class="[^"]*" title="Today’s fills, closes and stop or target moves" data-mt-read-change="fill">/)
  })

  it('stale — past 20 s — is never in the fresh ink: the time and its age in the warning rust, with ⚠ named', () => {
    for (const read of [STALE, WOKE]) {
      const box = drawn(MtReadBox, read)
      expect(box).toContain('data-mt-read-state="stale"')
      expect(box).not.toContain('_fresh_')
      expect(box).toMatch(/class="_time_\w+ _stale_\w+" data-mt-read-time="true">/)
      expect(box).toContain('aria-label="not current"')
      expect(box).toContain('data-mt-read-mark="true"')
    }
    expect(drawn(MtReadBox, STALE)).toMatch(/<span class="_stale_\w+" data-mt-read-age="true">/)
    expect(text(drawn(MtReadBox, STALE))).toContain('21 s ago')
    // Not seen since the page woke: no age is said at all, only the time in the warning ink.
    expect(drawn(MtReadBox, WOKE)).not.toContain('data-mt-read-age')
  })

  it('a stale read minutes old says its age in minutes', () => {
    expect(text(drawn(MtReadBox, { ...STALE, ageMs: 5 * 60_000 + 3_000 }))).toContain('5 min ago')
  })

  it('silent: «MetaTrader is not answering» in the warning ink, the last answer this visit saw faint after it', () => {
    const box = drawn(MtReadBox, { shows: 'silent', lastAnswerAt: '2026-12-04T15:20:11+03:30' })
    expect(box).toContain('data-mt-read-state="silent"')
    expect(box).toMatch(/<span class="_silent_\w+" data-mt-read-silent="true">MetaTrader is not answering<\/span>/)
    expect(text(box)).toContain('last answer 15:20:11')
    expect(box).not.toContain('data-mt-read-time')
    expect(drawn(MtReadBox, { shows: 'silent', lastAnswerAt: null })).not.toContain('data-mt-read-last-answer')
  })

  it('quiet: the guard\'s own words, handed in — no time, no age', () => {
    const box = drawn(MtReadBox, { shows: 'quiet' })
    expect(box).toContain('data-mt-read-state="quiet"')
    expect(box).toContain('data-quiet-slot')
    expect(box).not.toContain('data-mt-read-time')
  })

  it('nothing with the guard off, nothing outside a day panel', () => {
    expect(drawn(MtReadBox, { shows: 'none' })).toBe('')
    expect(drawn(MtReadBox, null)).toBe('')
  })

  it('no change today: said, with what it covers as its tooltip — not a press', () => {
    const box = drawn(MtReadBox, FRESH, NO_CHANGE)
    expect(box).toContain('data-mt-read-change="none"')
    expect(text(box)).toContain('No change today')
    expect(box).not.toContain('<button')
  })

  it('says no change line at all until the day in hand is known to be his — never «no change today» over a read not his', () => {
    for (const read of [FRESH, STALE, { shows: 'silent', lastAnswerAt: AT } as const, { shows: 'quiet' } as const]) {
      const box = drawn(MtReadBox, read, UNKNOWN_CHANGE)
      expect(box).toContain('data-mt-read="box"')
      expect(box).not.toContain('data-mt-read-change')
      expect(text(box)).not.toContain('No change today')
      expect(box).not.toContain('<button')
    }
    expect(text(drawn(MtReadBox, FRESH, UNKNOWN_CHANGE))).toBe('Last read from MetaTrader15:26:05 3 s ago')
  })

  it('draws ONE press — the last change — and none to read again (Q1 = A: none drawn, not a disabled one)', () => {
    for (const read of [FRESH, STALE, { shows: 'silent', lastAnswerAt: AT } as const, { shows: 'quiet' } as const]) {
      const box = drawn(MtReadBox, read)
      expect([...box.matchAll(/<button/g)]).toHaveLength(1)
      expect(box).not.toContain('disabled')
    }
  })

  it('in Farsi: his words, each figure isolated', () => {
    const box = drawn(MtReadBox, FRESH, KNOWN, 'fa')
    expect(text(box)).toBe('آخرین خواندن از متاتریدر15:26:05 3 ثانیه پیشآخرین تغییر 14:22 · #03 پر شد')
    expect(box).toContain('<bdi dir="ltr">3</bdi> ثانیه پیش')
    expect(box).toContain('<bdi dir="ltr">14:22</bdi> · <bdi dir="ltr">#03</bdi> پر شد')
    expect(text(drawn(MtReadBox, { shows: 'silent', lastAnswerAt: AT }, NO_CHANGE, 'fa'))).toContain('متاتریدر جواب نمی‌دهد آخرین پاسخ 15:26:05')
  })
})

describe('the line in the guard\'s now', () => {
  it('is the same read in one line, its last change text — never a press', () => {
    const line = drawn(MtReadLine, FRESH)
    expect(line).toContain('data-mt-read="line"')
    expect(text(line)).toBe('Last read from MetaTrader 15:26:05 3 s ago Last change 14:22 · #03 filled')
    expect(line).not.toContain('<button')
  })

  it('a stale read is never in the fresh ink here either', () => {
    const line = drawn(MtReadLine, STALE)
    expect(line).toContain('data-mt-read-state="stale"')
    expect(line).not.toContain('_fresh_')
    expect(line).toContain('aria-label="not current"')
  })

  it('says the silence, and nothing while quiet or off — the now\'s own sentence says what the guard is doing', () => {
    expect(text(drawn(MtReadLine, { shows: 'silent', lastAnswerAt: null }))).toContain('MetaTrader is not answering')
    expect(drawn(MtReadLine, { shows: 'quiet' })).toBe('')
    expect(drawn(MtReadLine, { shows: 'none' })).toBe('')
  })

  it('says no change at all until the day in hand is known to be his', () => {
    const line = drawn(MtReadLine, FRESH, UNKNOWN_CHANGE)
    expect(text(line)).toBe('Last read from MetaTrader 15:26:05 3 s ago')
    expect(line).not.toContain('data-mt-read-change')
    expect(text(drawn(MtReadLine, FRESH, NO_CHANGE))).toBe('Last read from MetaTrader 15:26:05 3 s ago No change today')
  })
})
