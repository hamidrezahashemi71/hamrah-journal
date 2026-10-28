import { WaitTaskSchema, type WaitTask, type WaitTaskInput } from '../../shared/schemas/wait-task.ts'
import { done } from '../../shared/reminders/schedule.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getOpenReminderOfWaitTask, putBackReminder, writeReminder } from './reminders.ts'

/**
 * All SQL for `wait_tasks` (migration 0047, WAIT-1, D-785). The list is the journal's: tasks of no account, and an
 * account's own beside them. Every status change is guarded by the status it was judged from, so a press and a second
 * press that cross never both win; a task's reminder (FIELD-1C, D-787) is written in the same transaction as the task.
 */

const COLUMNS = ['id', 'account_id', 'title', 'note', 'kind', 'minutes', 'status', 'order_index', 'created_at', 'started_at', 'done_at'] as const
const SELECT = COLUMNS.join(', ')

const fromRow = (raw: unknown): WaitTask => WaitTaskSchema.parse(raw)

/**
 * The list as the box shows it: what is still to do — TODO, DOING and SKIPPED — in order. One list for the journal: the
 * box adds tasks of no account, and `account_id` is kept for an account's own, which no press writes yet (D-785).
 */
export function listWaitTasks(db: Db): WaitTask[] {
  return (db.prepare(`SELECT ${SELECT} FROM wait_tasks WHERE status <> 'DONE' ORDER BY order_index, id`).all()).map(fromRow)
}

export function getWaitTask(db: Db, id: string): WaitTask | null {
  const raw = db.prepare(`SELECT ${SELECT} FROM wait_tasks WHERE id = ?`).get(id)
  return raw === undefined ? null : fromRow(raw)
}

const lastIndex = (db: Db): number =>
  (db.prepare('SELECT COALESCE(MAX(order_index), 0) AS last FROM wait_tasks').get() as { last: number }).last

/** A new task, at the bottom of the list, of no account (the journal's, as the seeds are). */
export function addWaitTask(db: Db, input: WaitTaskInput, at: string, newId: () => string): WaitTask {
  const task: WaitTask = { id: newId(), account_id: null, ...input, status: 'TODO', order_index: lastIndex(db) + 1, created_at: at, started_at: null, done_at: null }
  putBackWaitTask(db, task)
  return task
}

/**
 * His words, kind and minutes changed; its place and its state stay. A task under way whose minutes change takes its
 * reminder's time with it, in the same transaction — the countdown and the ring never disagree (`data-integrity-reviewer`).
 */
export function editWaitTask(db: Db, id: string, input: WaitTaskInput): boolean {
  return db.transaction(() => {
    const changed = db.prepare('UPDATE wait_tasks SET title = @title, note = @note, kind = @kind, minutes = @minutes WHERE id = @id')
      .run({ ...input, id }).changes === 1
    const task = changed ? getWaitTask(db, id) : null
    const open = getOpenReminderOfWaitTask(db, id)
    if (task?.started_at != null && open?.status === 'pending') {
      const due_at = nowIsoWithOffset(new Date(Date.parse(task.started_at) + task.minutes * 60_000))
      if (due_at !== open.due_at) writeReminder(db, { ...open, due_at }, open.status)
    }
    return changed
  })()
}

/** Gone for good, its reminder with it (ON DELETE CASCADE) — the box asks first and says whether one goes. */
export function deleteWaitTask(db: Db, id: string): boolean {
  return db.prepare('DELETE FROM wait_tasks WHERE id = ?').run(id).changes === 1
}

/**
 * A drag's order: `ids` are the list as the box drew it, in their new order. Refused whole — nothing written — unless
 * they are exactly the tasks the list holds now, so a drag over a list another press has changed cannot drop a task.
 */
export function reorderWaitTasks(db: Db, ids: readonly string[]): boolean {
  return db.transaction(() => {
    const held = listWaitTasks(db).map((task) => task.id)
    if (held.length !== ids.length || new Set(ids).size !== ids.length || !ids.every((id) => held.includes(id))) return false
    const set = db.prepare('UPDATE wait_tasks SET order_index = ? WHERE id = ?')
    ids.forEach((id, index) => set.run(index + 1, id))
    return true
  })()
}

/** The one task DOING, if any. */
export function getDoingWaitTask(db: Db): WaitTask | null {
  const raw = db.prepare(`SELECT ${SELECT} FROM wait_tasks WHERE status = 'DOING'`).get()
  return raw === undefined ? null : fromRow(raw)
}

export type StartRefusal = 'missing' | 'busy' | 'not-waiting'

