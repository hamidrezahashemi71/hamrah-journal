import type { EntryTrigger } from '../../../../shared/schemas/entry-trigger.ts'
import type { AfterResultQuestion } from '../../../../shared/schemas/after-result.ts'
import type { PlanAdherence } from '../../../../shared/schemas/trade-review.ts'

/**
 * **The questions after a result** (HOUG-1 items 1 + 6, D-1024) — `FARSI_COPY_REVIEW.md` §133, APPROVED 2026-11-20. «حالت الان؟»'s
 * question and the eight moods are the day-mood's own words (§73, §79); «طبق پلن؟» and the trigger's six answers are
 * the brief's. Times stay Latin digits.
 */
const en = {
  /** The dialog's title, before the result's own line. */
  title: 'After the result',
  /** The result's one line in the title: its time, side and symbol. */
  side: { LONG: 'buy', SHORT: 'sell' },
  progress: (result: number, results: number, question: number, questions: number): string =>
    `Result ${String(result)} of ${String(results)} · Question ${String(question)} of ${String(questions)}`,
  questions: {
    adherence: 'As planned?',
    trigger: 'What brought me in?',
  },
  /** Each question's short name — the warning's list and the line under the result. */
  short: { mood: 'mood', adherence: 'as planned', trigger: 'what brought me in' } satisfies Record<AfterResultQuestion, string>,
  adherence: { YES: 'Yes', PARTLY: 'Partly', NO: 'No' } satisfies Record<PlanAdherence, string>,
  trigger: {
    BOREDOM: 'Boredom',
    RECOVER_LOSS: 'Recovering a loss',
    MISSED_MOVE: 'A move I missed',
    FEAR_GIVING_BACK: 'Fear of giving back profit',
    LONG_WAIT: 'A long wait',
    CLEAR_SETUP: 'A clear setup',
  } satisfies Record<EntryTrigger, string>,
  keys: (count: number): string => `1–${String(count)} answer · Esc close`,
  /** UX-12 item 8 (§149): the trades one screen answers — every answer goes to each — and the press to ask each alone. */
  group: {
    count: (trades: number): string => `${String(trades)} trades`,
    split: 'Answer each separately',
  },
  /** The warning, inside the same dialog (P4): what closing now leaves unanswered. */
  warning: {
    title: 'Left unanswered:',
    more: (results: number): string => (results === 1 ? 'and 1 more result' : `and ${String(results)} more results`),
    later: 'They are asked again once you end the day.',
    keepAnswering: 'Keep answering',
    close: 'Close without answering',
  },
  saveError: 'Not saved — try again.',
  /** The line under a closing result, once answered (or with a dash where not). */
  line: {
    mood: 'Mood:',
    adherence: 'As planned:',
    trigger: 'Reason for entry:',
    answer: 'Answer',
  },
  /** The strip row under the ended day's line: what was left after the dialog closed. */
  strip: {
    count: (results: number): string => (results === 1 ? 'Answers left: 1 result' : `Answers left: ${String(results)} results`),
    answer: 'Answer',
  },
}

export default en
