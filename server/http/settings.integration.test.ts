import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AiSource, AiSourceInUse } from '../../shared/schemas/ai-source.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Setup, SetupInput, SetupInUse } from '../../shared/schemas/setup.ts'
import { AI_SOURCES_BEFORE_0029, SETUPS_BEFORE_0029 } from '../../shared/settings-before-0029.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { putBackSetup } from '../repository/setups.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The Settings page's two lists, through the real routes** (SET-1, migration 0029) — and what a card may then name.
 *
 * The versioning rule's every case is `shared/setups/edit.test.ts`'s, pure; here it is the write: which row changed,
 * which did not, what the cards still point at, and what the route answers.
 *
 * Red-proofs, each run against this file alone: `saveSetup` writing a checklist change in place on a version in use
 * (old cards' version changed under them); a new version written under the old id; `assertNameFree` left out of
 * create (a second "sp2l v1.0"); the in-use count leaving deleted cards out (a version only a deleted card names was
 * edited in place); `assertSettingsKnown` left out of the card write (unknown ids became 400s of another wording, and
 * an answer outside its setup was saved); `deleteAiSource` without its in-use check (the FK's raw text reached him);
 * the source's name uniqueness asked with regard to case; a new line given the id its version dropped; "no setup"
 * retired; a rename that changed nothing; SP2L v1.0 edited in place while no card named it; the lineage's ids left out
 * of what a new line may not take — each turned a case below red.
 */
const NOW = new Date('2026-10-12T18:00:00+03:30')
const AT = '2026-10-12T18:00:00+03:30'
const [CLAUDE, CHATGPT] = AI_SOURCES_BEFORE_0029.map((source) => source.id) as [string, string]
const SP2L = SETUPS_BEFORE_0029[0] as Setup
/** The two seeded sources as the list answers them: by name. */
const SEEDED: readonly AiSource[] = [...AI_SOURCES_BEFORE_0029].sort((a, b) => (a.name < b.name ? -1 : 1))

let temp: TempDb
let app: ReturnType<typeof createApp>
let made = 0

beforeEach(() => {
  temp = makeTempDb()
  made = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW,
    newId: () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
  })
})
afterEach(() => {
  temp.cleanup()
})

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const read = async <T>(path: string): Promise<T> => (await (await app.request(path)).json()) as T
const setups = (): Promise<SetupInUse[]> => read<SetupInUse[]>('/api/setups')
const sources = (): Promise<AiSourceInUse[]> => read<AiSourceInUse[]>('/api/ai-sources')
const asInput = (setup: Setup, change: Partial<SetupInput> = {}): SetupInput => ({
  name: setup.name ?? '', version: setup.version ?? '', description: setup.description, own_exit_plan: setup.own_exit_plan, rr_min_hundredths: setup.rr_min_hundredths, day_context: setup.day_context, checklist: setup.checklist, ...change,
})
const BLSH: SetupInput = { name: 'BLSH', version: '1', description: 'Buy low, sell high.', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [{ wording: 'خرید در کف' }, { wording: 'حجم طبق پلن است' }] }

async function account(): Promise<string> {
  const response = await app.request('/api/accounts', json('POST', { name: 'Alpari demo', account_type: 'PROP', broker: 'FTMO', opened_on: '2026-09-01', initial_balance_minor: 1_000_000 }))
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}
async function card(accountId: string, more: Record<string, unknown>): Promise<Card> {
  const response = await app.request('/api/cards', json('POST', { account_id: accountId, day: '2026-10-12', occurred_at: AT, body: '', ...more }))
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Card
}
const trade = (accountId: string, more: Record<string, unknown> = {}): Promise<Card> => card(accountId, { kind: 'TRADE', timeframe: 'M5', ...more })
const note = (accountId: string, more: Record<string, unknown> = {}): Promise<Card> => card(accountId, { kind: 'NOTE', ...more })

