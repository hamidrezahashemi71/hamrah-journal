import { offersReminder } from '../../shared/card-kinds/reminder.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import { done, firstLine, nextOccurrence } from '../../shared/reminders/schedule.ts'
import { ReminderSchema, type Reminder, type ReminderInput, type ReminderView } from '../../shared/schemas/reminder.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * All SQL for `reminders` (migration 0035, FIELD-1C, D-587). **A card in the bin keeps its reminder and it does not
 * ring**: every read the page or the pass makes joins the live cards; the backup's reads see them all. Every change
 * writes the whole row the pure `schedule.ts` computed, guarded by the status it was computed from — so a press and a
 * ring that cross never both win.
 */

const COLUMNS = [
  'id', 'card_id', 'wait_task_id', 'due_at', 'repeat', 'channel_browser', 'channel_telegram', 'status', 'snoozed_until', 'fired_at', 'late',
  'telegram_state', 'telegram_attempts', 'telegram_next_at', 'created_at', 'updated_at',
] as const
const SELECT = COLUMNS.map((column) => `r.${column}`).join(', ')

interface Raw extends Omit<Reminder, 'channel_browser' | 'channel_telegram' | 'late'> {
  readonly channel_browser: number
  readonly channel_telegram: number
  readonly late: number
}

const fromRow = (raw: Raw): Reminder =>
  ReminderSchema.parse({ ...raw, channel_browser: raw.channel_browser === 1, channel_telegram: raw.channel_telegram === 1, late: raw.late === 1 })

const toRow = (reminder: Reminder): Record<string, unknown> => {
  const parsed = ReminderSchema.parse(reminder)
  return { ...parsed, channel_browser: parsed.channel_browser ? 1 : 0, channel_telegram: parsed.channel_telegram ? 1 : 0, late: parsed.late ? 1 : 0 }
}

/** The one reminder of a card that is not done, whether or not the card is in the bin. */
export function getOpenReminderOfCard(db: Db, cardId: string): Reminder | null {
  const raw = db.prepare(`SELECT ${SELECT} FROM reminders r WHERE r.card_id = ? AND r.status <> 'done'`).get(cardId) as Raw | undefined
  return raw === undefined ? null : fromRow(raw)
}

export function getReminder(db: Db, id: string): Reminder | null {
  const raw = db.prepare(`SELECT ${SELECT} FROM reminders r WHERE r.id = ?`).get(id) as Raw | undefined
  return raw === undefined ? null : fromRow(raw)
}

/**
 * **Set a card's reminder** — a new one, or the open one changed. Either way it waits afresh for its new time: nothing
 * of an earlier ring is left pending, and its Telegram send starts again at the next ring.
 */
export function setReminderOfCard(db: Db, cardId: string, input: ReminderInput, at: string, newId: () => string): Reminder {
  const open = getOpenReminderOfCard(db, cardId)
  // A weekdays reminder first set for a Saturday or a Sunday rings on the Monday after, at the same time (the reviewer).
  const first = new Date(input.due_at)
  const due_at = input.repeat === 'weekdays' ? nowIsoWithOffset(nextOccurrence(first, 'weekdays', new Date(first.getTime() - 1000))) : input.due_at
  const next: Reminder = {
    id: open?.id ?? newId(), card_id: cardId, wait_task_id: null, due_at, repeat: input.repeat,
    channel_browser: input.channels.browser, channel_telegram: input.channels.telegram,
    status: 'pending', snoozed_until: null, fired_at: open?.fired_at ?? null, late: false,
    telegram_state: null, telegram_attempts: 0, telegram_next_at: null, created_at: open?.created_at ?? at, updated_at: at,
  }
  if (open === null) putBackReminder(db, next)
  else writeReminder(db, next, open.status)
  return next
}

/**
 * **A card's reminder as its save asked** (FIELD-1C, Q4, D-590) — called inside the card's own transaction, so the card
 * and its reminder are written together or not at all. `undefined` leaves it; `null` ends the open one («انجام شد»,
 * kept); a reminder sets it. A kind the registry does not offer reminders for is refused before anything is written.
 */
export function applyCardReminder(
  db: Db,
  card: { readonly id: string; readonly kind: CardKindId },
  reminder: ReminderInput | null | undefined,
  now: Date,
  newId: () => string,
): void {
  if (reminder === undefined) return
  if (!offersReminder(card.kind)) throw new ReminderNotOffered(card.kind)
  if (reminder !== null) {
    setReminderOfCard(db, card.id, reminder, nowIsoWithOffset(now), newId)
    return
  }
  const open = getOpenReminderOfCard(db, card.id)
  if (open !== null) writeReminder(db, done(open, now), open.status)
}

/** A reminder sent for a card whose kind has none — a 400, before anything is written. */
export class ReminderNotOffered extends Error {
  // A field, not a parameter property: Node runs this file by stripping types, and cannot strip that syntax.
  readonly kind: string
  constructor(kind: string) {
    super(`a ${kind} card has no reminder`)
    this.kind = kind
  }
}

/** The whole row, written only while it still has the status it was computed from. Answers whether it was. */
export function writeReminder(db: Db, reminder: Reminder, from: Reminder['status']): boolean {
  const row = toRow(reminder)
  const sets = COLUMNS.filter((column) => column !== 'id' && column !== 'card_id' && column !== 'wait_task_id' && column !== 'created_at').map((column) => `${column} = @${column}`).join(', ')
  return db.prepare(`UPDATE reminders SET ${sets} WHERE id = @id AND status = @from`).run({ ...row, from }).changes === 1
}

