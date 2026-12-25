import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'

import type { ChartLevelsWrite } from '../../../../shared/schemas/chart-level.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, Select, TextArea, UNDO_TOAST_MS, useToast } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { readIndicator, readLevels, writeLevels } from '../chartApi.ts'
import { PLAN_LINES_WORDS } from '../locale/index.ts'
import { createStatusPoll, type StatusPoll } from '../statusPoll.ts'
import { boxPressOf, type KeptLine } from './box.ts'
import { drawnLineOf, type ChartStatusRead } from './drawn.ts'
import { KeptLines, LevelList } from './LevelList.tsx'
import { readSymbolChoice, shownSymbolOf, writeSymbolChoice } from './symbolChoice.ts'
import styles from './LevelsTab.module.css'

type Operations = Partial<Pick<ChartLevelsWrite, 'add' | 'change' | 'remove' | 'revive'>>

/**
 * **«سطوح» — his levels on the chart, typed or pasted** (CHART-1, the plan's §2.1 and §2.4; D-1133) — «پنل پلن‌ها»'s second
 * tab, the `chart-lines` module's, mounted only while shown.
 *
 * - **Paste is the press** (his "very fast"): a paste reads the box at once; typing and Enter (or Ctrl+Enter) does the
 *   same, Shift+Enter is a new line. Every level read is written in one press, with ids made here (a retry adds nothing
 *   twice), and the box then holds only the lines not read — each with its reason under it; nothing is dropped silently.
 *   A write that does not reach the journal puts his whole text back, and says so (UX rule 4).
 * - **The list** is what the symbol's file carries now (`GET …/levels`): each row its kind, keep and remove; «برداشتن
 *   همه»; every removal undone for 15 s from one line here (the toast host is the journal, hidden behind MetaTrader).
 * - **The symbol** is the one he last chose here, for this account and in this browser (D-1234): it decides where a paste is
 *   written. A save says the symbol it went under — in the box's own line, and as the journal's toast.
 * - **Reads**: the levels on open, after each write and on the day's bus; the indicator's status on open, ~1.5 s after a
 *   write and every 5 s while shown (`statusPoll.ts`) — for «کشیده‌شده n از t». Its writes announce nothing on the day's
 *   bus (nothing the day view reads changes); the tab reads itself again.
 */
