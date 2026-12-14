import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { CardRevision, RevisionBatch } from '../../shared/schemas/card-revision.ts'
import { INSTANT, makeAccount, makeCard, makeImage, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { countAccountChildren, createAccount, deleteAccount } from './accounts.ts'
import { applyDaySyncWrites } from './card-batch.ts'
import { fillClosedVolumes } from './card-closed-volume.ts'
import { fillExcursions } from './card-excursion.ts'
import { createCardImage, deleteCardImage } from './card-images.ts'
import { linkTradeToPlan } from './card-link.ts'
import { appendRevision, AS_RECORDED, countRevisionsByCards, latestRevisionId, listRevisions } from './card-revisions.ts'
import { createCard, updateCard } from './cards.ts'
import { deleteCard, deleteCardPermanently } from './deleted-cards.ts'
import { reopenPlan, withdrawPlan } from './plan-closures.ts'

/**
 * **A card's history, written by the repository itself on every write that changes it** (FIELD-1E, 0037, D-602): one
 * revision per save, the field-by-field change after normalisation, nothing for a save that changed nothing, revision 0
 * at the creation — and the actor each real write path says it is.
 */
const LATER = '2026-09-10T08:15:00+03:30'
const OWNER = { by: 'owner' } as const

let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount()).id
})
afterEach(() => {
  temp.cleanup()
})

const history = (card: Pick<Card, 'id'>): CardRevision[] => listRevisions(temp.db, card.id)
const latest = (card: Pick<Card, 'id'>): CardRevision => {
  const top = history(card)[0]
  if (top === undefined) throw new Error('no revision')
  return top
}
const edit = (card: Card, patch: Parameters<typeof updateCard>[2]) => updateCard(temp.db, card.id, patch, LATER, OWNER)

describe('revision 0 — the creation', () => {
  it('holds every watched field that has a value, from nothing, by the actor that wrote it, at its created_at in UTC', () => {
    const card = createCard(temp.db, makeTradeCard(accountId, { body: 'Long off the Asia low.' }), OWNER)
    const [creation, ...rest] = history(card)
    expect(rest).toEqual([])
    expect(creation).toMatchObject({ seq: 0, actor: 'owner', at: '2026-09-09T20:00:00.000Z', images_added: [], images_removed: [] })
    expect(creation?.changes).toContainEqual({ field: 'body', from: null, to: 'Long off the Asia low.' })
    expect(creation?.changes).toContainEqual({ field: 'entry_price_scaled', from: null, to: 439_412 })
    // Bookkeeping is not watched, and an empty field is not listed.
    expect(creation?.changes.map((change) => change.field)).not.toContain('sort_index')
    expect(creation?.changes.map((change) => change.field)).not.toContain('setup_id')
  })

  it('is written for a card with nothing typed in it, and counts as no edit', () => {
    const card = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null, body: '' }), OWNER)
    expect(history(card)).toHaveLength(1)
    expect(countRevisionsByCards(temp.db, [card.id])).toEqual({})
  })

  it('is the only revision written with nothing in it — a later one with nothing is not written at all', () => {
    // Every real card has its day and its instant, so an empty creation is reached only through the helper itself.
    const card = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null, body: '' }), AS_RECORDED)
    const blank = { ...card, day: '', occurred_at: '' }
    expect(appendRevision(temp.db, { card: blank, before: null, written: OWNER, at: LATER })).not.toBeNull()
    expect(history(card)).toMatchObject([{ seq: 0, changes: [] }])
    expect(appendRevision(temp.db, { card, before: card, written: OWNER, at: LATER })).toBeNull()
    expect(history(card)).toHaveLength(1)
  })
})

