import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import type { AfterResultFact, AfterResultQuestion } from '../../../shared/schemas/after-result.ts'
import { MoodSchema } from '../../../shared/schemas/day-mood.ts'
import { EntryTriggerSchema } from '../../../shared/schemas/entry-trigger.ts'
import { PlanAdherenceSchema } from '../../../shared/schemas/trade-review.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog, useToast } from '../../design/index.ts'
import { formatScaled } from '../../../shared/price.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { setDayMood } from '../day-mood/api.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { answerAdherence, recordEntryTrigger } from './api.ts'
import { choiceOfKey, screenOf, unansweredOf, withArrivals, type Screen, type Written } from './flow.ts'
import { AFTER_RESULT_WORDS } from './locale/index.ts'
import { choicesOf, QuestionScreen, WarningScreen, type GroupLine } from './QuestionViews.tsx'

/**
 * **The dialog after a result** (HOUG-1 items 1 + 6 as amended; the owner's Q1 and Q2 of 2026-11-19, D-1024) — a standard
 * `Dialog`, one question per screen. Each press writes at once, where the answer is kept — the mood a `day_moods` row
 * (`from: 'result'`), «طبق پلن؟» into the trade's blank, the trigger once — and the next screen follows once it is
 * answered; a write that fails is an error toast, and the screen stays (UX rule 4). Results that arrive while it is open
 * join the end (newest last).
 *
 * **Esc and × turn it to the warning**, inside the same dialog (P4: never a modal over it): what closing leaves
 * unanswered, named; «بستن بدون پاسخ» holds the focus, so Enter closes — a send or a cancel is two keys away (his Q1).
 * Its close sets aside every result it held, for the day: they come back under «پایان روز». On the warning, Esc returns
 * to the questions, and no × is drawn (a × beside «بستن» would read as "yes, close" — the discard prompt's rule, D-574).
 */
export function AfterResultDialog({ accountId, queue, written, onWritten, onFinished, onSetAside }: {
  accountId: string; queue: readonly AfterResultFact[]; written: Written; onWritten: (tradeIds: readonly string[], question: AfterResultQuestion) => void
  onFinished: () => void; onSetAside: (resultIds: readonly string[]) => void
}) {
  const words = useWords(AFTER_RESULT_WORDS)
  const moodWords = useWords(DAY_MOOD_WORDS)
  const say = useToast()
  const [seen, setSeen] = useState<readonly AfterResultFact[]>(queue)
  const [warning, setWarning] = useState(false)
  const [saving, setSaving] = useState(false)
  // «جدا پاسخ می‌دهم» (UX-12 item 8): the units he split into their trades — the dialog's alone, never stored.
  const [split, setSplit] = useState<ReadonlySet<string>>(new Set())
  // A result that arrived while open joins the end — state adjusted while rendering, React's own pattern for it.
  const arrivals = withArrivals(seen, queue)
  if (arrivals.length !== seen.length) setSeen(arrivals)
  const screen = screenOf(seen, queue, written, split)
  const finished = screen === null
  useEffect(() => { if (finished) onFinished() }, [finished, onFinished])
  // **A digit answers every screen, not only the first** (BATCH 3 gate, D-1099): a press disables, then the next screen
  // unmounts, the button the focus was on — the focus falls to the page's body, where the dialog's keys never hear a digit.
  // So each new screen, the end of a write and the way back from the warning put it on the first answer. Here, not in the
  // screen: this effect runs after `Dialog`'s `showModal()`, so the first screen's focus is the first answer too — never
  // «جدا پاسخ می‌دهم», where Enter would split.
  const firstAnswer = useRef<HTMLButtonElement>(null)
  const at = screen === null ? null : `${String(screen.result)}|${String(screen.step)}|${screen.question}|${screen.unit.key}`
  useEffect(() => {
    if (at !== null && !saving && !warning) firstAnswer.current?.focus()
  }, [at, saving, warning])
  if (screen === null) return null

  const answer = async (value: string): Promise<void> => {
    if (saving) return
    setSaving(true)
    try {
      await writeAnswer(accountId, screen, value)
      onWritten(screen.question === 'mood' ? screen.unit.trades.map((trade) => trade.leg.trade_card_id) : screen.targets, screen.question)
    } catch {
      say({ key: 'after-result', tone: 'error', text: words.saveError })
    } finally {
      setSaving(false)
    }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>): void => {
    if (warning) return
    const choices = choicesOf(screen.question, words, moodWords)
    const index = choiceOfKey({ key: event.key, code: event.code }, choices.length)
    const choice = index === null ? undefined : choices[index]
    if (choice === undefined) return
    event.preventDefault()
    void answer(choice.value)
  }
  const closeUnanswered = (): void => {
    onSetAside(seen.map((fact) => fact.result_card_id))
    onFinished()
  }
  const { fact } = screen
  const side = fact.direction === null ? '' : ` · ${words.side[fact.direction]}`
  const label = `${words.title} · ${clockTime(fact.closed_at)}${side} · ${fact.symbol ?? ''}`
  return (
    <Dialog
      open label={label} size="standard" onKeyDown={onKeyDown} closeButton={warning ? 'none' : 'shown'}
      title={<>{words.title} · <bdi dir="ltr" className="tabular">{clockTime(fact.closed_at)}</bdi>{side} · <bdi dir="ltr">{fact.symbol ?? ''}</bdi></>}
      onClose={() => { setWarning((now) => !now) }}
      footer={warning ? (
        <>
          <Button variant="primary" onClick={() => { setWarning(false) }} data-after-result-keep>{words.warning.keepAnswering}</Button>
          <Button variant="secondary" autoFocus onClick={closeUnanswered} data-after-result-close>{words.warning.close}</Button>
        </>
      ) : undefined}
    >
      {warning
        ? <WarningScreen words={words} unanswered={unansweredOf(seen, queue, written, split)} />
        : <QuestionScreen words={words} moodWords={moodWords} screen={screen} saving={saving} onAnswer={(value) => { void answer(value) }}
            group={groupOf(screen)} onSplit={() => { setSplit(new Set([...split, screen.unit.key])) }} firstAnswer={firstAnswer} />}
    </Dialog>
  )
}

/** Lots are kept in hundredths: `8` is 0.08. */
const LOT_SCALE = 100

/**
 * **The trades a unit of two or more names on its screen** (UX-12 item 8): each one's own close, on his clock to the
 * second (the title's clock), and its lots — a netting leg settled with leg 1 takes the result's moment. Null for one.
 */
function groupOf(screen: Screen): GroupLine | null {
  const { trades } = screen.unit
  if (trades.length < 2) return null
  return trades.map((trade) => ({
    time: clockTimeSeconds(trade.leg.closed_at ?? trade.fact.closed_at),
    lots: trade.leg.volume_lots_hundredths === null ? null : formatScaled(trade.leg.volume_lots_hundredths, LOT_SCALE),
  }))
}

/**
 * One answer, written where it is kept — to every trade of the unit still waiting for it, in one request (UX-12 item 8):
 * the server judges them all and writes all or none. The value is one of the screen's own choices, parsed so its type is
 * the column's. The mood is the day's, once.
 */
async function writeAnswer(accountId: string, screen: Screen, value: string): Promise<void> {
  const { fact, question, request } = screen
  const [first = fact.trade_card_id, ...together] = request
  if (question === 'mood') await setDayMood(accountId, fact.day, { mood: MoodSchema.parse(value), note: '', from: 'result' })
  else if (question === 'adherence') await answerAdherence(first, PlanAdherenceSchema.parse(value), together)
  else await recordEntryTrigger(first, EntryTriggerSchema.parse(value), together)
}
