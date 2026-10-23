import { useEffect, useState } from 'react'

import type { SendVerdict } from '../../../shared/executor/send-gates.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog } from '../../design/index.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { GateLine } from '../sizing/GateLine.tsx'
import { readPreflight, sendPlan, type Preflight } from './api.ts'
import { gateText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'

/**
 * **«ارسال به متاتریدر»** on an open #plan (EXEC-1 item 4, spec §5) — drawn only while the account's switch is on. It
 * opens the confirm dialog; nothing is sent from the card itself. Nothing is ever sent automatically (E-1).
 */
export function SendButton({ planId }: { planId: string }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { enabled } = usePlanExecutor()
  const [open, setOpen] = useState(false)
  if (!enabled) return null
  return (
    <>
      <Button size="sm" variant="ghost" data-executor-send onClick={() => { setOpen(true) }}>{words.send}</Button>
      {open && <SendDialog planId={planId} onClose={() => { setOpen(false) }} />}
    </>
  )
}

/**
 * **The confirm dialog**: every number that will be sent, then every gate S1–S9 with ✓ or ✖ (spec §4.1). A ✖ keeps
 * «ارسال» disabled and writes nothing; the server judges every gate again at the press, so a row that turned red
 * while the dialog was open refuses the send and is redrawn. Nothing to lose by closing it, so it is never dirty.
 */
function SendDialog({ planId, onClose }: { planId: string; onClose: () => void }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const moods = useWords(DAY_MOOD_WORDS).names
  const { currency, changed } = usePlanExecutor()
  const [preflight, setPreflight] = useState<Preflight | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    readPreflight(planId).then((answer) => { if (live) setPreflight(answer) }, (cause: unknown) => { if (live) setError(cause instanceof Error ? cause.message : String(cause)) })
    return () => { live = false }
  }, [planId])

  const redraw = (verdict: SendVerdict | null): void => { if (verdict !== null && preflight !== null) setPreflight({ ...preflight, verdict }) }
  const send = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const outcome = await sendPlan(planId)
      if ('sent' in outcome) {
        changed()
        onClose()
      } else redraw(outcome.refused)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const preview = preflight?.preview
  const rows: readonly (readonly [string, string | null])[] = preview === undefined ? [] : [
    [words.rows.entry, preview.entry], [words.rows.sl, preview.sl], [words.rows.tp, preview.tp], [words.rows.lots, preview.lots],
    [words.rows.risk, preview.risk_minor === null ? null : words.riskValue(money(preview.risk_minor), preview.risk_pct_bp === null ? null : formatScaled(preview.risk_pct_bp, 100))],
    [words.rows.rr, preview.rr_hundredths === null ? null : formatScaled(preview.rr_hundredths, 100)],
    [words.rows.expires, preview.expires_broker === null ? null : words.expiresValue(preview.expires_broker.slice(11, 16))],
  ]
  const sendable = preflight?.verdict.sendable === true
  return (
    <Dialog
      open title={words.dialogTitle} onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{words.cancel}</Button>
          <Button variant="primary" disabled={!sendable || busy} data-executor-confirm onClick={() => { void send() }}>{words.confirm}</Button>
        </>
      }
    >
      {preflight === null && error === null && <p className={styles.muted}>{words.checking}</p>}
      {preview !== undefined && (
        <dl className={styles.numbers} data-executor-preview>
          {rows.map(([label, value]) => (
            <div key={label} className={styles.number}><dt>{label}</dt><dd dir="ltr">{value ?? words.unknown}</dd></div>
          ))}
        </dl>
      )}
      {preflight?.verdict.rows.map((row) => (
        <GateLine key={row.gate} mark={row.pass ? 'pass' : 'shut'} gate={{ attribute: 'data-send-gate', value: row.gate }}>
          {gateText(row.reason, words, money, (mood) => moods[mood as keyof typeof moods])}
        </GateLine>
      ))}
      {preflight !== null && !sendable && <p className={styles.muted} data-executor-blocked>{words.blocked}</p>}
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </Dialog>
  )
}
