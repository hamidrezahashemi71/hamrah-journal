import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { WAIT_KINDS, type WaitKind, type WaitTask, type WaitTaskInput } from '../../../shared/schemas/wait-task.ts'
import { useMinuteNow } from '../../app/clock/useMinuteNow.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog, Field, IconButton, Select, TextArea, TextInput } from '../../design/index.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import * as calls from './api.ts'
import { KIND_CHIP, minutesLeft, moved, readWaitOpen, topTask, writeWaitOpen } from './list.ts'
import { WAIT_WORDS } from './locale/index.ts'
import { useIdleHook } from './useIdleHook.ts'
import { useWaitList } from './useWaitList.ts'
import styles from './Wait.module.css'

/**
 * **«فهرست انتظار» — the waiting list beside the day** (WAIT-1, D-785…): under the sessions box, folded by default. One
 * primary action, on the top task: «شروع» (with «یادآوری در پایان» ticked, FIELD-1C rings at the end), then a quiet
 * countdown, «تمام» and «رد». Calm on purpose — no count of what is left, no colour that hurries, nothing at the end
 * but «وقت تمام» unless he asked for the reminder. Space starts or finishes while focus is in the box (not in a field).
 * Opens itself once after ten quiet minutes, never while a position is open or a plan pending (`idle.ts`).
 */
export function WaitBox({ accountId, live }: { accountId: string; live: boolean }) {
  const words = useWords(WAIT_WORDS)
  const now = useMinuteNow()
  const { tasks, loadError, error, press } = useWaitList()
  const [open, setOpen] = useState(() => readWaitOpen(() => window.localStorage))
  const [remind, setRemind] = useState(false)
  const [editing, setEditing] = useState<WaitTask | 'new' | null>(null)
  const [deleting, setDeleting] = useState<{ task: WaitTask; reminders: number | null } | null>(null)
  const dragged = useRef<string | null>(null)
  const toggle = (next: boolean): void => { writeWaitOpen(() => window.localStorage, next); setOpen(next) }
  const idle = useIdleHook(accountId, live, now, { onExpand: () => { setOpen(true) }, onFold: () => { setOpen(false) } })

  const top = topTask(tasks ?? [])
  const startOrDone = (): void => {
    if (top === null) return
    void (top.status === 'DOING' ? press(() => calls.finishWaitTask(top.id), words.saveError) : press(() => calls.startWaitTask(top.id, remind), words.saveError))
  }
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== ' ' || (event.target as HTMLElement).closest('input, textarea, select, button') !== null) return
    event.preventDefault()
    startOrDone()
  }
  const drop = (target: string): void => {
    const id = dragged.current
    dragged.current = null
    if (id === null || tasks === null) return
    const order = moved(tasks.map((task) => task.id), id, target)
    void press(() => calls.orderWaitTasks(order), words.saveError)
  }
  const askDelete = async (task: WaitTask): Promise<void> => {
    try { setDeleting({ task, ...(await calls.readDeleteTakes(task.id)) }) } catch { setDeleting({ task, reminders: null }) }
  }

  return (
    <SideBox marker="data-wait-box" title={words.title} closeLabel={words.close} railLabel={words.rail} railCount={null} open={open} onToggle={toggle}
      railIcon={<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9" /></svg>}>
      <div className={styles.box} tabIndex={-1} onKeyDown={onKey} data-wait-list>
        {idle && <p className={styles.idle} data-wait-idle>{words.idle}</p>}
        {loadError !== null && <p className={styles.note} role="alert">{words.loadError}</p>}
        {tasks !== null && tasks.length === 0 && <p className={styles.note} data-wait-empty>{words.empty}</p>}
        <ol className={styles.list}>
          {(tasks ?? []).map((task) => {
            const left = minutesLeft(task, now)
            const isTop = task.id === top?.id
            return (
              <li key={task.id} className={styles.row} data-wait-task={task.status} draggable title={task.note === '' ? undefined : task.note}
                onDragStart={() => { dragged.current = task.id }} onDragOver={(event) => { event.preventDefault() }} onDrop={() => { drop(task.id) }}>
                <span className={styles.handle} aria-label={words.move} title={words.move}>⋮⋮</span>
                <bdi dir="auto" className={styles.title} data-wait-title>{task.title}</bdi>
                {/* The edit/delete slot sits over this end, not beside it (UX-6A item 4, D-815): no width at rest, never on the title. */}
                <span className={styles.trail} data-wait-trail>
                  {KIND_CHIP[task.kind] && <span className={styles.kind}>{words.kinds[task.kind]}</span>}
                  <span className={`${styles.minutes} tabular`} dir="ltr">{left === null ? words.minutes(task.minutes) : left > 0 ? words.left(left) : words.timeUp}</span>
                  <span className={styles.secondary} data-wait-actions>
                    <IconButton icon="edit" label={words.edit} onClick={() => { setEditing(task) }} data-wait-edit />
                    <IconButton icon="delete" label={words.delete} onClick={() => void askDelete(task)} data-wait-delete />
                  </span>
                </span>
                {isTop && (
                  <span className={styles.actions}>
                    {task.status === 'DOING'
                      ? <Button size="sm" variant="primary" onClick={startOrDone} data-wait-done>{words.done}</Button>
                      : <Button size="sm" variant="primary" onClick={startOrDone} data-wait-start>{words.start}</Button>}
                    <Button size="sm" variant="ghost" onClick={() => void press(() => calls.skipWaitTask(task.id), words.saveError)} data-wait-skip>{words.skip}</Button>
                    {task.status !== 'DOING' && (
                      <label className={styles.remind}><input type="checkbox" checked={remind} onChange={(event) => { setRemind(event.target.checked) }} data-wait-remind />{words.remind}</label>
                    )}
                  </span>
                )}
              </li>
            )
          })}
        </ol>
        {error !== null && <p className={styles.note} role="alert">{error}</p>}
        <Button size="sm" variant="ghost" onClick={() => { setEditing('new') }} data-wait-add>{words.add}</Button>
      </div>
      {editing !== null && (
        <TaskDialog task={editing === 'new' ? null : editing} onClose={() => { setEditing(null) }}
          onSave={(input) => press(() => (editing === 'new' ? calls.addWaitTask(input) : calls.editWaitTask(editing.id, input)), words.saveError)} />
      )}
      {deleting !== null && (
        <Dialog open title={words.confirmDelete} onClose={() => { setDeleting(null) }}
          footer={<>
            <Button variant="secondary" onClick={() => { setDeleting(null) }}>{words.keep}</Button>
            <Button variant="danger" disabled={deleting.reminders === null} onClick={() => { void press(() => calls.deleteWaitTask(deleting.task.id), words.saveError).then(() => { setDeleting(null) }) }}>{words.delete}</Button>
          </>}>
          <p dir="auto">{deleting.task.title}</p>
          {deleting.reminders === null ? <p role="alert">{words.countError}</p> : deleting.reminders > 0 && <p data-wait-delete-reminders>{words.reminders(deleting.reminders)}</p>}
        </Dialog>
      )}
    </SideBox>
  )
}

