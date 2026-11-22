import type { ReactNode } from 'react'

import { useChartLinesSlot } from '../../app/chartLinesSlot.ts'
import { writeToClipboard, type ClipboardView, type CopyOutcome } from '../../app/clipboard.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import type { CopyField } from '../cards/risk/clipboardValue.ts'
import type riskEn from '../cards/risk/locale/en.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { NoInstrumentLine } from '../terminal/checklist/NoInstrument.tsx'
import { PIN_WORDS } from './locale/index.ts'
import type { PanelFigure, PanelPlay, PanelRead, PanelRow } from './rows.ts'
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

const EMPTY = '—'

/**
 * **The plans panel's content** (PIN-1, D-1005) — drawn into the Picture-in-Picture window by a portal, so it reads the
 * app's language and lists like any other part of the page. Presentational: what to show is `panelReadOf`'s, what a press
 * did is the caller's `pressed`.
 *
 * - The heading names the account; then one dense block per open plan — name · play, side · symbol (· «در متاتریدر»),
 *   and one row of four figures, left to right in MetaTrader's order whatever the page's language (the order strip's).
 * - **A figure is a button only when it has a number**; its caption reads «کپی شد» — or «کپی نشد», with the approved
 *   sentence under the list — while the press is held. The caption's box is fixed, so nothing moves.
 * - No open plan: one line. A failed read: one line and no number at all.
 * - **Under each plan's figures, its lines on the chart** (UX-11 item 3, D-1067): the `chart-lines` module's switches,
 *   placed through its slot (`panelLines`) — the panel's one write, "the chart lines only" (amends D-1005). With no
 *   slot provided, nothing is drawn there.
 */
export function PlanPanel({ account, read, pressed, onCopy }: {
  readonly account: string
  readonly read: PanelRead
  readonly pressed: Pressed | null
  readonly onCopy: (row: PanelRow, field: CopyField, value: string, shown: Element) => void
}) {
  const words = useWords(PIN_WORDS)
  const risk = useWords(RISK_WORDS)
  const common = useWords(COMMON_WORDS)
  return (
    <main className={styles.panel} data-plan-panel={read.state}>
      <h1 className={styles.heading}>
        {words.heading} <span aria-hidden="true">·</span> <bdi dir="auto">{account}</bdi>
      </h1>
      <NoInstrumentLine place="panel" />
      {read.state === 'loading' && <p className={styles.line}>{common.loading}</p>}
      {read.state === 'failed' && <p className={styles.line} role="alert">{words.readFailed}</p>}
      {read.state === 'ready' && read.rows.length === 0 && <p className={styles.line}>{words.none}</p>}
      {read.state === 'ready' && read.rows.length > 0 && (
        <ul className={styles.list}>
          {read.rows.map((row) => <Row key={row.id} row={row} pressed={pressed?.id === row.id ? pressed : null} onCopy={onCopy} />)}
        </ul>
      )}
      {pressed?.outcome === 'failed' && <p className={styles.failed} role="alert">{risk.copy.failed}</p>}
      <p className={styles.hidden} role="status">{pressed?.outcome === 'copied' ? risk.copy.done : ''}</p>
    </main>
  )
}

function Row({ row, pressed, onCopy }: { readonly row: PanelRow; readonly pressed: Pressed | null; readonly onCopy: Parameters<typeof PlanPanel>[0]['onCopy'] }) {
  const words = useWords(PIN_WORDS)
  const risk = useWords(RISK_WORDS)
  const chartLines = useChartLinesSlot()
  const side = row.side === null ? null : row.side === 'LONG' ? risk.fields.long : risk.fields.short
  const meta: ReactNode[] = [side, row.symbol === null ? null : <bdi key="symbol" dir="ltr">{row.symbol}</bdi>, row.inMt5 ? words.inMt5 : null]
  return (
    <li className={styles.row} data-pin-row={row.id} data-pin-approximate={row.approximate ? '' : undefined}>
      <p className={styles.name}>
        <bdi dir="auto">{row.name}</bdi>
        <PlayPart play={row.play} />
      </p>
      <p className={styles.meta} data-pin-meta>{joined(meta)}</p>
      {row.approximate ? (
        <p className={styles.note}>{words.approximate}</p>
      ) : (
        <div className={styles.figures} dir="ltr" role="group" aria-label={row.name}>
          {row.figures.map((figure) => (
            <Figure key={figure.field} row={row} figure={figure} state={pressed?.field === figure.field ? pressed.outcome : 'idle'} onCopy={onCopy} />
          ))}
        </div>
      )}
      {chartLines?.panelLines(row.id)}
    </li>
  )
}

function PlayPart({ play }: { readonly play: PanelPlay }) {
  if (play === null) return null
  return (
    <>
      {' '}<span aria-hidden="true">·</span>{' '}
      <bdi dir="auto" data-pin-play>{play.title}</bdi>
    </>
  )
}

function Figure({ row, figure, state, onCopy }: {
  readonly row: PanelRow
  readonly figure: PanelFigure
  readonly state: CopyOutcome | 'idle'
  readonly onCopy: Parameters<typeof PlanPanel>[0]['onCopy']
}) {
  const words = useWords(PIN_WORDS)
  const risk = useWords(RISK_WORDS)
  const caption = captionOf(figure.field, risk)
  const { value } = figure
  if (value === null) {
    return (
      <span className={styles.figure} data-pin-figure={figure.field} data-empty>
        <span className={styles.caption} dir="auto">{caption}</span>
        <span className={`${styles.value} tabular`}>{EMPTY}</span>
      </span>
    )
  }
  const label = state === 'copied' ? risk.copy.done : state === 'failed' ? words.notCopied : caption
  return (
    <button
      type="button"
      className={styles.figure}
      data-pin-figure={figure.field}
      data-copy-value={value}
      data-state={state}
      aria-label={`${risk.copy[figure.field]} ${value}`}
      // The number, to select if the write is refused (the strip's rule). Never `instanceof HTMLElement`: this element is
      // the panel window's, and the journal's constructors are another realm's.
      onClick={(event) => { onCopy(row, figure.field, value, event.currentTarget.querySelector('[data-pin-value]') ?? event.currentTarget) }}
    >
      <span className={styles.caption} dir="auto">{label}</span>
      <span className={`${styles.value} tabular`} data-pin-value>{value}</span>
    </button>
  )
}

type RiskWords = Words<typeof riskEn>

function captionOf(field: CopyField, risk: RiskWords): string {
  return field === 'volume' ? risk.fields.volume : risk.position[field]
}

/** The parts that are there, with a quiet « · » between them. */
function joined(parts: readonly ReactNode[]): ReactNode[] {
  return parts.filter((part) => part !== null).flatMap((part, index) => (index === 0 ? [part] : [<span key={`dot-${String(index)}`} aria-hidden="true"> · </span>, part]))
}
