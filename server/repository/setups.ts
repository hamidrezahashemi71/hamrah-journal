import { dayContextHolder } from '../../shared/setups/day-play.ts'
import { isSetupInUse, planSetupEdit, withItemIds, type SetupEdit } from '../../shared/setups/edit.ts'
import { isMainName, SetupSchema, type ChecklistItem, type Setup, type SetupInput, type SetupInUse } from '../../shared/schemas/setup.ts'
import type { Db } from '../db/connection.ts'
import { WriteRefused } from './refusals.ts'

/**
 * All SQL for `setups` and `setup_checklist_items` (migration 0029, SET-1) — the setups he defines on the Settings
 * page, one row per version, each with its entry checklist.
 *
 * **A setup is read whole**: the row and its items together, in order, as `SetupSchema` declares it. Nothing here
 * reads an item without its setup.
 *
 * **The journal's, not an account's.** A setup is how he trades, on every account; no read here takes an account id,
 * and deleting an account removes none.
 *
 * Stamps and ids arrive as arguments — this layer has no clock and makes no id (rule 8).
 */

/** A save the table would refuse, said first and in words: a name taken, a version that would rename history. */
export class SetupRefused extends WriteRefused {
  override name = 'SetupRefused'
}

const COLUMNS = 'id, name, version, description, own_exit_plan, rr_min_hundredths, day_context, retired_at, created_at, updated_at'

/** Cards that name a setup, deleted ones too: a deleted card is restored whole (D-218), so it holds its setup still. */
const IN_USE = '(SELECT COUNT(*) FROM cards c WHERE c.setup_id = setups.id)' // cards-visibility: counted whole, on purpose

/** The setups a bulk change of plays took cards off (0092): its undo names them again, so none of them is edited (`isSetupInUse`). */
function movedOff(db: Db): ReadonlySet<string> {
  const rows = db.prepare(
    `SELECT DISTINCT json_extract(change.value, '$.from') AS id FROM card_revisions AS revision, json_each(revision.changes) AS change
      WHERE revision.batch_id IS NOT NULL AND revision.batch_role = 'CHANGE' AND json_extract(change.value, '$.field') = 'setup_id'`,
  ).all() as { id: string | null }[]
  return new Set(rows.flatMap((row) => row.id ?? []))
}

function itemsOf(db: Db): Map<string, ChecklistItem[]> {
  const rows = db.prepare('SELECT setup_id, item_id, wording FROM setup_checklist_items ORDER BY setup_id, position').all() as { setup_id: string; item_id: string; wording: string }[]
  const bySetup = new Map<string, ChecklistItem[]>()
  for (const row of rows) bySetup.set(row.setup_id, [...(bySetup.get(row.setup_id) ?? []), { item_id: row.item_id, wording: row.wording }])
  return bySetup
}

/**
 * Every setup, retired ones too, each with how many cards name it. Ordered for reading: "no setup" last, the rest by
 * name and then by when the version was made, so a setup's versions sit together, oldest first.
 */
export function listSetups(db: Db): SetupInUse[] {
  const rows = db.prepare(
    `SELECT ${COLUMNS}, ${IN_USE} AS cards FROM setups
      ORDER BY name IS NULL, name COLLATE NOCASE, created_at, id`,
  ).all() as (Record<string, unknown> & { cards: number; id: string })[]
  const items = itemsOf(db)
  const left = movedOff(db)
  return rows.map(({ cards, ...row }) => ({ ...SetupSchema.parse({ ...row, checklist: items.get(row.id) ?? [] }), cards, ...(left.has(row.id) ? { moved_off: true as const } : {}) }))
}

export function getSetupInUse(db: Db, id: string): SetupInUse | null {
  return listSetups(db).find((setup) => setup.id === id) ?? null
}

