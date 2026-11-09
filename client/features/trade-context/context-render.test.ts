import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { ROOT } from '../../../shared/source-files.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { OWN_KEYS_ATTRIBUTE } from '../cards/keymap.ts'
import { ContextAnswersContext } from './answers.ts'
import { ContextAsk, ContextLine } from './ContextAsk.tsx'
import { ContextLineText, OfferRow, QuestionSlide } from './ContextViews.tsx'
import { TRADE_CONTEXT_WORDS } from './locale/index.ts'

/**
 * **The five context questions as markup** (SMB7-B, D-936; no DOM layer here, D-034): the offer under an open trade —
 * and nothing under an old trade, a trade he typed, a #plan or a #live; one question per screen with its keys, marked
 * as answering its own; the card's one line, and nothing for a trade never asked. **Never a dialog** (S5): no part of
 * it is a `<dialog>`, and no file of the feature draws one. Red-proof, against this file alone: `ContextAsk` drawn
 * inside the shelf's `Dialog` — the "never a dialog" cases red.
 */
const html = (element: ReactElement, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const fa = wordsFor(TRADE_CONTEXT_WORDS, 'fa')
const noop = (): void => undefined

/** A card as the day read gives it — only the columns the questions read matter here. */
const card = (kind: string, over: Partial<Card> = {}): Card =>
  ({ id: '00000000-0000-4000-8000-00000000c0de', account_id: '00000000-0000-4000-8000-0000000000a1', kind, mt5_ticket: 'DEAL:8001', mt5_position_ticket: null, volume_lots_hundredths: 10, ...over }) as Card
const TRADE = getCardKind('TRADE').id
const ANSWERS = { fresh_move: 'NO', volume: 'YES', institutions: 'UNKNOWN', catalyst: 'SKIPPED', strength: 'SKIPPED' } as const

describe('under a card', () => {
  it('offers the five under an open trade MetaTrader holds — one calm row, «شروع» and «رد کردن»', () => {
    const markup = html(createElement(ContextAsk, { card: card(TRADE) }))
    expect(markup).toContain('data-trade-context="offer"')
    expect(markup).toContain('کانتکست این معامله — 5 سؤال')
    expect(markup).toContain('>شروع</button>')
    expect(markup).toContain('>رد کردن</button>')
    expect(markup).not.toContain('<dialog')
  })

  it('offers nothing under a trade he typed, a #plan or a #live — even one holding a ticket', () => {
    for (const one of [card(TRADE, { mt5_ticket: null }), card(getCardKind('PLAN').id), card(getCardKind('LIVE').id, { mt5_ticket: 'DEAL:8002' })]) {
      expect(html(createElement(ContextAsk, { card: one }))).toBe('')
    }
  })

  it('offers nothing once the five are written, and the card’s line says them', () => {
    const answered = createElement(ContextAnswersContext, { value: { [card(TRADE).id]: ANSWERS } }, createElement(ContextAsk, { card: card(TRADE) }), createElement(ContextLine, { cardId: card(TRADE).id }))
    const markup = html(answered)
    expect(markup).not.toContain('data-trade-context="offer"')
    expect(markup).toContain('data-trade-context-line')
    expect(markup).toContain('کانتکست: حرکت تازه خیر · حجم بله · پول نهادی نمی‌دانم · محرک رد شد · قدرت رد شد')
  })

  it('draws no line for a trade never asked — an old trade shows nothing', () => {
    expect(html(createElement(ContextLine, { cardId: card(TRADE).id }))).toBe('')
  })
})

describe('the parts', () => {
  it('the offer says «ادامه» over a draft', () => {
    const markup = html(createElement(OfferRow, { words: fa, resumable: true, saving: false, onStart: noop, onSkip: noop }))
    expect(markup).toContain('>ادامه</button>')
  })

  it('one question on its screen: «سؤال 2 از 5», his words, three answers with their keys, the pressed one he gave', () => {
    const markup = html(createElement(QuestionSlide, { words: fa, flow: { answers: ['YES', 'NO'], index: 1 }, back: '→', saving: false, onAnswer: noop, onSkip: noop }))
    expect(markup).toContain('سؤال 2 از 5')
    expect(markup).toContain('حجم معاملات در حال باز شدن است؟')
    expect(markup).not.toContain('روز دومِ یک حرکت')
    expect(markup).toContain('data-trade-context-answer="YES"')
    expect(markup).toContain('data-trade-context-answer="UNKNOWN"')
    expect(markup).toMatch(/aria-pressed="true"[^>]*data-trade-context-answer="NO"/)
    expect(markup).toContain('1 بله · 2 خیر · 3 نمی‌دانم · → قبلی · Esc بعداً')
    expect(markup).toContain(`${OWN_KEYS_ATTRIBUTE}=""`)
    expect(markup).toContain('data-own-click')
    expect(markup).not.toContain('<dialog')
  })

  it('the line in English too', () => {
    expect(html(createElement(ContextLineText, { words: wordsFor(TRADE_CONTEXT_WORDS, 'en'), answers: ANSWERS }), 'en'))
      .toContain('Context: fresh move no · volume yes · institutions don’t know · catalyst skipped · strength skipped')
  })
})

describe('never a modal in the trading moment (S5)', () => {
  it('no file of the feature draws a dialog', () => {
    for (const file of ['ContextAsk.tsx', 'ContextViews.tsx']) {
      const source = readFileSync(join(ROOT, 'client/features/trade-context', file), 'utf8')
      expect(source, file).not.toMatch(/<Dialog\b|<dialog\b|showModal/)
    }
  })

  /** The order he enters here is a dialog (D-921) — so "no dialog open" is "not during order entry" (`isDialogOpen`). */
  it.each([
    ['the #plan and #trade forms', 'client/features/cards/CardFormDialog.tsx'],
    ['«ارسال»', 'client/features/plan-executor/SendButton.tsx'],
    ['the calculator', 'client/features/calculator/ScratchCalculator.tsx'],
  ])('%s are drawn in the shelf’s Dialog', (_name, file) => {
    const source = readFileSync(join(ROOT, file), 'utf8')
    expect(source).toMatch(/import \{[^}]*\bDialog\b[^}]*\} from '[./]+design\/index\.ts'/)
    expect(source).toMatch(/<Dialog\b/)
  })
})