describe('a revision per field type', () => {
  it.each<[string, Partial<Card>, Partial<Card>, string, unknown, unknown]>([
    ['text', { body: 'first' }, { body: 'second' }, 'body', 'first', 'second'],
    ['number (lots)', {}, { volume_lots_hundredths: 5 }, 'volume_lots_hundredths', 2, 5],
    ['price', {}, { stop_price_scaled: 439_000 }, 'stop_price_scaled', 438_941, 439_000],
    ['time', {}, { occurred_at: '2026-09-09T23:45:00+03:30' }, 'occurred_at', INSTANT, '2026-09-09T23:45:00+03:30'],
    ['enum', {}, { plan_adherence: 'PARTLY' }, 'plan_adherence', null, 'PARTLY'],
    ['setup', {}, { setup_id: 'NONE' }, 'setup_id', null, 'NONE'],
  ])('records a %s change with each side as stored', (_type, created, patch, field, from, to) => {
    const card = createCard(temp.db, makeTradeCard(accountId, created), OWNER)
    edit(card, patch)
    expect(latest(card)).toMatchObject({ seq: 1, actor: 'owner', changes: [{ field, from, to }], at: '2026-09-10T04:45:00.000Z' })
  })

  it('records an image added and an image removed, by the name it came with', () => {
    const card = createCard(temp.db, makeCard(accountId), OWNER)
    const image = createCardImage(temp.db, makeImage(card.id, { original_name: 'chart.png' }), OWNER)
    expect(latest(card)).toMatchObject({ seq: 1, changes: [], images_added: [{ path: image.file_path, name: 'chart.png' }] })
    deleteCardImage(temp.db, temp.mediaRoot, image.id, OWNER, LATER)
    expect(latest(card)).toMatchObject({ seq: 2, changes: [], images_removed: [{ path: image.file_path, name: 'chart.png' }] })
  })

  it('records several fields of one save as one revision, in the order of the watched list', () => {
    const card = createCard(temp.db, makeTradeCard(accountId), OWNER)
    edit(card, { target_price_scaled: 441_000, body: 'moved the target', stop_price_scaled: 439_000 })
    expect(latest(card).changes.map((change) => change.field)).toEqual(['body', 'stop_price_scaled', 'target_price_scaled'])
  })
})

describe('a save that changes nothing appends nothing', () => {
  it.each<[string, Partial<Card>, Partial<Card>]>([
    ['the same values', { body: 'same' }, { body: 'same' }],
    ['a Windows line end and a trailing space', { body: 'line one\nline two' }, { body: 'line one\r\nline two  ' }],
    ['the same instant at another offset', { occurred_at: INSTANT }, { occurred_at: '2026-09-09T20:00:00Z' }],
  ])('%s', (_label, created, patch) => {
    const card = createCard(temp.db, makeTradeCard(accountId, created), OWNER)
    edit(card, patch)
    expect(history(card)).toHaveLength(1)
  })
})

