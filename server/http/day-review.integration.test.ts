import { createServer, type Server } from 'node:http'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { EVENING_MARK, eveningDraftBody, type DraftView } from '../../shared/ai/evening.ts'
import type { DayFacts, DayReview, DayReviewSnapshot, ReviewRefusal } from '../../shared/schemas/day-review.ts'
import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard } from '../repository/cards.ts'
import { listAllDayReviews, listAllSnapshots } from '../repository/day-reviews.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { mountDayReview } from './day-review-routes.ts'

/**
 * **The daily review, through its real routes** (DAY-REVIEW-1, D-541), against a stand-in connector answering
 * `/snapshot` with MetaTrader's balance. The brief's item 8, at the place the guarantees are kept:
 *
 * - **the gate** — a day that has not ended, a journal a cent away from MetaTrader, a terminal that cannot be read,
 *   a clock never measured: each shows its reason, and **nothing is written**;
 * - **the freeze** — the snapshot holds the facts, both balances and the build's commit as they were when he saved;
 * - **changed after review** — a later edit of a trade is said, and the snapshot taken again keeps the old one;
 * - **a draft is counted by nothing** because a draft has no row: the preview writes none (which is also why the
 *   statistics of §7, when they are built, cannot count one).
 */
const LOGIN = 96_938
const INITIAL = 10_000_000
const DAY = '2026-10-12'
const COMMIT = 'f'.repeat(40)
/** The broker is at UTC+3: these are 23:59 on the 12th and 09:00 on the 13th by ITS clock. */
const BEFORE_MIDNIGHT = new Date('2026-10-12T20:59:00Z')
const NEXT_MORNING = new Date('2026-10-13T06:00:00Z')
const ANSWERS = { best: 'منتظر ستاپ ماندم', mistake: 'استاپ را جابه‌جا کردم', tomorrow: 'فقط SP2L', discipline: 4 }

let temp: TempDb
let fake: Server | null = null

