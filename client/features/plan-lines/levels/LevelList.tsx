import { CHART_LEVEL_KINDS, type ChartLevelKind, type ChartLevelRow } from '../../../../shared/schemas/chart-level.ts'
import { formatScaled } from '../../../../shared/price.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Button, IconButton, Select } from '../../../design/index.ts'
import { durationText, STOP_WORDS } from '../../cards/index.ts'
import { PLAN_LINES_WORDS } from '../locale/index.ts'
import type { KeptLine } from './box.ts'
import { lastSeenText, type DrawnLine } from './drawn.ts'
import styles from './LevelsTab.module.css'

/** What a row's press asks for: its kind, its keep, its removal (one or all), and the undo of the last removal. */
export interface LevelPresses {
  readonly kind: (id: string, kind: ChartLevelKind | null) => void
  readonly keep: (id: string, keep: boolean) => void
  readonly remove: (ids: readonly string[]) => void
  readonly undo: () => void
}

/** A level's price as he reads it: one price, or a zone's two edges — at the scale it was written at (P1). */
export function levelPriceText(row: Pick<ChartLevelRow, 'price_scaled' | 'upper_scaled' | 'price_scale'>): string {
  const low = formatScaled(row.price_scaled, row.price_scale)
  return row.upper_scaled === null ? low : `${low}–${formatScaled(row.upper_scaled, row.price_scale)}`
}

/** A kind's word key: the schema's kinds lower-cased, none for none (§157 row 15). */
type KindWord = 'none' | Lowercase<ChartLevelKind>
const wordOf = (of: ChartLevelKind | null): KindWord => (of === null ? 'none' : (of.toLowerCase() as Lowercase<ChartLevelKind>))

/**
 * **The lines the box kept, and why** (D-1133): each line as he wrote it, its reason under it — a heading's too. Nothing
 * he pasted leaves without a word (scope-warden's never-cut).
 */
export function KeptLines({ kept, symbol }: { readonly kept: readonly KeptLine[]; readonly symbol: string }) {
  const words = useWords(PLAN_LINES_WORDS)
  if (kept.length === 0) return null
  const reasonOf = (line: KeptLine): string => {
    if (line.read === 'heading') return words.reason.heading
    if (line.reason === 'finer') return words.reason.finer(symbol, String(line.decimals))
    if (line.reason === 'tooMany') return words.reason.tooMany(String(line.max))
    if (line.reason === 'longLabel') return words.reason.longLabel(String(line.max))
    return line.reason === 'sameEdges' ? words.reason.sameEdges : words.reason.noPrice
  }
  return (
    <div className={styles.kept} data-levels-kept>
      <p className={styles.keptHead}>{words.levels.unread(kept.length)}</p>
      <ul className={styles.keptList}>
        {kept.map((line) => (
          <li key={line.line} data-kept-line={line.line} data-kept-read={line.read === 'heading' ? 'heading' : line.reason}>
            <span className={styles.cross} aria-hidden="true">✖</span> <bdi dir="auto" className={styles.keptText}>{line.text}</bdi>
            <span className={styles.reason}> — {reasonOf(line)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * **What the symbol's file carries now** (CHART-1, the plan's §2.4; D-1133): its head — «روی چارت (N)», what the chart
 * says it drew, «برداشتن همه» — then one row per level, in his order: the price (LTR, tabular), his meaning (one line, the
 * whole in its title), its kind (a native select: a Radix menu would open in the journal, not here), its keep and its
 * removal. **A kept level of an earlier day says «ماندگار» and is no press** (scope-warden): un-keeping it would remove
 * it, and the undo brings back removals only. The line under the list undoes the last removal for 15 s.
 */
export function LevelList({ rows, today, drawn, busy, undo, on }: {
  readonly rows: readonly ChartLevelRow[]
  readonly today: string | null
  readonly drawn: DrawnLine | null
  readonly busy: boolean
  readonly undo: number | null
  readonly on: LevelPresses
}) {
  const words = useWords(PLAN_LINES_WORDS)
  const { units } = useWords(STOP_WORDS)
  const ago = (ms: number): string => durationText(Math.round(ms / 1000), units)
  return (
    <>
      <div className={styles.head} data-levels-head>
        <span>{words.levels.onChart(rows.length)}</span>
        {drawn?.state === 'drawn' && <span data-levels-drawn>{' · '}{words.levels.drawn(drawn.drawn, drawn.total, ago(drawn.ageMs))}</span>}
        {rows.length > 0 && (
          <Button variant="ghost" size="sm" icon="delete" disabled={busy} data-levels-remove-all onClick={() => { on.remove(rows.map((row) => row.id)) }}>
            {words.levels.removeAll}
          </Button>
        )}
      </div>
      {drawn?.state === 'notRunning' && <p className={styles.line} data-levels-not-running>{words.levels.notRunning(lastSeenText(drawn.lastMs, Date.now()))}</p>}
      {rows.length === 0 ? (
        <p className={styles.line}>{words.levels.empty}</p>
      ) : (
        <ul className={styles.list} data-levels-list>
          {rows.map((row) => {
            const price = levelPriceText(row)
            return (
              <li key={row.id} className={styles.row} data-level-row={row.id}>
                <bdi dir="ltr" className={`${styles.price} tabular`}>{price}</bdi>
                <span className={styles.label} dir="auto" title={row.label}>{row.label}</span>
                <span className={styles.kind}>
                  <Select aria-label={price} value={row.kind ?? ''} disabled={busy} data-level-kind onChange={(event) => {
                    const value = event.currentTarget.value
                    on.kind(row.id, CHART_LEVEL_KINDS.find((one) => one === value) ?? null)
                  }}>
                    <option value="">{words.kind.none}</option>
                    {CHART_LEVEL_KINDS.map((one) => <option key={one} value={one}>{words.kind[wordOf(one)]}</option>)}
                  </Select>
                </span>
                {row.day === today ? (
                  <IconButton icon="bookmark" label={words.levels.keep} aria-pressed={row.kept === 1} disabled={busy} data-level-keep onClick={() => { on.keep(row.id, row.kept !== 1) }} />
                ) : (
                  <span className={styles.keptMark} data-level-kept>{words.levels.kept}</span>
                )}
                <IconButton icon="delete" label={words.levels.removeOne(price)} disabled={busy} data-level-remove onClick={() => { on.remove([row.id]) }} />
              </li>
            )
          })}
        </ul>
      )}
      {undo !== null && (
        <p className={styles.undo} role="status" data-levels-undo>
          {words.levels.removed(undo)}{' · '}
          <Button variant="ghost" size="line" disabled={busy} onClick={on.undo}>{words.levels.undo}</Button>
        </p>
      )}
    </>
  )
}
