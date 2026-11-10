import { useEffect, useRef, useState } from 'react'

import type { NewsDay } from '../../../shared/news/news-days.ts'
import type { PrepCardView } from '../../../shared/prep/view.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useDialogOpen } from '../../app/dialogOpen.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { readRoutine } from './api.ts'
import { draftKeyOf, freshRoutine, readDraft, routineDraw, writeDraft, type RoutineState } from './flow.ts'
import { deadlineText, doneText } from './lines.ts'
import { ROUTINE_WORDS } from './locale/index.ts'
import { RoutineFlow } from './RoutineFlow.tsx'
import { RoutineDone, RoutineOffer, RoutineReserved } from './RoutineSteps.tsx'

/** The place another day keeps for the row (D-638) — from here too, so the day's panel names one module. */
export { RoutineReserved }

const storage = () => window.localStorage

/** What today's tab hands the routine: the day, and what it already holds — its news, prep cards and cards. */
export interface RoutineDayProps {
  readonly accountId: string
  readonly day: string
  readonly currency: string
  readonly news: NewsDay | undefined
  /** The day read's prep cards, by card id (PREP-1). */
  readonly prep: Readonly<Record<string, PrepCardView>> | undefined
  readonly cards: readonly Card[] | undefined
  readonly instruments: readonly Instrument[]
  /** «ساخت #plan»'s way into the plan form; absent where none can open. */
  readonly onPlan: ((seed: CardSeed) => void) | undefined
}

/**
 * **«آیین پیش‌بازار» at the top of today's tab** (SMB7-C, S1–S5; the owner's SMB7 item 6). Offered as one quiet row on
 * the broker day's first open — **never opened by itself**: only «شروع آیین» opens it — and **not drawn at all while a
 * dialog of the journal is open** (the #plan form a level's «ساخت #plan» opens, «ارسال», the calculator; S5, D-921):
 * its place is kept here, above the hide, so the flow comes back where he left it. Esc folds it back to the row with
 * his place kept in this browser (UX rule 4); its end writes the day's one routine row. Never a gate: nothing waits on it.
 * A finished routine is one quiet line. The day that takes no routine (a clock never measured, the simulator), and
 * every other day (`RoutineReserved`), keeps the row's place empty — the cards start at one height on every day (D-638).
 */
export function RoutineRow(props: RoutineDayProps) {
  const { accountId, day } = props
  const words = useWords(ROUTINE_WORDS)
  const key = draftKeyOf(accountId, day)
  const routine = useResource((signal) => readRoutine(accountId, day, signal), [accountId, day], { refetch: 'on-day-change' })
  const busy = useDialogOpen()
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<RoutineState>(() => readDraft(storage, key) ?? freshRoutine(words.scenarios.linePrefill))
  const start = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // Back to «ادامهٔ آیین» on Esc — the keyboard is never left on nothing.
  useEffect(() => {
    if (!open && wasOpen.current) start.current?.focus()
    wasOpen.current = open
  }, [open])

  const row = routine.data?.row ?? null
  const draw = routineDraw({ view: routine.data === null ? null : { refused: routine.data.refused, finished: row?.finished_at != null }, busy, open })
  if (draw === 'NOTHING') return <RoutineReserved />
  if (draw === 'DONE' && row !== null) return <RoutineDone text={doneText(row, words)} />

  const update = (next: RoutineState): void => {
    setState(next)
    writeDraft(storage, key, next)
  }
  if (draw === 'OFFER') {
    return <RoutineOffer words={words} deadline={deadlineText(words)} resumable={state.seen} startRef={start} onStart={() => { setOpen(true) }} />
  }
  return (
    <RoutineFlow {...props} state={state} update={update} row={row} onLater={() => { setOpen(false) }}
      onFinished={() => { writeDraft(storage, key, null); setState(freshRoutine(words.scenarios.linePrefill)); setOpen(false) }} />
  )
}
