import { CHART_LEVELS_CEILING, type ChartLevelRow, type ChartLevelsWrite } from '../../../shared/schemas/chart-level.ts'

/**
 * **One write of his levels, judged** (CHART-1, the plan's §2.1; D-1129) — pure: the rows it names and the rows on the
 * file arrive as arguments, the instant too. Its answer is either a refusal or the rows to insert and the rows as they
 * become; the caller applies them in one transaction, or nothing.
 *
 * - **Explicit operations, never a whole set** — absence never removes (data-integrity-reviewer's MAJOR 2 on the plan).
 * - **Every operation idempotent** (its re-check, findings 1–2): an `add` whose id exists with the same price, edges,
 *   scale and label is nothing (whatever its kind, keep or removal now — a retried add never revives); with other content
 *   it is refused. A repeated `remove` or `revive` is nothing. One id twice, in one list or two, refuses the write.
 * - **Scoped**: an id of another account, another symbol, or — for an `add` — another day is a miss, and one miss refuses
 *   the whole write. `change` and `remove` act only on what the file carries (today's, or a kept one); `revive` only a
 *   row of today or a kept one; un-keeping a row of an earlier day removes it in the same write (else it would be live,
 *   undrawn and unlisted).
 * - **The ceiling** is counted over what the file will carry after the write; a write that takes it past
 *   `CHART_LEVELS_CEILING` is refused whole — one that only takes levels away never is.
 * - **A clock stepped back** (the reviewer's note 2 on 0089's DDL): a change or a removal is stamped no earlier than the
 *   row's own creation — the table refuses an earlier one, and a refusal there would be a 500.
 * - **A paused or stopped day refuses nothing here**: levels are a display (PAUSE-1).
 */
export interface LevelWriteFacts {
  readonly accountId: string
  readonly symbol: string
  /** The header's day now — the request's day, already checked against it. */
  readonly today: string
  /** The instrument's scale now. */
  readonly priceScale: number
  /** The write's instant, `toISOString()`. */
  readonly now: string
  /** Every row whose id the write names, looked up by id alone (the key is global). */
  readonly named: readonly ChartLevelRow[]
  /** The rows the symbol's file carries now. */
  readonly onFile: readonly ChartLevelRow[]
  /** The position the next new level takes — after every row of the symbol. */
  readonly nextPosition: number
}

export type LevelWriteRefusal =
  | { readonly refused: 'DUPLICATE_ID' | 'MISS' | 'ID_TAKEN'; readonly id: string }
  | { readonly refused: 'SCALE'; readonly price_scale: number }
  | { readonly refused: 'TOO_MANY'; readonly max: number }

export type LevelWrite = LevelWriteRefusal | { readonly inserts: readonly ChartLevelRow[]; readonly updates: readonly ChartLevelRow[] }

const sameContent = (row: ChartLevelRow, add: ChartLevelsWrite['add'][number]): boolean =>
  row.price_scaled === add.price_scaled && row.upper_scaled === add.upper_scaled && row.price_scale === add.price_scale && row.label === add.label

export function judgeLevelWrite(write: ChartLevelsWrite, facts: LevelWriteFacts): LevelWrite {
  const ids = [...write.add.map((add) => add.id), ...write.change.map((change) => change.id), ...write.remove, ...write.revive]
  const twice = ids.find((id, at) => ids.indexOf(id) !== at)
  if (twice !== undefined) return { refused: 'DUPLICATE_ID', id: twice }
  const named = new Map(facts.named.map((row) => [row.id, row]))
  const own = (id: string): ChartLevelRow | null => {
    const row = named.get(id)
    return row !== undefined && row.account_id === facts.accountId && row.symbol === facts.symbol ? row : null
  }
  const carried = (row: ChartLevelRow): boolean => row.removed_at === null && (row.day === facts.today || row.kept === 1)
  /** The instant a change of `row` is stamped with — never before the row was drawn. */
  const stamp = (row: ChartLevelRow): string => (Date.parse(facts.now) >= Date.parse(row.created_at) ? facts.now : row.created_at)

  const inserts: ChartLevelRow[] = []
  let position = facts.nextPosition
  for (const add of write.add) {
    if (add.price_scale !== facts.priceScale) return { refused: 'SCALE', price_scale: facts.priceScale }
    const known = named.get(add.id)
    if (known !== undefined) {
      if (own(add.id) === null || known.day !== facts.today) return { refused: 'MISS', id: add.id }
      if (!sameContent(known, add)) return { refused: 'ID_TAKEN', id: add.id }
      continue
    }
    inserts.push({
      id: add.id, account_id: facts.accountId, symbol: facts.symbol, day: facts.today, price_scaled: add.price_scaled, upper_scaled: add.upper_scaled,
      price_scale: add.price_scale, label: add.label, kind: add.kind ?? (add.upper_scaled === null ? null : 'ZONE'), kept: 0, source_card_id: null,
      position: position++, created_at: facts.now, updated_at: facts.now, removed_at: null,
    })
  }

  const updates: ChartLevelRow[] = []
  for (const change of write.change) {
    const row = own(change.id)
    if (row === null) return { refused: 'MISS', id: change.id }
    // A level's kind is not a card's: compared through names the card-kind rule does not read (rule 7 is about cards).
    const { kind: was, kept: keptWas } = row
    const becomes = 'kind' in change ? (change.kind ?? null) : was
    const kept = change.kept === undefined ? keptWas : change.kept ? 1 : 0
    // What it already says is nothing — before "is it on the file", so a retried un-keep of an earlier day's row (which that
    // un-keep removed) is never a refusal (data-integrity-reviewer's MAJOR 1 on commit 5).
    if (becomes === was && kept === keptWas) continue
    if (!carried(row)) return { refused: 'MISS', id: change.id }
    const at = stamp(row)
    updates.push({ ...row, kind: becomes, kept, updated_at: at, removed_at: kept === 0 && row.day !== facts.today ? at : null })
  }
  for (const id of write.remove) {
    const row = own(id)
    if (row === null) return { refused: 'MISS', id }
    if (row.removed_at !== null) continue
    if (!carried(row)) return { refused: 'MISS', id }
    const at = stamp(row)
    updates.push({ ...row, updated_at: at, removed_at: at })
  }
  for (const id of write.revive) {
    const row = own(id)
    if (row === null) return { refused: 'MISS', id }
    if (row.removed_at === null) continue
    if (row.day !== facts.today && row.kept !== 1) return { refused: 'MISS', id }
    updates.push({ ...row, updated_at: stamp(row), removed_at: null })
  }

  const before = new Set(facts.onFile.map((row) => row.id))
  const after = new Set(before)
  for (const row of updates) {
    if (carried(row)) after.add(row.id)
    else after.delete(row.id)
  }
  for (const row of inserts) after.add(row.id)
  if (after.size > CHART_LEVELS_CEILING && after.size > before.size) return { refused: 'TOO_MANY', max: CHART_LEVELS_CEILING }
  return { inserts, updates }
}