/** 5 … 30 minutes, by five: what a waiting task is (the brief), with nothing to type. */
const MINUTE_CHOICES = [5, 10, 15, 20, 25, 30] as const

/** Add or change a task: his words, an optional note, its kind and its minutes (5–30). Ctrl+Enter saves. */
function TaskDialog({ task, onClose, onSave }: { task: WaitTask | null; onClose: () => void; onSave: (input: WaitTaskInput) => Promise<boolean> }) {
  const words = useWords(WAIT_WORDS)
  const start = [task?.title ?? '', task?.note ?? '', task?.kind ?? 'NONE', String(task?.minutes ?? 10)] as const
  const [title, setTitle] = useState(start[0])
  const [note, setNote] = useState(start[1])
  const [kind, setKind] = useState<WaitKind>(start[2])
  const [minutes, setMinutes] = useState(start[3])
  const [saving, setSaving] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => { first.current?.focus() }, [])
  const length = Array.from(title).length
  const problem = title.trim() === '' ? words.form.blank : length > 80 ? words.form.tooLong : null
  const count = Number(minutes)
  const valid = problem === null && Number.isInteger(count) && count >= 5 && count <= 30
  // Compared as one shape, not field by field: the lint reads any `kind` comparison as a card kind's (rule 7).
  const dirty = (): boolean => JSON.stringify([title, note, kind, minutes]) !== JSON.stringify(start)
  const save = async (): Promise<void> => {
    if (!valid || saving) return
    setSaving(true)
    if (await onSave({ title: title.trim(), note: note.trim(), kind, minutes: count })) onClose()
    else setSaving(false)
  }
  return (
    <Dialog open title={words.form.title} onClose={onClose} dirty={dirty}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{words.form.cancel}</Button>
        <Button variant="primary" disabled={!valid || saving} onClick={() => void save()} data-wait-save>{words.form.save}</Button>
      </>}>
      <div onKeyDown={(event) => { if (event.key === 'Enter' && event.ctrlKey) { event.preventDefault(); void save() } }}>
        <Field label={words.form.title} {...(title !== '' && problem !== null ? { error: problem } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} invalid={invalid} ref={first} value={title} maxLength={120}
              onChange={(event) => { setTitle(event.target.value) }} data-wait-title />
          )}
        </Field>
        <Field label={words.form.note}>
          {({ id }) => <TextArea id={id} rows={2} value={note} onChange={(event) => { setNote(event.target.value) }} />}
        </Field>
        <Field label={words.form.kind}>
          {({ id }) => (
            <Select id={id} value={kind} onChange={(event) => { setKind(event.target.value as WaitKind) }}>
              {WAIT_KINDS.map((one) => <option key={one} value={one}>{words.kinds[one]}</option>)}
            </Select>
          )}
        </Field>
        <Field label={words.form.minutes}>
          {({ id }) => (
            <Select id={id} value={minutes} onChange={(event) => { setMinutes(event.target.value) }} data-wait-minutes>
              {MINUTE_CHOICES.map((one) => <option key={one} value={String(one)}>{words.minutes(one)}</option>)}
            </Select>
          )}
        </Field>
      </div>
    </Dialog>
  )
}
