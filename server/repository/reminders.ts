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
  'id', 'card_id', 'due_at', 'repeat', 'channel_browser', 'channel_telegram', 'status', 'snoozed_until', 'fired_at', 'late',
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
    id: open?.id ?? newId(), card_id: cardId, due_at, repeat: input.repeat,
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
  const sets = COLUMNS.filter((column) => column !== 'id' && column !== 'card_id' && column !== 'created_at').map((column) => `${column} = @${column}`).join(', ')
  return db.prepare(`UPDATE reminders SET ${sets} WHERE id = @id AND status = @from`).run({ ...row, from }).changes === 1
}

/** Pending or snoozed reminders of live cards: what the pass asks whether it is time for. */
export function listWaitingReminders(db: Db): Reminder[] {
  const rows = db
    .prepare(
      `SELECT ${SELECT} FROM reminders r JOIN cards c ON c.id = r.card_id
        WHERE r.status IN ('pending', 'snoozed') AND ${visible('live', 'c')} ORDER BY r.id`,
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

/** What the page lists: every reminder not done, of a live card, soonest first, with its note's account, day and first line. */
export function listOpenReminders(db: Db): ReminderView[] {
  const rows = db
    .prepare(
      `SELECT ${SELECT}, c.account_id AS card_account_id, c.day AS card_day, c.body AS card_body
         FROM reminders r JOIN cards c ON c.id = r.card_id
        WHERE r.status <> 'done' AND ${visible('live', 'c')}
        ORDER BY unixepoch(CASE WHEN r.status = 'snoozed' THEN r.snoozed_until ELSE r.due_at END), r.id`,
    )
    .all() as (Raw & { card_account_id: string; card_day: string; card_body: string | null })[]
  return rows.map(({ card_account_id, card_day, card_body, ...raw }) => ({
    reminder: fromRow(raw), account_id: card_account_id, day: card_day, first_line: firstLine(card_body ?? ''),
  }))
}

/**
 * A note's account, day and first line — what a ring's message says and links to. **In any state**: the ring happened
 * while the note was live (the due read joins the live cards), and a note filed in the bin after it still gets its
 * retry (`data-integrity-reviewer`). Null only for a note destroyed — whose reminder went with it.
 */
export function noteOfRing(db: Db, cardId: string): { account_id: string; day: string; first_line: string } | null {
  const row = db.prepare('SELECT c.account_id, c.day, c.body FROM cards c WHERE c.id = ?').get(cardId) as
    { account_id: string; day: string; body: string | null } | undefined
  return row === undefined ? null : { account_id: row.account_id, day: row.day, first_line: firstLine(row.body ?? '') }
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
