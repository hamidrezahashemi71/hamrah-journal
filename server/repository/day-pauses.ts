import { refusedWhilePaused } from '../../shared/card-kinds/while-paused.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import { DayPauseSchema, type DayPause, type PauseEndedBy } from '../../shared/schemas/day-pause.ts'
import type { Db } from '../db/connection.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **«مکث»: the pauses of the trading day** (migration 0088, PAUSE-1, D-1119) — a row per pause, a fact.
 *
 * - **Written plain**, never `OR REPLACE` (a REPLACE deletes the row it meets, past the triggers that guard it):
 *   `day_pauses_never_overlap` refuses a pause that meets another of its account, loudly, and the route answers that one.
 * - **Its end, once**: `endPause` writes `ended_at` / `ended_by` only on a row that has none, and says whether it did.
 * - **No delete function** — and the table refuses a lone DELETE (`day_pauses_go_only_with_their_account`): only the
 *   account's cascade removes a pause, and its delete counts them (rule 6).
 * - **Every instant through `unixepoch(…, 'subsec')`, never as text**: as text `…:00Z` sorts after `…:00.500Z`.
 * - Ids and instants arrive as arguments (UTC `…Z`); every row passes its schema both ways.
 */
const COLUMNS = 'id, account_id, broker_day, paused_at, span, ends_at, ended_at, ended_by'
const ORDER = "unixepoch(paused_at, 'subsec'), id"
/** `paused_at ≤ @at < COALESCE(ended_at, ends_at)` — the rule's `inForceAt`, in SQL. */
const IN_FORCE = "unixepoch(paused_at, 'subsec') <= unixepoch(@at, 'subsec') AND unixepoch(COALESCE(ended_at, ends_at), 'subsec') > unixepoch(@at, 'subsec')"

const rowOf = (row: unknown): DayPause => DayPauseSchema.parse(row)

/** The account's pause in force at `at`, or null — never two: the table refuses an overlap. */
export function pauseInForceAt(db: Db, accountId: string, at: string): DayPause | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM day_pauses WHERE account_id = @accountId AND ${IN_FORCE} ORDER BY ${ORDER} LIMIT 1`).get({ accountId, at })
  return row === undefined ? null : rowOf(row)
}

/** The account's pauses that meet the span `[from, to)` by their effective ends, in the order they began. */
export function listPausesBetween(db: Db, accountId: string, from: string, to: string): DayPause[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM day_pauses WHERE account_id = @accountId
      AND unixepoch(paused_at, 'subsec') < unixepoch(@to, 'subsec') AND unixepoch(COALESCE(ended_at, ends_at), 'subsec') > unixepoch(@from, 'subsec')
      ORDER BY ${ORDER}`)
    .all({ accountId, from, to })
  return rows.map(rowOf)
}

/** The account's pauses pressed on one day (by the header's rule), in the order they began. */
export function listPausesOfDay(db: Db, accountId: string, day: string): DayPause[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_pauses WHERE account_id = ? AND broker_day = ? ORDER BY ${ORDER}`).all(accountId, day)
  return rows.map(rowOf)
}

export function addPause(db: Db, pause: DayPause): DayPause {
  const row = DayPauseSchema.parse(pause)
  db.prepare(`INSERT INTO day_pauses (${COLUMNS}) VALUES (@id, @account_id, @broker_day, @paused_at, @span, @ends_at, @ended_at, @ended_by)`).run(row)
  return row
}

/**
 * A press cuts it short — only a pause not cut short yet and in force at `endedAt`. Whether a row changed: never a second
 * end, and a late or stale press changes nothing (the route answers `NOT_PAUSED`) instead of meeting a CHECK.
 */
export function endPause(db: Db, id: string, endedAt: string, endedBy: PauseEndedBy): boolean {
  return db.prepare(`UPDATE day_pauses SET ended_at = @endedAt, ended_by = @endedBy WHERE id = @id AND ended_at IS NULL
    AND unixepoch(paused_at, 'subsec') <= unixepoch(@endedAt, 'subsec') AND unixepoch(@endedAt, 'subsec') < unixepoch(ends_at, 'subsec')`)
    .run({ id, endedAt, endedBy }).changes === 1
}

/** Every pause as a backup holds it — ordered so two backups of one journal are byte-equal, two of one day in their order. */
export function listAllPauses(db: Db): DayPause[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_pauses ORDER BY account_id, ${ORDER}`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — the same plain write, so the triggers judge it as they judge a press. */
export function putBackPause(db: Db, pause: DayPause): void {
  addPause(db, pause)
}

/** A new card of a kind a pause shuts, while one is in force — 409 `PAUSED` with its end, so the page can say until when. */
export class PauseRefused extends WriteRefused {
  override name = 'PauseRefused'
  override readonly coded: { readonly code: string; readonly detail: Readonly<Record<string, unknown>> }

  constructor(pause: Pick<DayPause, 'span' | 'ends_at'>) {
    super('the day is paused — no new plan until the pause ends')
    this.coded = { code: 'PAUSED', detail: { until: { span: pause.span, ends_at: pause.ends_at } } }
  }
}

/**
 * **A new card the registry shuts while paused is refused** (PAUSE-1, D-1120; his ruling of 2026-11-25 15:42) — only in
 * `createCardNow`, the one door every card HE makes passes (his form, the AI's and the prep's saves, «تکثیر»); never in
 * `createCard` or `assertCreateAllowed`, which the day sync, the simulator's player and a restore pass through. The pause
 * of the account at `at` — the request's own instant — never the card's day: a plan written on another day's tab while
 * paused is a new plan all the same.
 */
export function assertBornAllowed(db: Db, input: { readonly kind: CardKindId; readonly account_id: string }, at: Date): void {
  if (!refusedWhilePaused(input.kind)) return
  const pause = pauseInForceAt(db, input.account_id, at.toISOString())
  if (pause !== null) throw new PauseRefused(pause)
}

/** Whether a write failed on the table's own refusal of an overlap — the route answers it as `PAUSED`, never a 500. */
export function isPauseOverlap(cause: unknown): boolean {
  return cause instanceof Error && cause.message.includes('day_pauses_never_overlap')
}
