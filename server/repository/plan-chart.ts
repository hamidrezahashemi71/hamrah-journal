import type { Card } from '../../shared/schemas/card.ts'
import {
  ALL_LINES, linesOfRow, PlanChartLinesRowSchema, type ChartLines, type ChartLinesState, type PlanChartLinesRow,
} from '../../shared/schemas/plan-chart-lines.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'
import { LINK_SOURCE_KIND_IDS } from './open-plans.ts'
import { isTwin } from './sim-players.ts'

/**
 * **«نمایش روی چارت» on a live #plan** (PLAN-LINES-1, migration 0065, D-961) — the writers of `cards.show_on_chart`, all
 * here (and since 0081 its lines, `plan_chart_lines`: `setChartLines` below).
 * ★'s shape (`card-star.ts`): one press, no confirm, and **not a card edit** — `updated_at` stays, no revision is
 * written, a sync's fingerprint of the card is untouched. Which kinds take it is the registry's answer — the kinds a
 * trade is recorded from (`LINK_SOURCE_KIND_IDS`, read off `linkedFrom`), never a kind named here; the table's CHECK
 * holds the same. A card in the bin, another kind, or none: null (the route's 404).
 *
 * The mark is only a wish: whether a marked plan is drawn is derived on every tick of the loop (open = `listOpenPlans`,
 * `server/plan-lines/pass.ts`), so a withdrawn or filled plan keeps its mark and draws nothing.
 *
 * **Four hands write it** (UX-11 item 2, D-1031; item 28, D-1051; item 3, D-1068): his press on the card's icon, and the executor's pass as the plan's order moves — placed,
 * on; expired, cancelled or removed by its price with no other order of the plan live, off (`followChart`); a plan's
 * first save while the journal's «پلن تازه روی چارت نشان داده شود» is on (`markNewPlanOnChart`); and his press on the
 * panel's line switches, off when they leave nothing of the plan drawn (`setChartLines`). No revision, no edit, every
 * way; none of the first three touches the plan's lines.
 */
export function setShowOnChart(db: Db, cardId: string, on: boolean): Card | null {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // his mark never lands on a mechanical card (SIM-4)
  const kinds = LINK_SOURCE_KIND_IDS.map(() => '?').join(', ')
  const changed = db
    .prepare(`UPDATE cards SET show_on_chart = ? WHERE id = ? AND kind IN (${kinds}) AND ${visible('live')}`)
    .run(on ? 1 : 0, cardId, ...LINK_SOURCE_KIND_IDS)
  return changed.changes === 0 ? null : getCard(db, cardId)
}

/**
 * **A plan's first save, on the chart** (UX-11 item 28, D-1051): called by the path that just created the card — his
 * save, and the day sync's — inside the create's own transaction, when the journal's switch is on. The press's reach and
 * no more: a live card of a kind a trade is recorded from; **never a mechanical (twin) card** — the player's record never
 * carries his wish (SIM-4); no revision, no `updated_at`. Any other card comes back as it was.
 */
export function markNewPlanOnChart(db: Db, card: Card): Card {
  if (isTwin(db, card.account_id)) return card
  const kinds = LINK_SOURCE_KIND_IDS.map(() => '?').join(', ')
  const changed = db
    .prepare(`UPDATE cards SET show_on_chart = 1 WHERE id = ? AND kind IN (${kinds}) AND ${visible('live')}`)
    .run(card.id, ...LINK_SOURCE_KIND_IDS)
  return changed.changes === 0 ? card : (getCard(db, card.id) ?? card)
}

/** Every column a row holds (0081, 0089) — what the reads and a restore's put-back name. */
const LINE_COLUMNS = ['card_id', 'show_entry', 'show_stop', 'show_target', 'set_at', 'show_cancel', 'show_invalidation'].join(', ')
/** What his press on the three switches writes — never the two level lines, which keep what they were (0089, D-1127). */
const PRESS_COLUMNS = ['card_id', 'show_entry', 'show_stop', 'show_target', 'set_at'].join(', ')
const lineRowOf = (row: unknown): PlanChartLinesRow => PlanChartLinesRowSchema.parse(row)

/**
 * **His three switches in «پنل پلن‌ها»** (UX-11 item 3, migration 0081, D-1067, D-1068) — which of a live #plan's lines
 * the chart draws, written with the plan's own switch in one transaction and **always the same three statements**
 * (data-integrity-reviewer's finding 1):
 *
 * 1. the plan's switch — on, or off when what he asked for draws nothing of the plan (`drawsNothing`, the caller's
 *    rule, judged here on the card read in this transaction: a line the plan has, never the three booleans alone);
 * 2. the three flags — as he asked, or all back to on when the plan goes off;
 * 3. the row deleted when every flag is at its default, so one state has one shape — the two level lines (0089) off too:
 *    their flags are never gated on these three, so a plan going off with C or I on keeps its row (1, 1, 1, c, i).
 *
 * ★'s reach and no more: a live card of a kind a trade is recorded from — its row's `card_id` read from that same
 * predicate — never a mechanical (twin) card; no revision, no `updated_at`. A card in the bin, another kind or none:
 * null (the route's 404) and nothing written. `followChart` never comes here: an ended order keeps his set.
 */
