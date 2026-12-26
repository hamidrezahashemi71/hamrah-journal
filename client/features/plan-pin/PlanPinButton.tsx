import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { localDay } from '../../../shared/time.ts'
import { useChartLinesSlot } from '../../app/chartLinesSlot.ts'
import type { CopyOutcome } from '../../app/clipboard.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { useKindName } from '../cards/kinds/index.ts'
import type { CopyField } from '../cards/risk/clipboardValue.ts'
import { useSettingsLists } from '../settings/lists.ts'
import { adoptDocument } from './adoptDocument.ts'
import { PIN_WORDS } from './locale/index.ts'
import { readPanelLines, writePanelLines } from './panelLines.ts'
import { setPanelOpen } from './panelOpen.ts'
import { panelSizeOf, type PipHost } from './pip.ts'
import { copyFigure, PlanPanel, type Pressed } from './PlanPanel.tsx'
import { panelReadOf, rowCountOf, type PanelRow } from './rows.ts'
import styles from './PlanPinButton.module.css'

/** How long a press's outcome stays on its figure — CopyFigure's holds (the owner's 1.5 s, WRAP-1 item 4a). */
const HOLD_MS: Record<CopyOutcome, number> = { copied: 1500, failed: 5000 }

interface Read<T> {
  readonly data: T | null
  readonly error: string | null
}

export interface PlanPinSource {
  readonly accountName: string | null
  /** The day view's own reads (`useMonthData`), so the panel refreshes exactly when the page does — no read of its own. */
  readonly openPlans: Read<readonly Card[]>
  readonly instruments: Read<readonly Instrument[]>
}

/**
 * **«پنل پلن‌ها» — the open plans' numbers in an always-on-top window** (PIN-1, D-1005, D-1006).
 *
 * - **No host, no button**: a browser without Document Picture-in-Picture, or a framed page (`pipHostOf`) — and none
 *   drawn in a window narrower than the toolbar can hold it (`PlanPinButton.module.css`, measured).
 * - **One press opens it** at the size the plans' rows ask (`panelSizeOf`, PANEL-2: up to four compact plans);
 *   pressed again (`aria-pressed`), it closes. The window's
 *   own × or Chrome's "back to tab" close it too (`pagehide`), and **leaving the day view closes it** (his Q2): the
 *   panel is this toolbar's, and an account switch inside the day view keeps it, showing the new account's plans.
 * - **Drawn by a portal** into the window's body, so it keeps the app's language, settings lists and NoInstrument scope.
 * - **While it is open the guard's read keeps going** with the journal covered (his Q1, `panelOpen.ts`).
 * - A browser that refuses the window says why in a toast here, where the press was.
 */
export function PlanPinButton({ host, source }: { readonly host: PipHost | null; readonly source: PlanPinSource }) {
  const words = useWords(PIN_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const tabbed = useChartLinesSlot()?.panelTabs !== undefined // CHART-1: the tablist takes its room in the asked height
  const [pip, setPip] = useState<Window | null>(null)

  useEffect(() => {
    if (pip === null) return
    setPanelOpen(true)
    const closed = (): void => { setPip(null) }
    pip.addEventListener('pagehide', closed)
    return () => {
      pip.removeEventListener('pagehide', closed)
      setPanelOpen(false)
      pip.close()
    }
  }, [pip])

  const title = `${words.heading} — ${source.accountName ?? '…'}`
  useEffect(() => {
    if (pip !== null) pip.document.title = title
  }, [pip, title])

  if (host === null) return null

  async function toggle(): Promise<void> {
    if (pip !== null) {
      setPip(null)
      return
    }
    try {
      const opened = await host?.requestWindow(panelSizeOf(rowCountOf(source.openPlans.data ?? []), tabbed ? 'tabbed' : 'plans'))
      if (opened === undefined) return
      adoptDocument(document, opened.document)
      setPip(opened)
    } catch (cause) {
      say({ key: 'plan-pin-open', tone: 'error', text: words.openFailed(errorText(cause, common.somethingWrong)) })
    }
  }

  return (
    <>
      {/* Not drawn in a window too narrow for the toolbar to hold it (PlanPinButton.module.css). */}
      <span className={styles.pin}>
        <Button variant="ghost" size="sm" aria-pressed={pip !== null} data-plan-pin onClick={() => { void toggle() }}>
          {words.button}
        </Button>
      </span>
      {pip !== null && createPortal(<LivePanel source={source} />, pip.document.body)}
    </>
  )
}

/** The panel as the page's reads have it now, and what the last press did — only the latest press may speak. */
function LivePanel({ source }: { readonly source: PlanPinSource }) {
  const { setups } = useSettingsLists()
  const nameOf = useKindName()
  const [pressed, setPressed] = useState<Pressed | null>(null)
  // PANEL-2: every plan's line switches put away until he shows them — remembered in this browser (`panelLines.ts`).
  const [linesShown, setLinesShown] = useState(() => readPanelLines(() => window.localStorage))
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(0)
  useEffect(() => () => { window.clearTimeout(timer.current) }, [])

  async function copy(row: PanelRow, field: CopyField, value: string, shown: Element): Promise<void> {
    const view = shown.ownerDocument.defaultView
    if (view === null) return
    const call = ++latest.current
    window.clearTimeout(timer.current)
    const outcome = await copyFigure(view, value)
    if (call !== latest.current) return
    if (outcome === 'failed') view.getSelection()?.selectAllChildren(shown)
    setPressed({ id: row.id, half: row.half, field, outcome })
    timer.current = window.setTimeout(() => { setPressed(null) }, HOLD_MS[outcome])
  }

  return (
    <PlanPanel
      account={source.accountName ?? '…'}
      read={panelReadOf(source.openPlans, source.instruments, setups, localDay(), nameOf)}
      pressed={pressed}
      onCopy={(row, field, value, shown) => { void copy(row, field, value, shown) }}
      lines={{ shown: linesShown, onShow: (shown) => { setLinesShown(shown); writePanelLines(() => window.localStorage, shown) } }}
    />
  )
}
