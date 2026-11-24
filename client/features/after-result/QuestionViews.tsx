import type { ReactNode, Ref } from 'react'

import type { AfterResultFact, AfterResultQuestion } from '../../../shared/schemas/after-result.ts'
import type { Mood } from '../../../shared/schemas/day-mood.ts'
import type { EntryTrigger } from '../../../shared/schemas/entry-trigger.ts'
import type { PlanAdherence } from '../../../shared/schemas/trade-review.ts'
import type { Words } from '../../app/locale/words.ts'
import { Button } from '../../design/index.ts'
import type moodEn from '../day-mood/locale/en.ts'
import { MoodIcon } from '../day-mood/moods.tsx'
import { CHOICES, type Screen } from './flow.ts'
import type en from './locale/en.ts'
import styles from './AfterResult.module.css'

/**
 * **What the questions after a result draw, with no state of their own** (HOUG-1, D-1024) — so the static-markup tests
 * render exactly what he sees. Every answer is its key, its words and (a mood) its icon: never a glyph alone (law 1).
 */
export type AfterWords = Words<typeof en>

/** What stands for an answer not given — a mark, not a word, the same in both languages. */
const UNANSWERED = '—'
export type MoodWords = Words<typeof moodEn>

interface Choice {
  readonly value: string
  readonly label: ReactNode
}

/** Each question's answers, in the order of their keys, as he reads them. */
export function choicesOf(question: AfterResultQuestion, words: AfterWords, moodWords: MoodWords): Choice[] {
  if (question === 'mood') return CHOICES.mood.map((mood: Mood) => ({ value: mood, label: <><MoodIcon mood={mood} /> {moodWords.names[mood]}</> }))
  if (question === 'adherence') return CHOICES.adherence.map((value: PlanAdherence) => ({ value, label: words.adherence[value] }))
  return CHOICES.trigger.map((value: EntryTrigger) => ({ value, label: words.trigger[value] }))
}

const questionText = (question: AfterResultQuestion, words: AfterWords, moodWords: MoodWords): string =>
  question === 'mood' ? moodWords.afterResult : words.questions[question]

/** The trades one screen answers, as he reads them: each one's close (HH:MM:SS) and its lots, or null without them. */
export type GroupLine = readonly { readonly time: string; readonly lots: string | null }[]

/**
 * **One question on its screen** (P4) — both counters, the question at the large size, the answers with their keys. A
 * screen for two or more trades (UX-12 item 8, D-1094) names them under the counters — «2 معامله · 13:09:06 0.08 ·
 * 13:09:11 0.09», Latin tabular — with one quiet «جدا پاسخ می‌دهم» to ask each on its own.
 */
export function QuestionScreen({ words, moodWords, screen, saving, onAnswer, group = null, onSplit, firstAnswer }: {
  words: AfterWords; moodWords: MoodWords; screen: Screen; saving: boolean; onAnswer: (value: string) => void
  group?: GroupLine | null; onSplit?: (() => void) | undefined
  /** The first answer's button — where the dialog puts the focus on each screen, so a digit is always heard (D-1099). */
  firstAnswer?: Ref<HTMLButtonElement> | undefined
}) {
  const choices = choicesOf(screen.question, words, moodWords)
  return (
    <div className={styles.screen} data-after-result="asking" data-after-result-question={screen.question}>
      <p className={styles.progress}>{words.progress(screen.result, screen.results, screen.step, screen.steps)}</p>
      {group !== null && (
        <p className={styles.group} data-after-result-group={group.length}>
          <span>{words.group.count(group.length)}</span>
          {group.map((trade, index) => (
            <span key={index}>{' · '}<bdi dir="ltr" className="tabular">{trade.lots === null ? trade.time : `${trade.time} ${trade.lots}`}</bdi></span>
          ))}
          {onSplit !== undefined && (
            <Button size="sm" variant="ghost" disabled={saving} onClick={onSplit} data-after-result-split>{words.group.split}</Button>
          )}
        </p>
      )}
      <p className={styles.question}>{questionText(screen.question, words, moodWords)}</p>
      <div className={styles.answers} role="group" aria-label={questionText(screen.question, words, moodWords)}>
        {choices.map((choice, index) => (
          <button key={choice.value} ref={index === 0 ? firstAnswer : undefined} type="button" className={styles.answer} disabled={saving} onClick={() => { onAnswer(choice.value) }}
            data-after-result-choice={choice.value}>
            <span className={styles.key} aria-hidden="true">{index + 1}</span>
            <span>{choice.label}</span>
          </button>
        ))}
      </div>
      <p className={styles.keys}>{words.keys(choices.length)}</p>
    </div>
  )
}

/** **The warning, in the same dialog** (P4, his Q1): what closing now leaves unanswered — named, never only counted. */
export function WarningScreen({ words, unanswered }: { words: AfterWords; unanswered: { readonly questions: readonly AfterResultQuestion[]; readonly more: number } }) {
  return (
    <div className={styles.warning} data-after-result="warning">
      <p className={styles.warningTitle}>{words.warning.title}</p>
      <ul className={styles.unanswered}>
        {unanswered.questions.map((question) => <li key={question} data-after-result-unanswered={question}>{words.short[question]}</li>)}
      </ul>
      {unanswered.more > 0 && <p className={styles.note}>{words.warning.more(unanswered.more)}</p>}
      <p className={styles.note}>{words.warning.later}</p>
    </div>
  )
}

/**
 * **The line under a closing result** (his Q2 (d)): what he answered, a dash for what he did not, the trigger only where
 * it is asked; «پاسخ دادن» while today's dialog would still ask it.
 */
export function AnswersLine({ words, moodWords, fact, onAnswer }: { words: AfterWords; moodWords: MoodWords; fact: AfterResultFact; onAnswer?: () => void }) {
  return (
    <div className={styles.line} data-after-result-line={fact.result_card_id} data-own-click>
      <span className={styles.part} data-after-result-answer="mood">
        {words.line.mood} {fact.mood === null ? UNANSWERED : <><MoodIcon mood={fact.mood} /> {moodWords.names[fact.mood]}</>}
      </span>
      <span className={styles.part} data-after-result-answer="adherence">
        {words.line.adherence} {fact.adherence === null ? UNANSWERED : words.adherence[fact.adherence]}
      </span>
      {fact.trigger_asked && (
        <span className={styles.part} data-after-result-answer="trigger">
          {words.line.trigger} {fact.trigger === null ? UNANSWERED : words.trigger[fact.trigger]}
        </span>
      )}
      {onAnswer !== undefined && <Button variant="ghost" size="sm" onClick={onAnswer} data-after-result-open>{words.line.answer}</Button>}
    </div>
  )
}

/** **The strip row under the ended day's line** (his Q2 (c)): how many results were left, and the press that asks again. */
export function StripRow({ words, count, onAnswer }: { words: AfterWords; count: number; onAnswer: () => void }) {
  return (
    <p className={styles.strip} data-after-result-strip>
      <span>{words.strip.count(count)}</span>
      <Button variant="secondary" size="sm" onClick={onAnswer} data-after-result-strip-open>{words.strip.answer}</Button>
    </p>
  )
}