describe('the setups he keeps', () => {
  it('begin as the two every journal has: SP2L v1.0 with its eight items, then "no setup" — and nothing names either yet', async () => {
    expect(await setups()).toEqual([...SETUPS_BEFORE_0029.map((setup) => ({ ...setup, cards: 0 }))])
  })

  it('take a new one, give its lines ids in order, and list it beside its name’s other versions, oldest first', async () => {
    const created = await app.request('/api/setups', json('POST', BLSH))
    expect(created.status).toBe(201)
    expect(await created.json()).toEqual({
      id: '00000000-0000-4000-8000-000000000001', ...BLSH, retired_at: null, created_at: AT, updated_at: AT,
      checklist: [{ item_id: '1', wording: 'خرید در کف' }, { item_id: '2', wording: 'حجم طبق پلن است' }],
    })
    await app.request('/api/setups', json('POST', { ...BLSH, version: '2', checklist: [] }))
    expect((await setups()).map((setup) => [setup.name, setup.version])).toEqual([['BLSH', '1'], ['BLSH', '2'], ['SP2L', '1.0'], [null, null]])
  })

  it('refuse a name and version already there, whatever the capitals — a 400 with a sentence, and nothing written', async () => {
    const twin = await app.request('/api/setups', json('POST', { ...BLSH, name: 'sp2l', version: '1.0' }))
    expect(twin.status).toBe(400)
    expect(await twin.json()).toEqual({ error: "sp2l v1.0 already exists: a setup's name and version are used once" })
    expect(await setups()).toHaveLength(2)
  })

  it.each([
    ['no name', { name: '' }],
    ['a name with a space at its end', { name: 'BLSH ' }],
    ['a version too long', { version: 'x'.repeat(13) }],
    ['a line too long', { checklist: [{ wording: 'x'.repeat(121) }] }],
    ['a line of two lines', { checklist: [{ wording: 'a\nb' }] }],
    ['an id it may not choose', { id: 'mine' }],
    ['the name "none", whatever its capitals — the export’s spelling of the built-in until HOUG-1 (PLAY-1A, data-integrity-reviewer m2)', { name: 'None' }],
    ['the name "Main", whatever its capitals — the built-in play (HOUG-1, D-1026)', { name: 'MAIN' }],
  ])('refuse %s before anything is written', async (_label, change) => {
    expect((await app.request('/api/setups', json('POST', { ...BLSH, ...change }))).status).toBe(400)
    expect(await setups()).toHaveLength(2)
  })
})

/**
 * **A setup he named "Main" before HOUG-1** (D-1026; data-integrity-reviewer's M1): a new one is refused the name (the table
 * above), but one the journal already holds keeps saving — in place and as a new version. Red-proof, against this file
 * alone: the refusal left in the shared input schema (the legacy row could no longer be saved).
 */
