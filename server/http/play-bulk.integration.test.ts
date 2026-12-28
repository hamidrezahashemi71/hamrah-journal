import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { DEFAULT_PROP_RULES } from '../../shared/schemas/prop-rules.ts'
import { PlayBulkPreviewSchema, type PlayBulkExpect, type PlayBulkPreview } from '../../shared/schemas/play-bulk.ts'
import type { SetupInput } from '../../shared/schemas/setup.ts'
import { restoreBackup } from '../backup/restore.ts'
import { takeBackup } from '../backup/export.ts'
import { createAccount } from '../repository/accounts.ts'
import { setAttachedTo } from '../repository/card-attachments.ts'
import { linkTradeToPlan } from '../repository/card-link.ts'
import { writePlay } from '../repository/play-bulk-card.ts'
import { BY_OWNER, listAllRevisions, listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { deleteCard, restoreCard } from '../repository/deleted-cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { savePropRules } from '../repository/guard-settings.ts'
import { createSetup, listAllSetups, listSetups, retireSetup, saveSetup } from '../repository/setups.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { INSTANT, makeAccount, makeCard, makeCardOfKind, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { lendOwnOrders } from './own-orders-door.ts'

/**
 * **«تغییر گروهی پلی», through the real HTTP surface** (SETUP-BULK-1, D-1189; the owner's rulings of 2026-12-02 11:16) — on a
 * journal shaped like his first use: a position of three legs whose third he does not paste, a pair on another play, the cards
 * the rule must leave alone beside them. The executor's reader is lent as a key; nothing here sends anything.
 *
 * Red-proofs, each against this file alone: the legs that follow leg 1 written; the confirmed preview not compared; the write
 * outside one transaction; the undo without "still the play it wrote"; without the checklist's class; reaching a batch that is
 * not the last.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let accountId: string
let ids: number
let clock: string
let key: (planId: string) => string | null
let sort: number

const DAY = '2026-11-23'
const at = (time: string, day = DAY): string => `${day}T${time}:00+03:30`
const PRESS = '2026-12-02T14:02:00+03:30'
const [FADE, TREND, OLD] = ['play-fade', 'play-trend', 'play-old']

const makeApp = (instance: 'WORK' | 'SIM' = 'WORK') => createApp({
  db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, instance,
  now: () => new Date(clock), newId: () => `0000000a-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
})

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  sort = 0
  clock = PRESS
  key = () => 'plan-filled'
  app = makeApp()
  lendOwnOrders(temp.db, { key: (planId) => key(planId), alternativeFilled: () => false })
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari' })).id
  for (const [id, name] of [[FADE, 'FADE'], [TREND, 'TREND'], [OLD, 'OLD']] as const) {
    createSetup(temp.db, id, { name, version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [{ item_id: '1', wording: 'one' }] }, at('10:58', '2026-12-02'))
  }
})
afterEach(() => { temp.cleanup() })

const written = (time: string, over: Partial<Card> = {}): Partial<Card> => ({ day: DAY, occurred_at: at(time), created_at: at(time), updated_at: at(time), sort_index: ++sort, ...over })
const plan = (time: string, over: Partial<Card> = {}): Card => createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, written(time, { setup_id: 'NONE', ...over })), BY_OWNER)
/** A trade with its plan and — unless it is open — the result that closed it. */
function pair(time: string, over: Partial<Card> = {}, its: Partial<Card> = {}, open = false): { trade: Card; plan: Card } {
  const from = plan(time, { setup_id: over.setup_id ?? 'NONE', ...its })
  const made = createCard(temp.db, makeTradeCard(accountId, written(time, { setup_id: 'NONE', from_plan_card_id: from.id, mt5_ticket: `DEAL:${String(++sort)}`, ...over })), BY_OWNER)
  if (!open) createCard(temp.db, makeResultCard(accountId, written('17:00', { settles_card_id: made.id, loss_minor: 942 })), { by: 'sync' })
  return { trade: made, plan: from }
}
/** Three legs of one position, the two later ones naming no play of their own. */
function position() {
  const leg = (k: number) => pair(`12:5${String(k)}`, { mt5_ticket: `DEAL:90${String(k)}`, pyramid_id: 'DEAL:901', leg_index: k, setup_id: k === 1 ? 'NONE' : null })
  return [leg(1), leg(2), leg(3)] as const
}
const ref = (card: Card): string => card.ref ?? ''
const playNow = (card: Card): string | null | undefined => getCard(temp.db, card.id)?.setup_id

const post = (path: string, body: unknown, through = app, account = accountId) =>
  through.request(`/api/plays/accounts/${account}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
async function preview(cards: readonly (Card | string)[], setup_id: string | null = FADE, through = app): Promise<PlayBulkPreview> {
  const answer = await post('bulk/preview', { refs: cards.map((card) => (typeof card === 'string' ? card : ref(card))), setup_id }, through)
  expect(answer.status).toBe(200)
  return PlayBulkPreviewSchema.parse(await answer.json())
}
const change = async (cards: readonly Card[], setup_id: string, expect: PlayBulkExpect, through = app) => {
  const answer = await post('bulk', { refs: cards.map(ref), setup_id, expect }, through)
  return { status: answer.status, body: await answer.json() as Record<string, unknown> }
}
/** The preview confirmed as shown. */
const confirm = async (cards: readonly Card[], setup_id: string = FADE): Promise<string> => {
  const { status, body } = await change(cards, setup_id, (await preview(cards, setup_id)).expect)
  expect(status).toBe(200)
  return body.batch_id as string
}
const undo = async (batch_id: string, through = app) => {
  const answer = await post('bulk/undo', { batch_id }, through)
  return { status: answer.status, body: await answer.json() as Record<string, unknown> }
}
/** Everything a refusal must leave as it was. */
const journal = () => JSON.stringify([listAllCards(temp.db), listAllRevisions(temp.db)])

describe('the preview', () => {
  it('names every card: the pasted with its pair, the leg he did not paste with its plan, and nothing that is only near them', async () => {
    const [one, two, three] = position()
    const other = pair('14:10', { setup_id: OLD })
    const beside = plan('12:40') // a card drawn under a moved plan, an alternative of it: neither is the same trade
    setAttachedTo(temp.db, beside.id, one.plan.id)
    const before = journal()
    const shown = await preview([one.trade, two.trade, other.trade])
    expect(shown.changing.map((group) => group.map((row) => row.ref))).toEqual([[one.trade, one.plan, two.trade, two.plan].map(ref), [other.trade, other.plan].map(ref)])
    expect(shown.pulled.map((row) => [row.ref, row.why?.by, row.why?.ref])).toEqual([[ref(three.trade), 'leg', ref(one.trade)], [ref(three.plan), 'plan', ref(three.trade)]])
    expect(shown.counts).toEqual({ cards: 8, trades: 4, plans: 4 })
    expect(shown.expect.written).toHaveLength(6)
    expect([shown.read, shown.found, shown.after_close, shown.older, shown.off_list, shown.last]).toEqual([3, 3, 4, { made_at: at('10:58', '2026-12-02'), cards: 8 }, false, null])
    expect(journal()).toBe(before)
  })

  it('says each card that stays and why: no card, another account’s, the bin’s, one with no play', async () => {
    const there = createAccount(temp.db, makeAccount({ name: 'Cup' })).id
    const his = createCard(temp.db, makeTradeCard(there, written('10:00')), BY_OWNER)
    const note = createCard(temp.db, makeCard(accountId, written('10:01', { kind: 'NOTE', timeframe: null })), BY_OWNER)
    const { trade, plan: its } = pair('10:02', {}, { setup_id: null })
    deleteCard(temp.db, trade.id, at('18:00'))
    const shown = await preview(['T-00000', his, note, trade])
    expect(shown.unchanged.map((one) => one.reason)).toEqual([
      { code: 'NOT_FOUND' }, { code: 'OTHER_ACCOUNT', account: 'Cup' }, { code: 'NO_PLAY', kind: 'NOTE' }, { code: 'BINNED' },
    ])
    expect([shown.read, shown.found, shown.counts.cards]).toEqual([4, 3, 0])
    // Its plan, pasted, has no live trade left: an open plan, changed on its own card.
    expect((await preview([its])).unchanged[0]?.reason).toEqual({ code: 'BINNED_MEMBER', ref: ref(trade) })
  })

  it('warns when the play is off the account’s own list, and never of a list that is off', async () => {
    const { trade } = pair('10:00')
    expect((await preview([trade])).off_list).toBe(false)
    savePropRules(temp.db, accountId, { ...DEFAULT_PROP_RULES, allowed_setups: ['TREND'] }, PRESS)
    expect((await preview([trade])).off_list).toBe(true)
    expect((await preview([trade], TREND)).off_list).toBe(false)
  })

  it('opens with nothing pasted and no play pressed; a play the list does not hold is a 400, an account that is none a 404', async () => {
    expect(await preview([], null)).toMatchObject({ read: 0, found: 0, changing: [], blocked: null, last: null })
    expect((await post('bulk/preview', { refs: [], setup_id: 'nowhere' })).status).toBe(400)
    expect((await post('bulk/preview', { refs: ['t-00000'], setup_id: null })).status).toBe(400)
    expect((await post('bulk/preview', { refs: [], setup_id: null }, app, '00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })
})

describe('the change', () => {
  it('writes each card once, under one batch and one instant — and no row for a leg that follows leg 1', async () => {
    const [one, two, three] = position()
    const shown = await preview([one.trade, two.trade])
    const { status, body } = await change([one.trade, two.trade], FADE, shown.expect)
    expect([status, body.changed, body.written]).toEqual([200, 6, 4])
    for (const card of [one.trade, one.plan, two.plan, three.plan]) {
      expect(playNow(card)).toBe(FADE)
      expect(getCard(temp.db, card.id)?.updated_at).toBe(PRESS)
      expect(listRevisions(temp.db, card.id)[0]).toMatchObject({ actor: 'owner', at: '2026-12-02T10:32:00.000Z', batch_id: body.batch_id, batch_role: 'CHANGE', changes: [{ field: 'setup_id', from: 'NONE', to: FADE }] })
    }
    for (const follower of [two.trade, three.trade]) {
      expect(playNow(follower)).toBeNull()
      expect(listRevisions(temp.db, follower.id)).toHaveLength(1)
    }
    // And the preview asked again says it is done: all six read the play, by their own word or leg 1's.
    const again = await preview([one.trade, two.trade])
    expect([again.already.length, again.counts.cards]).toEqual([6, 0])
  })

  it('writes a later leg itself when its leg 1 is in no live card', async () => {
    const [one, two] = position()
    updateCard(temp.db, one.trade.id, { setup_id: FADE }, at('18:00'), BY_OWNER)
    updateCard(temp.db, one.plan.id, { setup_id: FADE }, at('18:00'), BY_OWNER)
    deleteCard(temp.db, one.trade.id, at('18:01'))
    deleteCard(temp.db, one.plan.id, at('18:01'))
    await confirm([two.trade])
    expect(playNow(two.trade)).toBe(FADE)
  })

  it('keeps everything else of a card: his words, his grade, his «طبق پلن؟»', async () => {
    const { trade } = pair('10:00', { plan_adherence: 'YES', body: 'held it' })
    await confirm([trade])
    expect(getCard(temp.db, trade.id)).toEqual({ ...getCard(temp.db, trade.id), plan_adherence: 'YES', body: 'held it', day: DAY, occurred_at: trade.occurred_at })
  })

  it('refuses a stale preview and answers the fresh one: a play changed by hand, and a leg recorded that would follow', async () => {
    const [one] = position()
    const said = (await preview([one.trade])).expect
    updateCard(temp.db, one.plan.id, { setup_id: OLD }, at('18:00'), BY_OWNER)
    let before = journal()
    const changed = await change([one.trade], FADE, said)
    expect([changed.status, changed.body.refused]).toEqual([409, 'STALE'])
    expect(PlayBulkPreviewSchema.parse(changed.body.preview).expect.written.find((card) => card.card_id === one.plan.id)?.setup_id).toBe(OLD)
    expect(journal()).toBe(before)

    const fresh = (await preview([one.trade])).expect
    createCard(temp.db, makeTradeCard(accountId, written('13:30', { setup_id: null, mt5_ticket: 'DEAL:904', pyramid_id: 'DEAL:901', leg_index: 4 })), { by: 'sync' })
    before = journal()
    const grown = await change([one.trade], FADE, fresh)
    expect([grown.status, grown.body.refused]).toEqual([409, 'STALE']) // the new leg is open besides: its whole position stays
    expect(journal()).toBe(before)
  })

  it('refuses a preview of another play: what he confirmed says its play', async () => {
    const { trade } = pair('10:00')
    const said = (await preview([trade], FADE)).expect
    const { status, body } = await change([trade], TREND, said)
    expect([status, body.refused, playNow(trade)]).toEqual([409, 'STALE', 'NONE'])
  })

  it('refuses when a follower alone was added: the number on the button would be untrue', async () => {
    const [one] = position()
    const said = (await preview([one.trade])).expect
    const { trade } = pair('13:30', { setup_id: null, mt5_ticket: 'DEAL:904', pyramid_id: 'DEAL:901', leg_index: 4 }, { setup_id: FADE })
    expect((await preview([one.trade])).expect).toEqual({ ...said, changing: expect.arrayContaining([...said.changing, trade.id]) as string[] })
    expect((await change([one.trade], FADE, said)).body.refused).toBe('STALE')
  })

  it('a card put in the bin since is said by name and never skipped', async () => {
    const { trade, plan: its } = pair('10:00')
    const said = (await preview([trade])).expect
    deleteCard(temp.db, its.id, at('18:00'))
    const before = journal()
    const { status, body } = await change([trade], FADE, said)
    expect([status, body.refused]).toEqual([409, 'STALE'])
    expect(PlayBulkPreviewSchema.parse(body.preview).unchanged).toMatchObject([{ ref: ref(trade), reason: { code: 'BINNED_MEMBER', ref: ref(its) } }])
    expect(journal()).toBe(before)
  })

  it('is all or nothing: the third card failing leaves every card and every history as they were', async () => {
    const pairs = [pair('10:00'), pair('10:10')]
    const said = (await preview(pairs.map((one) => one.trade))).expect
    const third = said.written[2]?.card_id ?? ''
    temp.db.exec(`CREATE TEMP TRIGGER third_fails BEFORE UPDATE ON main.cards WHEN OLD.id = '${third}' BEGIN SELECT RAISE(ABORT, 'the third card fails'); END`)
    const before = journal()
    expect((await change(pairs.map((one) => one.trade), FADE, said)).status).toBe(400)
    expect(journal()).toBe(before)
  })

  it('refuses a retired play, with nothing written', async () => {
    const { trade } = pair('10:00')
    const said = (await preview([trade])).expect
    retireSetup(temp.db, FADE, PRESS)
    const before = journal()
    expect((await preview([trade])).blocked).toBe('RETIRED')
    const { status, body } = await change([trade], FADE, said)
    expect([status, body.refused, journal() === before]).toEqual([409, 'RETIRED', true])
  })

  it('a rule of the journal that refuses one card is a 409 naming it, and a card gone is a throw', () => {
    const { trade } = pair('10:00')
    const batch = { id: '0000000b-0000-4000-8000-000000000001', role: 'CHANGE' } as const
    expect(() => { writePlay(temp.db, trade.id, 'nowhere', PRESS, batch) }).toThrow(expect.objectContaining({ coded: { code: 'REFUSED', detail: { ref: ref(trade), reason: expect.stringContaining('not in the Settings list') as string } } }) as Error)
    deleteCard(temp.db, trade.id, at('18:00'))
    expect(() => { writePlay(temp.db, trade.id, FADE, PRESS, batch) }).toThrow(expect.objectContaining({ coded: { code: 'REFUSED', detail: { ref: ref(trade), reason: 'GONE' } } }) as Error)
  })
})

describe('what is never moved', () => {
  it('an open trade, with its plan — and a closed one beside it still moves', async () => {
    const open = pair('10:00', {}, {}, true)
    const closed = pair('11:00')
    const shown = await preview([open.trade, closed.trade])
    expect(shown.unchanged.map((one) => [one.ref, one.reason.code])).toEqual([[ref(open.trade), 'OPEN'], [ref(open.plan), 'GROUP']])
    await confirm([open.trade, closed.trade])
    expect([playNow(open.trade), playNow(open.plan), playNow(closed.trade)]).toEqual(['NONE', 'NONE', FADE])
  })

  it('a plan whose order is or may be in MetaTrader — and with nobody to ask, every plan', async () => {
    const { trade } = pair('10:00')
    for (const said of ['plan-live', 'plan-unknown', null]) {
      key = () => said
      const shown = await preview([trade])
      expect([shown.counts.cards, shown.unchanged.map((one) => one.reason.code)], String(said)).toEqual([0, ['GROUP', 'ORDER']])
    }
  })

  it('a plan with an order recorded and not at its end, though its deal says filled: the rest of it may still be working', async () => {
    const { trade, plan: its } = pair('10:00')
    const said = (await preview([trade])).expect
    insertExecutorOrder(temp.db, {
      id: 'k3f9x2ab', account_id: accountId, plan_card_id: its.id, login: 53_238_766, status: 'PLACED', refusal: null, retcode: 10_009, risk_minor: 5_200, expires_broker: '2026-11-23T12:52:00',
      order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null,
      cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 1,
      created_at: '2026-11-23T06:45:00.000Z', updated_at: '2026-11-23T06:50:00.000Z',
    })
    expect((await preview([trade])).unchanged.map((one) => one.reason.code)).toEqual(['GROUP', 'ORDER'])
    expect((await change([trade], FADE, said)).body.refused).toBe('STALE')
  })

  it('an order placed between the preview and the press keeps the change from being written', async () => {
    const { trade } = pair('10:00')
    const said = (await preview([trade])).expect
    key = () => 'plan-live'
    const { status, body } = await change([trade], FADE, said)
    expect([status, body.refused, playNow(trade)]).toEqual([409, 'STALE', 'NONE'])
  })

  it('asks the executor once for a plan, however many of its trades are pasted', async () => {
    const { trade, plan: its } = pair('10:00')
    const asked: string[] = []
    const said = (await preview([trade, its])).expect
    key = (planId) => { asked.push(planId); return 'plan-filled' }
    expect((await change([trade, its], FADE, said)).status).toBe(200)
    expect(asked).toEqual([its.id])
  })

  it('a trade holding its play’s checklist answers', async () => {
    const { trade } = pair('10:00', { setup_id: OLD, checklist_answers: { 1: 'YES' } })
    expect((await preview([trade])).unchanged[0]?.reason).toEqual({ code: 'CHECKLIST', setup_id: OLD })
  })

  it('anything in the simulator — its journal, or an account of its kind — by the change and by the undo', async () => {
    const { trade } = pair('10:00')
    const said = (await preview([trade])).expect
    const sim = makeApp('SIM')
    const before = journal()
    expect((await preview([trade], FADE, sim)).blocked).toBe('SIM')
    expect((await change([trade], FADE, said, sim)).body.refused).toBe('SIM')
    expect((await undo('0000000b-0000-4000-8000-000000000001', sim)).body.refused).toBe('SIM')
    const account = createAccount(temp.db, makeAccount({ name: 'Practice', account_type: 'SIM' })).id
    expect(await (await post('bulk/preview', { refs: [], setup_id: FADE }, app, account)).json()).toMatchObject({ blocked: 'SIM' })
    expect(journal()).toBe(before)
  })

  it('the mechanical player’s cards', async () => {
    const { trade } = pair('10:00')
    const his = createAccount(temp.db, makeAccount({ name: 'His', account_type: 'SIM' })).id
    addSimPlayer(temp.db, 'SIM', { account_id: accountId, of_account_id: his, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    expect((await preview([trade])).unchanged.map((one) => one.reason.code)).toEqual(['TWIN', 'TWIN'])
  })
})

describe('the undo of the last change', () => {
  it('puts every card back on the play it had, mixed as they were — a retired one too — and nothing else', async () => {
    const [one, , three] = position()
    const other = pair('14:10', { setup_id: OLD })
    const never = pair('15:00', { setup_id: null })
    retireSetup(temp.db, OLD, PRESS)
    const before = new Map(listAllCards(temp.db).map((card) => [card.id, card.setup_id]))
    const batch = await confirm([one.trade, other.trade, never.trade])
    expect((await preview([], null)).last).toEqual({ batch_id: batch, at: '2026-12-02T10:32:00.000Z', setup_id: FADE, cards: 10, undone: false, refused: [] })
    updateCard(temp.db, one.trade.id, { body: 'an edit of something else since' }, at('18:00', '2026-12-02'), BY_OWNER)
    clock = '2026-12-02T18:30:00+03:30'
    const { status, body } = await undo(batch)
    expect([status, body]).toEqual([200, { reverted: 10, joined: [] }])
    expect(new Map(listAllCards(temp.db).map((card) => [card.id, card.setup_id]))).toEqual(before)
    expect(getCard(temp.db, one.trade.id)?.body).toBe('an edit of something else since')
    expect(listRevisions(temp.db, one.trade.id)[0]).toMatchObject({ batch_id: batch, batch_role: 'UNDO', actor: 'owner', changes: [{ field: 'setup_id', from: FADE, to: 'NONE' }] })
    expect(listRevisions(temp.db, three.trade.id)).toHaveLength(1)
    expect((await preview([], null)).last).toMatchObject({ undone: true, cards: 10, refused: [] })
  })

  it('is refused whole, naming each card: its play changed since, it is in the bin, it answers the new play’s checklist', async () => {
    const [changed, binned, answered, fine] = [pair('10:00'), pair('10:10'), pair('10:20'), pair('10:30')]
    const batch = await confirm([changed, binned, answered, fine].map((one) => one.trade))
    updateCard(temp.db, changed.trade.id, { setup_id: TREND }, at('18:00', '2026-12-02'), BY_OWNER)
    deleteCard(temp.db, binned.trade.id, at('18:01', '2026-12-02'))
    updateCard(temp.db, answered.trade.id, { checklist_answers: { 1: 'YES' } }, at('18:02', '2026-12-02'), BY_OWNER)
    const before = journal()
    const { status, body } = await undo(batch)
    const cards = [{ ref: ref(changed.trade), why: 'CHANGED' }, { ref: ref(binned.trade), why: 'BINNED' }, { ref: ref(answered.trade), why: 'CHECKLIST' }]
    expect([status, body.refused, body.cards]).toEqual([409, 'CHANGED', cards])
    expect((await preview([], null)).last?.refused).toEqual(cards)
    expect(journal()).toBe(before)
    // Each put right, it goes: the play back by hand, the card out of the bin, the answers cleared.
    updateCard(temp.db, changed.trade.id, { setup_id: FADE }, at('18:10', '2026-12-02'), BY_OWNER)
    restoreCard(temp.db, binned.trade.id)
    updateCard(temp.db, answered.trade.id, { checklist_answers: null }, at('18:11', '2026-12-02'), BY_OWNER)
    expect((await undo(batch)).status).toBe(200)
    expect([changed, binned, answered, fine].map((one) => playNow(one.trade))).toEqual(['NONE', 'NONE', 'NONE', 'NONE'])
  })

  it('reaches the last change alone — the last by its rows, not by the clock — and once', async () => {
    const [first, second] = [pair('10:00'), pair('10:10')]
    const one = await confirm([first.trade])
    const two = await confirm([second.trade], TREND) // in the same second
    const before = journal()
    expect((await undo(one)).body.refused).toBe('NOT_LAST')
    expect(journal()).toBe(before)
    expect((await undo(two)).status).toBe(200)
    expect((await undo(two)).body.refused).toBe('UNDONE')
    expect((await undo(one)).body.refused).toBe('NOT_LAST') // taken back, the last is still the last
    expect([playNow(first.trade), playNow(second.trade)]).toEqual([FADE, 'NONE'])
  })

  it('each account has its own last change', async () => {
    const mine = pair('10:00')
    const batch = await confirm([mine.trade])
    const there = createAccount(temp.db, makeAccount({ name: 'Cup' })).id
    expect(((await (await post('bulk/preview', { refs: [], setup_id: null }, app, there)).json()) as PlayBulkPreview).last).toBeNull()
    expect((await post('bulk/undo', { batch_id: batch }, app, there)).status).toBe(409)
    expect(playNow(mine.trade)).toBe(FADE)
  })

  it('names a trade linked to a moved plan since, and leaves it on the new play', async () => {
    const { trade, plan: its } = pair('10:00')
    const loose = createCard(temp.db, makeTradeCard(accountId, written('10:20')), BY_OWNER)
    const batch = await confirm([trade])
    linkTradeToPlan(temp.db, loose.id, its.id, at('18:00', '2026-12-02'), BY_OWNER) // takes the plan's play
    expect(playNow(loose)).toBe(FADE)
    expect((await undo(batch)).body).toEqual({ reverted: 2, joined: [ref(loose)] })
    expect([playNow(its), playNow(loose)]).toEqual(['NONE', FADE])
  })

  it('names one that stood on the new play already and came under a moved plan since — in the bin too — and not one that was beside it before', async () => {
    const { trade, plan: its } = pair('10:00')
    const beside = createCard(temp.db, makeTradeCard(accountId, written('10:05', { setup_id: FADE, from_plan_card_id: its.id })), BY_OWNER)
    const loose = createCard(temp.db, makeTradeCard(accountId, written('10:20', { setup_id: FADE })), BY_OWNER)
    const batch = await confirm([trade])
    linkTradeToPlan(temp.db, loose.id, its.id, at('18:00', '2026-12-02'), BY_OWNER)
    const born = createCard(temp.db, makeTradeCard(accountId, written('10:30', { setup_id: FADE, from_plan_card_id: its.id })), BY_OWNER)
    deleteCard(temp.db, born.id, at('18:01', '2026-12-02'))
    expect((await undo(batch)).body).toEqual({ reverted: 2, joined: [ref(loose), ref(born)] })
    expect([playNow(trade), playNow(beside), playNow(loose)]).toEqual(['NONE', FADE, FADE])
  })

  it('names the plan a moved trade was linked to since, which stood on the new play before', async () => {
    const loose = createCard(temp.db, makeTradeCard(accountId, written('10:20', { setup_id: 'NONE' })), BY_OWNER)
    const there = plan('10:00', { setup_id: FADE })
    const batch = await confirm([loose])
    linkTradeToPlan(temp.db, loose.id, there.id, at('18:00', '2026-12-02'), BY_OWNER)
    expect((await undo(batch)).body).toEqual({ reverted: 1, joined: [ref(there)] })
    expect([playNow(loose), playNow(there)]).toEqual(['NONE', FADE])
  })

  it('counts only the legs that followed what it wrote: leg 1 stood on the new play already', async () => {
    const [one, two, three] = position()
    updateCard(temp.db, one.trade.id, { setup_id: FADE }, at('18:00'), BY_OWNER)
    for (const its of [one.plan, three.plan]) updateCard(temp.db, its.id, { setup_id: FADE }, at('18:00'), BY_OWNER)
    updateCard(temp.db, two.trade.id, { setup_id: OLD }, at('18:00'), BY_OWNER)
    expect((await preview([two.trade])).counts.cards).toBe(2) // leg 2 and its plan; leg 3 reads it through leg 1
    const batch = await confirm([two.trade])
    expect((await preview([], null)).last?.cards).toBe(2)
    expect((await undo(batch)).body).toEqual({ reverted: 2, joined: [] })
  })

  it('finds the play as it was: one the change emptied is in use still, so it is not rewritten in place', async () => {
    const { trade } = pair('10:00', { setup_id: OLD })
    const as: SetupInput = { name: 'OLD', version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [{ item_id: '1', wording: 'one' }] }
    const batch = await confirm([trade])
    expect(listSetups(temp.db).filter((one) => one.moved_off).map((one) => [one.id, one.cards])).toEqual([[OLD, 0]])
    expect(saveSetup(temp.db, OLD, { ...as, name: 'SOMETHING ELSE' }, () => 'play-new', PRESS)).toEqual({ edit: { how: 'refused', reason: 'renames-a-version-in-use' } })
    expect(saveSetup(temp.db, OLD, { ...as, version: '1.1', own_exit_plan: 1 }, () => 'play-new', PRESS)).toMatchObject({ edit: { how: 'new-version' }, setup: { id: 'play-new' } })
    expect(listAllSetups(temp.db).find((one) => one.id === OLD)).not.toHaveProperty('moved_off')
    expect((await undo(batch)).status).toBe(200)
    expect([playNow(trade), listSetups(temp.db).find((one) => one.id === OLD)]).toMatchObject([OLD, { name: 'OLD', version: '1.0', cards: 2 }])
  })

  it('finds the last change after a backup and its restore, and takes it back', async () => {
    const { trade } = pair('10:00')
    const batch = await confirm([trade])
    const taken = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, new Date(PRESS)).backup
    updateCard(temp.db, trade.id, { setup_id: TREND }, at('18:00', '2026-12-02'), BY_OWNER)
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, new Date(PRESS), taken.name)
    expect((await preview([], null)).last).toMatchObject({ batch_id: batch, undone: false, refused: [] })
    expect((await undo(batch)).status).toBe(200)
    expect(playNow(trade)).toBe('NONE')
  })
})
