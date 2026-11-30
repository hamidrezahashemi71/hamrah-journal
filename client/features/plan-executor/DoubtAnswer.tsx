import { useId, useRef, useState } from 'react'

import type { DoubtLook } from '../../../shared/executor/plan-orders.ts'
import type { SettleSaid } from '../../../shared/schemas/exec-settle.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, TextInput, useToast } from '../../design/index.ts'
import { settleSaid } from './api.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import styles from './PlanExecutor.module.css'
import { ticketDigits } from './settleWatch.ts'

/**
 * **His word on a send MetaTrader answered unclearly** (EXEC-SENT-1, D-1106; his ruling of 2026-11-25 14:37) — the doubt's two
 * presses, «در متاتریدر هست» and «در متاتریدر نیست», under its sentence: on the card's line (`line`) and under the send
 * dialog's S7 row (`row`, with the sentence that asks). Presses of the `line` size: the sentence's own type, no box.
 *
 * - **«نیست»** is one press. **«هست»** opens, in place, the order's number as MetaTrader lists it — digits only, left to right —
 *   and «ثبت»; Enter records, Esc or «انصراف» closes it and the dialog around it stays (its Esc is taken).
 * - **409 `settled`** — the journal had settled it: a toast, and the day is read again. **409 `not-a-candidate`**: under the
 *   field when he typed a number; a toast for «نیست». A failure is the server's sentence in a toast (D-818).
 * - **Another card holds the order** (V7): no press can be recorded — what it says is that card's to settle first (string 13).
 */
export function DoubtAnswer({ order, look, place, onSaid }: { readonly order: string; readonly look: DoubtLook | null; readonly place: 'line' | 'row'; readonly onSaid: () => void }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const say = useToast()
  const [typing, setTyping] = useState(false)
  const [number, setNumber] = useState('')
  const [wrong, setWrong] = useState(false)
  const [busy, setBusy] = useState(false)
  const there = useRef<HTMLButtonElement>(null)
  // One word at a time: `busy` shuts the presses only at the next render, and a double press would be told the journal settled it.
  const telling = useRef(false)
  const id = useId()

  const close = (): void => {
    setTyping(false)
    setNumber('')
    setWrong(false)
    there.current?.focus()
  }
  const tell = async (said: SettleSaid): Promise<void> => {
    if (telling.current) return
    telling.current = true
    setBusy(true)
    try {
      const answer = await settleSaid(order, said)
      const key = `executor-settle-${order}`
      if (answer === 'settled') say({ key, tone: 'info', text: words.settle.already })
      if (answer === 'not-a-candidate' && said.said === 'PLACED') setWrong(true)
      if (answer === 'not-a-candidate' && said.said === 'NOT_PLACED') say({ key, tone: 'error', text: words.settle.notAsRead })
      onSaid()
    } catch (cause) {
      say({ key: `executor-settle-${order}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      telling.current = false
      setBusy(false)
    }
  }
  const record = (): void => { if (number !== '' && !busy) void tell({ said: 'PLACED', ticket: `ORDER:${number}` }) }

  const kind = place === 'row' ? `${styles.doubt} ${styles.doubtRow}` : styles.doubt
  if (look?.held != null) return <p className={kind} data-doubt-held>{words.settle.held(look.held.order, look.held.card)}</p>
  return (
    // `data-own-click`: a press that misses, between the two, is not a click on the card — it opens nothing (`cardClick.ts`).
    <div className={kind} data-doubt-answer={order} data-own-click>
      {place === 'row' && <span className={styles.doubtAsk}>{words.settle.ask}</span>}
      <Button ref={there} size="line" variant="ghost" disabled={busy} aria-expanded={typing} data-doubt-there onClick={() => { setTyping(true) }}>{words.settle.there}</Button>
      <Button size="line" variant="ghost" disabled={busy} data-doubt-not-there onClick={() => { void tell({ said: 'NOT_PLACED' }) }}>{words.settle.notThere}</Button>
      {typing && (
        <div
          className={styles.ticket} data-doubt-ticket
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
            if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); record() }
          }}
        >
          <label htmlFor={id}>{words.settle.ticket}</label>
          <span className={styles.ticketBox}>
            <TextInput id={id} dir="ltr" inputMode="numeric" autoComplete="off" autoFocus value={number} invalid={wrong} aria-describedby={wrong ? `${id}-wrong` : undefined}
              onChange={(event) => { setNumber(ticketDigits(event.target.value)); setWrong(false) }} />
          </span>
          <Button size="line" variant="ghost" disabled={busy || number === ''} data-doubt-record onClick={record}>{words.settle.record}</Button>
          <Button size="line" variant="ghost" data-doubt-cancel onClick={close}>{words.cancel}</Button>
          {wrong && <p className={styles.error} id={`${id}-wrong`} role="alert">{words.settle.notThatOrder}</p>}
        </div>
      )}
    </div>
  )
}
