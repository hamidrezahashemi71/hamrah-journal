import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { AfterResultFact } from '../../../shared/schemas/after-result.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { AfterResultLine, UnansweredResults } from './AfterResultLine.tsx'
import { AfterResultHostContext } from './facts.ts'
import type { Screen } from './flow.ts'
import { AFTER_RESULT_WORDS } from './locale/index.ts'
import { QuestionScreen, WarningScreen } from './QuestionViews.tsx'

/**
 * **The questions after a result as markup** (HOUG-1, D-1024; no DOM layer here, D-034): one question per screen with
 * both counters and every answer's key and words; the warning naming what is left; the line under a closing result with
 * «پاسخ دادن» only while today's dialog asks it; the strip row only while something is left. Red-proof, against this
 * file alone: the trigger part drawn whatever `trigger_asked` says — "omits the trigger where it is not asked" red.
 */
const html = (element: ReactElement, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const fa = wordsFor(AFTER_RESULT_WORDS, 'fa')
const moodFa = wordsFor(DAY_MOOD_WORDS, 'fa')
const noop = (): void => undefined

const fact = (id: string, over: Partial<AfterResultFact> = {}): AfterResultFact => ({
  result_card_id: id, trade_card_id: `t-${id}`, day: '2026-11-19', closed_at: '2026-11-19T10:00:00+03:30',
  symbol: 'XAUUSD', direction: 'LONG', setup_id: null, mood: null, adherence: null, trigger: null, trigger_asked: true, ...over,
})
const screen = (question: Screen['question']): Screen => ({ fact: fact('r1'), question, result: 1, results: 2, step: 1, steps: 3 })
const hosted = (pending: AfterResultFact[], element: ReactElement): ReactElement =>
  createElement(AfterResultHostContext, { value: { pending, openOver: noop } }, element)

describe('a question on its screen', () => {
  it('asks the mood with both counters, eight answers each with its key and its words, and the keys line', () => {
    const markup = html(createElement(QuestionScreen, { words: fa, moodWords: moodFa, screen: screen('mood'), saving: false, onAnswer: noop }))
    expect(markup).toContain('نتیجهٔ 1 از 2 · سؤال 1 از 3')
    expect(markup).toContain('حالت الان؟')
    expect(markup.match(/data-after-result-choice=/g)).toHaveLength(8)
    expect(markup).toContain(moodFa.names.TIRED)
    expect(markup).toContain('1–8 پاسخ · Esc بستن')
  })

  it('asks «طبق پلن؟» with three answers, and what brought him in with six', () => {
    const adherence = html(createElement(QuestionScreen, { words: fa, moodWords: moodFa, screen: screen('adherence'), saving: false, onAnswer: noop }))
    expect(adherence).toContain('طبق پلن؟')
    expect(adherence.match(/data-after-result-choice=/g)).toHaveLength(3)
    const trigger = html(createElement(QuestionScreen, { words: fa, moodWords: moodFa, screen: screen('trigger'), saving: false, onAnswer: noop }))
    expect(trigger).toContain('چه چیزی مرا وارد کرد؟')
    for (const answer of ['کسالت', 'جبران ضرر', 'حرکتی که از دست رفت', 'ترس از پس دادن سود', 'انتظار طولانی', 'ستاپ واضح']) expect(trigger).toContain(answer)
  })
})

describe('the warning', () => {
  it('names each question left, how many later results still ask, and when they come back', () => {
    const markup = html(createElement(WarningScreen, { words: fa, unanswered: { questions: ['adherence', 'trigger'], more: 1 } }))
    expect(markup).toContain('بی‌پاسخ می‌ماند:')
    expect(markup).toContain('<li data-after-result-unanswered="adherence">طبق پلن</li>')
    expect(markup).toContain('<li data-after-result-unanswered="trigger">چه چیزی مرا وارد کرد</li>')
    expect(markup).toContain('و 1 نتیجهٔ دیگر')
    expect(markup).toContain('پس از «پایان روز» دوباره پرسیده می‌شود.')
  })
})

describe('under a closing result', () => {
  it('shows his answers, a dash where none, and «پاسخ دادن» while today’s dialog still asks it', () => {
    const asked = fact('r1', { mood: 'TIRED', adherence: 'NO' })
    const markup = html(hosted([asked], createElement(AfterResultLine, { fact: asked })))
    expect(markup).toContain(moodFa.names.TIRED)
    expect(markup).toContain('طبق پلن: نه')
    expect(markup).toContain('ورود: —')
    expect(markup).toContain('>پاسخ دادن</button>')
  })

  it('offers no press once nothing is asked of it — and omits the trigger where it is not asked', () => {
    const done = fact('r1', { mood: 'CALM', adherence: 'YES', trigger_asked: false })
    const markup = html(hosted([], createElement(AfterResultLine, { fact: done })))
    expect(markup).not.toContain('</button>')
    expect(markup).not.toContain('data-after-result-answer="trigger"')
  })
})

describe('under «روز تمام شد»', () => {
  it('counts what is left and opens it again — and is not drawn with nothing left', () => {
    expect(html(hosted([fact('r1'), fact('r2')], createElement(UnansweredResults)))).toContain('پاسخ‌های مانده: 2 نتیجه')
    expect(html(hosted([], createElement(UnansweredResults)))).toBe('')
  })
})
