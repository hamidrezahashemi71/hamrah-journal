import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { doneReminder, setReminder } from './api.ts'
import { draftOf, inputOf, sameDraft, type DraftProblem } from './draft.ts'
import { REMINDER_WORDS } from './locale/index.ts'
import { askOnce, pageNotifications, permissionOf } from './notifier.ts'
import { ReminderFields } from './ReminderFields.tsx'
import { useReminders } from './RemindersProvider.tsx'

/**
 * **A note's «یادآور», set or changed from the card** (FIELD-1C) — the shared `Dialog`, so Esc and × ask before dropping
 * a change (D-574). Opening it is the choice, so it opens on: an hour from now, or the reminder the note already has.
 * «حذف یادآور» ends it — kept, hidden, as «انجام شد» does.
 */
export function ReminderDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const words = useWords(REMINDER_WORDS)
  const common = useWords(COMMON_WORDS)
  const reminders = useReminders()
  const existing = reminders.ofCard(card.id)
  const [baseline] = useState(() => ({ ...draftOf(existing, new Date()), on: true }))
  const [draft, setDraft] = useState(baseline)
  const [problem, setProblem] = useState<DraftProblem | null>(null)
  const [permission, setPermission] = useState(() => permissionOf(pageNotifications()))
  const [state, setState] = useState<{ busy: boolean; failed: boolean }>({ busy: false, failed: false })

  async function save(): Promise<void> {
    const made = inputOf(draft, new Date())
    if ('problem' in made) return void setProblem(made.problem)
    setState({ busy: true, failed: false })
    try {
      // Asked once, on the first save that wants the browser — the browser's own prompt, which a press may open.
      if (made.input.channels.browser) setPermission(await askOnce(pageNotifications()))
      reminders.replace(await setReminder(card.id, made.input))
      onClose()
    } catch {
      setState({ busy: false, failed: true })
    }
  }

  async function remove(): Promise<void> {
    if (existing === null) return
    setState({ busy: true, failed: false })
    try {
      reminders.replace(await doneReminder(existing.id))
      onClose()
    } catch {
      setState({ busy: false, failed: true })
    }
  }

  return (
    <Dialog
      open
      title={words.title}
      onClose={onClose}
      dirty={() => !sameDraft(draft, baseline)}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void save() }}
      footer={
        <>
          {existing !== null && <Button variant="ghost" disabled={state.busy} data-reminder-remove onClick={() => { void remove() }}>{words.remove}</Button>}
          <Button variant="secondary" onClick={onClose}>{common.cancel}</Button>
          <Button variant="primary" disabled={state.busy} data-reminder-save onClick={() => { void save() }}>{state.busy ? words.saving : words.save}</Button>
        </>
      }
    >
      <ReminderFields draft={draft} onChange={(next) => { setDraft(next); setProblem(null) }} problem={problem} permission={permission} toggle="none" />
      {state.failed && <p role="alert" data-reminder-error>{words.error}</p>}
    </Dialog>
  )
}
