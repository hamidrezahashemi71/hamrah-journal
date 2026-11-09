import type { KeyboardEventHandler, Ref } from 'react'

import { CONTEXT_ANSWERS, CONTEXT_QUESTIONS, type ContextAnswer, type ContextAnswers } from '../../../shared/schemas/trade-context.ts'
import type { Words } from '../../app/locale/words.ts'
import { Button } from '../../design/index.ts'
import { OWN_KEYS_ATTRIBUTE } from '../cards/keymap.ts'
import { lineOf, QUESTION_COUNT, type Flow } from './flow.ts'
import { ANSWER_GLYPH, QUESTION_GLYPH } from './glyphs.ts'
import type en from './locale/en.ts'
import styles from './ContextAsk.module.css'

/**
 * **What the five context questions draw, with no state of their own** (SMB7-B, D-936) — so the static-markup tests
 * render exactly what the card shows. Inline, under the card: never a modal (S5). Both parts are their own click
 * (`data-own-click`): a press in their padding never opens the read screen behind them (READ-1).
 */
type ContextWords = Words<typeof en>

/** **The offer** — one calm row: what it is, «شروع» (or «ادامه» over a draft), and «رد کردن» for all of the rest. */
export function OfferRow({ words, resumable, saving, startRef, onStart, onSkip }: {
  words: ContextWords; resumable: boolean; saving: boolean; startRef?: Ref<HTMLButtonElement>; onStart: () => void; onSkip: () => void
}) {
  return (
    <div className={styles.offer} role="group" aria-label={words.offer} data-trade-context="offer" data-own-click>
      <span className={styles.offerText}>{words.offer}</span>
      <Button {...(startRef === undefined ? {} : { ref: startRef })} variant="primary" size="sm" disabled={saving} onClick={onStart} data-trade-context-start>
        {resumable ? words.resume : words.start}
      </Button>
      <Button variant="ghost" size="sm" disabled={saving} onClick={onSkip} data-trade-context-skip>{words.skip}</Button>
    </div>
  )
}

/**
 * **One question on its screen** (P4) — «سؤال 2 از 5», the question at the large size, its three answers with their keys;
 * an answer he gave before stepping back is pressed. The part answers its own keys (`OWN_KEYS_ATTRIBUTE`): the day's
 * 1 / 2 / 3 and arrows stand aside while the focus is in it.
 */
export function QuestionSlide({ words, flow, back, saving, slideRef, onKeyDown, onAnswer, onSkip }: {
  words: ContextWords; flow: Flow; back: string; saving: boolean; slideRef?: Ref<HTMLDivElement>; onKeyDown?: KeyboardEventHandler<HTMLDivElement>
  onAnswer: (value: ContextAnswer) => void; onSkip: () => void
}) {
  const question = CONTEXT_QUESTIONS[flow.index] ?? 'strength'
  const chosen = flow.answers[flow.index] ?? null
  const ownsKeys = { [OWN_KEYS_ATTRIBUTE]: '' }
  return (
    <div ref={slideRef} tabIndex={-1} className={styles.slide} role="group" aria-label={words.offer} onKeyDown={onKeyDown}
      data-trade-context="asking" data-trade-context-question={question} data-own-click {...ownsKeys}>
      <p className={styles.progress}>{words.progress(flow.index + 1, QUESTION_COUNT)}</p>
      <p className={styles.question}>
        <span className={styles.glyph} aria-hidden="true">{QUESTION_GLYPH[question]}</span>
        {words.questions[question].ask}
      </p>
      <div className={styles.answers}>
        {CONTEXT_ANSWERS.map((value, index) => (
          <button key={value} type="button" className={styles.answer} aria-pressed={chosen === value} disabled={saving}
            onClick={() => { onAnswer(value) }} data-trade-context-answer={value}>
            <span className={styles.key} aria-hidden="true">{index + 1}</span>
            <span aria-hidden="true">{ANSWER_GLYPH[value]}</span>
            <span>{words.answers[value]}</span>
          </button>
        ))}
      </div>
      <div className={styles.foot}>
        <span>{words.keys(back)}</span>
        <Button variant="ghost" size="sm" disabled={saving} onClick={onSkip} data-trade-context-skip>{words.skip}</Button>
      </div>
    </div>
  )
}

/** **The card's one read-only line**, once the five are written (`lineOf`). */
export function ContextLineText({ words, answers }: { words: ContextWords; answers: ContextAnswers }) {
  return <p className={styles.line} data-trade-context-line>{lineOf(answers, words)}</p>
}
