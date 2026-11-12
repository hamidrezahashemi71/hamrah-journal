import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BY_OWNER, latestRevisionId } from '../repository/card-revisions.ts'
import { createCard, listCardsByDay, updateCard } from '../repository/cards.ts'
import { deleteCard, restoreCard } from '../repository/deleted-cards.ts'
import { createLiveCard } from '../repository/live-cards.ts'
import { markMissed } from '../repository/plan-missed.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { makeCard, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { D1, D3, seedStatsJournal } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { statsRoutes } from './stats-routes.ts'

/**
 * **UX-8 B3's sweep: the states a live session leaves, each read by the statistics page** (the owner's report of
 * 2026-11-04 — «آمار خوانده نشد: internal error», intermittent, the server log silent). One journal at a time, the
 * stats fixture plus one state; the report must answer 200 for every one.
 */
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = seedStatsJournal(temp.db).account.id
})
afterEach(() => { temp.cleanup() })

const read = async (dbFile = temp.dbFile): Promise<{ status: number; body: unknown }> => {
  const routes = statsRoutes({
    db: temp.db, dbFile, mediaRoot: temp.mediaRoot, exportRoot: null, newId: () => crypto.randomUUID(),
    pickFolder: () => Promise.resolve(null), today: () => D3, dataRoot: temp.dataRoot,
  })
  const response = await routes.request(`/accounts/${accountId}?from=${D1}&to=${D3}`)
  return { status: response.status, body: await response.json() }
}
const at = (hhmm: string): string => `${D3}T${hhmm}:00+03:30`
const trade = (hhmm: string) => createCard(temp.db, makeTradeCard(accountId, { day: D3, occurred_at: at(hhmm), volume_lots_hundredths: 1 }), BY_OWNER)
const live = (of: ReturnType<typeof trade>, hhmm: string) => {
  updateCard(temp.db, of.id, { body: `${of.body}\nhigher low` }, at(hhmm), BY_OWNER)
  return createLiveCard(temp.db, { trade: of, kind: 'LIVE', revisionId: latestRevisionId(temp.db, of.id) ?? 0, body: 'higher low', at: at(hhmm), day: D3, id: testId(`live${hhmm.replace(':', '')}`) })
}

const STATES: readonly (readonly [string, () => void])[] = [
  ['an open trade with its #live', () => { live(trade('10:00'), '10:05') }],
  ['a #live whose trade was deleted (in the bin)', () => { const t = trade('10:00'); live(t, '10:05'); deleteCard(temp.db, t.id, at('10:06')) }],
  ['a trade deleted and restored', () => { const t = trade('10:00'); deleteCard(temp.db, t.id, at('10:06')); restoreCard(temp.db, t.id) }],
  ['a result filed on another day than its trade', () => { const t = trade('23:50'); createCard(temp.db, makeResultCard(accountId, { day: '2026-10-23', occurred_at: '2026-10-23T00:20:00+03:30', settles_card_id: t.id, profit_minor: 500, loss_minor: 0 }), BY_OWNER) }],
  ['a missed plan and a withdrawn one', () => {
    const plan = (hhmm: string) => createCard(temp.db, makeCard(accountId, { kind: 'PLAN', day: D3, occurred_at: at(hhmm), body: 'plan', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000 }), BY_OWNER)
    markMissed(temp.db, plan('08:00').id, { utc: '2026-10-22T05:00:00.000Z', withOffset: at('08:30') }, BY_OWNER)
    withdrawPlan(temp.db, plan('08:10').id, { id: crypto.randomUUID(), at: at('08:40') }, BY_OWNER)
  }],
  ['a result whose trade is deleted', () => {
    const t = trade('10:00')
    createCard(temp.db, makeResultCard(accountId, { day: D3, occurred_at: at('10:30'), settles_card_id: t.id, profit_minor: 500, loss_minor: 0 }), BY_OWNER)
    deleteCard(temp.db, t.id, at('10:40'))
  }],
  ['a trade with no symbol and no prices', () => { createCard(temp.db, makeCard(accountId, { kind: 'TRADE', day: D3, occurred_at: at('11:00'), body: 'quick scalp' }), BY_OWNER) }],
]

describe('every state a live session leaves', () => {
  it.each(STATES)('%s — the report answers 200', async (_name, arrange) => {
    arrange()
    expect(listCardsByDay(temp.db, accountId, D3).length).toBeGreaterThan(0)
    const answer = await read()
    expect(answer.status, JSON.stringify(answer.body).slice(0, 300)).toBe(200)
  })
})

/**
 * **A read that fails says why, by name, and leaves its trace** (B3 (ii)+(iii)). None of the states above reproduces
 * his 500, so the cause stays unnamed (no invented one); what changes is that the next one is named on the page and
 * written to the log. A journal file the read-only connection cannot open is a real failure of that read, arranged
 * without touching the journal.
 */
describe('a failed read', () => {
  it('answers 500 with its name, never «internal error», and logs the request, the stack and the name', async () => {
    const logged: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((line: unknown) => { logged.push(String(line)) })
    try {
      const answer = await read(path.join(temp.dataRoot, 'no-such-journal.db'))
      expect(answer).toEqual({ status: 500, body: { error: 'JOURNAL_UNREADABLE' } })
      expect(logged).toHaveLength(1)
      const [line = ''] = logged
      expect(line.startsWith(`[500] GET /accounts/${accountId}: SqliteError: unable to open database file`), line).toBe(true)
      expect(line.endsWith('→ JOURNAL_UNREADABLE'), line).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })
})