describe('a setup already named "Main"', () => {
  it('saves in place and as a new version — and a new version under the name it already holds is taken', async () => {
    const legacy = putBackSetup(temp.db, { id: '0f1c2f4e-6b7a-4d3e-8a91-00000000ma1n', name: 'Main', version: '1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [], retired_at: null, created_at: AT, updated_at: AT })
    expect(await (await app.request(`/api/setups/${legacy.id}`, json('PUT', asInput(legacy, { description: 'his own, from before' })))).json()).toMatchObject({ saved: 'in-place' })
    expect((await app.request(`/api/setups/${legacy.id}`, json('PUT', asInput(legacy, { version: '2', description: 'his own, from before' })))).status).toBe(200)
    expect((await app.request('/api/setups', json('POST', { ...BLSH, name: 'main' }))).status).toBe(201) // the name is his already
  })
})

describe('saving a version no card names', () => {
  it('changes it in place — name, version, exit plan and checklist — under the same id, a new line taking a new id', async () => {
    const mine = (await (await app.request('/api/setups', json('POST', { ...BLSH, checklist: [{ wording: 'a' }, { wording: 'b' }, { wording: 'c' }] }))).json()) as Setup
    const saved = await app.request(`/api/setups/${mine.id}`, json('PUT', asInput(mine, {
      name: 'BLSH-B', version: '1b', own_exit_plan: 1,
      checklist: [mine.checklist[1], { wording: 'تازه' }, mine.checklist[0]] as SetupInput['checklist'],
    })))
    expect(await saved.json()).toMatchObject({ saved: 'in-place', setup: { id: mine.id, name: 'BLSH-B' } })
    const [edited] = await setups()
    expect(edited).toMatchObject({ id: mine.id, name: 'BLSH-B', version: '1b', own_exit_plan: 1, created_at: AT, updated_at: AT, cards: 0 })
    // The two it kept hold their ids; the new line takes 4, never 3 — the id of the line it dropped.
    expect(edited?.checklist).toEqual([{ item_id: '2', wording: 'b' }, { item_id: '4', wording: 'تازه' }, { item_id: '1', wording: 'a' }])
    expect(await setups()).toHaveLength(3)
  })

  /**
   * `data-integrity-reviewer`, D-515. SP2L v1.0 existed before the list did, so a backup from before 0029 may hold
   * trades answering its eight items whatever the journal holds today: it is held as a version in use always is.
   */
  it('never edits SP2L v1.0 in place, though no card names it: a change is a new version, and only its description is corrected', async () => {
    const shorter = asInput(SP2L, { checklist: SP2L.checklist.slice(0, 5) })
    const refused = await app.request('/api/setups/SP2L@1.0', json('PUT', shorter))
    expect([refused.status, await refused.json()]).toEqual([409, { refused: 'needs-a-new-version-label' }])
    expect((await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { name: 'SP3L' })))).status).toBe(409)

    expect(await (await app.request('/api/setups/SP2L@1.0', json('PUT', { ...shorter, version: '1.1' }))).json()).toMatchObject({ saved: 'new-version' })
    expect(await (await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { description: 'Locked 2026-10-06.' })))).json()).toMatchObject({ saved: 'in-place' })
    const list = await setups()
    expect(list[0]).toEqual({ ...SP2L, description: 'Locked 2026-10-06.', updated_at: AT, cards: 0 })
    expect(list[1]?.checklist.map((item) => item.item_id)).toEqual(['1', '2', '3', '4', '5'])
  })

  /** One id, one question, across every version of a setup — whatever the request claims (the reviewer's note, D-515). */
  it('never gives a line an id another version of the setup held, and carries an id only from the version being edited', async () => {
    await trade(await account(), { setup_id: 'SP2L@1.0' })
    // v1.1 drops item 8 and adds a line: it is 9.
    const v11 = (await (await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { version: '1.1', checklist: [...SP2L.checklist.slice(0, 7), { wording: 'تازه' }] })))).json() as { setup: Setup }).setup
    expect(v11.checklist.map((item) => item.item_id)).toEqual(['1', '2', '3', '4', '5', '6', '7', '9'])
    // v1.1 has no card, so it is edited in place: it drops 9 and adds a line — which is 10, never 8 (v1.0's) nor 9 again.
    await app.request(`/api/setups/${v11.id}`, json('PUT', asInput(v11, { checklist: [...v11.checklist.slice(0, 7), { wording: 'دیگر' }] })))
    expect((await setups()).find((setup) => setup.id === v11.id)?.checklist.map((item) => item.item_id)).toEqual(['1', '2', '3', '4', '5', '6', '7', '10'])
    // A request that claims v1.0's id 8 for its own new line does not get it. It gets 9: no version holds 9 any more
    // and no card ever answered it — v1.1 was edited in place precisely because nothing named it.
    await app.request(`/api/setups/${v11.id}`, json('PUT', asInput(v11, { checklist: [...v11.checklist.slice(0, 7), { item_id: '8', wording: 'ادعا' }] })))
    expect((await setups()).find((setup) => setup.id === v11.id)?.checklist.at(-1)).toEqual({ item_id: '9', wording: 'ادعا' })
    // And a brand-new setup's lines are numbered from 1, whatever ids the request carries.
    const fresh = (await (await app.request('/api/setups', json('POST', { ...BLSH, checklist: [{ item_id: 'zz', wording: 'a' }, { wording: 'b' }] }))).json()) as Setup
    expect(fresh.checklist.map((item) => item.item_id)).toEqual(['1', '2'])
  })

  it('answers "unchanged" and writes nothing when sent exactly what is there', async () => {
    const saved = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L)))
    expect(await saved.json()).toMatchObject({ saved: 'unchanged' })
    expect((await setups())[0]).toEqual({ ...SP2L, cards: 0 })
  })
})

