import { useEffect, useRef, useState } from 'react'

import type { IndicatorOverrides } from '../../../../shared/schemas/chart-indicator.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { durationText, STOP_WORDS } from '../../cards/index.ts'
import { readIndicator, saveIndicator, type IndicatorRead } from '../chartApi.ts'
import { PLAN_LINES_WORDS } from '../locale/index.ts'
import { lastSeenText } from '../levels/drawn.ts'
import { createStatusPoll, type StatusPoll } from '../statusPoll.ts'
import { createSaveQueue } from './saveQueue.ts'
import { ItemControl } from './ItemControl.tsx'
import { chartLinesOf, itemsShownOf, overridesWith } from './indicatorItems.ts'
import styles from './IndicatorTab.module.css'

/**
 * **«اندیکاتور» — every switch «Hamrah Prep» declares, set from the journal** (CHART-1, the plan's §2.2; D-1134) — «پنل
 * پلن‌ها»'s third tab, the `chart-lines` module's, mounted only while shown.
 *
 * - **Drawn from the indicator's status** (`GET …/indicator`): one line per chart (version, age; silent past 15 s;
 *   removed), then one control per item the freshest running chart declares — a switch, the distance's stepper, a colour,
 *   a choice — with «طبق ورودی اندیکاتور» under a value that is still the input's. **Only display settings**: the
 *   indicator declares nothing else (OrEnd, BrokerDayEnd and the other computation inputs never — they shape the 09:30
 *   file the journal imports).
 * - **A change is the whole set** (`PUT /api/plan-chart/indicator`, his machine's one writer; the journal then writes
 *   every bound login's settings file at once); «برگشت به ورودی‌های اندیکاتور» sends none. A write that did not arrive
 *   says so in its own line and changes nothing.
 * - **Read on open and every 5 s while shown, ~1.5 s after a write** (`statusPoll.ts`), silent on a failed read. No
 *   chart has reported: one sentence — nothing breaks (C17).
 */
export function IndicatorTab({ accountId }: { readonly accountId: string }) {
  const words = useWords(PLAN_LINES_WORDS)
  const { units } = useWords(STOP_WORDS)
  const [read, setRead] = useState<IndicatorRead | null>(null)
  const [overrides, setOverrides] = useState<IndicatorOverrides | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const poll = useRef<StatusPoll | null>(null)
  // One save after another, each the whole set as it stood at his press (the review of commit 10).
  const queue = useRef(createSaveQueue(async (next: IndicatorOverrides) => {
    setBusy(true)
    try {
      setOverrides((await saveIndicator(next)).overrides)
      poll.current?.afterWrite()
    } catch {
      setFailed(true)
      setOverrides(null) // back to what the journal last said it holds
    } finally {
      setBusy(false)
    }
  }))

  useEffect(() => {
    const status = createStatusPoll(async () => { setRead(await readIndicator(accountId)) }, {
      set: (run, ms) => window.setTimeout(run, ms),
      clear: (handle) => { window.clearTimeout(handle) },
    })
    poll.current = status
    status.start()
    return () => { status.stop(); poll.current = null }
  }, [accountId])

  if (read === null) return null
  const mine = overrides ?? read.overrides
  const charts = chartLinesOf(read.charts)
  const items = itemsShownOf(read.charts, mine)
  // Row 23's groups, by the items' own types — never by their keys (C14): what the chart shows, then the colours.
  const groups = [
    { name: 'shows', of: items.filter((shown) => shown.item.type !== 'color') },
    { name: 'colours', of: items.filter((shown) => shown.item.type === 'color') },
  ] as const
  const ago = (ms: number): string => durationText(Math.round(ms / 1000), units)

  function save(next: IndicatorOverrides): void {
    setFailed(false)
    setOverrides(next) // shown at once: his next press builds on this one, never on the set before it
    void queue.current(next)
  }

  return (
    <section className={styles.tab} data-indicator-tab>
      {charts.length === 0 ? (
        <p className={styles.line} data-indicator-not-seen>{words.ind.notSeen}</p>
      ) : (
        <div className={styles.charts} data-indicator-charts>
          <p className={styles.head}>{words.ind.charts}</p>
          {charts.map((chart) => (
            <p key={`${chart.symbol} ${chart.timeframe}`} className={styles.line} data-indicator-chart={chart.state}>
              {chart.state === 'running' && words.ind.row(chart.symbol, chart.timeframe, chart.version, ago(chart.ageMs))}
              {chart.state === 'silent' && <><bdi dir="ltr">{chart.symbol} {chart.timeframe}</bdi> · {words.ind.silent(ago(chart.ageMs))}</>}
              {chart.state === 'stopped' && <><bdi dir="ltr">{chart.symbol} {chart.timeframe}</bdi> · {words.ind.stopped(lastSeenText(chart.ageMs, Date.now()))}</>}
            </p>
          ))}
        </div>
      )}
      {groups.map(({ name, of }) => (of.length === 0 ? null : (
        <section key={name} className={styles.group} aria-label={words.ind[name]} data-indicator-group={name}>
          <h2 className={styles.head}>{words.ind[name]}</h2>
          <ul className={styles.items}>
            {of.map((shown) => (
              <ItemControl key={shown.item.key} shown={shown} busy={busy} onChange={(value) => { save(overridesWith(mine, shown.item.key, value)) }} />
            ))}
          </ul>
        </section>
      )))}
      {failed && <p className={styles.failed} role="alert">{words.ind.notSaved}</p>}
      {Object.keys(mine).length > 0 && (
        <p className={styles.reset}>
          <Button variant="ghost" size="sm" disabled={busy} data-indicator-reset onClick={() => { save({}) }}>{words.ind.reset}</Button>
        </p>
      )}
    </section>
  )
}
