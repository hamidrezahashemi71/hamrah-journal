import { useState } from 'react'

import { DAY_END_NOTE_MAX, DAY_END_REASONS, type DayEndReason } from '../../../shared/schemas/day-end.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { Button, ChipGroup, Dialog, Field, TextInput } from '../../design/index.ts'
import { endDay, undoDayEnd } from './api.ts'
import { DAY_END_WORDS } from './locale/index.ts'
import styles from './DayEnd.module.css'

/**
 * **«پایان روز» in the guard strip** (GREEN-3 D, JOURNAL_REVIEW §1 rule 4: «پایان روز، تصمیم است نه اتفاق»). On a day
 * not ended: the button, and a small dialog — why, in six chips, and one optional line. On an ended day: why, and
 * «برگرداندن», today's only. It warns and blocks nothing: the sizing panel shows «روز تمام شده», and the size is still given.
 */
export function DayEndButton({ accountId, ended }: { accountId: string; ended: DayRulesToday['day_end'] }) {
  const words = useWords(DAY_END_WORDS)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (ended !== null) {
    const undo = async (): Promise<void> => {
      setBusy(true)
      setError(null)
      try { await undoDayEnd(accountId) } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
    }
    return (
      <span className={styles.ended} data-day-ended={ended.ended_by}>
        {words.ended(words.reasons[ended.ended_by])}
        <button type="button" className={styles.press} disabled={busy} data-day-end-undo onClick={() => { void undo() }}>{words.undo}</button>
        {error !== null && <span className={styles.error} role="alert">{error}</span>}
      </span>
    )
  }
  return (
    <>
      {/* A text-height press, not a `Button`: it shares the sizing fold's line, and today is no taller than any day (D-569). */}
      <button type="button" className={styles.press} data-day-end onClick={() => { setOpen(true) }}>{words.end}</button>
      {open && <DayEndDialog accountId={accountId} onClose={() => { setOpen(false) }} />}
    </>
  )
}

function DayEndDialog({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const words = useWords(DAY_END_WORDS)
  const common = useWords(COMMON_WORDS)
  const [reason, setReason] = useState<DayEndReason | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (): Promise<void> => {
    if (reason === null) return
    setBusy(true)
    setError(null)
    try {
      await endDay(accountId, { ended_by: reason, note: note.trim() })
      onClose()
    } catch (cause) {
      // A failed save keeps what he chose on screen (UX rule 4), and says why.
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open title={words.title} onClose={onClose} dirty={() => reason !== null || note.trim() !== ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{common.cancel}</Button>
          <Button variant="primary" disabled={reason === null || busy} data-day-end-save onClick={() => { void save() }}>{words.save}</Button>
        </>
      }
    >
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
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </Dialog>
  )
}
