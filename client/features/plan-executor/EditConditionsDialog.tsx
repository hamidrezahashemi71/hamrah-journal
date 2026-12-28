import { useEffect, useRef, useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { SendConditions } from '../../../shared/schemas/exec-send.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { formatMinor } from '../../../shared/money.ts'
import { refusalWordsOf } from '../../../shared/executor/refusal-words.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog, useToast } from '../../design/index.ts'
import { useCardFormSupply } from '../cards/CardFormSupply.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { isSim } from '../sim/simClock.ts'
import { GateLine } from '../sizing/GateLine.tsx'
import { readReplacePreview, replaceOrder, type Preflight, type ReplaceAnswer } from './api.ts'
import { CancelConditions } from './CancelConditions.tsx'
import { conditionsOf, draftOfOrder, draftProblems, sameConditions, type ConditionsDraft } from './conditions.ts'
import { gateText } from './gateText.ts'
import type en from './locale/en.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'
import { SETTLE_REFRESH_MS } from './useSettleWatch.ts'

/** How long after his last key the dialog reads his conditions again — the send dialog's own pause. */
const CONDITIONS_READ_MS = 300

type Words = typeof en

/** What an answer that sent nothing leaves — said in the dialog, which stays open (D-818: a state, not a toast). */
function outcomeText(answer: Exclude<ReplaceAnswer, { outcome: 'sent' } | { outcome: 'refused' }>, words: Words): string {
  if (answer.outcome === 'second-refused') return words.edit.secondRefused
  if (answer.outcome === 'filled') return words.edit.filled
  if (answer.outcome === 'no-answer') return words.edit.noAnswer
  if (answer.outcome === 'no-read') return words.edit.noRead
  if (answer.outcome === 'not-live') return words.edit.notLive
  if (answer.outcome === 'cancel-refused') return words.edit.cancelRefused(refusalWordsOf(answer.code, answer.retcode, words))
  return words.edit.notSent
}

/**
 * **«تغییر شرط‌های لغو» — a live order's cancel time and cancel price, changed by one press** (UX-11 item 11, his ruling of
 * 2026-11-19 13:20; UX-11A2, D-1036). Opened from the line that says how the order's time is kept. The same two fields
 * and the same refusals as the send dialog (`CancelConditions`), opened on the order's own conditions; the gates that
 * would refuse the send in its place, each by its words. One line says what the press does and what is left if its
 * second half is refused. The press cancels the order and sends the same plan again — both on the server (`replace.ts`),
 * up to 30 seconds; the dialog says so while it waits, and Esc or × then ask first (the server finishes either way).
 * Sent: a toast, and the card's line shows the new order. Anything else: its sentence here, and nothing more is sent.
 */
export function EditConditionsDialog({ plan, order, initial, onClose }: {
  readonly plan: Card; readonly order: ExecutorOrder
  /** Where the draft opens — the order's own conditions by default; the plan's own, from its «لغو ساختاری» line (PLAN-CANCEL-1A). */
  readonly initial?: ConditionsDraft
  readonly onClose: () => void
}) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const moods = useWords(DAY_MOOD_WORDS).names
  const { currency, setReplacing } = usePlanExecutor()
  const supply = useCardFormSupply()
  const say = useToast()
  const [draft, setDraft] = useState<ConditionsDraft>(() => initial ?? draftOfOrder(order))
  const [preflight, setPreflight] = useState<Preflight | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reads, setReads] = useState(0)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<string | null>(null)
  // The first read at once, then a moment after his last key — the send dialog's rhythm.
  const first = useRef(true)
  const priceScale = definitionFor(supply.instruments, plan.symbol)?.price_scale ?? null
  const askable = draftProblems(draft, priceScale).length === 0
  const asked = JSON.stringify(conditionsOf(draft))
  const unchanged = sameConditions(draft, draftOfOrder(order), priceScale)

  useEffect(() => {
    if (!askable || outcome !== null) return undefined
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      readReplacePreview(order.id, JSON.parse(asked) as SendConditions, abort.signal).then(
        (answer) => { setLoadError(null); setPreflight(answer) },
        (cause: unknown) => { if (!abort.signal.aborted) setLoadError(cause instanceof Error ? cause.message : String(cause)) },
      )
    }, first.current ? 0 : CONDITIONS_READ_MS)
    first.current = false
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [order.id, asked, askable, outcome, reads])

  // An alternative's end not read yet (S7, D-1273) passes by itself: read again as the send dialog does, until it has.
  const unread = !busy && outcome === null && preflight?.verdict.rows.find((row) => row.gate === 'S7')?.reason.key === 'sibling-unread'
  useEffect(() => {
    if (!unread) return undefined
    const timer = window.setInterval(() => { setReads((n) => n + 1) }, SETTLE_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [unread])

  // While the server cancels and sends again, this dialog speaks for the order's cancel; the primary's watch is quiet (EXEC-CANCEL-1).
  useEffect(() => {
    if (!busy) return undefined
    setReplacing(order.id, true)
    return () => { setReplacing(order.id, false) }
  }, [busy, order.id, setReplacing])

  const press = async (): Promise<void> => {
    setBusy(true)
    try {
      const answer = await replaceOrder(order.id, conditionsOf(draft))
      if (answer.outcome === 'sent') {
        say({ key: `executor-replace-${plan.id}`, tone: 'success', text: words.edit.sent })
        onClose()
        return
      }
      if (answer.outcome === 'refused') {
        if (answer.refusal !== null && preflight !== null) setPreflight({ ...preflight, ...answer.refusal })
        return
      }
      if (answer.outcome === 'second-refused' && preflight !== null) setPreflight({ ...preflight, verdict: answer.verdict, conditions: answer.conditions })
      setOutcome(outcomeText(answer, words))
    } catch (cause) {
      say({ key: `executor-replace-${plan.id}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }

  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const failing = preflight?.verdict.rows.filter((row) => !row.pass) ?? []
  const sendable = askable && !unchanged && outcome === null && preflight?.verdict.sendable === true && preflight.conditions.sendable
  return (
    <Dialog
      open title={words.edit.open} dirty={() => busy} onClose={onClose}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{words.cancel}</Button>
          <Button variant="primary" disabled={!sendable || busy} data-executor-replace onClick={() => { void press() }}>{words.edit.press}</Button>
        </>
      )}
    >
      <p className={styles.muted} data-executor-replace-line>{words.edit.line}</p>
      <CancelConditions draft={draft} onChange={setDraft} verdict={preflight?.conditions ?? null} priceScale={priceScale} priceOffered={!isSim()} />
      {/* The gates that would refuse the send in its place — the send dialog's words, ✖ only: the rest are as they were. */}
      {failing.map((row) => (
        <GateLine key={row.gate} mark="shut" gate={{ attribute: 'data-send-gate', value: row.gate }}>
          {gateText(row.reason, words, money, (mood) => moods[mood as keyof typeof moods])}
        </GateLine>
      ))}
      {busy && <p className={styles.muted} role="status" data-executor-replace-working>{words.edit.working}</p>}
      {outcome !== null && <p className={styles.error} role="alert" data-executor-replace-outcome>{outcome}</p>}
      {loadError !== null && <p className={styles.error} role="alert">{loadError}</p>}
    </Dialog>
  )
}