beforeEach(() => {
  temp = makeTempDb()
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

interface Stored {
  review: DayReview | null
  snapshot: DayReviewSnapshot | null
  snapshots_n: number
  changed_after_review: boolean
  ended: boolean | null
  previous_tomorrow: { day: string; text: string } | null
}
type Preview = { offered: true; facts: DayFacts } | { offered: false; refusal: ReviewRefusal }

interface World {
  /** MetaTrader's balance less the journal's; `absent` is no terminal at all. */
  readonly terminal?: number | 'absent'
  readonly now?: Date
  readonly clock?: 'measured' | 'unknown'
  /** His journal unless said: the simulator's answers the session result (SIM-3). */
  readonly mode?: 'WORK' | 'SIM'
}

async function journal({ terminal = 0, now = NEXT_MORNING, clock = 'measured', mode }: World = {}) {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: LOGIN, opened_on: '2026-10-01', initial_balance_minor: INITIAL }))
  if (clock === 'measured') {
    recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: '2026-10-10', offset_minutes: 180, measured_at: '2026-10-10T12:00:00+03:30' })
  }
  // One trade of the day, closed at a loss of 9.42 — its whole risk, so −1.00 R — and the journal's balance moves with it.
  const trade = createCard(temp.db, makeTradeCard(account.id, { day: DAY, plan_adherence: 'YES' }), { by: 'owner' })
  createCard(temp.db, makeResultCard(account.id, { day: DAY, settles_card_id: trade.id, loss_minor: 942 }), { by: 'owner' })
  const journalMinor = INITIAL - 942

  let url = 'http://127.0.0.1:9'
  if (terminal !== 'absent') {
    const snapshot: TerminalSnapshot = { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: LOGIN, balance_minor: journalMinor + terminal } }
    fake = createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(snapshot))
    })
    url = `http://127.0.0.1:${String(await listenFetchable(fake))}`
  }

  let clockNow = now
  let ids = 0
  const app = new Hono()
  mountDayReview(app, {
    source: connectorAt(url), db: temp.db, now: () => clockNow, commit: COMMIT, mediaRoot: temp.mediaRoot, exportRoot: null, openFolder: () => undefined,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`, mode,
  })
  const at = `/api/day-review/accounts/${account.id}/days/${DAY}`
  const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return {
    account, trade, journalMinor, app,
    setNow: (next: Date): void => { clockNow = next },
    stored: async (): Promise<Stored> => (await (await app.request(at)).json()) as Stored,
    preview: async (): Promise<Preview> => (await (await app.request(`${at}/preview`)).json()) as Preview,
    save: (answers: unknown = ANSWERS) => app.request(at, json(answers)),
    again: () => app.request(`${at}/snapshots`, { method: 'POST' }),
    answers: (answers: unknown) => app.request(`${at}/answers`, { ...json(answers), method: 'PUT' }),
    carryOver: async (day: string) => ((await (await app.request(`/api/day-review/accounts/${account.id}/carry-over?day=${day}`)).json()) as { carry_over: { review_id: string; day: string; text: string } | null }).carry_over,
    seen: (reviewId: string) => app.request(`/api/day-review/reviews/${reviewId}/seen`, { method: 'POST' }),
  }
}

const nothingWritten = (): void => {
  expect(listAllDayReviews(temp.db)).toEqual([])
  expect(listAllSnapshots(temp.db)).toEqual([])
}

describe('the review’s gate, at the routes', () => {
  it.each<[string, World, ReviewRefusal]>([
    ['the broker’s day has not ended', { now: BEFORE_MIDNIGHT }, { reason: 'day-not-ended' }],
    ['the journal is a cent away from MetaTrader', { terminal: 1 }, { reason: 'not-reconciled', difference_minor: 1 }],
    ['MetaTrader cannot be read', { terminal: 'absent' }, { reason: 'cannot-reconcile', detail: 'connector' }],
    ['the broker’s clock was never measured', { clock: 'unknown' }, { reason: 'clock-unknown' }],
  ])('shows the reason and writes nothing when %s', async (_name, world, refusal) => {
    const { preview, save } = await journal(world)

    expect(await preview()).toEqual({ offered: false, refusal })
    const refused = await save()
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ refusal })
    nothingWritten()
  })

  it('offers a closed, reconciled day with its computed facts — and the preview itself writes nothing', async () => {
    const { preview, stored } = await journal()
    const seen = await preview()

    expect(seen.offered).toBe(true)
    if (!seen.offered) return
    expect(seen.facts.trades).toMatchObject({ n: 1, closed_n: 1, net_minor: -942, r_sum_hundredths: -100, r_n: 1 })
    expect(seen.facts.risk.daily_budget_minor).toBeNull()
    nothingWritten()
    expect(await stored()).toMatchObject({ review: null, snapshot: null, snapshots_n: 0, changed_after_review: false, ended: true })
  })
})

/**
 * **What the guard logged is read by the broker's day** (`data-integrity-reviewer`, SEVERE). An alert carries two days:
 * his own, for the tab its banner shows on, and the broker's, which its figures are about. One fired at 00:10 in Tehran
 * on the 13th is still the broker's 12th — and its budget is the 12th's. Red first, against this file alone: read by
 * his local day, the 12th's review showed no budget and the 13th's would have frozen the 12th's.
 */
describe('the risk block', () => {
  it('takes an alert fired after his midnight but before the broker’s into the broker’s day, not his', async () => {
    const { account, preview } = await journal()
    recordAlert(temp.db, {
      id: '00000000-0000-4000-8000-0000000000a1', account_id: account.id, rule: 'R9', level: 2, subject: '', step: 0,
      broker_day: DAY, broker_time: `${DAY}T23:40:00`, day: '2026-10-13', occurred_at: '2026-10-13T00:10:00+03:30',
      measured: { budget_minor: 200_000, used_minor: 160_000, open_risk_minor: 90_000 },
    })
    const seen = await preview()
    expect(seen.offered && seen.facts.risk).toMatchObject({ alerts_n: 1, daily_budget_minor: 200_000, budget_used_max_minor: 160_000, open_risk_max_minor: 90_000 })
  })
})

describe('a saved review', () => {
  it('holds his answers, and freezes the facts with both balances and the build that computed them', async () => {
    const { save, stored, account, journalMinor } = await journal()
    expect((await save()).status).toBe(201)

    const { review, snapshot, snapshots_n, changed_after_review } = await stored()
    expect(review).toMatchObject({ account_id: account.id, day: DAY, ...ANSWERS, tomorrow_seen_at: null })
    expect(snapshot).toMatchObject({ review_id: review?.id, app_commit: COMMIT, journal_minor: journalMinor, mt5_minor: journalMinor })
    expect(snapshot?.facts.trades.net_minor).toBe(-942)
    expect([snapshots_n, changed_after_review]).toEqual([1, false])
  })

  it('is one per day: a second save is refused, and an answer over 120 characters never reaches the table', async () => {
    const { save } = await journal()
    expect((await save({ ...ANSWERS, best: 'x'.repeat(121) })).status).toBe(400)
    nothingWritten()
    expect((await save()).status).toBe(201)
    const second = await save()
    expect([second.status, await second.json()]).toEqual([409, { error: `${DAY} already has a review` }])
    expect(listAllDayReviews(temp.db)).toHaveLength(1)
  })

  it('says a trade was edited afterwards, and the snapshot taken again keeps the one before it', async () => {
    const { save, stored, again, trade } = await journal()
    await save()
    const first = (await stored()).snapshot

    temp.db.prepare("UPDATE cards SET plan_adherence = 'NO' WHERE id = ?").run(trade.id)
    expect(await stored()).toMatchObject({ changed_after_review: true, snapshots_n: 1 })
    // Frozen: the stored facts still say what he reviewed.
    expect((await stored()).snapshot?.facts.process.adherence).toMatchObject({ yes: 1, no: 0 })

    expect((await again()).status).toBe(201)
    const after = await stored()
    expect(after).toMatchObject({ changed_after_review: false, snapshots_n: 2 })
    expect(after.snapshot?.facts.process.adherence).toMatchObject({ yes: 0, no: 1 })
    expect(listAllSnapshots(temp.db).map((snapshot) => snapshot.id)).toContain(first?.id)
  })

  it('is not snapshotted again through a closed gate — the old snapshot stands', async () => {
    const { save, again, setNow } = await journal()
    await save()
    setNow(BEFORE_MIDNIGHT)
    const refused = await again()
    expect(refused.status).toBe(409)
    expect(listAllSnapshots(temp.db)).toHaveLength(1)
  })

  it('takes his answers again without touching a snapshot', async () => {
    const { save, answers, stored } = await journal()
    await save()
    expect((await answers({ ...ANSWERS, mistake: '', discipline: null })).status).toBe(200)
    expect(await stored()).toMatchObject({ review: { mistake: '', discipline: null }, snapshots_n: 1 })
  })

  it('shows «یک کار برای فردا» on a later day until he closes it — once', async () => {
    const { save, carryOver, seen } = await journal()
    expect(await carryOver('2026-10-13')).toBeNull()
    await save()

    const line = await carryOver('2026-10-13')
    expect(line).toMatchObject({ day: DAY, text: 'فقط SP2L' })
    // Not on the day itself, nor on one before it.
    expect(await carryOver(DAY)).toBeNull()

    expect(await (await seen(line?.review_id ?? '')).json()).toEqual({ seen: true })
    expect(await carryOver('2026-10-13')).toBeNull()
    expect(await (await seen(line?.review_id ?? '')).json()).toEqual({ seen: false })
  })
})

/**
 * **The simulator's session result** (SIM-3 item 5, D-757): the review's own facts, with no gate — the played day has
 * not ended by any clock of his, and the replay's balance proves nothing — and nothing written. His journal has no such
 * route: a 404, so a WORK page can never take a played day's facts for his.
 */
describe('the simulator’s session result', () => {
  it('gives the day’s facts in SIM before the day has ended and with no terminal, and writes nothing', async () => {
    const { account, app } = await journal({ mode: 'SIM', now: BEFORE_MIDNIGHT, terminal: 'absent' })
    const response = await app.request(`/api/day-review/accounts/${account.id}/days/${DAY}/sim-result`)
    expect(response.status).toBe(200)
    const result = (await response.json()) as { mode: string; currency: string; facts: DayFacts }
    expect(result).toMatchObject({ mode: 'SIM', currency: 'USD' })
    expect(result.facts.trades).toMatchObject({ n: 1, closed_n: 1, net_minor: -942, r_sum_hundredths: -100, r_n: 1 })
    expect(result.facts.process.adherence).toEqual({ yes: 1, partly: 0, no: 0, unanswered: 0 })
    nothingWritten()
  })

  it('is not found in his journal', async () => {
    const { account, app } = await journal()
    expect((await app.request(`/api/day-review/accounts/${account.id}/days/${DAY}/sim-result`)).status).toBe(404)
    nothingWritten()
  })
})

/**
 * **Which answers are Claude's — judged by the server, never sent by the page** (AI-1C, migration 0049, D-828). The
 * day's newest evening draft is the only thing an answer is compared with; the view carries it to the form.
 *
 * Red-proof, against this file alone: `flagsOf` given no draft — the save-and-edit case turned red.
 */
describe('an evening draft and the review saved from it', () => {
  const DRAFT = { best: ANSWERS.best, mistake: 'ورود زود', tomorrow: ANSWERS.tomorrow }
  const keep = (accountId: string, tradeId: string, draft = DRAFT): void => {
    const thread = '00000000-0000-4000-8000-0000000000d1'
    temp.db.prepare('INSERT INTO ai_threads (id, account_id, broker_day, created_at) VALUES (?, ?, ?, ?)').run(thread, accountId, DAY, '2026-10-12T19:00:00+03:30')
    const insert = temp.db.prepare(`INSERT INTO ai_messages (id, thread_id, seq, role, body, image_count, gate, model, input_tokens, output_tokens, outcome, saved_card_id, created_at)
                                    VALUES (?, ?, ?, ?, ?, 0, 'EVENING', ?, ?, ?, ?, NULL, ?)`)
    insert.run('00000000-0000-4000-8000-0000000000d2', thread, 1, 'USER', EVENING_MARK, null, 0, 0, null, '2026-10-12T19:00:00+03:30')
    insert.run('00000000-0000-4000-8000-0000000000d3', thread, 2, 'AI', eveningDraftBody({ ...draft, trades: [{ card_id: tradeId, exit_why: 'FEAR', mistakes: ['ENTERED_EARLY'] }], plans: [] }), 'claude-sonnet-5-5', 3000, 400, 'ANSWERED', '2026-10-12T19:01:00+03:30')
  }

  it('shows the draft beside the cards as they are now, and none when no draft was kept', async () => {
    const { account, trade, stored } = await journal()
    expect((await stored() as Stored & { draft: unknown }).draft).toBeNull()
    keep(account.id, trade.id)
    const { draft } = await stored() as Stored & { draft: DraftView | null }
    expect(draft).toMatchObject({ ...DRAFT, made_at: '2026-10-12T19:01:00+03:30', plans: [] })
    expect(draft?.trades).toEqual([expect.objectContaining({ card_id: trade.id, proposed_exit_why: 'FEAR', proposed_mistakes: ['ENTERED_EARLY'], mistake_tags: [], closing: expect.objectContaining({ exit_why: null }) as unknown })])
  })

  it('marks the lines saved as the draft wrote them, and not the line he edited — on the save and on a later edit', async () => {
    const { account, trade, save, answers } = await journal()
    keep(account.id, trade.id)
    expect((await save()).status).toBe(201)
    expect(listAllDayReviews(temp.db)[0]).toMatchObject({ best_from_draft: 1, mistake_from_draft: 0, tomorrow_from_draft: 1 })
    expect((await answers({ ...ANSWERS, best: `${ANSWERS.best}.`, mistake: DRAFT.mistake })).status).toBe(200)
    expect(listAllDayReviews(temp.db)[0]).toMatchObject({ best_from_draft: 0, mistake_from_draft: 1, tomorrow_from_draft: 1 })
  })

  it('keeps a line saved from the first draft Claude’s after «پیش‌نویس مرور» asked again worded it otherwise (M2)', async () => {
    const { account, trade, save, answers, stored } = await journal()
    keep(account.id, trade.id)
    expect((await save()).status).toBe(201)
    const again = temp.db.prepare(`INSERT INTO ai_messages (id, thread_id, seq, role, body, image_count, gate, model, input_tokens, output_tokens, outcome, saved_card_id, created_at)
                                   VALUES (?, '00000000-0000-4000-8000-0000000000d1', ?, ?, ?, 0, 'EVENING', ?, ?, ?, ?, NULL, ?)`)
    again.run('00000000-0000-4000-8000-0000000000d4', 3, 'USER', EVENING_MARK, null, 0, 0, null, '2026-10-12T20:00:00+03:30')
    again.run('00000000-0000-4000-8000-0000000000d5', 4, 'AI', eveningDraftBody({ best: 'صبر کردم', mistake: '', tomorrow: 'فقط از پلن', trades: [], plans: [] }), 'claude-sonnet-5-5', 3000, 400, 'ANSWERED', '2026-10-12T20:01:00+03:30')
    expect((await stored() as Stored & { draft: DraftView | null }).draft?.best).toBe('صبر کردم')
    expect((await answers({ ...ANSWERS, discipline: 5 })).status).toBe(200)
    expect(listAllDayReviews(temp.db)[0]).toMatchObject({ best_from_draft: 1, tomorrow_from_draft: 1, discipline: 5 })
  })

  it('refuses flags sent by the page', async () => {
    const { account, trade, save } = await journal()
    keep(account.id, trade.id)
    expect((await save({ ...ANSWERS, best_from_draft: 1 })).status).toBe(400)
    expect(listAllDayReviews(temp.db)).toEqual([])
  })
})
