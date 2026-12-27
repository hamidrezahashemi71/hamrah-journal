import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CreateCardInputSchema } from '../../shared/schemas/card-input.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { PlanInboxRow } from '../../shared/schemas/plan-inbox.ts'
import { createApp } from '../http/app.ts'
import { startPause } from '../http/day-pause.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount, getAccount } from './accounts.ts'
import { recordOffset } from './broker-clock-offsets.ts'
import { BY_OWNER } from './card-revisions.ts'
import { createCard } from './cards.ts'
import { listAllOutsideCards, OutsideRefused, recordOutsideCard } from './outside-cards.ts'
import { InboxRefused, listAllInboxRows, putBackInboxRow, takeInboxRow } from './plan-inbox.ts'

/**
 * **A plan born from outside text, through its create** (SCAN-2, D-1262): the marker is written with the card in one
 * transaction, a folder's file is taken with it, and any refusal leaves no card, no record and the file as it was — while a
 * card with no marker is written exactly as it always was, and answers the same.
 *
 * Red-proofs, this file alone: `takeInboxRow` outside the transaction (the plan's red-proof 14); the account or the block left
 * out of its WHERE; a pasted block that leaves its file ready; the kind not asked; the marker left in the card's own input.
 */
const DAY = '2026-12-27'
const AT = '2026-12-27T12:00:00+03:30'
const SHA = 'c3'.repeat(32)
const FILE = 'plan-20261227-100000-XAUUSD.txt'
const SEEN = '2026-12-27T08:29:00.000Z'

let temp: TempDb
let app: ReturnType<typeof createApp>
let accountId: string
let other: string

beforeEach(() => {
  temp = makeTempDb()
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT) })
  accountId = createAccount(temp.db, makeAccount({ name: 'His', mt5_account_number: 53_196_379 })).id
  other = createAccount(temp.db, makeAccount({ name: 'Other', mt5_account_number: 53_196_380 })).id
})
afterEach(() => { temp.cleanup() })

