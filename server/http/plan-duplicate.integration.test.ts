import fs from 'node:fs'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KIND_LIST, CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { isDuplicable } from '../../shared/card-kinds/duplicate.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { NOT_CARRIED } from '../domain/plan-duplicate/fields.ts'
import { createAccount } from '../repository/accounts.ts'
import { setMovedTo } from '../repository/card-feed-place.ts'
import { createCardImage, listImagesByCard } from '../repository/card-images.ts'
import { setMarks } from '../repository/card-marks.ts'
import { setTackPlace } from '../repository/card-tack.ts'
import { BY_OWNER, listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { closeOwn, getClosure, insertBrokerClosure } from '../repository/plan-closures.ts'
import { markMissed } from '../repository/plan-missed.ts'
import { addPrepRun } from '../repository/prep.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { createTag, listTagIdsByCards, setCardTags, updateTag } from '../repository/tags.ts'
import { setAttachedTo } from '../repository/card-attachments.ts'
import { INSTANT, makeAccount, makeCard, makeCardOfKind, makeImage, makeTradeCard } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
import { createApp } from './app.ts'
import { lendOwnOrders } from './own-orders-door.ts'

/**
 * **«تکثیر», through the real HTTP surface with a real media directory underneath** (PLAN-DUP-1, D-1116; the owner's rulings
 * of 2026-11-25). The executor's reader is lent here as a key (`own-orders-door.integration.test.ts` holds it equal to the send
 * dialog's S7); nothing in this file sends anything, and the ledger is compared before and after.
 *
 * Red-proofs, each against this file alone: an alternative's live order not asked of the ledger; an automatic link made;
 * `trigger_required` dropped; the trigger judged on the duplicate; the group carried;
 * `plan-live` taken for an ended plan; a null reader taken as none; the POST not judging again; the image row naming the source's
 * file; the written files not unlinked; `setCardTags`' null and the attach's refusal returned and not thrown; archived tags
 * passed on; the expiry of an ended plan kept; the line written on the same day; two readings of the clock.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
let clock: () => Date
let key: string | null
let filled: boolean | null
let accountId: string

const DAY = '2026-10-12'
const AT = '2026-10-12T12:00:05+03:30'

const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  key = 'no-live'
  clock = () => new Date(AT)
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => clock(),
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
  filled = false
  lendOwnOrders(temp.db, { key: () => key, alternativeFilled: () => filled })
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari', initial_balance_minor: 2_500_000 })).id
})
afterEach(() => { temp.cleanup() })

/** A plan with everything he can put on one — a real one's shape: a long, its auto target, its rules, its structural cancel. */
const FULL: Partial<Card> = {
  kind: 'PLAN', day: DAY, occurred_at: `${DAY}T10:00:00+03:30`, timeframe: 'M5', body: 'Buy the sweep.\nعکس 1',
  direction: 'LONG', risk_input_mode: 'PERCENT', risk_pct_bp: 50, volume_lots_hundredths: 13, symbol: 'XAUUSD',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, target_rule: 'AUTO_1R',
  entry_type: 'FIRST_TOUCH', grade: 'B', invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 413_900, at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE', exit_by_minute: 1_290,
  structural_cancel_price_scaled: 413_800, structural_cancel_reason: 'زیر کف بیس', plan_expiry_broker_minute: 915, balance_at_plan_minor: 2_400_000,
}
const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, { ...FULL, ...more }), BY_OWNER)
const MOVED = { moved_to_at: `${DAY}T05:00:00.000Z`, moved_to_index: 2.5 } as const // earlier in the day than its own 10:00

