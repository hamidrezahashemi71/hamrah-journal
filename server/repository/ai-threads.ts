import { EVENING_MARK } from '../../shared/ai/evening.ts'
import { MORNING_MARK } from '../../shared/ai/morning.ts'
import { QUALITY_MARK } from '../../shared/ai/quality.ts'
import { AiMessageSchema, AiThreadSchema, type AiMessage, type AiThread } from '../../shared/schemas/ai-thread.ts'
import type { Db } from '../db/connection.ts'

/**
 * **«گفت‌وگو»: each day's conversation** (migration 0048, AI-1A, D-795…) — one thread per account and broker day, its
 * messages numbered from 1.
 *
 * - **Spend is never stored**: the day's meter is the sum of its answers' tokens, read by `tokensUsed` every time.
 * - **Written plain**: the UNIQUEs on `(account_id, broker_day)` and `(thread_id, seq)` refuse a second write loudly.
 * - Ids and instants arrive as arguments; every row passes its schema both ways.
 *
 * The account's delete takes them by cascade, and its confirmation counts them (rule 6). A saved answer's card, if
 * ever deleted for good, leaves the answer standing with `saved_card_id` NULL.
 */
const THREAD_COLUMNS = 'id, account_id, broker_day, created_at'
const MESSAGE_COLUMNS = 'id, thread_id, seq, role, body, image_count, gate, model, input_tokens, output_tokens, outcome, saved_card_id, created_at'

const threadOf = (row: unknown): AiThread => AiThreadSchema.parse(row)
const messageOf = (row: unknown): AiMessage => AiMessageSchema.parse(row)

export function getAiThread(db: Db, accountId: string, day: string): AiThread | null {
  const row: unknown = db.prepare(`SELECT ${THREAD_COLUMNS} FROM ai_threads WHERE account_id = ? AND broker_day = ?`).get(accountId, day)
  return row === undefined ? null : threadOf(row)
}

export function addAiThread(db: Db, thread: AiThread): AiThread {
  const row = AiThreadSchema.parse(thread)
  db.prepare(`INSERT INTO ai_threads (${THREAD_COLUMNS}) VALUES (@id, @account_id, @broker_day, @created_at)`).run(row)
  return row
}

/** The day's thread, written the first time he asks. */
export function aiThreadFor(db: Db, accountId: string, day: string, newId: () => string, at: string): AiThread {
  return getAiThread(db, accountId, day) ?? addAiThread(db, { id: newId(), account_id: accountId, broker_day: day, created_at: at })
}

/**
 * The day's conversation as it is shown, sent back as history and written into `day.md` — **without the blind quality
 * call** (SIG-A engine, D-860): its mark and the answer right after it are a silent record, so no later call reads a
 * label and nothing is alerted. Its tokens stay on the meter (`tokensUsed` reads every row). One answer follows its mark
 * directly: every call on an account holds the account's one lock.
 */