export function LevelsTab({ accountId }: { readonly accountId: string }) {
  const words = useWords(PLAN_LINES_WORDS)
  const common = useWords(COMMON_WORDS)
  const levels = useResource((signal) => readLevels(accountId, signal), [accountId], { refetch: 'on-day-change' })
  const [chosen, setChosen] = useState<string | null>(() => readSymbolChoice(accountId, () => window.localStorage))
  const [text, setText] = useState('')
  const [kept, setKept] = useState<readonly KeptLine[]>([])
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<'box' | 'row' | null>(null)
  /** The last save's own words, for as long as an undo stays. */
  const [saved, setSaved] = useState<string | null>(null)
  const say = useToast()
  const [undo, setUndo] = useState<readonly string[] | null>(null)
  const [charts, setCharts] = useState<readonly ChartStatusRead[] | null>(null)
  const poll = useRef<StatusPoll | null>(null)

  useEffect(() => {
    const status = createStatusPoll(async () => { setCharts((await readIndicator(accountId)).charts) }, {
      set: (run, ms) => window.setTimeout(run, ms),
      clear: (handle) => { window.clearTimeout(handle) },
    })
    poll.current = status
    status.start()
    return () => { status.stop(); poll.current = null }
  }, [accountId])

  useEffect(() => {
    if (undo === null) return
    const timer = window.setTimeout(() => { setUndo(null) }, UNDO_TOAST_MS)
    return () => { window.clearTimeout(timer) }
  }, [undo])

  useEffect(() => {
    if (saved === null) return
    const timer = window.setTimeout(() => { setSaved(null) }, UNDO_TOAST_MS)
    return () => { window.clearTimeout(timer) }
  }, [saved])

  const data = levels.data
  const symbols = data?.symbols ?? []
  const shown = shownSymbolOf(symbols, chosen)

  /** One write of explicit operations on the symbol shown — true when the journal took it. */
  async function send(operations: Operations): Promise<boolean> {
    if (shown === null || data === null || data.day === null) return false
    setBusy(true)
    try {
      const answer = await writeLevels(accountId, { symbol: shown.symbol, day: data.day, add: [], change: [], remove: [], revive: [], ...operations })
      // Refused (another day began, the scale moved, a row gone): read again, so the next press is judged on what is there.
      if ('refused' in answer) {
        levels.reload()
        return false
      }
      levels.reload()
      poll.current?.afterWrite()
      return true
    } catch {
      return false
    } finally {
      setBusy(false)
    }
  }

  async function press(value: string): Promise<void> {
    if (shown === null || data === null || busy) return
    const read = boxPressOf(value, shown.price_scale, data.ceiling - shown.rows.length, () => crypto.randomUUID())
    setText(read.text)
    setKept(read.kept)
    setFailure(null)
    setSaved(null)
    if (read.adds.length === 0) return
    if (await send({ add: [...read.adds] })) {
      const line = words.levels.saved(read.adds.length, shown.symbol) // the symbol it was sent under, not the one chosen since
      setSaved(line)
      say({ key: 'levels-saved', tone: 'success', text: line })
      return
    }
    setText(value)
    setKept([])
    setFailure('box')
  }

  async function act(operations: Operations, removed: readonly string[] | null = null): Promise<void> {
    setFailure(null)
    const done = await send(operations)
    if (!done) setFailure('row')
    else if (removed !== null) setUndo(removed)
    else if (operations.revive !== undefined) setUndo(null)
  }

  function choose(symbol: string): void {
    setChosen(symbol)
    writeSymbolChoice(accountId, symbol, () => window.localStorage)
    setUndo(null)
    setKept([])
    setSaved(null)
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    void press(event.currentTarget.value)
  }

  function onChange(event: ChangeEvent<HTMLTextAreaElement>): void {
    const native = event.nativeEvent
    // A paste is the press: read at once. Never `instanceof InputEvent` — the box is the panel window's.
    if ('inputType' in native && native.inputType === 'insertFromPaste') void press(event.currentTarget.value)
    else setText(event.currentTarget.value)
  }

  // A failed READ says so in the shelf's own words — never row 17's, which speaks of a save (found on review, commit 11).
  if (levels.error !== null && data === null) return <p className={styles.line} role="alert">{common.somethingWrong}</p>
  if (data === null || shown === null) return null
  return (
    <section className={styles.tab} data-levels-tab={shown.symbol}>
      {symbols.length > 1 && (
        <Field label={words.levels.symbol}>
          {({ id }) => (
            <Select id={id} value={shown.symbol} onChange={(event) => { choose(event.currentTarget.value) }}>
              {symbols.map((one) => <option key={one.symbol} value={one.symbol}>{one.symbol}</option>)}
            </Select>
          )}
        </Field>
      )}
      <Field label={words.levels.box} note={words.levels.keys}>
        {({ id, describedBy }) => (
          <TextArea
            id={id}
            aria-describedby={describedBy}
            rows={4}
            value={text}
            readOnly={busy} // never `disabled`: a disabled box drops the focus, and his next Ctrl+V would go nowhere
            data-levels-box
            onKeyDown={onKeyDown}
            onChange={onChange}
          />
        )}
      </Field>
      <KeptLines kept={kept} symbol={shown.symbol} />
      {saved !== null && <p className={styles.line} role="status" data-levels-saved>{saved}</p>}
      {failure !== null && <p className={styles.failed} role="alert">{failure === 'box' ? words.levels.notSaved : words.ind.notSaved}</p>}
      <LevelList
        rows={shown.rows}
        today={data.day}
        drawn={charts === null ? null : drawnLineOf(charts, shown.symbol, shown.rows.length)}
        busy={busy}
        undo={undo === null ? null : undo.length}
        on={{
          kind: (id, kind) => { void act({ change: [{ id, kind }] }) },
          keep: (id, keep) => { void act({ change: [{ id, kept: keep }] }) },
          remove: (ids) => { void act({ remove: [...ids] }, ids) },
          undo: () => { if (undo !== null) void act({ revive: [...undo] }) },
        }}
      />
    </section>
  )
}