describe('saving a version a card names', () => {
  it('never edits it: a checklist change is a NEW row with a new version label, and every card still names the old one, unchanged', async () => {
    const accountId = await account()
    const taken = await trade(accountId, { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 8: 'NO' } })
    const fewer = asInput(SP2L, { version: '1.1', checklist: [...SP2L.checklist.slice(0, 7), { wording: 'حجم طبق پلن است' }] })

    const saved = await app.request('/api/setups/SP2L@1.0', json('PUT', fewer))
    expect(saved.status).toBe(200)
    expect(await saved.json()).toMatchObject({ saved: 'new-version', setup: { id: '00000000-0000-4000-8000-000000000003', name: 'SP2L', version: '1.1' } })

    const list = await setups()
    expect(list.map((setup) => [setup.id, setup.version, setup.cards])).toEqual([['SP2L@1.0', '1.0', 1], ['00000000-0000-4000-8000-000000000003', '1.1', 0], ['NONE', null, 0]])
    // v1.0 is to the byte what it was; v1.1 kept seven ids and gave the new line 9 — item 8 took its id with it.
    expect(list[0]).toEqual({ ...SP2L, cards: 1 })
    expect(list[1]?.checklist.map((item) => item.item_id)).toEqual(['1', '2', '3', '4', '5', '6', '7', '9'])
    expect(await read<{ cards: Card[] }>(`/api/accounts/${accountId}/days/2026-10-12`)).toMatchObject({ cards: [{ id: taken.id, setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 8: 'NO' } }] })
  })

  it('is told to give the new version its own label — a 409 naming the reason, and nothing written', async () => {
    await trade(await account(), { setup_id: 'SP2L@1.0' })
    const same = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { own_exit_plan: 0 })))
    expect(same.status).toBe(409)
    expect(await same.json()).toEqual({ refused: 'needs-a-new-version-label' })
    expect(await setups()).toEqual([{ ...SP2L, cards: 1 }, { ...(SETUPS_BEFORE_0029[1] as Setup), cards: 0 }])
  })

  it('cannot be renamed — a 409 — while its description can be corrected in place', async () => {
    await trade(await account(), { setup_id: 'SP2L@1.0' })
    const renamed = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { name: 'SP3L' })))
    expect([renamed.status, await renamed.json()]).toEqual([409, { refused: 'renames-a-version-in-use' }])

    const described = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { description: 'Breakout after a base.' })))
    expect(await described.json()).toMatchObject({ saved: 'in-place', setup: { id: 'SP2L@1.0', description: 'Breakout after a base.' } })
    expect((await setups())[0]).toEqual({ ...SP2L, description: 'Breakout after a base.', updated_at: AT, cards: 1 })
  })

  it('counts a card he deleted: it is restored whole, so the version it names is still never edited', async () => {
    const accountId = await account()
    const taken = await trade(accountId, { setup_id: 'SP2L@1.0' })
    deleteCard(temp.db, taken.id, AT)
    expect((await setups())[0]?.cards).toBe(1)
    expect((await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { own_exit_plan: 0 })))).status).toBe(409)
  })

  it('refuses a new version under a name and label another row holds', async () => {
    await trade(await account(), { setup_id: 'SP2L@1.0' })
    await app.request('/api/setups', json('POST', { ...BLSH, name: 'SP2L', version: '1.1' }))
    const clash = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { version: '1.1', own_exit_plan: 0 })))
    expect(clash.status).toBe(400)
    expect(await setups()).toHaveLength(3)
  })
})