/** Every setup as a backup holds it — no counts, and ordered by id so two backups of one journal are byte-equal. */
export function listAllSetups(db: Db): Setup[] {
  return listSetups(db)
    .map((setup): Setup => SetupSchema.parse(Object.fromEntries(Object.entries(setup).filter(([column]) => column !== 'cards' && column !== 'moved_off'))))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** A setup as it is, by a create or a restore: the row, then its items in their order. Through the schema first. */
export function putBackSetup(db: Db, setup: Setup): Setup {
  const row = SetupSchema.parse(setup)
  db.prepare(`INSERT INTO setups (${COLUMNS}) VALUES (@id, @name, @version, @description, @own_exit_plan, @rr_min_hundredths, @day_context, @retired_at, @created_at, @updated_at)`).run(row)
  const insert = db.prepare('INSERT INTO setup_checklist_items (setup_id, item_id, position, wording) VALUES (?, ?, ?, ?)')
  row.checklist.forEach((item, position) => insert.run(row.id, item.item_id, position, item.wording))
  return row
}

/** A restore replaces every setup. Its cards went with their accounts a moment ago, so nothing names one. */
export function deleteEverySetup(db: Db): number {
  return db.prepare('DELETE FROM setups').run().changes
}

function assertNameFree(db: Db, input: Pick<SetupInput, 'name' | 'version'>, except: string | null): void {
  const taken = db.prepare('SELECT id FROM setups WHERE name = ? COLLATE NOCASE AND version = ? COLLATE NOCASE AND id IS NOT ?').get(input.name, input.version, except)
  if (taken !== undefined) throw new SetupRefused(`${input.name} v${input.version} already exists: a setup's name and version are used once`)
}

/**
 * **«Main» is the built-in play's name** (HOUG-1, D-1026; data-integrity-reviewer's M1): a NEW setup may not take it,
 * whatever its capitals — it would read as the built-in on every screen. A setup he named so before HOUG-1 keeps the name,
 * its edits and its new versions: refused only while no setup of that name exists. A restore is not judged here.
 */
function assertNotTheBuiltIn(db: Db, name: string): void {
  if (!isMainName(name)) return
  if (db.prepare('SELECT 1 FROM setups WHERE name = ? COLLATE NOCASE').get(name) === undefined) throw new SetupRefused('"Main" is the built-in play: choose another name')
}

/**
 * **One play per day mark** (PLAY-1A, D-991): a version he still trades, of another name, already marked for that day,
 * is refused in words — the prep pre-fill would otherwise be a guess between two plays. `dayContextHolder` decides, the
 * same function the Settings form asks before he saves. A restore puts back what the backup held and is not judged here.
 */
function assertContextFree(db: Db, input: Pick<SetupInput, 'name' | 'day_context'>, except: string | null): void {
  const holder = dayContextHolder(listSetups(db), input, except)
  if (holder !== null) throw new SetupRefused(`${holder} already carries the ${input.day_context === 'TREND' ? 'trend' : 'range'}-day mark: one play per day mark`)
}

/** Every item id any version of a setup of this name has ever held — the ids a new line of it may never take. */
function lineageItemIds(db: Db, name: string): string[] {
  const rows = db.prepare('SELECT DISTINCT i.item_id FROM setup_checklist_items i JOIN setups s ON s.id = i.setup_id WHERE s.name = ? COLLATE NOCASE').all(name) as { item_id: string }[]
  return rows.map((row) => row.item_id)
}

/**
 * A new setup, or a new version of one: a row of its own, under the id given.
 *
 * @param own the item ids of the version this one was edited from — none for a setup that is new. Only those may be
 *   carried; every other line is new, and a new line never takes an id any version of this name has held (`withItemIds`).
 */
export function createSetup(db: Db, id: string, input: SetupInput, at: string, own: readonly string[] = []): Setup {
  return db.transaction((): Setup => {
    assertNameFree(db, input, null)
    assertNotTheBuiltIn(db, input.name)
    assertContextFree(db, input, null)
    const checklist = withItemIds(input.checklist, lineageItemIds(db, input.name), own)
    return putBackSetup(db, { id, ...input, checklist, retired_at: null, created_at: at, updated_at: at })
  })()
}

export type SetupSaved =
  | { readonly edit: Exclude<SetupEdit, { how: 'refused' }>; readonly setup: Setup }
  | { readonly edit: Extract<SetupEdit, { how: 'refused' }> }

/**
 * **Save what the Settings page sent for one setup** — in place, or as a new version, as `planSetupEdit` decides from
 * what changed and whether a card names it (`shared/setups/edit.ts`). One transaction, so the count it decided on is
 * the count it wrote under. Nothing else writes these tables, and the table itself holds only the foreign keys — why
 * it holds no trigger for this rule is in 0029's own header.
 *
 * @param newId the id of the new row, used only when a new version is written.
 */
export function saveSetup(db: Db, id: string, input: SetupInput, newId: () => string, at: string): SetupSaved | null {
  return db.transaction((): SetupSaved | null => {
    const current = getSetupInUse(db, id)
    if (current === null || current.name === null) return null // "no setup" is built in: there is nothing of it to edit
    assertNotTheBuiltIn(db, input.name)
    const edit = planSetupEdit(current, isSetupInUse(current), input)
    if (edit.how === 'refused') return { edit }
    if (edit.how === 'unchanged') return { edit, setup: current }
    const own = current.checklist.map((item) => item.item_id)
    if (edit.how === 'new-version') return { edit, setup: createSetup(db, newId(), input, at, own) }

    assertContextFree(db, input, id)
    if (edit.fields === 'description') {
      // The two notes about a version — his description and his day mark — and nothing a card reads (D-991).
      db.prepare('UPDATE setups SET description = ?, day_context = ?, updated_at = ? WHERE id = ?').run(input.description, input.day_context, at, id)
    } else {
      assertNameFree(db, input, id)
      // Read before the items go: the ids this version holds now are among those a new line may not take.
      const before = [...lineageItemIds(db, current.name), ...lineageItemIds(db, input.name)]
      db.prepare('UPDATE setups SET name = ?, version = ?, description = ?, own_exit_plan = ?, rr_min_hundredths = ?, day_context = ?, updated_at = ? WHERE id = ?')
        .run(input.name, input.version, input.description, input.own_exit_plan, input.rr_min_hundredths, input.day_context, at, id)
      db.prepare('DELETE FROM setup_checklist_items WHERE setup_id = ?').run(id)
      const insert = db.prepare('INSERT INTO setup_checklist_items (setup_id, item_id, position, wording) VALUES (?, ?, ?, ?)')
      withItemIds(input.checklist, before, own).forEach((item, position) => insert.run(id, item.item_id, position, item.wording))
    }
    const saved = getSetupInUse(db, id)
    if (saved === null) throw new Error(`setup ${id} vanished inside its own save`)
    return { edit, setup: saved }
  })()
}

/**
 * **Retire a version**: it leaves the pickers and stays on its cards. Not undone here — a setup he trades again is a
 * new version (`scope-warden`'s cut, D-510). "No setup" is never retired: the table refuses it, and this says so first.
 */
export function retireSetup(db: Db, id: string, at: string): Setup | null {
  const current = getSetupInUse(db, id)
  if (current === null) return null
  if (current.name === null) throw new SetupRefused('"No setup" is built in and cannot be retired')
  if (current.retired_at === null) db.prepare('UPDATE setups SET retired_at = ?, updated_at = ? WHERE id = ?').run(at, at, id)
  return getSetupInUse(db, id)
}

/** The checklist item ids of one setup, or null when there is no such setup — what a card write is checked against. */
export function checklistItemIds(db: Db, id: string): string[] | null {
  if (db.prepare('SELECT 1 FROM setups WHERE id = ?').get(id) === undefined) return null
  return (db.prepare('SELECT item_id FROM setup_checklist_items WHERE setup_id = ? ORDER BY position').all(id) as { item_id: string }[]).map((row) => row.item_id)
}
