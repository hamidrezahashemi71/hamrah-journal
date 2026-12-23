import { Fragment, useState, type KeyboardEvent, type ReactNode } from 'react'

import type { Resource } from '../../app/useResource.ts'

import { callsFor, currentContext } from '../../../shared/day-context/alignment.ts'
import { CONTEXT_NOTE_MAX, type DayContext, type DayContextInput, type DayContextsView, type DayContextValue } from '../../../shared/schemas/day-context.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, IconButton, useToast } from '../../design/index.ts'
import { adoptRecheck, readRecheck, setDayContext } from './api.ts'
import { DAY_CONTEXT_WORDS } from './locale/index.ts'
import { newerReadingThan, proposalShown } from './proposal.ts'
import { ProposalLine } from './ProposalLine.tsx'
import { RecheckRow, type RecheckState } from './RecheckRow.tsx'
import { useNoInstrument } from '../terminal/checklist/NoInstrument.tsx'
import styles from './ContextToggle.module.css'

const CHOICES: readonly DayContextValue[] = ['UP', 'DOWN', 'RANGE']

/**
 * **«ساختار روز» beside the balance tile** (CTX-1, D-559): صعودی / نزولی / رنج, one press and an optional reason.
 *
 * - **Unset is a state of its own** — «تعیین نشده», weighted 1.00 and said beside every size — never a default call.
 * - **A change is a second call**: the earlier stays. The day's calls are «تاریخچهٔ ساختار ▸» under the row
 *   (`HeaderCalls`, FIELD-1F) — the status line shows the call in force and its reason only (owner's answer Q2).
 * - **Only the current day takes one** (the server judges, `refused`): a past day shows its calls, and no buttons.
 * - Esc leaves the note only while it is empty (rule UX-2); Enter sets it.
 * - **One line, never wrapping** (BUG-2, D-569): whatever follows the choices — unset, the calls, the reason, why a day
 *   takes none — shares one status line, cut with an ellipsis and whole in its tooltip. Only the reason being typed
 *   takes a second line, while he types it (owner, 2026-10-15). A failed save is a toast (D-818), the reason kept typed.
 * - **SIG-A's 09:30 proposal** is the row's last cell (D-855): «پیشنهاد: ترند صعودی (0.77 · 11.9 ATR)» and «پذیرفتن»,
 *   which makes the same call a press of «صعودی» and «ثبت» would, with no reason — his, and the only one in force.
 * - **«بررسی دوبارهٔ ساختار»** (UX-10B item 8, D-1019): one quiet press beside the proposal, on the day that takes a call.
 *   It measures the last 102 closed M5 bars and says so on a row of its own; no timer, no read until he asks. A measurement,
 *   never a switch — only his «پذیرفتن» makes a call, and the 09:30 proposal stays on the line as the day's reference.
 */
