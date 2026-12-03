import type { ReactNode } from 'react'

import { useChartLinesSlot } from '../../app/chartLinesSlot.ts'
import { writeToClipboard, type ClipboardView, type CopyOutcome } from '../../app/clipboard.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { IconButton } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { PLAN_PRICE_WORDS } from '../cards/index.ts'
import type { CopyField } from '../cards/risk/clipboardValue.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { NoInstrumentLine } from '../terminal/checklist/NoInstrument.tsx'
import { PIN_WORDS } from './locale/index.ts'
import type { PanelFigure, PanelRead, PanelRow } from './rows.ts'
import styles from './PlanPanel.module.css'

/** The figure a press last spoke for, and what became of it — held 1.5 s / 5 s by the caller (CopyFigure's holds). */
export interface Pressed {
  readonly id: string
  readonly field: CopyField
  readonly outcome: CopyOutcome
}

/**
 * **A press's write** (PIN-1, D-1006): the number exactly, through the panel window's own clipboard — the panel has
 * the focus when he presses, not the journal. Exported so the test holds what reaches the clipboard, not only the markup.
 */
export function copyFigure(view: ClipboardView, value: string): Promise<CopyOutcome> {
  return writeToClipboard(value, view)
}

/** PANEL-2's one choice of the panel: whether every plan's line switches show (remembered by the caller), and its press. */
export interface PanelLinesShown {
  readonly shown: boolean
  readonly onShow: (shown: boolean) => void
}

type OnCopy = (row: PanelRow, field: CopyField, value: string, shown: Element) => void

/**
 * **The plans panel's content** (PIN-1, D-1005; compact since PANEL-2, D-1132) — drawn into the Picture-in-Picture window
 * by a portal, so it reads the app's language and lists like any other part of the page. Presentational: what to show is
 * `panelReadOf`'s, what a press did is the caller's `pressed`, whether the switches show is the caller's `lines`.
 *
 * - **The head** names the account, and — only where a page provides the `chart-lines` slot (off means absent) — holds
 *   the one chart icon that shows or hides every plan's line switches (his Q2 = A of 2026-11-30).
 * - **The plans** (`PlansBody`), one block of TWO lines each (his Q1 = A): `time · side · symbol · lots`, then the three
 *   prices as the folded #plan says them — «E · SL · TP» in the indicator's colours. The lots and each price are one
 *   press to copy. The list scrolls under the head: four plans in one view at the size the window opens with, a fifth
 *   scrolls. CHART-1 places its tabs between the head and the plans; the plans themselves do not change.
 */
export function PlanPanel({ account, read, pressed, onCopy, lines }: {
  readonly account: string
  readonly read: PanelRead
  readonly pressed: Pressed | null
  readonly onCopy: OnCopy
  readonly lines: PanelLinesShown
}) {
  const chartLines = useChartLinesSlot()
  return (
    <main className={styles.panel} data-plan-panel={read.state}>
      <PanelHead account={account} lines={chartLines === null ? null : lines} />
      <PlansBody read={read} pressed={pressed} onCopy={onCopy} linesShown={chartLines !== null && lines.shown} />
    </main>
  )
}

function PanelHead({ account, lines }: { readonly account: string; readonly lines: PanelLinesShown | null }) {
  const words = useWords(PIN_WORDS)
  return (
    <header className={styles.head}>
      <h1 className={styles.heading}>
        {words.heading} <span aria-hidden="true">·</span> <bdi dir="auto">{account}</bdi>
      </h1>
      {lines !== null && (
        <IconButton
          icon="chart"
          size="mark" // the ★'s own box, so the head is no taller than its heading
          label={words.lines}
          hint={lines.shown ? words.linesShown : words.linesHidden}
          aria-pressed={lines.shown}
          data-pin-lines-shown={lines.shown ? 'shown' : 'hidden'}
          onClick={() => { lines.onShow(!lines.shown) }}
        />
      )}
    </header>
  )
}

/**
 * **The open plans** — the «پلن‌ها» tab's content once CHART-1 gives the panel tabs. No open plan: one line. A failed
 * read: one line and no number at all. A refused copy's sentence and the screen reader's «کپی شد» stay under the list.
 */
function PlansBody({ read, pressed, onCopy, linesShown }: { readonly read: PanelRead; readonly pressed: Pressed | null; readonly onCopy: OnCopy; readonly linesShown: boolean }) {
  const words = useWords(PIN_WORDS)
  const risk = useWords(RISK_WORDS)
  const common = useWords(COMMON_WORDS)
  return (
    <section className={styles.plans} data-pin-plans>
      <NoInstrumentLine place="panel" />
      {read.state === 'loading' && <p className={styles.line}>{common.loading}</p>}
      {read.state === 'failed' && <p className={styles.line} role="alert">{words.readFailed}</p>}
      {read.state === 'ready' && read.rows.length === 0 && <p className={styles.line}>{words.none}</p>}
      {read.state === 'ready' && read.rows.length > 0 && (
        <ul className={styles.list} data-pin-list>
          {read.rows.map((row) => <Row key={row.id} row={row} pressed={pressed?.id === row.id ? pressed : null} onCopy={onCopy} linesShown={linesShown} />)}
        </ul>
      )}
      {pressed?.outcome === 'failed' && <p className={styles.failed} role="alert">{risk.copy.failed}</p>}
      <p className={styles.hidden} role="status">{pressed?.outcome === 'copied' ? risk.copy.done : ''}</p>
    </section>
  )
}