/**
 * Pending or snoozed reminders of live notes and of tasks: what the pass asks whether it is time for. A note's reminder
 * is the page's while its note is live; a waiting-list task's always (WAIT-1, D-787) — the task has no bin: a deleted
 * task took its reminder with it. Written out, not left to `c.deleted_at` reading NULL off the join.
 */
export function listWaitingReminders(db: Db): Reminder[] {
  const rows = db
    .prepare(
      `SELECT ${SELECT} FROM reminders r LEFT JOIN cards c ON c.id = r.card_id
        WHERE r.status IN ('pending', 'snoozed') AND ((r.card_id IS NOT NULL AND ${visible('live', 'c')}) OR r.wait_task_id IS NOT NULL) ORDER BY r.id`,
    )
    .all() as Raw[]
  return rows.map(fromRow)
}

/** Reminders whose Telegram send is due: pending, its time come — the ring's send, or its one retry. */
export function listDueReminderSends(db: Db, nowUnix: number): Reminder[] {
  const rows = db
    .prepare(`SELECT ${SELECT} FROM reminders r WHERE r.telegram_state = 'pending' AND unixepoch(r.telegram_next_at) <= ? ORDER BY r.id`)
    .all(nowUnix) as Raw[]
  return rows.map(fromRow)
}

/** A try about to go out: counted, and its retry's time set — before the request, never after. */
export function countReminderTry(db: Db, id: string, attempts: number, nextAt: string, at: string): boolean {
  return db
    .prepare(`UPDATE reminders SET telegram_attempts = ?, telegram_next_at = ?, updated_at = ? WHERE id = ? AND telegram_state = 'pending' AND telegram_attempts = ?`)
    .run(attempts, nextAt, at, id, attempts - 1).changes === 1
}

export function markReminderSent(db: Db, id: string, at: string): void {
  db.prepare(`UPDATE reminders SET telegram_state = 'sent', telegram_next_at = NULL, updated_at = ? WHERE id = ? AND telegram_state = 'pending'`).run(at, id)
}

/** «ارسال نشد»: two tries and no yes, or no Telegram to send through. No reason is stored — the log line has it. */
export function markReminderUnsent(db: Db, id: string, at: string): void {
  db.prepare(`UPDATE reminders SET telegram_state = 'failed', telegram_next_at = NULL, updated_at = ? WHERE id = ? AND telegram_state = 'pending'`).run(at, id)
}

/**
 * What the page lists: every reminder not done, of a live note or of a task, soonest first — a note's with its account,
 * day and first line; a task's with no account and no day, and its title as its line (WAIT-1, D-787).
 */
export function listOpenReminders(db: Db): ReminderView[] {
  const rows = db
    .prepare(
      `SELECT ${SELECT}, c.account_id AS card_account_id, c.day AS card_day, c.body AS card_body, w.title AS task_title
         FROM reminders r LEFT JOIN cards c ON c.id = r.card_id LEFT JOIN wait_tasks w ON w.id = r.wait_task_id
        WHERE r.status <> 'done' AND ((r.card_id IS NOT NULL AND ${visible('live', 'c')}) OR r.wait_task_id IS NOT NULL)
        ORDER BY unixepoch(CASE WHEN r.status = 'snoozed' THEN r.snoozed_until ELSE r.due_at END), r.id`,
    )
    .all() as (Raw & { card_account_id: string | null; card_day: string | null; card_body: string | null; task_title: string | null })[]
  return rows.map(({ card_account_id, card_day, card_body, task_title, ...raw }) => ({
    reminder: fromRow(raw), account_id: card_account_id, day: card_day, first_line: task_title ?? firstLine(card_body ?? ''),
  }))
}

/**
 * What a ring's message says and links to: a note's account, day and first line — **in any state**: the ring happened
 * while the note was live (the due read joins the live cards), and a note filed in the bin after it still gets its
 * retry (`data-integrity-reviewer`) — or a task's title, with no account and no day: no link (WAIT-1, D-787). Null only
 * for an owner destroyed — whose reminder went with it.
 */
export function subjectOfRing(db: Db, reminder: Pick<Reminder, 'card_id' | 'wait_task_id'>): { account_id: string | null; day: string | null; first_line: string } | null {
  if (reminder.wait_task_id !== null) {
    const task = db.prepare('SELECT title FROM wait_tasks WHERE id = ?').get(reminder.wait_task_id) as { title: string } | undefined
    return task === undefined ? null : { account_id: null, day: null, first_line: task.title }
  }
  const row = db.prepare('SELECT c.account_id, c.day, c.body FROM cards c WHERE c.id = ?').get(reminder.card_id) as
    { account_id: string; day: string; body: string | null } | undefined
  return row === undefined ? null : { account_id: row.account_id, day: row.day, first_line: firstLine(row.body ?? '') }
}

/** The one reminder of a waiting-list task that is not done (WAIT-1, D-787). */
export function getOpenReminderOfWaitTask(db: Db, taskId: string): Reminder | null {
  const raw = db.prepare(`SELECT ${SELECT} FROM reminders r WHERE r.wait_task_id = ? AND r.status <> 'done'`).get(taskId) as Raw | undefined
  return raw === undefined ? null : fromRow(raw)
}

/** A card's reminders, done ones too — what its permanent delete takes with it, stated in its confirmation (rule 6). */
export function countRemindersOfCard(db: Db, cardId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM reminders WHERE card_id = ?').get(cardId) as { n: number }).n
}

export function listAllReminders(db: Db): Reminder[] {
  return (db.prepare(`SELECT ${SELECT} FROM reminders r ORDER BY r.id`).all() as Raw[]).map(fromRow)
}

export function putBackReminder(db: Db, reminder: Reminder): void {
  db.prepare(`INSERT INTO reminders (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(toRow(reminder))
}