export function listAiMessages(db: Db, threadId: string): AiMessage[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${MESSAGE_COLUMNS.split(', ').map((column) => `m.${column}`).join(', ')} FROM ai_messages m
               WHERE m.thread_id = @threadId AND NOT (m.role = 'USER' AND m.body = @mark)
                 AND NOT (m.role = 'AI' AND EXISTS (SELECT 1 FROM ai_messages q WHERE q.thread_id = m.thread_id AND q.seq = m.seq - 1 AND q.role = 'USER' AND q.body = @mark))
               ORDER BY m.seq`)
    .all({ threadId, mark: QUALITY_MARK })
  return rows.map(messageOf)
}

export function getAiMessage(db: Db, id: string): (AiMessage & { readonly account_id: string; readonly broker_day: string }) | null {
  const row = db
    .prepare(`SELECT ${MESSAGE_COLUMNS.split(', ').map((column) => `m.${column}`).join(', ')}, t.account_id, t.broker_day
                FROM ai_messages m JOIN ai_threads t ON t.id = m.thread_id WHERE m.id = ?`)
    .get(id) as (Record<string, unknown> & { account_id: string; broker_day: string }) | undefined
  if (row === undefined) return null
  const { account_id, broker_day, ...message } = row
  return { ...messageOf(message), account_id, broker_day }
}

/** The next message, numbered after the thread's last. Call inside the caller's transaction. */
export function addAiMessage(db: Db, message: Omit<AiMessage, 'seq'>): AiMessage {
  const last = db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM ai_messages WHERE thread_id = ?').get(message.thread_id) as { seq: number }
  const row = AiMessageSchema.parse({ ...message, seq: last.seq + 1 })
  db.prepare(
    `INSERT INTO ai_messages (${MESSAGE_COLUMNS})
     VALUES (@id, @thread_id, @seq, @role, @body, @image_count, @gate, @model, @input_tokens, @output_tokens, @outcome, @saved_card_id, @created_at)`,
  ).run(row)
  return row
}

/** The day's meter: every answer's input and output tokens, a failed one's too — they were spent (D-798). */
export function tokensUsed(db: Db, accountId: string, day: string): number {
  const row = db
    .prepare(`SELECT COALESCE(SUM(m.input_tokens + m.output_tokens), 0) AS used
                FROM ai_messages m JOIN ai_threads t ON t.id = m.thread_id
               WHERE t.account_id = ? AND t.broker_day = ?`)
    .get(accountId, day) as { used: number }
  return row.used
}

/** Whether he has asked his one ALERT question since `since` — compared as instants, whatever the offsets (D-799). */
export function alertQuestionSince(db: Db, accountId: string, day: string, since: string): boolean {
  const row = db
    .prepare(`SELECT 1 FROM ai_messages m JOIN ai_threads t ON t.id = m.thread_id
               WHERE t.account_id = ? AND t.broker_day = ? AND m.role = 'USER' AND m.gate = 'ALERT'
                 AND unixepoch(m.created_at, 'subsec') >= unixepoch(?, 'subsec') LIMIT 1`)
    .get(accountId, day, since)
  return row !== undefined
}

/**
 * Whether the day's morning card was asked for — the mark is its question row (AI-1B, D-807), so no column says it. A
 * row he typed cannot carry the mark (`AiQuestionSchema`). Compared by prefix with `substr`, never `LIKE`, whose `_`
 * and `%` and case rules have no business near a Farsi mark.
 */
export function morningAsked(db: Db, accountId: string, day: string): boolean {
  const row = db
    .prepare(`SELECT 1 FROM ai_messages m JOIN ai_threads t ON t.id = m.thread_id
               WHERE t.account_id = ? AND t.broker_day = ? AND m.role = 'USER' AND substr(m.body, 1, length(?)) = ? LIMIT 1`)
    .get(accountId, day, `${MORNING_MARK} `, `${MORNING_MARK} `)
  return row !== undefined
}

/** Whether the day's evening draft was asked for — its question row is the mark, as the morning card's (AI-1C, D-827). */
export function eveningAsked(db: Db, accountId: string, day: string): boolean {
  const row = db
    .prepare(`SELECT 1 FROM ai_messages m JOIN ai_threads t ON t.id = m.thread_id
               WHERE t.account_id = ? AND t.broker_day = ? AND m.role = 'USER' AND m.body = ? LIMIT 1`)
    .get(accountId, day, EVENING_MARK)
  return row !== undefined
}

/** Whether the day's blind quality call was made — its mark is the record, as the evening draft's (SIG-A engine, D-860). */
export function qualityAsked(db: Db, accountId: string, day: string): boolean {
  const row = db
    .prepare(`SELECT 1 FROM ai_messages m JOIN ai_threads t ON t.id = m.thread_id
               WHERE t.account_id = ? AND t.broker_day = ? AND m.role = 'USER' AND m.body = ? LIMIT 1`)
    .get(accountId, day, QUALITY_MARK)
  return row !== undefined
}

/**
 * **The day's evening drafts as kept, newest first**: each ANSWERED answer that directly follows an evening mark — its
 * body the draft the server wrote from a judged answer (`eveningDraftBody`). A failed one is no draft.
 */
export function listEveningDrafts(db: Db, accountId: string, day: string): AiMessage[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${MESSAGE_COLUMNS.split(', ').map((column) => `m.${column}`).join(', ')}
                FROM ai_messages m
                JOIN ai_threads t ON t.id = m.thread_id
                JOIN ai_messages q ON q.thread_id = m.thread_id AND q.seq = m.seq - 1
               WHERE t.account_id = ? AND t.broker_day = ? AND m.role = 'AI' AND m.outcome = 'ANSWERED' AND q.role = 'USER' AND q.body = ?
               ORDER BY m.seq DESC`)
    .all(accountId, day, EVENING_MARK)
  return rows.map(messageOf)
}