describe('the actor each real write path says it is', () => {
  it('a day sync filling a blank, its stops and a broker closure: sync', () => {
    const trade = createCard(temp.db, makeTradeCard(accountId, { stop_price_scaled: null, target_price_scaled: null }), OWNER)
    applyDaySyncWrites(temp.db, [{ fill: { card_id: trade.id, values: { mt5_ticket: 'DEAL:41', commission_minor: -700 } } }], LATER)
    expect(latest(trade)).toMatchObject({ seq: 1, actor: 'sync', changes: [{ field: 'mt5_ticket', from: null, to: 'DEAL:41' }, { field: 'commission_minor', from: null, to: -700 }] })

    applyDaySyncWrites(temp.db, [{ stops: { card_id: trade.id, ticket: 'DEAL:41', values: { target_price_scaled: 441_000 } } }], LATER)
    expect(latest(trade)).toMatchObject({ seq: 2, actor: 'sync', changes: [{ field: 'target_price_scaled', from: null, to: 441_000 }] })

    const plan = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', timeframe: null, mt5_ticket: 'ORDER:9' }), OWNER)
    applyDaySyncWrites(temp.db, [{ close: { id: testId('closure'), card_id: plan.id, order_ticket: 'ORDER:9', order_state: 'CANCELED', broker_time: '2026-09-10T08:00:00', closed_at: LATER } }], LATER)
    expect(latest(plan)).toMatchObject({ seq: 1, actor: 'sync', changes: [{ field: 'plan_closure', from: null, to: 'BROKER' }] })
  })

  it('a card the sync creates is revision 0 by sync — with the plan’s setup inside it, not a later edit (D-536)', () => {
    const plan = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', timeframe: null, setup_id: 'NONE' }), OWNER)
    const [trade] = applyDaySyncWrites(temp.db, [{ create: makeTradeCard(accountId, { from_plan_card_id: plan.id, mt5_ticket: 'DEAL:7' }) }], LATER)
    if (trade === undefined) throw new Error('no trade')
    expect(history(trade)).toHaveLength(1)
    expect(latest(trade)).toMatchObject({ seq: 0, actor: 'sync' })
    expect(latest(trade).changes).toContainEqual({ field: 'setup_id', from: null, to: 'NONE' })
  })

  it('his link to a plan is his, and the setup it carries joins the same revision', () => {
    const plan = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', timeframe: null, setup_id: 'NONE' }), OWNER)
    const trade = createCard(temp.db, makeTradeCard(accountId), OWNER)
    linkTradeToPlan(temp.db, trade.id, plan.id, LATER, OWNER)
    expect(history(trade)).toHaveLength(2)
    expect(latest(trade)).toMatchObject({ seq: 1, actor: 'owner', changes: [{ field: 'from_plan_card_id', from: null, to: plan.id }, { field: 'setup_id', from: null, to: 'NONE' }] })
  })

  it('a closed volume and an excursion the sync reads: sync; his «کنار گذاشتن» and its reopen: owner', () => {
    const result = createCard(temp.db, makeResultCard(accountId, { mt5_ticket: 'DEAL:99', loss_minor: 900 }), OWNER)
    fillClosedVolumes(temp.db, accountId, [{ ticket: 'DEAL:99', closed_volume_lots_hundredths: 2 }], LATER, { by: 'sync' })
    expect(latest(result)).toMatchObject({ actor: 'sync', changes: [{ field: 'closed_volume_lots_hundredths', from: null, to: 2 }] })

    const trade = createCard(temp.db, makeTradeCard(accountId, { mt5_ticket: 'DEAL:5' }), OWNER)
    fillExcursions(temp.db, [{ id: trade.id, ticket: 'DEAL:5', facts: { mfe_price_scaled: 440_000, mae_price_scaled: 438_000, avg_exit_price_scaled: 439_900, excursion_timeframe: 'M1' } }], LATER, { by: 'sync' })
    expect(latest(trade)).toMatchObject({ actor: 'sync' })
    expect(latest(trade).changes.map((change) => change.field)).toEqual(['mfe_price_scaled', 'mae_price_scaled', 'avg_exit_price_scaled', 'excursion_timeframe'])

    const plan = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', timeframe: null }), OWNER)
    withdrawPlan(temp.db, plan.id, { id: testId('closure'), at: LATER }, OWNER)
    expect(latest(plan)).toMatchObject({ seq: 1, actor: 'owner', changes: [{ field: 'plan_closure', from: null, to: 'WITHDRAWN' }] })
    reopenPlan(temp.db, plan.id, OWNER, LATER)
    expect(latest(plan)).toMatchObject({ seq: 2, actor: 'owner', changes: [{ field: 'plan_closure', from: 'WITHDRAWN', to: null }] })
  })
})

