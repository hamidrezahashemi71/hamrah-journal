import { useDirection } from '@radix-ui/react-direction'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { currentContext } from '../../../shared/day-context/alignment.ts'
import { prepAccountOf } from '../../../shared/prep/account.ts'
import type { DayRoutineRow } from '../../../shared/schemas/day-routine.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { useToast } from '../../design/index.ts'
import { makeMorningCard } from '../ai-chat/api.ts'
import { morningRefusalText } from '../ai-chat/box.ts'
import { AI_CHAT_WORDS } from '../ai-chat/locale/index.ts'
import { isBareKey } from '../cards/keymap.ts'
import { setDayContext } from '../day-context/api.ts'
import { useDayContext } from '../day-context/useDayContext.ts'
import { MoodControl } from '../day-mood/MoodControl.tsx'
import { useDayMoods } from '../day-mood/useDayMoods.ts'
import { readGuardSettings } from '../live-guard/api.ts'
import { useDayGuard } from '../live-guard/dayGuard.tsx'
import { confirmPrep } from '../prep/api.ts'
import { PREP_WORDS } from '../prep/locale/index.ts'
import { PrepLevels } from '../prep/PrepLevels.tsx'
import { backArrowOf } from '../trade-context/flow.ts'
import { finishRoutine, writeNoTradeLine } from './api.ts'
import { choose, finishOf, minutesText, routineKeyOf, settle, SILENCE_SECONDS, silenceLeft, stepBack, stepForward, type RoutineEffect, type RoutineState, type StepFacts } from './flow.ts'
import { accountLineOf, newsTextOf, planCount } from './lines.ts'
import { ROUTINE_WORDS } from './locale/index.ts'
import type { RoutineDayProps } from './RoutineRow.tsx'
import { BeforeChartStep, MorningStep, RoutineFrame, ScenariosStep, SilenceStep, StructureStep } from './RoutineSteps.tsx'
import { proposedOf, structureScreen } from './structure.ts'

/** "Now", every second while the five minutes run — and not at all otherwise. */
function useEverySecond(active: boolean): number {
  const [nowMs, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    const timer = window.setInterval(() => { setNow(Date.now()) }, 1000)
    return () => { window.clearInterval(timer) }
  }, [active])
  return nowMs
}

/**
 * **The flow, open** (SMB7-C, S3, S5) — the step on screen, the writes his presses ask for (`flow.ts`'s effects, sent here
 * and handed back to `settle`), its keys, and the five minutes' clock. Mounted only while drawn; the place it is at is
 * `RoutineRow`'s, so a dialog opened over the day — a level's «ساخت #plan» — hides it and gives it back unchanged.
 */
