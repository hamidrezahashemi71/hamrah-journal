import { useState } from 'react'

import { DAY_END_NOTE_MAX, DAY_END_REASONS, type DayEndReason } from '../../../shared/schemas/day-end.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { Button, ChipGroup, Dialog, Field, IconButton, TextInput, useToast } from '../../design/index.ts'
import { DAY_RULES_CHANGED } from '../day-rules/index.ts'
import { endDay } from './api.ts'
import { DAY_END_WORDS } from './locale/index.ts'
import styles from './DayEnd.module.css'

/**
 * **«پایان روز» — the day's stop** (GREEN-3 D, JOURNAL_REVIEW §1 rule 4: «پایان روز، تصمیم است نه اتفاق»; PAUSE-1 §2.7, D-1123).
 * The filled square beside «مکث» (his words of 2026-11-25: "the day's end becomes a stop … and ALWAYS asks first"): a small
 * dialog that says exactly what ending does — how many of his pending orders the journal removes (E-6's own set, the
 * server's count), what is never touched, that no plan is sent for the rest of the day, that it cannot be undone today
 * (Q1 = B, his ruling of 2026-11-25 17:27), and that a pause ends with it — then why, in six chips, and one optional line.
 * **Enter never confirms**: the opening focus is the first chip, «پایان روز» stays shut until a reason is chosen, and it is
 * the danger press (it removes orders). On an ended day: why, and nothing to take it back with.
 * A press that fails says why in a toast (D-818); the dialog stays open with what he chose.
 */
export function DayEndButton({ accountId, ended, liveOrders, paused }: {
  accountId: string
  ended: DayRulesToday['day_end']
  /** `today`'s `live_orders` — the orders the journal removes on the stop (E-6's set, `awaitsDayGate`). */
  liveOrders: number
  /** A pause is in force — it ends with the stop. */
  paused: boolean
}) {
  const words = useWords(DAY_END_WORDS)
  const [open, setOpen] = useState(false)

  if (ended !== null) {
    return <span className={styles.ended} data-day-ended={ended.ended_by}>{words.ended(words.reasons[ended.ended_by])}</span>
  }
  const ask = (): void => {
    window.dispatchEvent(new Event(DAY_RULES_CHANGED)) // the count read again as it opens: the true count (rule 6)
    setOpen(true)
  }
  return (
    <>
      <IconButton icon="stop" size="mark" label={words.end} hint={words.stopHint} aria-haspopup="dialog" data-day-end onClick={ask} />
      {open && <DayEndDialog accountId={accountId} liveOrders={liveOrders} paused={paused} onClose={() => { setOpen(false) }} />}
    </>
  )
}

/** `picked`: the reason it opens with — the day stop's offer picks «دو معامله» (SIZE-CEIL-1, D-1257); the square picks none. */
export function DayEndDialog({ accountId, liveOrders, paused, picked, onClose }: { accountId: string; liveOrders: number; paused: boolean; picked?: DayEndReason | undefined; onClose: () => void }) {
  const words = useWords(DAY_END_WORDS)
  const common = useWords(COMMON_WORDS)
  const [reason, setReason] = useState<DayEndReason | null>(picked ?? null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const say = useToast()

  const save = async (): Promise<void> => {
    if (reason === null) return
    setBusy(true)
    try {
      await endDay(accountId, { ended_by: reason, note: note.trim() })
      onClose()
    } catch (cause) {
      // A failed save keeps what he chose on screen (UX rule 4), and says why.
      say({ key: 'day-end', tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open title={words.title} onClose={onClose} dirty={() => reason !== (picked ?? null) || note.trim() !== ''}
      footer={<StopPresses ready={reason !== null && !busy} cancel={common.cancel} onCancel={onClose} onSave={() => { void save() }} />}
    >
      <StopConsequences liveOrders={liveOrders} paused={paused} />
      <p className={styles.intro}>{words.intro}</p>
      <ChipGroup name="day-end" label={words.reason} value={reason} onChange={setReason}
        chips={DAY_END_REASONS.map((value) => ({ value, label: words.reasons[value] }))} />
      <Field label={words.note}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="auto" maxLength={DAY_END_NOTE_MAX} value={note} data-day-end-note
            onChange={(event) => { setNote(event.target.value) }}
            onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void save() } }} />
        )}
      </Field>
    </Dialog>
  )
}

/** What ending does, one line each, before he is asked why (PAUSE-1 §2.7) — the count E-6's own set, from the server. */
export function StopConsequences({ liveOrders, paused }: { liveOrders: number; paused: boolean }) {
  const said = useWords(DAY_END_WORDS).consequences
  return (
    <ul className={styles.consequences} data-day-end-consequences>
      <li data-day-end-orders={liveOrders}>{liveOrders === 0 ? said.none : said.orders(String(liveOrders))}</li>
      <li>{said.untouched}</li>
      <li>{said.sends}</li>
      <li data-day-end-final>{said.final}</li>
      {paused && <li data-day-end-paused>{said.paused}</li>}
    </ul>
  )
}

/** The dialog's two presses: «انصراف», and «پایان روز» — the danger press (it removes orders), shut until a reason is chosen. */
export function StopPresses({ ready, cancel, onCancel, onSave }: { ready: boolean; cancel: string; onCancel: () => void; onSave: () => void }) {
  const words = useWords(DAY_END_WORDS)
  return (
    <>
      <Button variant="secondary" onClick={onCancel}>{cancel}</Button>
      <Button variant="danger" disabled={!ready} data-day-end-save onClick={onSave}>{words.save}</Button>
    </>
  )
}