/** PLAY-1A (0070, D-991): his «روز روند / روز رنج» mark. Red-proof, against this file alone: `assertContextFree` left out of the in-place save. */
describe('his day mark — which play a prep-born plan of that day opens with', () => {
  it('is saved in place on a version a card names, under the same id, and cleared the same way', async () => {
    await trade(await account(), { setup_id: 'SP2L@1.0' })
    const marked = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { day_context: 'TREND' })))
    expect(await marked.json()).toMatchObject({ saved: 'in-place', setup: { id: 'SP2L@1.0', day_context: 'TREND' } })
    const cleared = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L)))
    expect(await cleared.json()).toMatchObject({ saved: 'in-place', setup: { id: 'SP2L@1.0', day_context: null } })
    expect(await setups()).toHaveLength(2)
  })

  it('is one play per day: another name’s mark refused in words — on a create and on an edit — and nothing written', async () => {
    await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { day_context: 'TREND' })))
    const created = await app.request('/api/setups', json('POST', { ...BLSH, name: 'PLAY-1', day_context: 'TREND' }))
    expect([created.status, await created.json()]).toEqual([400, { error: 'SP2L already carries the trend-day mark: one play per day mark' }])
    expect(await setups()).toHaveLength(2)

    const blsh = (await (await app.request('/api/setups', json('POST', BLSH))).json()) as Setup
    const edited = await app.request(`/api/setups/${blsh.id}`, json('PUT', asInput(blsh, { day_context: 'TREND' })))
    expect(edited.status).toBe(400)
    expect((await setups()).find((setup) => setup.id === blsh.id)?.day_context).toBeNull()
    // The other day is free.
    expect(await (await app.request(`/api/setups/${blsh.id}`, json('PUT', asInput(blsh, { day_context: 'RANGE' })))).json()).toMatchObject({ setup: { day_context: 'RANGE' } })
  })

  it('may be carried by a new version of the same play, beside the old one', async () => {
    await trade(await account(), { setup_id: 'SP2L@1.0' })
    await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { day_context: 'TREND' })))
    const next = await app.request('/api/setups/SP2L@1.0', json('PUT', asInput(SP2L, { version: '1.1', own_exit_plan: 0, day_context: 'TREND' })))
    expect(await next.json()).toMatchObject({ saved: 'new-version', setup: { name: 'SP2L', version: '1.1', day_context: 'TREND' } })
  })
})

describe('retiring, and what is built in', () => {
  it('retires a version: it stays in the list and on its cards, stamped, and a second retire changes nothing', async () => {
    const accountId = await account()
    const taken = await trade(accountId, { setup_id: 'SP2L@1.0' })
    const retired = await app.request('/api/setups/SP2L@1.0/retire', { method: 'POST' })
    expect(await retired.json()).toMatchObject({ id: 'SP2L@1.0', retired_at: AT })
    expect((await setups())[0]).toEqual({ ...SP2L, retired_at: AT, updated_at: AT, cards: 1 })
    expect((await (await app.request('/api/setups/SP2L@1.0/retire', { method: 'POST' })).json())).toMatchObject({ retired_at: AT })
    // A card may go on naming it, and be saved again: retiring is about the pickers, not about what was true of a trade.
    const edited = await app.request(`/api/cards/${taken.id}`, json('PATCH', { body: 'still SP2L', checklist_answers: { 2: 'YES' } }))
    expect([edited.status, (await edited.json() as Card).setup_id]).toEqual([200, 'SP2L@1.0'])
  })

  it('never retires or edits "no setup", and answers 404 for a setup that is not there', async () => {
    const retire = await app.request('/api/setups/NONE/retire', { method: 'POST' })
    expect([retire.status, await retire.json()]).toEqual([400, { error: '"No setup" is built in and cannot be retired' }])
    expect((await app.request('/api/setups/NONE', json('PUT', BLSH))).status).toBe(404)
    expect((await app.request('/api/setups/ghost', json('PUT', BLSH))).status).toBe(404)
    expect((await app.request('/api/setups/ghost/retire', { method: 'POST' })).status).toBe(404)
    expect(await setups()).toEqual([...SETUPS_BEFORE_0029.map((setup) => ({ ...setup, cards: 0 }))])
  })

  it('has no route that deletes a setup, and none that brings a retired one back', async () => {
    expect((await app.request('/api/setups/SP2L@1.0', { method: 'DELETE' })).status).toBe(404)
    expect((await app.request('/api/setups/SP2L@1.0/unretire', { method: 'POST' })).status).toBe(404)
  })
})

