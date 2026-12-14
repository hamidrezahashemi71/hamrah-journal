import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BLANK_FILL_COLUMNS } from '../../shared/day-sync/proposal.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { FEED_PLACE_COLUMNS } from '../../shared/schemas/feed-place.ts'
import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'
import { dayAttachments } from '../http/day-attachments.ts'
import { INSTANT, makeAccount, makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { listAlertsNaming, recordAlert } from './alert-events.ts'
import { applyDaySyncWrites } from './card-batch.ts'
import { fillBlanks } from './card-link.ts'
import { fillStops, STOP_FILL_COLUMNS } from './card-stops.ts'
import { createCard, getCard } from './cards.ts'
import { deleteCard } from './deleted-cards.ts'
import { listNotesByTicket } from './trade-reasons.ts'

/**
 * **What is his is never written by a sync, and what the guard reads of it** (session 6, the brief's items 4, 6, 8).
 *
 * The four columns he decides — setup, checklist, plan answer, mistakes — are in neither of the two lists a sync may
 * fill, and the two writes a sync makes onto an existing card leave them byte for byte. The rest of this file is the
 * two reads that go the other way: what R17 asks of a card, and which alerts name a card's position.
 *
 * Red-proofs, each run against this file alone (five): `setup_id` added to `BLANK_FILL_COLUMNS`; `mistake_tags` added
 * to the stop fill's list; a leg not given its first leg's setup; a deleted first leg's setup still counted; an alert
 * of another account read — each turned a case below red.
 *
 * And three for the plan link's setup (D-536): `trade.setup_id IS NULL` taken out of `inheritPlanSetup` (his "no setup"
 * was replaced); the call made for every fill rather than the one that sets the link (the form-linked card was tagged);
 * a second `SET setup_id` written in another repository file (the one-writer case named it).
 */
const OWNER_COLUMNS = ['setup_id', 'checklist_answers', 'plan_adherence', 'mistake_tags'] as const
const his = { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'] } as const
const asHis = () => ({ ...his, checklist_answers: { ...his.checklist_answers }, mistake_tags: [...his.mistake_tags] })
const AT = '2026-10-12T12:16:38+03:30'

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

describe('the columns a sync may fill', () => {
  it('name none of his four — in the blank fill, or in the stop fill', () => {
    for (const column of OWNER_COLUMNS) {
      expect(BLANK_FILL_COLUMNS as readonly string[]).not.toContain(column)
      expect(STOP_FILL_COLUMNS as readonly string[]).not.toContain(column)
    }
    // ★ (0036) is his too: no fill names it (D-594).
    expect(BLANK_FILL_COLUMNS as readonly string[]).not.toContain('starred')
    expect(STOP_FILL_COLUMNS as readonly string[]).not.toContain('starred')
    // And «سنجاق» (0087): his, by its own route alone.
    expect(BLANK_FILL_COLUMNS as readonly string[]).not.toContain('day_tack')
    expect(STOP_FILL_COLUMNS as readonly string[]).not.toContain('day_tack')
    // And where he moved a card to (0091): his, by its own route alone.
    for (const column of FEED_PLACE_COLUMNS) expect([...BLANK_FILL_COLUMNS, ...STOP_FILL_COLUMNS] as readonly string[]).not.toContain(column)
    // The position is the broker's fact, so it is the one new column a sync does fill — into a blank, once.
    expect(BLANK_FILL_COLUMNS).toContain('mt5_position_ticket')
  })

  it('leave his four exactly as he set them when a link fills the card’s blanks', () => {
    const account = createAccount(temp.db, makeAccount())
    const typed = createCard(temp.db, makeTradeCard(account.id, asHis()), { by: 'owner' })
    const linked = fillBlanks(temp.db, { card_id: typed.id, values: { mt5_ticket: 'DEAL:70', commission_minor: -35, swap_minor: 0, mt5_broker_time: '2026-10-12T11:00:00', mt5_position_ticket: 'POSITION:7' } }, AT, { by: 'sync' })
    expect(linked).toEqual({ ...typed, mt5_ticket: 'DEAL:70', commission_minor: -35, swap_minor: 0, mt5_broker_time: '2026-10-12T11:00:00', mt5_position_ticket: 'POSITION:7', updated_at: AT })
    expect(getCard(temp.db, typed.id)).toMatchObject(his)
  })

  it('leave his four exactly as he set them when the stops are filled, and a position once written is not written again', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { ...asHis(), mt5_ticket: 'DEAL:70', mt5_position_ticket: 'POSITION:7', stop_price_scaled: null, target_price_scaled: null }), { by: 'owner' })
    const stopped = fillStops(temp.db, { card_id: card.id, ticket: 'DEAL:70', values: { stop_price_scaled: 438_941, stop_source: 'ORDER', stop_set_broker_time: '2026-10-12T11:00:00', target_price_scaled: 440_354 } }, AT, { by: 'sync' })
    expect(stopped).toMatchObject({ ...his, stop_price_scaled: 438_941, stop_source: 'ORDER', target_price_scaled: 440_354 })
    expect(fillBlanks(temp.db, { card_id: card.id, values: { mt5_position_ticket: 'POSITION:8' } }, AT, { by: 'sync' }).mt5_position_ticket).toBe('POSITION:7')
  })
})