export function setChartLines(db: Db, cardId: string, wanted: ChartLines, drawsNothing: (card: Card, lines: ChartLines) => boolean, at: string): ChartLinesState | null {
  refuseOwnerOnTwinCard(db, cardId, 'owner')
  const kinds = LINK_SOURCE_KIND_IDS.map(() => '?').join(', ')
  return db.transaction((): ChartLinesState | null => {
    const found = db.prepare(`SELECT id FROM cards WHERE id = ? AND kind IN (${kinds}) AND ${visible('live')}`).get(cardId, ...LINK_SOURCE_KIND_IDS)
    const card = found === undefined ? null : getCard(db, cardId)
    if (card === null) return null
    const off = drawsNothing(card, wanted)
    const flags = off ? ALL_LINES : wanted
    db.prepare(`UPDATE cards SET show_on_chart = ? WHERE id = ? AND kind IN (${kinds}) AND ${visible('live')}`).run(off ? 0 : 1, cardId, ...LINK_SOURCE_KIND_IDS)
    db.prepare(
      `INSERT INTO plan_chart_lines (${PRESS_COLUMNS}) SELECT id, ?, ?, ?, ? FROM cards WHERE id = ? AND kind IN (${kinds}) AND ${visible('live')}
       ON CONFLICT (card_id) DO UPDATE SET show_entry = excluded.show_entry, show_stop = excluded.show_stop, show_target = excluded.show_target, set_at = excluded.set_at`,
    ).run(flags.entry ? 1 : 0, flags.stop ? 1 : 0, flags.target ? 1 : 0, at, cardId, ...LINK_SOURCE_KIND_IDS)
    db.prepare('DELETE FROM plan_chart_lines WHERE card_id = ? AND show_entry = 1 AND show_stop = 1 AND show_target = 1 AND show_cancel = 0 AND show_invalidation = 0').run(cardId)
    // Both read back as stored, never as meant (data-integrity-reviewer's note 1 on the diff).
    return { show_on_chart: getCard(db, cardId)?.show_on_chart === 1 ? 1 : 0, chart_lines: chartLinesOfCard(db, cardId) }
  })()
}

/**
 * **The plan's two level lines, from his send** (CHART-1, the plan's §5, commit 11; D-1135) — the one write on the order
 * path, called by `send()` inside its own transaction after every check, and only with `chart_lines` present. One upsert
 * scoped by the live-plan predicate — a row's `card_id` read from it — that sets ONLY the two flags and `set_at` (his
 * three price lines keep what they were; a new row starts them at their defaults), then the delete-at-defaults, so one
 * state has one shape. A mechanical (twin) account's plan: nothing (the player's record never carries his wish).
 */
export function setPlanLevelLines(db: Db, card: Pick<Card, 'id' | 'account_id'>, lines: { readonly cancel: boolean; readonly invalidation: boolean }, at: string): void {
  if (isTwin(db, card.account_id)) return
  const kinds = LINK_SOURCE_KIND_IDS.map(() => '?').join(', ')
  db.prepare(
    `INSERT INTO plan_chart_lines (${LINE_COLUMNS}) SELECT id, 1, 1, 1, ?, ?, ? FROM cards WHERE id = ? AND kind IN (${kinds}) AND ${visible('live')}
     ON CONFLICT (card_id) DO UPDATE SET show_cancel = excluded.show_cancel, show_invalidation = excluded.show_invalidation, set_at = excluded.set_at`,
  ).run(at, lines.cancel ? 1 : 0, lines.invalidation ? 1 : 0, card.id, ...LINK_SOURCE_KIND_IDS)
  db.prepare('DELETE FROM plan_chart_lines WHERE card_id = ? AND show_entry = 1 AND show_stop = 1 AND show_target = 1 AND show_cancel = 0 AND show_invalidation = 0').run(card.id)
}

/** **The plan's two level lines as stored** — what the send dialog opens on (a resend shows his flags); off with no row. */
export function levelLinesOfCard(db: Db, cardId: string): { readonly cancel: boolean; readonly invalidation: boolean } {
  const row: unknown = db.prepare(`SELECT ${LINE_COLUMNS} FROM plan_chart_lines WHERE card_id = ?`).get(cardId)
  if (row === undefined) return { cancel: false, invalidation: false }
  const read = lineRowOf(row)
  return { cancel: read.show_cancel === 1, invalidation: read.show_invalidation === 1 }
}

/** One plan's lines as stored — the defaults when it has no row. */
export function chartLinesOfCard(db: Db, cardId: string): ChartLines {
  const row: unknown = db.prepare(`SELECT ${LINE_COLUMNS} FROM plan_chart_lines WHERE card_id = ?`).get(cardId)
  return linesOfRow(row === undefined ? undefined : lineRowOf(row))
}

/**
 * **An account's live plans' lines, by plan id** — what the open-plans read and the plans file's pass read (an open plan
 * is a live one). A plan with no row is not in it: its lines are the defaults.
 */
export function chartLinesOf(db: Db, accountId: string): ReadonlyMap<string, ChartLines> {
  const rows: unknown[] = db.prepare(`SELECT ${LINE_COLUMNS.split(', ').map((column) => `l.${column}`).join(', ')} FROM plan_chart_lines l JOIN cards c ON c.id = l.card_id WHERE c.account_id = ? AND ${visible('live', 'c')}`).all(accountId)
  return new Map(rows.map(lineRowOf).map((row) => [row.card_id, linesOfRow(row)]))
}

/** Every row as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllChartLines(db: Db): PlanChartLinesRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${LINE_COLUMNS} FROM plan_chart_lines ORDER BY card_id`).all()
  return rows.map(lineRowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a second row, a non-plan and a row at its defaults. */
export function putBackChartLines(db: Db, row: PlanChartLinesRow): void {
  db.prepare(`INSERT INTO plan_chart_lines (${LINE_COLUMNS}) VALUES (@card_id, @show_entry, @show_stop, @show_target, @set_at, @show_cancel, @show_invalidation)`).run(lineRowOf(row))
}
