import { useEffect, useEffectEvent, useRef } from 'react'

import type { BrokerClockNow } from '../../../../shared/schemas/broker-clock-now.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { localDay } from '../../../../shared/time.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { useToast } from '../../../design/index.ts'
import { brokerNowOf, isTypingIn, ownsKeys, type CardRow, type CardSeed } from '../../cards/index.ts'
import { usePlanBirth } from '../../day-pause/index.ts'
import { useSettingsLists } from '../../settings/index.ts'
import { readPlanDoors } from '../doors/api.ts'
import { ReadyRows } from '../inbox/ReadyRows.tsx'
import { SCAN_WORDS } from '../locale/index.ts'
import { isPagePaste, pasteAnswer } from './pasteAnswer.ts'

/** The pasted plan's own draft slot: a reload keeps what he typed, and only a paste of the same block brings it back. */
export const PASTE_SLOT = 'paste'

interface DayDoorsProps {
  readonly accountId: string
  readonly day: string
  readonly instruments: readonly Instrument[]
  /** The account's broker clock as the page has it; null while it is not read. */
  readonly clock: BrokerClockNow | null
  /** The seeded plan form (`usePlanFromCalculator`); absent while the balance is not read. */
  readonly onPlan: ((seed: CardSeed, slot?: string) => void) | undefined
  /** A new card on one row, handed down by the page: this module imports no form. */
  readonly Row: CardRow
}

/**
 * **«پلن از چت» on a day's page** (SCAN-2, D-1267, D-1271) — the module's one element there: the paste, and on today's page the plan
 * folder's ready rows. With a switch off, or its consent an older line's, or in the simulator, its half is nothing: no listener,
 * no read of the folder, and Ctrl+V is what it always was.
 */
export function DayDoors(props: DayDoorsProps) {
  const { data } = useResource((signal) => readPlanDoors(props.accountId, signal), [props.accountId])
  const today = props.day === localDay()
  return (
    <>
      {data?.enabled.pastes === true && <PlanPaste {...props} login={data.login} />}
      {data?.enabled.files === true && today && <PlanFiles {...props} login={data.login} />}
    </>
  )
}

/** **The plan folder's ready rows** (D-1271) — once the page has what a plan needs: its symbols, its balance and the broker's clock measured today. */
function PlanFiles({ accountId, day, instruments, clock, onPlan, login, Row }: DayDoorsProps & { readonly login: string | null }) {
  const paused = usePlanBirth(accountId)
  const { setups } = useSettingsLists()
  const now = new Date()
  const brokerNow = brokerNowOf(now, clock, { on: false, offset: null })
  if (onPlan === undefined || instruments.length === 0 || setups.length === 0 || brokerNow === null) return null
  return (
    <ReadyRows
      accountId={accountId} day={day} setups={setups} paused={paused} Row={Row} onForm={(seed) => { onPlan(seed, PASTE_SLOT) }}
      facts={{ instruments, setups, brokerNow, login, seenAt: now.toISOString() }}
    />
  )
}

/** **Ctrl+V on the page reads the clipboard inside that one event, and opens the plan form.** It draws nothing, saves nothing and sends nothing. */
function PlanPaste({ accountId, day, instruments, clock, onPlan, login }: DayDoorsProps & { readonly login: string | null }) {
  const words = useWords(SCAN_WORDS).paste
  const say = useToast()
  const paused = usePlanBirth(accountId)
  const { setups } = useSettingsLists()
  /** The paste before said why it opened nothing: that line may still be on screen, and the next form must not open beside it. */
  const refused = useRef(false)

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const text = event.clipboardData?.getData('text/plain') ?? ''
    const page = { hasOpen: (selector: string) => document.querySelector(selector) !== null, typing: isTypingIn(document.activeElement), ownKeys: ownsKeys(document.activeElement) }
    if (event.defaultPrevented || !isPagePaste(page, { text, files: event.clipboardData?.files.length ?? 0 })) return
    event.preventDefault()
    const now = new Date()
    // The doors are never open in the simulator, so the clock is always the real one.
    const answer = pasteAnswer(text, {
      isToday: day === localDay(now), paused, ready: onPlan !== undefined && instruments.length > 0 && setups.length > 0,
      facts: { instruments, setups, brokerNow: brokerNowOf(now, clock, { on: false, offset: null }), login, seenAt: now.toISOString() },
    })
    const saidBefore = refused.current
    refused.current = answer.say !== 'OPEN'
    if (answer.say === 'OPEN') {
      if (saidBefore) say({ key: 'plan-paste', tone: 'info', text: words.said.OPENED() })
      return onPlan?.(answer.seed, PASTE_SLOT)
    }
    const tone = answer.say === 'REFUSED' ? 'error' : 'info'
    say({ key: 'plan-paste', tone, text: answer.say === 'REFUSED' ? words.refused(answer.refusal) : answer.say === 'PAUSED' ? answer.line : words.said[answer.say]() })
  })

  useEffect(() => {
    const listener = (event: ClipboardEvent): void => { onPaste(event) }
    window.addEventListener('paste', listener)
    return () => { window.removeEventListener('paste', listener) }
  }, [])
  return null
}
