import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { MistakeSuspect } from '../../../../../../shared/mistakes/suspects/index.ts'
import type { Language } from '../../../../../app/language.ts'
import { LanguageContext } from '../../../../../app/locale/useWords.ts'
import { SuggestionLine, type SuggestionLayout } from './MistakeSuggestion.tsx'
import { acceptPatch, ANSWERS_KEY, NO_ANSWERS, pendingOf, readAnswers, withAnswer, writeAnswers } from './suggestionAnswers.ts'
import { isHeld, NO_HOLDS, withHold, withoutHold } from './tagHolds.ts'

/**
 * **A suggested mistake on the #trade card** (SMB7-A, D-928). No DOM layer here (D-034): what a press sends and what is
 * remembered are pure functions, and the row is markup.
 *
 * Red-proofs, each run against this file alone: the patch built from the suggestion alone (his other tags dropped);
 * `pendingOf` not filtered by card (a «نه» on one trade silencing another); `readAnswers` without its try (a corrupt
 * store throwing); a hold read by card alone, never let go by the re-read — each turned a case below red.
 */
const chase: MistakeSuspect = { card_id: 'trade-1', mistake: 'CHASED', evidence: { rule: 'CHASE', atr_multiple_hundredths: 210, k_hundredths: 50 } }
const widened: MistakeSuspect = { card_id: 'trade-1', mistake: 'MOVED_STOP', evidence: { rule: 'STOP_WIDENED', widened_steps: 2 } }
const other: MistakeSuspect = { ...chase, card_id: 'trade-2' }

const store = (initial: Record<string, string> = {}) => {
  const items = new Map(Object.entries(initial))
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) }, items }
}
const refusing = { getItem: (): string | null => { throw new Error('denied') }, setItem: (): void => { throw new Error('denied') } }

describe('his press', () => {
  it('accept is the card’s ordinary save: exactly `mistake_tags`, his tags and this one, in the registry’s order', () => {
    expect(acceptPatch({ mistake_tags: ['REVENGE'] }, 'CHASED')).toEqual({ mistake_tags: ['CHASED', 'REVENGE'] })
    expect(acceptPatch({ mistake_tags: null }, 'MOVED_STOP')).toEqual({ mistake_tags: ['MOVED_STOP'] })
    expect(Object.keys(acceptPatch({ mistake_tags: null }, 'CHASED'))).toEqual(['mistake_tags'])
  })

  it('an answer is per card and per tag: «نه» on one trade leaves the other asked, and its other tag too', () => {
    const answered = withAnswer(NO_ANSWERS, 'trade-1', 'CHASED')
    expect(pendingOf([chase, widened, other], 'trade-1', answered)).toEqual([widened])
    expect(pendingOf([chase, widened, other], 'trade-2', answered)).toEqual([other])
    expect(withAnswer(answered, 'trade-1', 'CHASED')).toBe(answered)
  })

  it('remembered across a reload: written, read back, never asked again', () => {
    const browser = store()
    writeAnswers(() => browser, withAnswer(withAnswer(NO_ANSWERS, 'trade-1', 'CHASED'), 'trade-1', 'MOVED_STOP'))
    expect(browser.items.get(ANSWERS_KEY)).toBe('{"trade-1":["CHASED","MOVED_STOP"]}')
    expect(pendingOf([chase, widened], 'trade-1', readAnswers(() => browser))).toEqual([])
  })

  it('a refused, empty or corrupt store never throws, and reads as nothing answered — the suggestion is still shown', () => {
    expect(readAnswers(() => refusing)).toBe(NO_ANSWERS)
    expect(() => { writeAnswers(() => refusing, withAnswer(NO_ANSWERS, 'trade-1', 'CHASED')) }).not.toThrow()
    expect(readAnswers(() => store())).toBe(NO_ANSWERS)
    expect(readAnswers(() => store({ [ANSWERS_KEY]: '{not json' }))).toBe(NO_ANSWERS)
    expect(readAnswers(() => store({ [ANSWERS_KEY]: '{"trade-1":["NOT_A_TAG"]}' }))).toBe(NO_ANSWERS)
    expect(pendingOf([chase], 'trade-1', readAnswers(() => refusing))).toEqual([chase])
  })
})

describe('a one-press tag holds its card until the re-read (m3)', () => {
  const card = { id: 'trade-1', updated_at: '2026-11-03T10:40:00.000+03:30' }

  it('held at the card as drawn; the re-read that brings it back changed lets every press go again', () => {
    const held = withHold(NO_HOLDS, card)
    expect(isHeld(held, card)).toBe(true)
    expect(isHeld(held, { ...card, updated_at: '2026-11-03T10:40:02.000+03:30' })).toBe(false)
    expect(isHeld(held, { ...card, id: 'trade-2' })).toBe(false)
  })

  it('a failed save lets go at once', () => {
    expect(isHeld(withoutHold(withHold(NO_HOLDS, card), card.id), card)).toBe(false)
  })
})

/** A markup's words, its tags gone — where a figure is isolated (BIDI-1) the sentence still reads as it did. */
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')
const html = (suspect: MistakeSuspect, layout: SuggestionLayout, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(SuggestionLine, { suspect, layout, busy: false, onAccept: () => undefined, onDismiss: () => undefined })))

describe('the suggestion row', () => {
  it('folded: one line — the tag as a question and the two presses, no evidence', () => {
    const markup = html(chase, 'folded')
    expect(markup).toContain('aria-label="اشتباه پیشنهادی"')
    expect(markup).toContain('data-mistake-suggestion="CHASED"')
    expect(markup).toContain('ورود با تعقیب قیمت؟')
    expect(markup).toContain('ثبت این اشتباه')
    expect(markup).toContain('>نه<')
    expect(markup).not.toContain('ATR')
  })

  it('full: the evidence follows, in the plan form’s figures', () => {
    expect(html(chase, 'full')).toContain('ورود 2.10×ATR فراتر از سطح پلن (مرز 0.50×ATR)')
    expect(html(widened, 'full')).toContain('حد ضرر 2 بار گشاد شد')
    expect(html(widened, 'full', 'en')).toContain('The stop widened 2×')
    const early: MistakeSuspect = { card_id: 'trade-1', mistake: 'EXITED_EARLY', evidence: { rule: 'EARLY_EXIT', aim: 'TARGET', aim_r_hundredths: 227 } }
    expect(html(early, 'full')).toContain('خروج زودهنگام؟')
    // The R isolated left to right in the Farsi line (BIDI-1, D-1157): its words read as before, the figure in its `bdi`.
    const followed = html({ ...early, evidence: { rule: 'EARLY_EXIT', aim: 'FOLLOW_MARK', aim_r_hundredths: 150 } }, 'full')
    expect(text(html(early, 'full'))).toContain('خروج دستی؛ بعد از خروج، پلن به هدفش رسید (2.27R)')
    expect(text(followed)).toContain('بعد از خروج، پلن به 1.50R رسید')
    expect(html(early, 'full')).toContain('<bdi dir="ltr">2.27R</bdi>')
    expect(followed).toContain('<bdi dir="ltr">1.50R</bdi>')
    expect(html(chase, 'full', 'en')).toContain('Record this mistake')
  })
})