/** The newest of them — the one the review form opens with; null when none was kept. */
export function latestEveningDraft(db: Db, accountId: string, day: string): AiMessage | null {
  return listEveningDrafts(db, accountId, day)[0] ?? null
}

/** An answer saved as an #analysis — once: a second save of the same answer is refused by the caller. */
export function markAiMessageSaved(db: Db, id: string, cardId: string): void {
  db.prepare('UPDATE ai_messages SET saved_card_id = ? WHERE id = ? AND saved_card_id IS NULL').run(cardId, id)
}

/** An answer of Claude's, the card it was saved as, and the question row before it (a morning card's names its symbol, D-807). */
export interface AnswerToBuild {
  readonly message_id: string
  readonly card_id: string | null
  readonly answer: string
  readonly question: string | null
}

const ANSWER_SELECT = `SELECT m.id AS message_id, m.saved_card_id AS card_id, m.body AS answer, q.body AS question
                         FROM ai_messages m JOIN ai_threads t ON t.id = m.thread_id
                         LEFT JOIN ai_messages q ON q.thread_id = m.thread_id AND q.seq = m.seq - 1 AND q.role = 'USER'
                        WHERE t.account_id = ? AND m.role = 'AI'`

/**
 * **The answer «ساخت #plan» reads its scenario or zones from** (PLAN-3, D-839) — from the journal, never the page's
 * copy. Null for another account's answer, his own question, or none.
 */
export function answerToBuild(db: Db, accountId: string, messageId: string): AnswerToBuild | null {
  const row = db.prepare(`${ANSWER_SELECT} AND m.id = ?`).get(accountId, messageId) as AnswerToBuild | undefined
  return row ?? null
}

/** The answers this account saved as these #analysis cards — which cards offer «ساخت #plan». One row per card. */
export function answersSavedAs(db: Db, accountId: string, cardIds: readonly string[]): AnswerToBuild[] {
  if (cardIds.length === 0) return []
  return db.prepare(`${ANSWER_SELECT} AND m.saved_card_id IN (${cardIds.map(() => '?').join(', ')}) ORDER BY m.saved_card_id`)
    .all(accountId, ...cardIds) as AnswerToBuild[]
}

/** Every thread as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllAiThreads(db: Db): AiThread[] {
  const rows: unknown[] = db.prepare(`SELECT ${THREAD_COLUMNS} FROM ai_threads ORDER BY account_id, broker_day`).all()
  return rows.map(threadOf)
}

export function listAllAiMessages(db: Db): AiMessage[] {
  const rows: unknown[] = db.prepare(`SELECT ${MESSAGE_COLUMNS} FROM ai_messages ORDER BY thread_id, seq`).all()
  return rows.map(messageOf)
}

/** A message as it was, by a restore — its own `seq`, never renumbered. */
export function putBackAiMessage(db: Db, message: AiMessage): void {
  const row = AiMessageSchema.parse(message)
  db.prepare(
    `INSERT INTO ai_messages (${MESSAGE_COLUMNS})
     VALUES (@id, @thread_id, @seq, @role, @body, @image_count, @gate, @model, @input_tokens, @output_tokens, @outcome, @saved_card_id, @created_at)`,
  ).run(row)
}