const send = (method: 'POST' | 'PATCH', url: string, body: Record<string, unknown>) =>
  app.request(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const plan = (more: Record<string, unknown> = {}) =>
  send('POST', '/api/cards', { account_id: accountId, kind: 'PLAN', day: DAY, occurred_at: AT, body: 'From the chat', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 435_000, ...more })
const CLOCKS = {
  scan_id: '20261227-095845-XAUUSD', read_written_broker: '2026-12-27 09:58:45', read_tick_broker: '2026-12-27 09:58:44', m1_closed_broker: '2026-12-27 09:57:00',
  m5_closed_broker: '2026-12-27 09:50:00', chat_clock: '2026-12-27T11:29:10+03:30', age_seconds: 75,
}
const NO_CLOCKS = { scan_id: null, read_written_broker: null, read_tick_broker: null, m1_closed_broker: null, m5_closed_broker: null, chat_clock: null, age_seconds: null }
const PASTED = { source: 'PLAN_BLOCK', format_version: 2, block_sha256: SHA, seen_at: SEEN }
const FILED = { ...PASTED, source: 'PLAN_FILE', inbox_file: FILE }
const ready = (change: Partial<PlanInboxRow> = {}): PlanInboxRow => {
  const row: PlanInboxRow = { file_name: FILE, size_bytes: 400, mtime_ms: 1_798_000_000_000, block_sha256: SHA, state: 'READY', refusal: null, age_seconds: 75, seen_at: SEEN, card_id: null, account_id: accountId, ...change }
  putBackInboxRow(temp.db, row)
  return row
}
/** Every row of every table — what a refused create must leave as it was. */
const everything = (): Record<string, unknown[]> => {
  const tables = (temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
  return Object.fromEntries(tables.map((table) => [table, temp.db.prepare(`SELECT * FROM ${table}`).all()]))
}

describe('a plan with the marker', () => {
  it('is written with its record — pasted, version 1 or 2, every clock as the text wrote it', async () => {
    const whole = await plan({ outside: { ...PASTED, ...CLOCKS } })
    expect(whole.status, await whole.clone().text()).toBe(201)
    const bare = await plan({ outside: { ...PASTED, format_version: 1 } })
    expect(bare.status).toBe(201)
    const [first, second] = [(await whole.json()) as Card, (await bare.json()) as Card]
    expect(listAllOutsideCards(temp.db)).toEqual([
      { card_id: first.id, source: 'PLAN_BLOCK', format_version: 2, block_sha256: SHA, seen_at: SEEN, ...CLOCKS },
      { card_id: second.id, source: 'PLAN_BLOCK', format_version: 1, block_sha256: SHA, seen_at: SEEN, ...NO_CLOCKS },
    ].sort((a, b) => (a.card_id < b.card_id ? -1 : 1)))
  })

  it('is taken however old its read is, and ahead of now (R4)', async () => {
    for (const age_seconds of [252_000_000, -7_200]) expect((await plan({ outside: { ...PASTED, ...CLOCKS, age_seconds } })).status, String(age_seconds)).toBe(201)
  })

  it('from the folder: takes its file in the same write', async () => {
    const row = ready()
    const response = await plan({ outside: { ...FILED, ...CLOCKS } })
    expect(response.status, await response.clone().text()).toBe(201)
    const card = (await response.json()) as Card
    expect(listAllInboxRows(temp.db)).toEqual([{ ...row, state: 'TAKEN', card_id: card.id }])
    expect(listAllOutsideCards(temp.db)).toEqual([{ card_id: card.id, source: 'PLAN_FILE', format_version: 2, block_sha256: SHA, seen_at: SEEN, ...CLOCKS }])
  })

  it('from the folder: its age and its first read are the file’s row’s, whatever the page says', async () => {
    ready()
    expect((await plan({ outside: { ...FILED, ...CLOCKS, age_seconds: 9, seen_at: AT.replace('12:00:00+03:30', '08:45:00.000Z') } })).status).toBe(201)
    expect(listAllOutsideCards(temp.db)).toMatchObject([{ age_seconds: 75, seen_at: SEEN }])
  })

  it('from a file that lapsed while its plan was open in the form: taken all the same (his ruling 3)', async () => {
    ready({ state: 'LAPSED' })
    expect((await plan({ outside: FILED })).status).toBe(400) // the row has an age, and this marker no read it was measured from
    expect((await plan({ outside: { ...FILED, ...CLOCKS } })).status).toBe(201)
    expect(listAllInboxRows(temp.db)).toMatchObject([{ state: 'TAKEN' }])
  })

  it('pasted, while the same block is ready in the folder: that file is taken by it — of this account alone', async () => {
    const row = ready()
    ready({ file_name: 'plan-20261227-100500-XAUUSD.txt', account_id: other })
    const card = (await (await plan({ outside: { ...PASTED, ...CLOCKS } })).json()) as Card
    expect(listAllInboxRows(temp.db)).toMatchObject([{ ...row, state: 'TAKEN', card_id: card.id }, { state: 'READY', card_id: null }])
  })

  it('from a file a plan was already saved from — its first answer lost: 409, said as such, and nothing more is written', async () => {
    ready({ age_seconds: null })
    expect((await plan({ outside: FILED })).status).toBe(201)
    const before = everything()
    const again = await plan({ outside: FILED })
    expect([again.status, await again.json()]).toEqual([409, expect.objectContaining({ refused: 'INBOX_TAKEN' })])
    expect(everything()).toEqual(before)
    // A pause begun since does not stand in its place: he would not be told that the plan exists.
    recordOffset(temp.db, { account_id: accountId, login: 53_196_379, broker_day: DAY, offset_minutes: 120, measured_at: AT })
    const account = getAccount(temp.db, accountId)
    expect(account !== null && 'pause' in startPause(temp.db, account, { until: 'resumed' }, new Date(AT), () => crypto.randomUUID())).toBe(true)
    expect(await (await plan({ outside: FILED })).json()).toMatchObject({ refused: 'INBOX_TAKEN' })
    expect(await (await plan({ outside: { ...FILED, block_sha256: 'd4'.repeat(32) } })).json()).toMatchObject({ refused: 'PAUSED' })
  })

  it.each([
    ['is not there', () => undefined],
    ['is another account’s', () => { ready({ account_id: other }) }],
    ['holds another block now', () => { ready({ block_sha256: 'd4'.repeat(32) }) }],
    ['was set aside', () => { ready({ state: 'DISMISSED' }) }],
    ['was taken with another block', () => { ready({ state: 'TAKEN', block_sha256: 'd4'.repeat(32) }) }],
  ])('from a file that %s: 409, and nothing at all is written', async (_name, arrange) => {
    arrange()
    const before = everything()
    const response = await plan({ outside: FILED })
    expect([response.status, await response.json()]).toEqual([409, expect.objectContaining({ refused: 'INBOX_GONE' })])
    expect(everything()).toEqual(before)
  })

  it('a create that fails once the file is taken gives the file back', async () => {
    ready()
    const before = everything()
    // FAIL, not ABORT: the row stays TAKEN after the statement, so only the create's own rollback can give it back.
    temp.db.exec("CREATE TEMP TRIGGER stops AFTER UPDATE ON main.plan_inbox WHEN new.state = 'TAKEN' BEGIN SELECT RAISE(FAIL, 'stopped after the take'); END")
    const response = await plan({ outside: FILED })
    expect([response.status, await response.text()]).toEqual([400, expect.stringContaining('stopped after the take') as string])
    expect(everything()).toEqual(before)
  })
})

describe('the marker is refused, with nothing written', () => {
  it.each([
    ['on another kind', { kind: 'NOTE', symbol: undefined, direction: undefined, entry_price_scaled: undefined, outside: PASTED }],
    ['beside a shadow signal', { outside: PASTED, signal_id: testId('signal') }],
    ['as the scan log’s', { outside: { ...PASTED, source: 'SCAN_LOG' } }],
    ['from a file of version 1', { outside: { ...FILED, format_version: 1 } }],
    ['from a paste that names a file', { outside: { ...PASTED, inbox_file: FILE } }],
    ['from a path', { outside: { ...FILED, inbox_file: '..\\plan.txt' } }],
    ['with no block', { outside: { ...PASTED, block_sha256: undefined } }],
    ['with an age and no read', { outside: { ...PASTED, age_seconds: 5 } }],
    ['with a key it does not know', { outside: { ...PASTED, card_id: testId('card') } }],
  ])('%s', async (_name, more) => {
    const before = everything()
    expect((await plan(more)).status).toBe(400)
    expect(everything()).toEqual(before)
  })

  it('at the door itself, naming the marker: another kind, and a real signal beside it', () => {
    const at = { account_id: accountId, kind: 'PLAN', outside: PASTED }
    const said = (input: Record<string, unknown>): string[] => (CreateCardInputSchema.safeParse(input).error?.issues ?? []).filter((issue) => issue.path[0] === 'outside').map((issue) => issue.message)
    expect(said(at)).toEqual([])
    expect(said({ ...at, kind: 'NOTE' })).toEqual(['only a plan is made from a plan block'])
    expect(said({ ...at, signal_id: testId('signal') })).toEqual(['a plan is made from a block or from a shadow signal, never both'])
  })

  it('in a patch: what a plan was born from is written once', async () => {
    const card = (await (await plan({ outside: PASTED })).json()) as Card
    const before = everything()
    expect((await send('PATCH', `/api/cards/${card.id}`, { outside: { ...PASTED, block_sha256: 'd4'.repeat(32) } })).status).toBe(400)
    expect(everything()).toEqual(before)
  })

  it('by the repository too, whoever calls: another kind, and a second record of one card (D-087)', () => {
    const note = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null }), BY_OWNER)
    const made = createCard(temp.db, makeCard(accountId, { kind: 'PLAN' }), BY_OWNER)
    const marker = { source: 'PLAN_BLOCK', format_version: 2, block_sha256: SHA, seen_at: SEEN, ...NO_CLOCKS } as const
    expect(() => recordOutsideCard(temp.db, note, marker)).toThrow(OutsideRefused)
    recordOutsideCard(temp.db, made, marker)
    expect(() => recordOutsideCard(temp.db, made, marker)).toThrow('UNIQUE')
    expect(() => { takeInboxRow(temp.db, { blockSha: SHA, card: made }) }).toThrow(InboxRefused)
    expect(listAllOutsideCards(temp.db)).toHaveLength(1)
  })
})