/**
 * **One plan, two lines** (PANEL-2, D-1132). The first: when, side, symbol, the lots (a press), « · در متاتریدر» on a plan
 * MetaTrader holds. The second: the pair of the folded card — a price it lacks is left out, never «—» (P1); an approximate
 * plan says so instead and offers nothing, its lots included. The plan's name and play are no longer drawn: they name the
 * prices for a screen reader. Under them, while shown, the `chart-lines` module's switches, through its slot.
 */
function Row({ row, pressed, onCopy, linesShown }: { readonly row: PanelRow; readonly pressed: Pressed | null; readonly onCopy: OnCopy; readonly linesShown: boolean }) {
  const words = useWords(PIN_WORDS)
  const risk = useWords(RISK_WORDS)
  const marks = useWords(PLAN_PRICE_WORDS)
  const chartLines = useChartLinesSlot()
  const stateOf = (figure: PanelFigure): CopyOutcome | 'idle' => (pressed?.field === figure.field ? pressed.outcome : 'idle')
  const press = (figure: PanelFigure, mark: string | null): ReactNode =>
    figure.value === null ? null : <CopyPress key={figure.field} row={row} figure={{ field: figure.field, value: figure.value }} mark={mark} state={stateOf(figure)} onCopy={onCopy} />
  const lots = row.figures.find((figure) => figure.field === 'volume')
  const prices = row.figures.filter((figure) => figure.field !== 'volume' && figure.value !== null)
  const side = row.side === null ? null : row.side === 'LONG' ? risk.fields.long : risk.fields.short
  const first: ReactNode[] = [
    <bdi key="time" dir="ltr" className="tabular" data-pin-time>{row.time}</bdi>,
    side,
    row.symbol === null ? null : <bdi key="symbol" dir="ltr">{row.symbol}</bdi>,
    lots === undefined ? null : press(lots, null),
    row.inMt5 ? words.inMt5 : null,
  ]
  const name = row.play === null ? row.name : `${row.name} · ${row.play.title}`
  return (
    <li className={styles.row} data-pin-row={row.id} data-pin-approximate={row.approximate ? '' : undefined}>
      <p className={styles.first} data-pin-meta>{joined(first)}</p>
      {row.approximate ? (
        <p className={styles.note}>{words.approximate}</p>
      ) : prices.length > 0 && (
        <bdi dir="ltr" role="group" className={styles.prices} aria-label={name} data-pin-prices>
          {prices.map((figure) => (figure.field === 'volume' ? null : press(figure, marks[figure.field])))}
        </bdi>
      )}
      {linesShown && chartLines?.panelLines(row.id)}
    </li>
  )
}

/**
 * **One figure, one press** (PIN-1's copy, PANEL-2's look): a price's short mark in the faint ink and its figure in its
 * line's colour (the pair, UI_DESIGN_SYSTEM §4), or the lots alone. What it copies is exactly `data-copy-value`. **Nothing
 * moves on a press**: the sign after the figure always holds its place — empty, a tick while «کپی شد» is held, the bang
 * in `--danger` for a refused copy, whose sentence is under the list (law 1: the glyph and words, never the colour).
 */
function CopyPress({ row, figure, mark, state, onCopy }: {
  readonly row: PanelRow
  readonly figure: { readonly field: CopyField; readonly value: string }
  readonly mark: string | null
  readonly state: CopyOutcome | 'idle'
  readonly onCopy: OnCopy
}) {
  const risk = useWords(RISK_WORDS)
  const { field, value } = figure
  return (
    <button
      type="button"
      className={styles.press}
      data-pin-figure={field}
      data-copy-value={value}
      data-state={state}
      aria-label={`${risk.copy[field]} ${value}`}
      // The number, to select if the write is refused (the strip's rule). Never `instanceof HTMLElement`: this element is
      // the panel window's, and the journal's constructors are another realm's.
      onClick={(event) => { onCopy(row, field, value, event.currentTarget.querySelector('[data-pin-value]') ?? event.currentTarget) }}
    >
      {mark !== null && <span className={styles.mark}>{mark}</span>}
      <span className={`${styles.figure} tabular`} data-pin-value>{value}</span>
      <span className={styles.sign} aria-hidden="true" data-pin-sign={state}>
        {state !== 'idle' && <Icon name={state === 'copied' ? 'tick16' : 'bang16'} size="feed" />}
      </span>
    </button>
  )
}

/** The parts that are there, with a quiet « · » between them. */
function joined(parts: readonly ReactNode[]): ReactNode[] {
  return parts.filter((part) => part !== null).flatMap((part, index) => (index === 0 ? [part] : [<span key={`dot-${String(index)}`} aria-hidden="true"> · </span>, part]))
}