describe('joining a save’s revision (Q2, D-604)', () => {
  it('joins the named revision when it is this card’s latest and by the same actor — and makes a new one otherwise', () => {
    const card = createCard(temp.db, makeCard(accountId), OWNER)
    const creation = latestRevisionId(temp.db, card.id)
    createCardImage(temp.db, makeImage(card.id), { by: 'owner', join: creation })
    expect(history(card)).toHaveLength(1)
    expect(latest(card).images_added).toHaveLength(1)

    // Another actor, a stale id, another card's id: each its own revision, never a refusal.
    createCardImage(temp.db, makeImage(card.id, { sort_index: 1 }), { by: 'system', join: creation })
    edit(card, { body: 'a later save' })
    createCardImage(temp.db, makeImage(card.id, { sort_index: 2 }), { by: 'owner', join: creation })
    const other = createCard(temp.db, makeCard(accountId), OWNER)
    createCardImage(temp.db, makeImage(card.id, { sort_index: 3 }), { by: 'owner', join: latestRevisionId(temp.db, other.id) })
    expect(history(card).map((revision) => revision.seq)).toEqual([4, 3, 2, 1, 0])
  })

  it('keeps a field changed twice in one revision as its first from and its last to', () => {
    const card = createCard(temp.db, makeCard(accountId, { body: 'one' }), OWNER)
    const at = edit(card, { body: 'two' })
    const revision = latestRevisionId(temp.db, card.id)
    if (at === null) throw new Error('not written')
    appendRevision(temp.db, { card: { ...at, body: 'three' }, before: at, written: { by: 'owner', join: revision }, at: LATER })
    expect(latest(card).changes).toEqual([{ field: 'body', from: 'one', to: 'three' }])
  })
})

/**
 * **A write that is no bulk change is the row it always was** (SETUP-BULK-1, 0092, D-1186). `appendRevision` is on every sync
 * and executor write, so its rows are read back raw — every column as the table holds it — for each way it writes: an insert by
 * the sync, an insert by the system, and a write joined to the save before it. Written and green on the code before 0092.
 */
describe('a row written with no batch', () => {
  const raw = (card: Pick<Card, 'id'>): unknown[] =>
    temp.db.prepare('SELECT id, card_id, at, actor, changes, images_added, images_removed, seq FROM card_revisions WHERE card_id = ? ORDER BY seq').all(card.id)

  it('by the sync, by the system, and through a join: the same eight columns, to the character', () => {
    const trade = createCard(temp.db, makeTradeCard(accountId), OWNER)
    const image = createCardImage(temp.db, makeImage(trade.id, { original_name: 'entry.png' }), { by: 'owner', join: latestRevisionId(temp.db, trade.id) })
    applyDaySyncWrites(temp.db, [{ fill: { card_id: trade.id, values: { mt5_ticket: 'DEAL:41', commission_minor: -700 } } }], LATER)
    const shot = createCardImage(temp.db, makeImage(trade.id, { sort_index: 1, original_name: 'close.png' }), { by: 'system' })

    const [creation, ...rest] = raw(trade) as { id: number; changes: string }[]
    const first = creation?.id ?? 0
    expect(creation).toEqual({
      id: first, card_id: trade.id, at: '2026-09-09T20:00:00.000Z', actor: 'owner', changes: JSON.stringify(history(trade).at(-1)?.changes),
      images_added: `[{"path":"${image.file_path}","name":"entry.png"}]`, images_removed: '[]', seq: 0,
    })
    expect(creation?.changes.startsWith('[{"field":"day","from":null,"to":"')).toBe(true)
    expect(rest).toEqual([
      {
        id: first + 1, card_id: trade.id, at: '2026-09-10T04:45:00.000Z', actor: 'sync',
        changes: '[{"field":"mt5_ticket","from":null,"to":"DEAL:41"},{"field":"commission_minor","from":null,"to":-700}]', images_added: '[]', images_removed: '[]', seq: 1,
      },
      { id: first + 2, card_id: trade.id, at: '2026-09-09T20:00:00.000Z', actor: 'system', changes: '[]', images_added: `[{"path":"${shot.file_path}","name":"close.png"}]`, images_removed: '[]', seq: 2 },
    ])
    expect(temp.db.prepare('SELECT DISTINCT batch_id, batch_role FROM card_revisions').all(), 'and the two 0092 added, empty').toEqual([{ batch_id: null, batch_role: null }])
  })
})

/**
 * **A bulk change's row** (0092, D-1186) — the mark alone: the change itself is SETUP-BULK-1's second session. Red-proofs, each
 * against this file alone: `joinable` without its batch test; the INSERT writing a mark on every row of his; `assertBatch` taken out.
 */
