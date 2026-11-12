import { useDirection } from '@radix-ui/react-direction'
import { useId, useState, type ReactNode } from 'react'

import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { Words } from '../../app/locale/words.ts'
import { clockTime } from '../cards/time.ts'
import { Actions, AlertSentence } from './AlertRow.tsx'
import { ALERTS_OPEN_STORAGE_KEY, levelCounts, pinnedWhileFolded } from './alertFold.ts'
import { collapseRepeats, type RepeatKey } from './collapse.ts'
import type en from './locale/en.ts'
import styles from './AlertStrip.module.css'

/**
 * **The day's alerts, an accordion folded by default** (FIELD-2 item 1, D-630): one line of counts by level with the
 * chevron, and — today — the level-3 alerts under it, outside the fold (`alertFold.ts`). Open, the whole day as it
 * always was. A new level-3 alert needs no press: it is outside the fold, so the guard's next read shows it.
 *
 * Consecutive repeats are one row inside either list (`collapse.ts`, PLAN-1), with «ساکت تا پایان روز» on its line.
 *
 * **Its height is the fold's state, never the day's** (FIELD-3 item 2, D-638): the line of counts always («0 هشدار» on
 * a day without any — blank while the read is on its way); folded, a two-line area for today's level 3, a third run or
 * more said as «+N» on its second line; open, a fixed list that scrolls, «هشداری نیست» in it on an empty day.
 */
export function AlertList({ alerts, known, live, keyOf, row, mute, skipped, silenced, words, currency }: {
  alerts: readonly AlertEvent[]
  /** The day's read has arrived: before it, the line of counts stands blank at its height. */
  known: boolean
  live: boolean
  keyOf: (alert: AlertEvent) => RepeatKey
  row: (alert: AlertEvent) => ReactNode
  mute: (alert: AlertEvent) => ReactNode
  /** The alerts the Telegram gate held back (FIELD-1C), counted on a run's line. */
  skipped: ReadonlySet<string>
  /** His «ساکت تا پایان روز» (UX-8 B1): a silenced level-3 alert is not pinned under the fold. */
  silenced: (alert: AlertEvent) => boolean
  words: Words<typeof en>
  currency: string
}) {
  const [open, setOpen] = useAlertsOpen()
  const rtl = useDirection() === 'rtl'
  const listId = useId()
  const shown = open ? alerts : pinnedWhileFolded(alerts, live, silenced)
  const { runs: kept, more } = withinPinned(collapseRepeats(shown, keyOf), open)

  const runs = kept.map((run) => {
    const [first, last] = [run[0], run.at(-1)]
    if (first === undefined || last === undefined) return null
    if (run.length === 1) return row(first)
    const notSent = run.filter((alert) => skipped.has(alert.id)).length
    return (
      <li key={first.id} data-alert-run={first.rule} data-alert-run-count={run.length}>
        <details className={styles.run}>
          <summary className={styles.alert} data-alert-level={first.level} data-telegram-not-sent={notSent}
            title={notSent === 0 ? undefined : words.muteToday.notSent(notSent)}>
            <time className={styles.time} dir="ltr">{clockTime(first.occurred_at)}–{clockTime(last.occurred_at)}</time>
            <span className={styles.rule} dir="ltr">{first.rule} ×{run.length}</span>
            <AlertSentence alert={first} words={words} currency={currency} />
            <Actions>{mute(first)}</Actions>
          </summary>
          <ul className={styles.alerts}>
            {run.map(row)}
          </ul>
        </details>
      </li>
    )
  })

  return (
    <div className={styles.fold} data-alert-fold={open ? 'open' : 'folded'}>
      <button type="button" className={styles.foldHeader} aria-expanded={open} aria-controls={listId}
        title={open ? words.fold.close : words.fold.open} onClick={() => { setOpen(!open) }}>
        <span className={styles.chevron} aria-hidden="true">{open ? '▾' : rtl ? '◂' : '▸'}</span>
        {known && <span data-alert-summary>{words.fold.summary(alerts.length, levelCounts(alerts))}</span>}
      </button>
      <div className={open ? styles.openArea : styles.pinnedArea} data-alert-area={open ? 'open' : 'pinned'}>
        <ul id={listId} className={styles.alerts} role={live ? 'log' : undefined}>
          {runs}
        </ul>
        {more > 0 && (
          <button type="button" className={styles.more} data-alert-more={more} onClick={() => { setOpen(true) }}>{words.fold.more(more)}</button>
        )}
        {open && known && alerts.length === 0 && <p className={styles.none} data-alert-none>{words.fold.none}</p>}
      </div>
    </div>
  )
}

/**
 * Folded, the two lines hold two runs; a third or more leaves the latest in sight and says how many alerts the rest
 * hold, on the second line — its press opens the fold. Open, every run: the list scrolls.
 */
function withinPinned<Alert>(runs: Alert[][], open: boolean): { runs: Alert[][]; more: number } {
  const latest = runs.at(-1)
  if (open || runs.length <= 2 || latest === undefined) return { runs, more: 0 }
  return { runs: [latest], more: runs.slice(0, -1).flat().length }
}

/**
 * Whether the list is open (`ALERTS_OPEN_STORAGE_KEY`). Anything but `'open'` is folded, the default; every access is
 * wrapped, because touching `window.localStorage` throws in a private window.
 */
function useAlertsOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(ALERTS_OPEN_STORAGE_KEY) === 'open'
    } catch {
      return false
    }
  })
  return [open, (next: boolean) => {
    setOpen(next)
    try {
      window.localStorage.setItem(ALERTS_OPEN_STORAGE_KEY, next ? 'open' : 'folded')
    } catch {
      // Refused: the list still opens, and is folded again on the next load.
    }
  }]
}