const ask = async (id: string): Promise<unknown> => {
  const response = await app.request(`/api/cards/${id}/duplicate`)
  return response.status === 200 ? response.json() : response.status
}
const press = (id: string, language = 'fa') =>
  app.request(`/api/cards/${id}/duplicate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ language }) })
async function duplicated(id: string, language = 'fa'): Promise<Card> {
  const response = await press(id, language)
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}

const TABLES = ['cards', 'card_revisions', 'card_images', 'card_tags', 'plan_closures', 'breakout_snapshots', 'executor_orders', 'signal_plans', 'reminders', 'price_alerts', 'plan_chart_lines'] as const
const everything = () => ({
  rows: Object.fromEntries(TABLES.map((table) => [table, temp.db.prepare(`SELECT * FROM ${table}`).all()])),
  files: listFilesRecursively(temp.mediaRoot),
})
async function refused(act: () => Response | Promise<Response>, status: number): Promise<Record<string, unknown>> {
  const before = everything()
  const response = await act()
  expect(response.status, await response.clone().text()).toBe(status)
  expect(everything()).toEqual(before)
  return (await response.json()) as Record<string, unknown>
}

/** A picture of the card's, with bytes of its own on the disk — the original and its thumbnail. */
function picture(cardId: string, label: string, sort: number): CardImage {
  const image = makeImage(cardId, { sort_index: sort })
  for (const [file, bytes] of [[image.file_path, label], [image.thumb_path ?? '', `thumb of ${label}`]] as const) {
    const at = path.join(temp.mediaRoot, file)
    fs.mkdirSync(path.dirname(at), { recursive: true })
    fs.writeFileSync(at, bytes)
  }
  return createCardImage(temp.db, image, BY_OWNER)
}
const bytes = (file: string): string => fs.readFileSync(path.join(temp.mediaRoot, file), 'utf8')
const pictures = (cardId: string): string[] => listImagesByCard(temp.db, cardId).map((one) => bytes(one.file_path))

describe('a duplicate has every field of its source, and an order state of its own: none', () => {
  // FEED-MOVE-1 (D-1180): drawn under its source, so never before where the list draws that — and the attach agrees.
  it('of a plan he moved later in the day: under it, the second after its place', async () => {
    const source = plan()
    setMovedTo(temp.db, source.id, { at: `${DAY}T12:30:00.000Z`, index: 7.5 }) // 16:00, hours after now
    const made = await duplicated(source.id)
    expect(made).toMatchObject({ day: DAY, attached_to_card_id: source.id, moved_to_at: null, moved_to_index: null })
    expect(Date.parse(made.occurred_at)).toBe(Date.parse(`${DAY}T12:30:01Z`))
  })

  it('of a plan that hangs under an analysis he moved later: the same, for the list draws the plan there too', async () => {
    const analysis = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS, { day: DAY, sort_index: 50 }), BY_OWNER)
    const source = plan({ attached_to_card_id: analysis.id })
    setMovedTo(temp.db, analysis.id, { at: `${DAY}T12:30:00.000Z`, index: 7.5 })
    const made = await duplicated(source.id)
    expect(made).toMatchObject({ day: DAY, attached_to_card_id: source.id })
    expect(Date.parse(made.occurred_at)).toBe(Date.parse(`${DAY}T12:30:01Z`))
  })

  it('each column as it is — but what is MetaTrader’s, a press’s own or the create’s', async () => {
    const source = plan()
    setTackPlace(temp.db, source.id, 1) // his tack is the day's, and the source's alone (DAY-PIN-1)
    setMovedTo(temp.db, source.id, { at: MOVED.moved_to_at, index: MOVED.moved_to_index }) // and so is where he moved it to (FEED-MOVE-1)
    const made = await duplicated(source.id)
    const payload = Object.keys(CARD_KINDS.PLAN.schema.shape)
    for (const column of payload.filter((name) => !Object.hasOwn(NOT_CARRIED, name)) as (keyof Card)[]) {
      expect([column, made[column]]).toEqual([column, source[column]])
    }
    expect(made).toMatchObject({
      account_id: accountId, kind: source.kind, day: DAY, occurred_at: AT, created_at: AT, updated_at: AT, attached_to_card_id: source.id,
      mt5_ticket: null, plan_source: null, triggered_at: null, missed_at: null, deleted_at: null, starred: 0, day_tack: null, moved_to_at: null, moved_to_index: null,
      balance_at_plan_minor: 2_500_000, // the balance of the moment it is made, as any new plan's
    })
    expect(made.ref).not.toBe(source.ref)
    expect(getCard(temp.db, made.id)).toEqual(made)
    expect(getCard(temp.db, source.id), 'its source untouched').toEqual({ ...source, day_tack: 1, ...MOVED })
    expect(listOpenPlans(temp.db, accountId).map((one) => one.id).sort()).toEqual([source.id, made.id].sort())
    expect(listRevisions(temp.db, made.id).map((one) => [one.seq, one.actor])).toEqual([[0, 'owner']])
  })

  it('sends nothing, and holds nothing of an order: the ledger as it was', async () => {
    const source = plan()
    const before = temp.db.prepare('SELECT * FROM executor_orders').all()
    const made = await duplicated(source.id)
    expect(temp.db.prepare('SELECT * FROM executor_orders').all()).toEqual(before)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM executor_orders WHERE plan_card_id = ?').get(made.id)).toEqual({ n: 0 })
  })

  it('his tags that are still offered, with the press’s own moment — never an archived one', async () => {
    const source = plan()
    const [kept, gone] = ['A+', 'old'].map((name, at) => createTag(temp.db, accountId, `00000000-0000-4000-8000-0000000000f${String(at)}`, { name, colour: 'jade', emoji: null }, INSTANT))
    setCardTags(temp.db, source.id, [kept?.id ?? '', gone?.id ?? ''], INSTANT)
    updateTag(temp.db, gone?.id ?? '', { archived: true }, INSTANT)
    const made = await duplicated(source.id)
    expect(listTagIdsByCards(temp.db, [made.id])[made.id]).toEqual([kept?.id])
    expect(temp.db.prepare('SELECT added_at FROM card_tags WHERE card_id = ?').all(made.id)).toEqual([{ added_at: AT }])
    expect(listRevisions(temp.db, made.id)).toHaveLength(1)
    expect(listTagIdsByCards(temp.db, [source.id])[source.id]?.length).toBe(2)
  })

  it('his marks on its text', async () => {
    const source = plan()
    setMarks(temp.db, source.id, [{ start: 0, end: 3, bold: true }], source.body)
    const made = await duplicated(source.id)
    expect(made.body_marks).toEqual([{ start: 0, end: 3, bold: true }])
    expect(listRevisions(temp.db, made.id)).toHaveLength(1)
  })

  it('its pictures, in their order, in one revision with it — each a file of its own', async () => {
    const source = plan()
    const originals = [picture(source.id, 'h4', 0), picture(source.id, 'm15', 1)]
    const made = await duplicated(source.id)
    const copies = listImagesByCard(temp.db, made.id)
    expect(pictures(made.id)).toEqual(['h4', 'm15'])
    expect(copies.map((one) => bytes(one.thumb_path ?? ''))).toEqual(['thumb of h4', 'thumb of m15'])
    const [named, taken] = [copies, originals].map((all) => all.flatMap((one) => [one.file_path, one.thumb_path]))
    expect((named ?? []).filter((file) => (taken ?? []).includes(file)), 'no file of its source’s').toEqual([])
    expect(listRevisions(temp.db, made.id)).toHaveLength(1)
    expect(listRevisions(temp.db, made.id)[0]?.images_added).toHaveLength(2)

    // Destroying either leaves the other's pictures readable.
    deleteCard(temp.db, source.id, AT)
    deleteCardPermanently(temp.db, temp.mediaRoot, source.id)
    expect(pictures(made.id)).toEqual(['h4', 'm15'])
  })

  it('a prep plan’s trigger: still waited for, and never its stamp — though its own link has moved since, or is gone', async () => {
    const prep = createCard(temp.db, makeCard(accountId, { kind: 'ANALYSIS', day: DAY, occurred_at: `${DAY}T09:30:00+03:30` }), BY_OWNER)
    addPrepRun(temp.db, {
      id: '00000000-0000-4000-8000-00000000aaaa', account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_000, move_atr_hundredths: 450,
      atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: `${DAY}T09:30:00`, imported_at: INSTANT, source: 'indicator', card_id: prep.id,
    }, [])
    const source = plan({ analysis_card_id: prep.id, trigger_required: 1, triggered_at: `${DAY}T07:00:00.000Z` })
    expect(await duplicated(source.id)).toMatchObject({ analysis_card_id: prep.id, trigger_required: 1, triggered_at: null })
    // He detached it since: the source's own flag is the evidence, and is never dropped.
    updateCard(temp.db, source.id, { analysis_card_id: null }, AT, BY_OWNER)
    expect(await duplicated(source.id)).toMatchObject({ trigger_required: 1, triggered_at: null, analysis_card_id: null })
  })

  it('no automatic link of its own: one he took off stays off, though an analysis was written a minute ago', async () => {
    createCard(temp.db, makeCard(accountId, { kind: 'ANALYSIS', day: DAY, occurred_at: `${DAY}T11:58:00+03:30`, created_at: `${DAY}T11:59:00+03:30` }), BY_OWNER)
    const made = await duplicated(plan().id)
    expect(made.analysis_card_id).toBeNull()
    expect(temp.db.prepare('SELECT auto_analysis_card_id FROM breakout_snapshots WHERE card_id = ?').get(made.id)).toEqual({ auto_analysis_card_id: null })
  })

  it('a link to an analysis that is in the bin is left with its source', async () => {
    const analysis = createCard(temp.db, makeCard(accountId, { kind: 'ANALYSIS', day: DAY, occurred_at: `${DAY}T09:30:00+03:30`, created_at: `${DAY}T11:30:00+03:30` }), BY_OWNER)
    const source = plan({ analysis_card_id: analysis.id })
    deleteCard(temp.db, analysis.id, AT)
    expect((await duplicated(source.id)).analysis_card_id).toBeNull()
    expect(getCard(temp.db, source.id)?.analysis_card_id).toBe(analysis.id)
  })

  it('never the either/or group it stands in, nor its name there', async () => {
    const group = '00000000-0000-4000-8000-00000000bbbb'
    const source = plan({ scenario_group_id: group, scenario_label: 'Sell high' })
    plan({ scenario_group_id: group, scenario_label: 'Buy pullback' })
    expect(await duplicated(source.id)).toMatchObject({ scenario_group_id: null, scenario_label: null })
  })

  it('is on the chart while a new plan is (the journal’s switch), as every plan he makes', async () => {
    expect((await duplicated(plan({ show_on_chart: 0 }).id)).show_on_chart).toBe(1)
  })
})

describe('where it is written', () => {
  it('a duplicate of a duplicate goes under the same source — one level only', async () => {
    const source = plan()
    const first = await duplicated(source.id)
    const second = await duplicated(first.id)
    expect([first.attached_to_card_id, second.attached_to_card_id]).toEqual([source.id, source.id])
  })

  it('and under the duplicate itself once that source is in the bin', async () => {
    const source = plan()
    const first = await duplicated(source.id)
    deleteCard(temp.db, source.id, AT)
    expect((await duplicated(first.id)).attached_to_card_id).toBe(first.id)
  })

  it('and under the duplicate itself once that source stands on another day', async () => {
    const source = plan()
    const first = await duplicated(source.id)
    updateCard(temp.db, source.id, { day: '2026-10-09' }, AT, BY_OWNER)
    expect((await duplicated(first.id)).attached_to_card_id).toBe(first.id)
  })

  it('under a source written for later, never before it', async () => {
    const source = plan({ occurred_at: `${DAY}T18:30:00+03:30` })
    expect(await duplicated(source.id)).toMatchObject({ occurred_at: `${DAY}T18:30:00+03:30`, attached_to_card_id: source.id })
  })

  it('from another day: today, under nothing, one line at the end of its text — in the page’s language', async () => {
    const source = plan({ day: '2026-10-09', occurred_at: '2026-10-09T11:00:00+03:30', body_marks: [{ start: 0, end: 3, bold: true }] })
    const made = await duplicated(source.id)
    expect(made).toMatchObject({ day: DAY, occurred_at: AT, attached_to_card_id: null, body: `${source.body}\nتکثیر از ${source.ref ?? ''}`, body_marks: [{ start: 0, end: 3, bold: true }] })
    expect((await duplicated(plan({ day: '2026-10-09', occurred_at: '2026-10-09T11:00:00+03:30', body: '' }).id, 'en')).body).toMatch(/^Duplicated from P-/)
    expect((await duplicated(plan().id)).body, 'no line on its own day').toBe(FULL.body)
  })

  it('one reading of the clock: a press across midnight is one day, its instant and its place', async () => {
    const source = plan()
    let reads = 0
    clock = () => new Date(++reads === 1 ? `${DAY}T23:59:59+03:30` : '2026-10-13T00:00:01+03:30')
    expect(await duplicated(source.id)).toMatchObject({ day: DAY, occurred_at: `${DAY}T23:59:59+03:30`, attached_to_card_id: source.id })
  })

  it('a plan he drew under another kind takes its duplicate itself', async () => {
    const note = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', day: DAY, occurred_at: `${DAY}T09:00:00+03:30`, timeframe: null }), BY_OWNER)
    const source = plan()
    setAttachedTo(temp.db, source.id, note.id)
    expect((await duplicated(source.id)).attached_to_card_id).toBe(source.id)
  })
})

describe('a plan that ended: the same press, and the old card stays closed', () => {
  it('whatever closed it — open again as a new plan, its «ساعت انقضا» for him to set', async () => {
    const closures: readonly ((card: Card) => unknown)[] = [
      ...(['WITHDRAWN', 'EXPIRED', 'LAPSED', 'STRUCTURAL'] as const).map((from) => (card: Card) => closeOwn(temp.db, card.id, from, { id: crypto.randomUUID(), at: AT }, BY_OWNER)),
      (card) => insertBrokerClosure(temp.db, { id: crypto.randomUUID(), card_id: card.id, order_ticket: card.mt5_ticket ?? '', order_state: 'EXPIRED', broker_time: `${DAY}T11:00:00`, closed_at: AT, created_at: AT }, BY_OWNER),
    ]
    let ticket = 385_836_000
    for (const [index, close] of closures.entries()) {
      const source = plan(index === closures.length - 1 ? { mt5_ticket: `ORDER:${String(++ticket)}`, plan_source: 'PENDING_ORDER' } : {})
      close(source)
      const closure = getClosure(temp.db, source.id)
      const made = await duplicated(source.id)
      expect(made).toMatchObject({ plan_expiry_broker_minute: null, attached_to_card_id: source.id, mt5_ticket: null, plan_source: null })
      expect(getClosure(temp.db, made.id)).toBeNull()
      expect(getClosure(temp.db, source.id), 'the old card as it was').toEqual(closure)
    }
  })

  it('while it is open its «ساعت انقضا» goes with it — a plan of words alone too', async () => {
    expect((await duplicated(plan().id)).plan_expiry_broker_minute).toBe(915)
    const words = makeCard(accountId, { kind: 'PLAN', day: DAY, occurred_at: `${DAY}T10:00:00+03:30`, body: 'Waiting for London.', plan_expiry_broker_minute: 915 })
    expect((await duplicated(createCard(temp.db, words, BY_OWNER).id))).toMatchObject({ body: 'Waiting for London.', plan_expiry_broker_minute: 915, symbol: null })
  })
})

describe('offered, and refused, by one judge — the menu’s read and the press', () => {
  const ALL = ['no-live', 'resend', 'plan-waiting', 'plan-live', 'plan-cancelling', 'plan-unknown', 'plan-filled', 'no-facts', 'settle-read', 'sibling-live', null]

  async function table(make: () => Card): Promise<(string | null)[]> {
    const offered: (string | null)[] = []
    for (const one of ALL) {
      const card = make()
      key = one
      const answer = (await ask(card.id)) as { offered: boolean; why?: string }
      if (answer.offered) {
        await duplicated(card.id)
        offered.push(one)
      } else {
        expect(await refused(() => press(card.id), 409), String(one)).toMatchObject({ why: answer.why })
      }
    }
    return offered
  }

  it('an open plan: beside its order, live or not; never in doubt, beside a live alternative, or once filled', async () => {
    expect(await table(() => plan())).toEqual(['no-live', 'resend', 'plan-waiting', 'plan-live', 'plan-cancelling'])
  })

  it('an alternative of its either/or with an order that has not ended — though its own key would hide it', async () => {
    const group = '00000000-0000-4000-8000-00000000bbbb'
    const [source, other] = [plan({ scenario_group_id: group }), plan({ scenario_group_id: group })]
    key = 'plan-live'
    const live = (id: string, planId: string) => insertExecutorOrder(temp.db, {
      id, account_id: accountId, plan_card_id: planId, login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_200,
      expires_broker: `${DAY}T13:00:00`, order_ticket: `ORDER:3858169${String(id.length)}${id.startsWith('s') ? '1' : '2'}`, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
      cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null,
      expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null, expires_at: `${DAY}T09:30:00.000Z`, replaces: null, last_ack_n: 1,
      created_at: `${DAY}T08:00:00.000Z`, updated_at: `${DAY}T08:00:00.000Z`,
    })
    live('another1', plan().id) // a plan of no group: nothing to it
    expect(await ask(source.id)).toEqual({ offered: true })
    live('sibling1', other.id)
    expect(await ask(source.id)).toEqual({ offered: false, why: 'orders' })
    expect(await refused(() => press(source.id), 409)).toMatchObject({ why: 'orders' })
    // The alternative's own order is not its alternative's: beside it, its own second part is its own matter.
    expect(await ask(other.id)).toEqual({ offered: true })
  })

  it('an alternative of its either/or filled — whatever its own key, open or ended; not known, the same (D-1275)', async () => {
    const [open, ended] = [plan(), plan()]
    closeOwn(temp.db, ended.id, 'EXPIRED', { id: crypto.randomUUID(), at: AT }, BY_OWNER)
    for (const card of [open, ended]) {
      for (const one of [true, null]) {
        filled = one
        expect(await ask(card.id)).toEqual({ offered: false, why: 'orders' })
        expect(await refused(() => press(card.id), 409)).toMatchObject({ why: 'orders' })
      }
      filled = false
      expect(await ask(card.id)).toEqual({ offered: true })
    }
  })

  it('one that ended: only when none of its orders is or may be live — nothing written otherwise, no file either', async () => {
    expect(await table(() => {
      const card = plan()
      picture(card.id, 'h4', 0)
      closeOwn(temp.db, card.id, 'EXPIRED', { id: crypto.randomUUID(), at: AT }, BY_OWNER)
      return card
    })).toEqual(['no-live', 'resend'])
  })

  it('one recorded as a trade, or marked «از دست رفت»: never', async () => {
    const recorded = plan()
    createCard(temp.db, makeTradeCard(accountId, { day: DAY, from_plan_card_id: recorded.id }), BY_OWNER)
    const missed = plan()
    markMissed(temp.db, missed.id, { utc: '2026-10-12T08:30:00.000Z', withOffset: AT }, BY_OWNER)
    for (const card of [recorded, missed]) {
      expect(await ask(card.id)).toEqual({ offered: false, why: 'state' })
      await refused(() => press(card.id), 409)
    }
  })

  it('one whose trade is in the bin is open again, as the open plans say — and offered', async () => {
    const source = plan()
    const trade = createCard(temp.db, makeTradeCard(accountId, { day: DAY, from_plan_card_id: source.id }), BY_OWNER)
    deleteCard(temp.db, trade.id, AT)
    expect(await ask(source.id)).toEqual({ offered: true })
  })

  it('a journal whose executor cannot be asked offers none', async () => {
    const other = makeTempDb()
    const alone = createApp({ db: other.db, mediaRoot: other.mediaRoot, dataRoot: other.dataRoot, backupsRoot: other.backupsRoot, now: () => new Date(AT) })
    const account = createAccount(other.db, makeAccount({ name: 'Alone' })).id
    const card = createCard(other.db, makeCard(account, FULL), BY_OWNER)
    expect(await (await alone.request(`/api/cards/${card.id}/duplicate`)).json()).toEqual({ offered: false, why: 'orders' })
    other.cleanup()
  })

  it('only a #plan, off the registry — another kind, the bin and a card that never was are not there', async () => {
    expect(CARD_KIND_LIST.filter((one) => isDuplicable(one.id)).map((one) => one.id)).toEqual([CARD_KINDS.PLAN.id])
    const note = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', day: DAY, timeframe: null }), BY_OWNER)
    const binned = plan()
    deleteCard(temp.db, binned.id, AT)
    for (const id of [note.id, binned.id, '00000000-0000-4000-8000-0000000000aa']) {
      expect(await ask(id)).toBe(404)
      await refused(() => press(id), 404)
    }
  })

  it('a body that is not the press’s', async () => {
    const card = plan()
    await refused(() => app.request(`/api/cards/${card.id}/duplicate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"language":"de"}' }), 400)
    await refused(() => app.request(`/api/cards/${card.id}/duplicate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"language":"fa","send":true}' }), 400)
  })
})

describe('all or nothing', () => {
  it('a write that fails half way leaves no card, no tag, no image row and no file', async () => {
    const source = plan()
    picture(source.id, 'h4', 0)
    picture(source.id, 'm15', 1)
    temp.db.exec(`CREATE TRIGGER no_second BEFORE INSERT ON card_images WHEN NEW.sort_index = 1 BEGIN SELECT RAISE(ABORT, 'no second picture today'); END`)
    await refused(() => press(source.id), 400)
    temp.db.exec('DROP TRIGGER no_second')
    temp.db.exec(`CREATE TRIGGER no_attach BEFORE UPDATE OF attached_to_card_id ON cards BEGIN SELECT RAISE(ABORT, 'not drawn today'); END`)
    await refused(() => press(source.id), 400)
  })

  it('a picture missing from the disk refuses it in a sentence, and leaves no file of the others', async () => {
    const source = plan()
    picture(source.id, 'h4', 0)
    const second = picture(source.id, 'm15', 1)
    fs.rmSync(path.join(temp.mediaRoot, second.file_path))
    expect(await refused(() => press(source.id), 400)).toEqual({ error: 'an image of that plan is missing from disk, so the plan was not duplicated' })
  })

  it('a plan a write’s rule refuses today is refused in its sentence: an invalidation on the winning side (an older plan)', async () => {
    const source = plan({ invalidation_kind: null, invalidation_level_scaled: null })
    temp.db.prepare('UPDATE cards SET invalidation_kind = ?, invalidation_level_scaled = ? WHERE id = ?').run('M5_CLOSE_BEYOND', 415_500, source.id)
    picture(source.id, 'h4', 0)
    expect(String((await refused(() => press(source.id), 400)).error)).toContain("a LONG's invalidation is at or below its entry")
  })

  it('the simulator player’s plan is never his to duplicate — refused before any file', async () => {
    const his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: 10_000_001 })).id
    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: 10_500_001 })).id
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: his, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    const source = createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.PLAN, { day: DAY, occurred_at: `${DAY}T10:00:00+03:30`, symbol: 'XAUUSD', direction: 'LONG' }), { by: 'system' })
    // A picture that is not on the disk: refused for what it is, the player's — so its files were never reached.
    createCardImage(temp.db, makeImage(source.id), { by: 'system' })
    expect(String((await refused(() => press(source.id), 400)).error)).toContain('this is a mechanical card')
  })
})

describe('its undo is the card’s ordinary delete', () => {
  it('into the bin, whole — its source as it was, and nothing of it left on the day', async () => {
    const source = plan()
    picture(source.id, 'h4', 0)
    const made = await duplicated(source.id)
    expect((await app.request(`/api/cards/${made.id}`, { method: 'DELETE' })).status).toBe(200)
    expect(getCard(temp.db, made.id)).toBeNull()
    expect(getCard(temp.db, source.id)).toEqual(source)
    expect(listAllCards(temp.db).find((one) => one.id === made.id)?.deleted_at ?? null).not.toBeNull()
    expect((await app.request(`/api/cards/${made.id}/restore`, { method: 'POST' })).status).toBe(200)
    expect(getCard(temp.db, made.id)).toEqual(made)
    expect(pictures(made.id)).toEqual(['h4'])
  })
})

/** **While the day is paused** (PAUSE-1, D-1120): «تکثیر» makes a new plan through `createCardNow`, so the pause refuses it there. */
describe('«تکثیر» while the day is paused', () => {
  it('is refused like every new plan — 409 PAUSED with its end; no card, no row, no picture file left', async () => {
    const source = plan()
    picture(source.id, 'the sweep', 0)
    picture(source.id, 'the retest', 1)
    const pause = pauseFrom(temp.db, accountId, new Date(AT), new Date(new Date(AT).getTime() + 1_800_000))
    const body = await refused(() => press(source.id), 409)
    expect(body).toEqual({ error: 'the day is paused — no new plan until the pause ends', refused: 'PAUSED', until: { span: 'TIMED', ends_at: pause.ends_at } })
  })
})