describe('a row written with a batch', () => {
  const BATCH = { id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', role: 'CHANGE' } as const
  const inBatch = (card: Pick<Card, 'id'>, patch: Parameters<typeof updateCard>[2], batch: RevisionBatch = BATCH) => updateCard(temp.db, card.id, patch, LATER, { by: 'owner', batch })

  it('carries the action’s id and which of the two it is; the next save of his carries neither', () => {
    const card = createCard(temp.db, makeTradeCard(accountId), OWNER)
    inBatch(card, { setup_id: 'NONE' })
    expect(latest(card)).toMatchObject({ seq: 1, actor: 'owner', changes: [{ field: 'setup_id', from: null, to: 'NONE' }], batch_id: BATCH.id, batch_role: 'CHANGE' })
    inBatch(card, { setup_id: null }, { ...BATCH, role: 'UNDO' })
    expect(latest(card)).toMatchObject({ seq: 2, batch_id: BATCH.id, batch_role: 'UNDO' })
    edit(card, { body: 'after it' })
    expect(latest(card)).toMatchObject({ seq: 3, batch_id: null, batch_role: null })
  })

  it('is never joined: an image of the save that wrote it gets a row of its own, and is not lost', () => {
    const card = createCard(temp.db, makeTradeCard(accountId), OWNER)
    inBatch(card, { setup_id: 'NONE' })
    const image = createCardImage(temp.db, makeImage(card.id, { original_name: 'after.png' }), { by: 'owner', join: latestRevisionId(temp.db, card.id) })
    expect(history(card).map((revision) => [revision.seq, revision.batch_role, revision.images_added])).toEqual([
      [2, null, [{ path: image.file_path, name: 'after.png' }]], [1, 'CHANGE', []], [0, null, []],
    ])
  })

  it('appends nothing for a card whose play is already that one', () => {
    const card = createCard(temp.db, makeTradeCard(accountId, { setup_id: 'NONE' }), OWNER)
    inBatch(card, { setup_id: 'NONE' })
    expect(history(card)).toHaveLength(1)
  })

  it('is refused — and its whole save with it — when it changes no play, or when the batch holds another account’s card', () => {
    const card = createCard(temp.db, makeTradeCard(accountId), OWNER)
    expect(() => inBatch(card, { body: 'no play in it' })).toThrow('changes no play')
    const elsewhere = createCard(temp.db, makeTradeCard(createAccount(temp.db, makeAccount({ name: 'Another' })).id), OWNER)
    inBatch(card, { setup_id: 'NONE' })
    expect(() => inBatch(elsewhere, { setup_id: 'NONE' })).toThrow('of another account')
    expect([history(card).length, history(elsewhere).length]).toEqual([2, 1])
    expect(temp.db.prepare('SELECT setup_id FROM cards WHERE id = ?').pluck().get(elsewhere.id)).toBeNull()
  })
})

describe('a history goes with its card', () => {
  it('stays with a card in the bin, and is removed with a card destroyed for good', () => {
    const card = createCard(temp.db, makeCard(accountId), OWNER)
    edit(card, { body: 'edited' })
    deleteCard(temp.db, card.id, LATER)
    expect(history(card)).toHaveLength(2)
    deleteCardPermanently(temp.db, temp.mediaRoot, card.id)
    expect(history(card)).toEqual([])
  })

  it('is counted by the account’s delete confirmation in saves after the creation, and removed with the account', () => {
    const card = createCard(temp.db, makeCard(accountId), OWNER)
    edit(card, { body: 'edited once' })
    edit(card, { body: 'edited twice' })
    createCard(temp.db, makeCard(accountId), OWNER)
    expect(countAccountChildren(temp.db, accountId).revisions).toBe(2)
    deleteAccount(temp.db, temp.mediaRoot, accountId)
    expect((temp.db.prepare('SELECT COUNT(*) AS n FROM card_revisions').get() as { n: number }).n).toBe(0)
  })
})