describe('what a card may name', () => {
  it('is a setup of the list, with answers to that setup’s own items — anything else a 400 in words, never an SQL error', async () => {
    const accountId = await account()
    const refusal = async (more: Record<string, unknown>): Promise<unknown> => {
      const response = await app.request('/api/cards', json('POST', { account_id: accountId, kind: 'TRADE', day: '2026-10-12', ...more }))
      return [response.status, await response.json()]
    }
    expect(await refusal({ setup_id: 'SP2L@9.9' })).toEqual([400, { error: 'this card names a setup that is not in the Settings list' }])
    expect(await refusal({ setup_id: 'NONE', checklist_answers: { 1: 'YES' } })).toEqual([400, { error: 'this setup has no such checklist item' }])
    expect(await refusal({ setup_id: 'SP2L@1.0', checklist_answers: { 9: 'YES' } })).toEqual([400, { error: 'this setup has no such checklist item' }])
    // The same three on an edit: his setup changed under answers it does not have.
    const taken = await trade(accountId, { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES' } })
    const moved = await app.request(`/api/cards/${taken.id}`, json('PATCH', { setup_id: 'NONE' }))
    expect([moved.status, await moved.json()]).toEqual([400, { error: 'this setup has no such checklist item' }])
    expect((await app.request(`/api/cards/${taken.id}`, json('PATCH', { setup_id: 'NONE', checklist_answers: null }))).status).toBe(200)
  })

  it('is a setup he defined himself, answered by its own item ids', async () => {
    const created = (await (await app.request('/api/setups', json('POST', BLSH))).json()) as Setup
    const taken = await trade(await account(), { setup_id: created.id, checklist_answers: { 1: 'YES', 2: 'NO' } })
    expect(taken).toMatchObject({ setup_id: created.id, checklist_answers: { 1: 'YES', 2: 'NO' } })
    expect((await setups())[0]).toMatchObject({ id: created.id, cards: 1 })
  })

  it('is an AI source of the list — an unknown one a 400 in words', async () => {
    const accountId = await account()
    const unknown = await app.request('/api/cards', json('POST', { account_id: accountId, kind: 'NOTE', day: '2026-10-12', author: 'AI', author_source_id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b' }))
    expect([unknown.status, await unknown.json()]).toEqual([400, { error: 'this card names an AI source that is not in the Settings list' }])
    expect(await note(accountId, { author: 'AI', author_source_id: CLAUDE })).toMatchObject({ author: 'AI', author_source_id: CLAUDE })
    expect(await note(accountId, { author: 'AI' })).toMatchObject({ author: 'AI', author_source_id: null })
  })
})

describe('the AI sources he keeps', () => {
  it('begin as ChatGPT and Claude — listed by name — named on no card', async () => {
    expect(await sources()).toEqual(SEEDED.map((source) => ({ ...source, cards: 0 })))
  })

  it('take a new one — a Farsi name as readily — and refuse a name already there whatever its capitals, naming the one that holds it', async () => {
    const added = await app.request('/api/ai-sources', json('POST', { name: 'هوش مصنوعی' }))
    expect([added.status, await added.json()]).toEqual([201, { id: '00000000-0000-4000-8000-000000000001', name: 'هوش مصنوعی', hidden: 0, created_at: AT, updated_at: AT }])
    for (const name of ['claude', 'CLAUDE', 'Claude']) {
      const twin = await app.request('/api/ai-sources', json('POST', { name }))
      expect([twin.status, await twin.json()], name).toEqual([400, { error: 'There is already a source named Claude: a name is used once, whatever its capitals' }])
    }
    expect((await app.request('/api/ai-sources', json('POST', { name: ' Gemini' }))).status).toBe(400)
    expect((await sources()).map((source) => source.name)).toEqual(['ChatGPT', 'Claude', 'هوش مصنوعی'])
  })

  /** "Renaming renames everywhere": the card holds the id, so there is one name to change and every card reads it. */
  it('rename one, and every card that names it names it still — by the same id, under the new name', async () => {
    const accountId = await account()
    const [first, second, other] = [await note(accountId, { author: 'AI', author_source_id: CLAUDE }), await note(accountId, { author: 'AI', author_source_id: CLAUDE }), await note(accountId, { author: 'AI', author_source_id: CHATGPT })]

    const renamed = await app.request(`/api/ai-sources/${CLAUDE}`, json('PATCH', { name: 'Claude Opus' }))
    expect(await renamed.json()).toMatchObject({ id: CLAUDE, name: 'Claude Opus', updated_at: AT })

    const day = await read<{ cards: Card[] }>(`/api/accounts/${accountId}/days/2026-10-12`)
    const names = new Map((await sources()).map((source) => [source.id, source.name]))
    expect(Object.fromEntries(day.cards.map((one) => [one.id, names.get(one.author_source_id ?? '')]))).toEqual({ [first.id]: 'Claude Opus', [second.id]: 'Claude Opus', [other.id]: 'ChatGPT' })
    // Not one card was written to make that so.
    expect(day.cards.map((one) => one.updated_at)).toEqual([AT, AT, AT].map(() => first.updated_at))
    expect((await sources()).map((source) => [source.name, source.cards])).toEqual([['ChatGPT', 1], ['Claude Opus', 2]])
  })

  it('refuse a rename onto another source’s name whatever the capitals, and allow one that only changes its own capitals', async () => {
    const clash = await app.request(`/api/ai-sources/${CHATGPT}`, json('PATCH', { name: 'CLAUDE' }))
    expect([clash.status, await clash.json()]).toEqual([400, { error: 'There is already a source named Claude: a name is used once, whatever its capitals' }])
    expect(await (await app.request(`/api/ai-sources/${CHATGPT}`, json('PATCH', { name: 'chatGPT' }))).json()).toMatchObject({ id: CHATGPT, name: 'chatGPT' })
  })

  it('hide one in use and show it again — it never leaves its cards — and say a hidden one’s name is taken', async () => {
    const accountId = await account()
    const written = await note(accountId, { author: 'AI', author_source_id: CLAUDE })
    expect(await (await app.request(`/api/ai-sources/${CLAUDE}`, json('PATCH', { hidden: 1 }))).json()).toMatchObject({ id: CLAUDE, name: 'Claude', hidden: 1 })
    expect((await read<{ cards: Card[] }>(`/api/accounts/${accountId}/days/2026-10-12`)).cards[0]).toMatchObject({ id: written.id, author_source_id: CLAUDE })
    expect(await (await app.request('/api/ai-sources', json('POST', { name: 'claude' }))).json()).toEqual({ error: 'There is already a source named Claude (hidden): a name is used once, whatever its capitals' })
    expect(await (await app.request(`/api/ai-sources/${CLAUDE}`, json('PATCH', { hidden: 0 }))).json()).toMatchObject({ hidden: 0 })
  })

  it('never delete one a card names — a deleted card too — and say to hide it; delete one no card names', async () => {
    const accountId = await account()
    const written = await note(accountId, { author: 'AI', author_source_id: CLAUDE })
    deleteCard(temp.db, written.id, AT)

    const refused = await app.request(`/api/ai-sources/${CLAUDE}`, { method: 'DELETE' })
    expect([refused.status, await refused.json()]).toEqual([400, { error: 'Claude is named on 1 card(s), so it cannot be deleted. Hide it instead.' }])
    const gone = await app.request(`/api/ai-sources/${CHATGPT}`, { method: 'DELETE' })
    expect([gone.status, await gone.json()]).toEqual([200, { deleted: CHATGPT }])
    expect((await sources()).map((source) => [source.name, source.cards])).toEqual([['Claude', 1]])
    expect((await app.request(`/api/ai-sources/${CHATGPT}`, { method: 'DELETE' })).status).toBe(404)
    expect((await app.request(`/api/ai-sources/${CHATGPT}`, json('PATCH', { hidden: 1 }))).status).toBe(404)
  })

  it('are the journal’s, not an account’s: deleting an account removes neither list, and frees what only its cards named', async () => {
    const accountId = await account()
    await note(accountId, { author: 'AI', author_source_id: CLAUDE })
    await trade(accountId, { setup_id: 'SP2L@1.0' })
    expect((await app.request(`/api/accounts/${accountId}`, { method: 'DELETE' })).status).toBe(200)
    expect(await sources()).toEqual(SEEDED.map((source) => ({ ...source, cards: 0 })))
    expect(await setups()).toEqual(SETUPS_BEFORE_0029.map((setup) => ({ ...setup, cards: 0 })))
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })
})