export function RoutineFlow({ accountId, day, currency, news, prep, cards, instruments, onPlan, state, update, row, onLater, onFinished }: RoutineDayProps & {
  state: RoutineState; update: (next: RoutineState) => void; row: DayRoutineRow | null; onLater: () => void; onFinished: () => void
}) {
  const words = useWords(ROUTINE_WORDS)
  const prepWords = useWords(PREP_WORDS)
  const ai = useWords(AI_CHAT_WORDS)
  const direction = useDirection() === 'rtl' ? 'rtl' : 'ltr'
  const say = useToast()
  const calls = useDayContext(accountId, day)
  const settings = useResource((signal) => readGuardSettings(accountId, signal), [accountId], { refetch: 'on-day-change' })
  const status = useDayGuard()?.alerts.data?.guard ?? null
  const [saving, setSaving] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const slide = useRef<HTMLDivElement>(null)
  const finishing = useRef(false)

  // Into the step on «شروع آیین» — the keys are the flow's from the first press.
  useEffect(() => { slide.current?.focus() }, [])

  const [prepCard] = Object.entries(prep ?? {}).sort(([, a], [, b]) => (a.symbol < b.symbol ? -1 : 1))
  const prepView = prepCard?.[1] ?? null
  const called = currentContext(calls.data?.rows ?? [])?.context ?? null
  const proposal = calls.data?.proposal ?? null
  const facts: StepFacts = { proposed: proposedOf(prepView, called, proposal), called, prepUnconfirmed: prepView !== null && prepView.confirmed_at === null, noTradeWritten: row?.no_trade_card_id != null }

  const silent = state.step === 4
  const nowMs = useEverySecond(silent)
  useEffect(() => { if (silent && state.silenceFrom === null) update({ ...state, silenceFrom: nowIsoWithOffset() }) })
  const left = state.silenceFrom === null ? SILENCE_SECONDS : silenceLeft(state.silenceFrom, nowMs)

  async function run(effect: RoutineEffect): Promise<void> {
    setSaving(true)
    try {
      if (effect.type === 'STRUCTURE') {
        if (effect.call !== null) {
          // The day's symbol's call (DAY-SYMBOLS-1, D-1216); an account that defines none takes no call — said, never dropped.
          const symbol = calls.data?.symbols[0]
          if (symbol === undefined) throw new Error('no symbol to call the structure of')
          await setDayContext(accountId, day, { context: effect.call, note: '', source: 'OWNER', symbol })
        }
        if (effect.confirmPrep && prepView !== null) await confirmPrep(prepView.run_id, accountId)
        update(settle(state, effect))
      } else if (effect.type === 'NO_TRADE') {
        await writeNoTradeLine(accountId, day, effect.body)
        say({ key: 'routine', tone: 'success', text: words.noTradeSaved })
        update(settle(state, effect))
      } else if (effect.type === 'MORNING') {
        const outcome = await makeMorningCard(accountId)
        setRefusal(outcome.state === 'made' ? null : morningRefusalText(outcome.refusal, ai))
        if (outcome.state === 'made') {
          say({ key: 'routine', tone: 'success', text: words.morning.made })
          update(settle(state, effect))
        }
      } else {
        await finishRoutine(accountId, day, { skipped_steps: [...effect.skipped], strength: effect.strength })
        say({ key: 'routine', tone: 'success', text: words.saved })
        onFinished()
      }
    } catch {
      finishing.current = false
      say({ key: 'routine', tone: 'error', text: words.saveError }) // his place stays, and so does the step (UX rule 4)
    }
    setSaving(false)
  }

  // The five minutes ran out on screen: the finish, once — the silence not skipped.
  useEffect(() => {
    if (!silent || left > 0 || finishing.current) return
    finishing.current = true
    void run(finishOf(state, false))
  })

  const press = (n: 1 | 2 | 3): void => {
    if (saving) return
    const next = choose(state, facts, n)
    if (next.effect === null) update(next.state)
    else void run(next.effect)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    // A key from a menu drawn elsewhere (the mood's) is not the flow's, though React hands it up the tree.
    if (!isBareKey(event) || !(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return
    const key = routineKeyOf({ key: event.key, code: event.code, target: event.target instanceof HTMLElement ? event.target : null }, direction)
    if (key === null) return
    event.preventDefault()
    event.stopPropagation()
    if (key.type === 'later') onLater()
    else if (key.type === 'back') update(stepBack(state, facts))
    else if (key.type === 'forward') update(stepForward(state, facts))
    else press(key.n)
  }

  const screen = structureScreen(state.sub, { prep: prepView, called, proposal, proposed: facts.proposed, strength: state.strength }, words, prepWords)
  const body = [
    () => <BeforeChart accountId={accountId} day={day} identity={settings.data?.identity_text ?? null} account={accountLineOf(status === null ? null : prepAccountOf(status, accountId), currency, words)} news={newsTextOf(news, words)} onSeen={() => { press(1) }} />,
    () => <StructureStep lines={screen.lines} choices={screen.choices} saving={saving} onChoose={press} />,
    () => (
      <ScenariosStep words={words} plans={planCount(cards ?? [])} line={state.line} written={facts.noTradeWritten} saving={saving} onLine={(line) => { update({ ...state, line }) }} onWrite={() => { press(1) }}
        levels={prepCard === undefined ? null : <PrepLevels cardId={prepCard[0]} accountId={accountId} view={prepCard[1]} instruments={instruments} onPlan={onPlan} />} />
    ),
    () => <MorningStep words={words} refusal={refusal} making={saving} onChoose={press} />,
    () => <SilenceStep words={words} left={minutesText(left)} saving={saving} onChoose={press} />,
  ][state.step]
  return (
    <RoutineFrame words={words} step={state.step} back={backArrowOf(direction)} slideRef={slide} onKeyDown={onKeyDown} onLater={onLater}>
      {body?.()}
    </RoutineFrame>
  )
}

/** Step 0, with the mood read only once it is on screen — the offer row asks the journal for nothing of it. */
function BeforeChart({ accountId, day, identity, account, news, onSeen }: { accountId: string; day: string; identity: string | null; account: ReactNode; news: readonly string[]; onSeen: () => void }) {
  const words = useWords(ROUTINE_WORDS)
  const moods = useDayMoods(accountId, day)
  return <BeforeChartStep words={words} identity={identity} account={account} news={news} mood={<MoodControl accountId={accountId} day={day} moods={moods} />} onSeen={onSeen} />
}