/**
 * «شروع»: TODO or SKIPPED → DOING, its minutes counted from `now`. With `remind`, a reminder of the task is set for the
 * end in the same transaction — on both channels, a #note reminder's default (`reminders/draft.ts`): Telegram not set up
 * is «ارسال نشد» on it, as on a note's. Refused while another task is DOING.
 */
export function startWaitTask(db: Db, id: string, remind: boolean, now: Date, newId: () => string): WaitTask | StartRefusal {
  return db.transaction((): WaitTask | StartRefusal => {
    const task = getWaitTask(db, id)
    if (task === null) return 'missing'
    if (task.status !== 'TODO' && task.status !== 'SKIPPED') return 'not-waiting'
    if (getDoingWaitTask(db) !== null) return 'busy'
    // A reminder left open on a task not under way (a restored file can hold one) is ended first: never two at once.
    endReminderOf(db, id, now)
    const at = nowIsoWithOffset(now)
    if (db.prepare("UPDATE wait_tasks SET status = 'DOING', started_at = ? WHERE id = ? AND status = ?").run(at, id, task.status).changes !== 1) return 'not-waiting'
    if (remind) {
      putBackReminder(db, {
        id: newId(), card_id: null, wait_task_id: id, due_at: nowIsoWithOffset(new Date(now.getTime() + task.minutes * 60_000)), repeat: 'none',
        channel_browser: true, channel_telegram: true, status: 'pending', snoozed_until: null, fired_at: null, late: false,
        telegram_state: null, telegram_attempts: 0, telegram_next_at: null, created_at: at, updated_at: at,
      })
    }
    return getWaitTask(db, id) as WaitTask
  })()
}

/** «تمام»: DOING → DONE, now; its reminder, if it has not been ended, is ended — a task done never rings. */
export function finishWaitTask(db: Db, id: string, now: Date): boolean {
  return db.transaction(() => {
    const changed = db.prepare("UPDATE wait_tasks SET status = 'DONE', done_at = ? WHERE id = ? AND status = 'DOING'").run(nowIsoWithOffset(now), id).changes === 1
    if (changed) endReminderOf(db, id, now)
    return changed
  })()
}

/** «رد»: TODO or DOING → SKIPPED, at the bottom of the list; a DOING task's minutes and reminder end with it. */
export function skipWaitTask(db: Db, id: string, now: Date): boolean {
  return db.transaction(() => {
    const changed = db
      .prepare("UPDATE wait_tasks SET status = 'SKIPPED', started_at = NULL, order_index = ? WHERE id = ? AND status IN ('TODO', 'DOING')")
      .run(lastIndex(db) + 1, id).changes === 1
    if (changed) endReminderOf(db, id, now)
    return changed
  })()
}

/**
 * A task done, skipped or started again ends its reminder — and a Telegram retry still waiting is not sent: a task
 * finished never rings (`data-integrity-reviewer`). «ارسال نشد», as a restore leaves a pending send (`restore-guard.ts`).
 */
function endReminderOf(db: Db, id: string, now: Date): void {
  const open = getOpenReminderOfWaitTask(db, id)
  if (open === null) return
  const ended = done(open, now)
  writeReminder(db, ended.telegram_state === 'pending' ? { ...ended, telegram_state: 'failed', telegram_next_at: null } : ended, open.status)
}

/** Every reminder of a task, done ones too — what its delete takes with it (ON DELETE CASCADE), stated first (rule 6). */
export const countRemindersOfWaitTask = (db: Db, id: string): number =>
  (db.prepare('SELECT COUNT(*) AS n FROM reminders WHERE wait_task_id = ?').get(id) as { n: number }).n

/**
 * The day review's fact (v12, D-790): the tasks done on his local day `day` — of no account or of this one — and their
 * planned minutes. `done_at` is written with his offset (`nowIsoWithOffset`), so its first ten characters are his day.
 */
export function countWaitTasksDone(db: Db, accountId: string, day: string): { done_n: number; minutes: number } {
  return db
    .prepare(`SELECT COUNT(*) AS done_n, COALESCE(SUM(minutes), 0) AS minutes FROM wait_tasks
               WHERE status = 'DONE' AND substr(done_at, 1, 10) = ? AND (account_id IS NULL OR account_id = ?)`)
    .get(day, accountId) as { done_n: number; minutes: number }
}

export function listAllWaitTasks(db: Db): WaitTask[] {
  return (db.prepare(`SELECT ${SELECT} FROM wait_tasks ORDER BY order_index, id`).all()).map(fromRow)
}

export function clearWaitTasks(db: Db): void {
  db.prepare('DELETE FROM wait_tasks').run()
}

export function putBackWaitTask(db: Db, task: WaitTask): void {
  db.prepare(`INSERT INTO wait_tasks (${SELECT}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(WaitTaskSchema.parse(task))
}