describe('a card with no marker', () => {
  it('is the same card, the same answer and the same history as one born with it — but for the marker’s own row', async () => {
    // Each made alone in a journal of its own state: the rows compared are every table's, ids and reference apart.
    const born = async (outside: Record<string, unknown>): Promise<{ answer: Record<string, unknown>; rows: Record<string, unknown[]> }> => {
      const response = await plan(outside)
      const card = (await response.json()) as Card
      const rows = everything()
      temp.db.prepare('DELETE FROM cards WHERE id = ?').run(card.id)
      const plain = JSON.parse(JSON.stringify({ answer: card, rows }).replaceAll(card.id, 'ID').replaceAll(card.ref ?? 'none', 'REF')) as { answer: Record<string, unknown>; rows: Record<string, unknown[]> }
      return plain
    }
    const without = await born({})
    const withIt = await born({ outside: PASTED })
    expect(without.answer).not.toHaveProperty('outside')
    expect(withIt.answer).toEqual(without.answer)
    expect(without.rows.outside_cards).toEqual([])
    expect(withIt.rows.outside_cards).toHaveLength(1)
    const idless = (rows: Record<string, unknown[]>) => JSON.parse(JSON.stringify({ ...rows, outside_cards: [], sqlite_sequence: [] }, (key, value: unknown) => (key === 'id' && typeof value === 'number' ? 0 : value))) as unknown
    expect(idless(withIt.rows)).toEqual(idless(without.rows))
  })
})