export function ContextToggle({ accountId, day, calls }: { accountId: string; day: string; calls: Resource<DayContextsView | null> }) {
  const words = useWords(DAY_CONTEXT_WORDS)
  const noInstrument = useNoInstrument() // TERM-1 item 4: the clock's cause is the strip's one line
  const [choosing, setChoosing] = useState<DayContextValue | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [recheck, setRecheck] = useState<RecheckState>({ phase: 'idle' })
  const say = useToast()

  const rows: readonly DayContext[] = calls.data?.rows ?? []
  // The symbol this row's calls are about (DAY-SYMBOLS-1, D-1216): the day's own. An account that defines none takes no call.
  const symbol = calls.data?.symbols[0] ?? null
  // Its call in force is its own: another symbol's call is never this row's (D-1218).
  const current = symbol === null ? null : currentContext(callsFor(rows, symbol))
  const editable = calls.data !== null && calls.data.refused === null && symbol !== null

  // The 09:30 proposal is a press only while it is the newest reading (UX-12 item 3, D-1093): a re-check adopted after it,
  // or one measured on screen now with its own «پذیرفتن», leaves it the day's reference line.
  const recheckOnScreen = recheck.phase === 'shown' && recheck.answer.ok && recheck.answer.label !== null
  const superseded = newerReadingThan(calls.data?.proposal ?? null, rows, recheckOnScreen)
  const proposal = proposalShown(calls.data?.proposal ?? null, rows, editable, superseded)

  async function save(context: DayContextValue): Promise<void> {
    if (symbol !== null) await submit({ context, note: note.trim(), source: 'OWNER', symbol })
  }

  async function measure(): Promise<void> {
    setRecheck({ phase: 'measuring' })
    try {
      setRecheck({ phase: 'shown', answer: await readRecheck(accountId, day), changed: false })
    } catch {
      setRecheck({ phase: 'shown', answer: { ok: false, reason: 'NO_BARS' }, changed: false })
    }
  }

  async function adopt(context: DayContextValue): Promise<void> {
    // The symbol whose bars the reading on screen measured — the server writes its own, and refuses another.
    const measured = recheck.phase === 'shown' && recheck.answer.ok ? recheck.answer.symbol : symbol
    if (measured === null) return
    setSaving(true)
    try {
      const outcome = await adoptRecheck(accountId, day, context, measured)
      if (outcome.state === 'adopted') setRecheck({ phase: 'idle' })
      else if (outcome.state === 'changed') setRecheck({ phase: 'shown', answer: outcome.answer, changed: true })
      else if (outcome.state === 'unread') setRecheck({ phase: 'shown', answer: outcome.answer, changed: false })
      else {
        setRecheck({ phase: 'idle' })
        say({ key: 'day-context', tone: 'error', text: outcome.state === 'call-changed' ? words.recheck.callChanged : words.saveError })
      }
    } catch {
      say({ key: 'day-context', tone: 'error', text: words.saveError })
    }
    setSaving(false)
  }

  async function submit(input: DayContextInput): Promise<void> {
    setSaving(true)
    try {
      await setDayContext(accountId, day, input)
      setChoosing(null)
      setNote('')
    } catch {
      say({ key: 'day-context', tone: 'error', text: words.saveError })
    }
    setSaving(false)
  }

  function onNoteKey(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter' && choosing !== null) { event.preventDefault(); void save(choosing) }
    if (event.key === 'Escape' && note === '') { event.stopPropagation(); setChoosing(null) }
  }

  return (
    <div className={styles.context} data-day-context={current?.context ?? 'UNSET'}>
      <span className={styles.label}>{words.title}</span>
      <div className={styles.choices} role="group" aria-label={words.title}>
        {CHOICES.map((choice) => (
          <button
            key={choice} type="button" className={`${styles.choice} ${styles[choice]}`}
            aria-pressed={current?.context === choice} disabled={!editable || saving}
            data-context-choice={choice}
            onClick={() => { setChoosing(choice) }}
          >
            {words.context[choice]}
          </button>
        ))}
      </div>
      <StatusLine>
        {current === null && <span>{words.unset}</span>}
        {current !== null && current.note !== '' && <bdi dir="auto">{current.note}</bdi>}
        {calls.data?.refused === 'NOT_TODAY' && rows.length === 0 && <span>{words.pastDay}</span>}
        {calls.data?.refused === 'NO_CLOCK' && !noInstrument && <span data-context-no-clock>{words.noClock}</span>}
      </StatusLine>
      <ProposalLine shown={proposal} disabled={saving} onAccept={(input) => { void submit(input) }}>
        {editable && <IconButton icon="sync" size="mark" label={words.recheck.action} disabled={saving || recheck.phase === 'measuring'} onClick={() => { void measure() }} data-context-recheck-press />}
      </ProposalLine>
      <RecheckRow state={recheck} current={current?.context ?? null} editable={editable} saving={saving} onAccept={(context) => { void adopt(context) }} onClose={() => { setRecheck({ phase: 'idle' }) }} />
      {choosing !== null && (
        <span className={styles.noteRow}>
          <input
            className={styles.note} dir="auto" autoFocus maxLength={CONTEXT_NOTE_MAX} placeholder={words.note} aria-label={words.note}
            value={note} onChange={(event) => { setNote(event.target.value) }} onKeyDown={onNoteKey} data-context-note
          />
          <Button size="sm" variant="primary" disabled={saving} onClick={() => { void save(choosing) }}>
            {words.set} {words.context[choosing]}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setChoosing(null); setNote('') }}>{words.cancel}</Button>
        </span>
      )}
    </div>
  )
}

/** The status parts on one line, « · » between them; the line's tooltip is its whole text, however much is cut. */
function StatusLine({ children }: { children: ReactNode[] }) {
  const parts = children.filter((part) => part !== false && part !== null && part !== undefined)
  return (
    <span
      className={styles.status} data-context-status
      ref={(element) => { if (element !== null) element.title = element.textContent }}
    >
      {parts.map((part, index) => <Fragment key={index}>{index > 0 && ' · '}{part}</Fragment>)}
    </span>
  )
}