/**
 * **The one exception, and how narrow it is** (owner's ruling, 2026-10-13, D-536): the write that sets a trade's plan
 * link carries the plan's setup into a trade that names none. `setup_id` is still in neither fill list (the first case
 * above), and the other three columns are still written by nothing but his form. **And his press since PLAY-1A** (his
 * ruling Q3, 2026-11-13, D-993): `card-play.ts`'s `tagPlays` — his one press on a trade «پایان روز» lists — writes the
 * same column the same narrow way, into a blank only (`play-routes.integration.test.ts`). Two writers, each named.
 */
describe('the setup a plan link carries', () => {
  const planWith = (accountId: string, setupId: string | null) =>
    createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { direction: 'LONG', setup_id: setupId }), { by: 'owner' })

  it('is the only one of his four the link writes, and only into a blank', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = planWith(account.id, 'SP2L@1.0')
    const blank = createCard(temp.db, makeTradeCard(account.id), { by: 'owner' })
    expect(fillBlanks(temp.db, { card_id: blank.id, values: { from_plan_card_id: plan.id } }, AT, { by: 'sync' })).toEqual({
      ...blank, from_plan_card_id: plan.id, setup_id: 'SP2L@1.0', updated_at: AT,
    })

    const decided = createCard(temp.db, makeTradeCard(account.id, { ...asHis(), setup_id: 'NONE', checklist_answers: null }), { by: 'owner' })
    fillBlanks(temp.db, { card_id: decided.id, values: { from_plan_card_id: plan.id } }, AT, { by: 'sync' })
    expect(getCard(temp.db, decided.id)).toMatchObject({ setup_id: 'NONE', plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'] })
  })

  it('is not carried by a fill that sets no link, nor called again for a card already linked', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = planWith(account.id, 'SP2L@1.0')
    // Linked by the form, his setup left blank: a later fill of the ticket is not the link, and tags nothing.
    const linked = createCard(temp.db, makeTradeCard(account.id, { from_plan_card_id: plan.id }), { by: 'owner' })
    fillBlanks(temp.db, { card_id: linked.id, values: { mt5_ticket: 'DEAL:70', from_plan_card_id: plan.id } }, AT, { by: 'sync' })
    expect(getCard(temp.db, linked.id)).toMatchObject({ mt5_ticket: 'DEAL:70', setup_id: null })
  })

  /**
   * **A leg follows leg 1's setup, also when the leg is linked to a plan** (owner's ruling, 2026-10-13, D-540, reversing
   * D-536's "a leg linked to a plan holds the plan's setup as its own"). Red first, against this file alone: without
   * the leg condition in `inheritPlanSetup`, leg 2 held the plan's setup as its own, and so stopped following leg 1's.
   */
  it('is not taken by a pyramid’s later leg, which goes on following leg 1 — leg 1 itself takes it', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = planWith(account.id, 'SP2L@1.0')
    const first = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:70', pyramid_id: 'DEAL:70', leg_index: 1 }), { by: 'owner' })
    const second = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:71', pyramid_id: 'DEAL:70', leg_index: 2 }), { by: 'owner' })

    fillBlanks(temp.db, { card_id: second.id, values: { from_plan_card_id: plan.id } }, AT, { by: 'sync' })
    expect(getCard(temp.db, second.id)).toMatchObject({ from_plan_card_id: plan.id, setup_id: null })

    fillBlanks(temp.db, { card_id: first.id, values: { from_plan_card_id: plan.id } }, AT, { by: 'sync' })
    expect(getCard(temp.db, first.id)).toMatchObject({ from_plan_card_id: plan.id, setup_id: 'SP2L@1.0' })
    // And what R17 reads for the leg is leg 1's, through the leg's own empty column.
    expect(listNotesByTicket(temp.db, account.id, 'TRADE', ['DEAL:71']).get('DEAL:71')?.has_setup).toBe(true)
  })

  /** His main flow — a pending order's fill, written by the sync already linked — through the same one statement. */
  it('is not taken by a later leg the sync creates already linked, and is by a first leg created the same way', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = planWith(account.id, 'SP2L@1.0')
    const linked = (ticket: string, leg_index: number) => makeTradeCard(account.id, { mt5_ticket: ticket, pyramid_id: 'DEAL:80', leg_index, from_plan_card_id: plan.id })
    const [first, second] = applyDaySyncWrites(temp.db, [{ create: linked('DEAL:80', 1) }, { create: linked('DEAL:81', 2) }], AT)
    expect([first?.setup_id, second?.setup_id]).toEqual(['SP2L@1.0', null])
  })

  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('has one writer outside his form: no other statement in the server sets the column', () => {
    const writers = sourceFilesUnder('server')
      .filter((path) => !path.endsWith('.test.ts') && !path.startsWith('server/test-support/'))
      // Anywhere in the SET list of an UPDATE of cards, within one literal: `SET updated_at = ?, setup_id = ?` is a writer too.
      .filter((path) => /UPDATE\s+cards\b[^`'"]*\bSET\b[^`'"]*\bsetup_id\s*=/.test(readFileSync(join(ROOT, path), 'utf8')))
    expect(writers).toEqual(['server/repository/card-link.ts', 'server/repository/card-play.ts'])
  }, 60_000)

  /**
   * **«طبق پلن؟» has one writer outside his form** (HOUG-1, D-1024): the dialog after a result, into the blank only — no
   * fill names it. Red-proof, against this file alone: a second `SET plan_adherence` in another repository file.
   */
  it('has one writer of «طبق پلن؟» outside his form: the answer after a result', () => {
    expect(BLANK_FILL_COLUMNS as readonly string[]).not.toContain('plan_adherence')
    const writers = sourceFilesUnder('server')
      .filter((path) => !path.endsWith('.test.ts') && !path.startsWith('server/test-support/'))
      .filter((path) => /UPDATE\s+cards\b[^`'"]*\bSET\b[^`'"]*\bplan_adherence\s*=/.test(readFileSync(join(ROOT, path), 'utf8')))
    expect(writers).toEqual(['server/repository/card-adherence.ts'])
  }, 60_000)

  /**
   * **A risk typed afterwards is his press alone** (PLAYS-1C, 0071, D-1002): no fill names it, and one file of the server
   * writes it — the press and its undo. Red-proof, against this file alone: a second `SET risk_typed_minor` in another
   * repository file.
   */
  it('has one writer of a typed risk: no fill names it, and no other statement in the server sets it', () => {
    for (const column of ['risk_typed_minor', 'risk_typed_at']) {
      expect(BLANK_FILL_COLUMNS as readonly string[]).not.toContain(column)
      expect(STOP_FILL_COLUMNS as readonly string[]).not.toContain(column)
    }
    const writers = sourceFilesUnder('server')
      .filter((path) => !path.endsWith('.test.ts') && !path.startsWith('server/test-support/'))
      .filter((path) => /UPDATE\s+cards\b[^`'"]*\bSET\b[^`'"]*\brisk_typed_(?:minor|at)\s*=/.test(readFileSync(join(ROOT, path), 'utf8')))
    expect(writers).toEqual(['server/repository/card-risk-typed.ts'])
  }, 60_000)
})

describe('what R17 asks of a card', () => {
  const notes = (accountId: string, ...tickets: string[]) => Object.fromEntries(listNotesByTicket(temp.db, accountId, 'TRADE', tickets))

  it('says, per ticket, whether the reason is written, a setup named and the plan question answered', () => {
    const account = createAccount(temp.db, makeAccount())
    createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:70', body: '   ' }), { by: 'owner' })
    createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:71', body: 'Breakout.', setup_id: 'NONE', plan_adherence: 'NO' }), { by: 'owner' })
    expect(notes(account.id, 'DEAL:70', 'DEAL:71', 'DEAL:99')).toEqual({
      'DEAL:70': { has_reason: false, has_setup: false, has_adherence: false, has_exit: true },
      'DEAL:71': { has_reason: true, has_setup: true, has_adherence: true, has_exit: true },
    })
  })

  /** GREEN-3 (D-687): an exit that says only OTHER — his reason, else MetaTrader's — with nothing written. */
  it('says whether a live result closing it explains its exit', () => {
    const account = createAccount(temp.db, makeAccount())
    let n = 0
    const tradeClosedBy = (result: Partial<Card>): string => {
      n += 1
      const ticket = `DEAL:${String(70 + n)}`
      const trade = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: ticket, body: 'x' }), { by: 'owner' })
      createCard(temp.db, makeResultCard(account.id, { mt5_ticket: `DEAL:${String(170 + n)}`, settles_card_id: trade.id, exit_reason: 'OTHER', body: '', ...result }), { by: 'owner' })
      return ticket
    }
    const hasExit = (ticket: string) => notes(account.id, ticket)[ticket]?.has_exit
    expect(hasExit(tradeClosedBy({}))).toBe(false)
    expect(hasExit(tradeClosedBy({ exit_why: 'FEAR' }))).toBe(true)
    expect(hasExit(tradeClosedBy({ body: 'بستم چون خبر بود' }))).toBe(true)
    expect(hasExit(tradeClosedBy({ exit_reason: 'STOP', exit_why: 'OTHER' }))).toBe(false)
    expect(hasExit(tradeClosedBy({ exit_reason: null }))).toBe(true)
    const deleted = tradeClosedBy({})
    const result = temp.db.prepare('SELECT id FROM cards WHERE settles_card_id = (SELECT id FROM cards WHERE mt5_ticket = ?)').get(deleted) as { id: string }
    deleteCard(temp.db, result.id, AT)
    expect(hasExit(deleted)).toBe(true)
  })

  it('counts a leg under its pyramid’s first leg’s setup — until that card is deleted, and never across accounts', () => {
    const account = createAccount(temp.db, makeAccount())
    const other = createAccount(temp.db, makeAccount({ name: 'Another' }))
    const first = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:70', pyramid_id: 'DEAL:70', leg_index: 1, setup_id: 'SP2L@1.0' }), { by: 'owner' })
    createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:71', pyramid_id: 'DEAL:70', leg_index: 2 }), { by: 'owner' })
    createCard(temp.db, makeTradeCard(other.id, { mt5_ticket: 'DEAL:72', pyramid_id: 'DEAL:70', leg_index: 2 }), { by: 'owner' })
    expect(notes(account.id, 'DEAL:71')['DEAL:71']?.has_setup).toBe(true)
    expect(notes(other.id, 'DEAL:72')['DEAL:72']?.has_setup).toBe(false)

    deleteCard(temp.db, first.id, AT)
    expect(notes(account.id, 'DEAL:71')['DEAL:71']?.has_setup).toBe(false)
  })
})

describe('the mistakes the guard’s alerts offer, read with a day', () => {
  const alert = (accountId: string, rule: string, subject: string, brokerDay = '2026-10-12'): AlertEvent => ({
    id: testId('alert'), account_id: accountId, rule, level: 2, subject, step: 0,
    broker_day: brokerDay, broker_time: `${brokerDay}T12:00:00`, day: brokerDay, occurred_at: INSTANT, measured: { symbol: 'XAUUSD' },
  })

  it('reads the alerts that name a card’s position, on any day, and no other account’s', () => {
    const account = createAccount(temp.db, makeAccount())
    const other = createAccount(temp.db, makeAccount({ name: 'Another' }))
    recordAlert(temp.db, alert(account.id, 'R3', 'POSITION:7'))
    recordAlert(temp.db, alert(account.id, 'R16', 'POSITION:7', '2026-10-13'))
    recordAlert(temp.db, alert(account.id, 'R4', '7+8'))
    recordAlert(temp.db, alert(account.id, 'R3', 'POSITION:9'))
    recordAlert(temp.db, alert(account.id, 'R1', ''))
    recordAlert(temp.db, alert(other.id, 'R5', 'POSITION:7'))
    expect(listAlertsNaming(temp.db, account.id, ['POSITION:7'])).toEqual([
      { rule: 'R16', subject: 'POSITION:7' }, { rule: 'R3', subject: 'POSITION:7' }, { rule: 'R4', subject: '7+8' },
    ])
    expect(listAlertsNaming(temp.db, account.id, [])).toEqual([])
  })

  it('offers each measured tag on its card with the day’s read, and stores nothing', () => {
    const account = createAccount(temp.db, makeAccount())
    const tagged = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:70', mt5_position_ticket: 'POSITION:7', mistake_tags: ['NO_STOP'] }), { by: 'owner' })
    const typed = createCard(temp.db, makeTradeCard(account.id), { by: 'owner' })
    recordAlert(temp.db, alert(account.id, 'R3', 'POSITION:7'))
    recordAlert(temp.db, alert(account.id, 'R16', 'POSITION:7', '2026-10-13'))
    recordAlert(temp.db, alert(account.id, 'R4', '7+8'))

    expect(dayAttachments(temp.db, account.id, [tagged, typed]).mistake_proposals).toEqual([
      { card_id: tagged.id, mistake: 'MOVED_STOP', rule: 'R16' },
      { card_id: tagged.id, mistake: 'OVERSIZED', rule: 'R4' },
    ])
    // Derived on the read: the card is as he left it.
    expect(getCard(temp.db, tagged.id)).toEqual(tagged)
  })
})
