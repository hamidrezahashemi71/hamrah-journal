import { useEffect, useState } from 'react'

import type { SimPacks } from '../../../shared/sim/packs.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { readSimDays, readSimPacks } from './api.ts'
import { MonthGrid } from './MonthGrid.tsx'
import { packName } from './packsList.ts'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import { useSimEngine } from './useSimEngine.ts'
import styles from './DayPicker.module.css'

/**
 * **«روز بازی» — which day the simulator plays** (SIM-3 item 3, D-754, D-755): a month of the bar file's own days (the
 * replay's reading of it, so nothing is offered that will not play), «روز تصادفی با تاریخ پنهان» as one button, and his
 * packs — named lists of days, data he edits in the settings. A pack's day the file does not hold is shown, disabled:
 * the list is his, the file decides what plays. Choosing a day restarts the engine on it — a fresh book (D-746); an
 * engine that refuses, a request that never arrived, and packs that were not read each say why in the error toast
 * (D-818, D-823, D-847).
 */
export function DayPicker({ onPicked }: { readonly onPicked: () => void }) {
  const words = useWords(SIM_SWITCH_WORDS).day
  const unreachable = useWords(SIM_SWITCH_WORDS).unreachable
  const errorText = useErrorText()
  const engine = useSimEngine()
  const [days, setDays] = useState<readonly string[] | null>(null)
  const [unread, setUnread] = useState<string | null>(null)
  const [packs, setPacks] = useState<SimPacks | null>(null)
  const say = useToast()
  const [busy, setBusy] = useState(false)
  const current = engine?.status?.day ?? null

  useEffect(() => {
    let live = true
    readSimDays().then((read) => {
      if (!live) return
      setDays(read.days)
      setUnread(read.error)
    },(cause: unknown) => { if (live) setUnread(cause instanceof Error ? cause.message : String(cause)) })
    // His packs: a read that failed or was refused is said, never an empty block (UX-7 item 2, D-823's rule, D-847).
    const unreadPacks = (why: string): void => { if (live) say({ key: 'sim-day-packs', tone: 'error', text: why }) }
    readSimPacks().then((read) => {
      if (!live) return
      setPacks(read.packs)
      if (read.error !== null) unreadPacks(read.error)
    }, (cause: unknown) => { unreadPacks(errorText(cause, unreachable)) })
    return () => { live = false }
  }, [current])

  if (engine === null) return null
  const inFile = new Set(days ?? [])
  const play = (choice: { day: string } | { random: true }): void => {
    setBusy(true)
    engine.playDay(choice)
      .then(onPicked, (cause: unknown) => { say({ key: 'sim-day', tone: 'error', text: errorText(cause, unreachable) }) })
      .finally(() => { setBusy(false) })
  }

  return (
    <section className={styles.picker} aria-label={words.title} data-sim-day-picker>
      {unread !== null ? <p className={styles.said} role="alert" dir="auto">{words.unread} {unread}</p> : null}
      {days === null && unread === null ? <p className={styles.said} role="status">{words.reading}</p> : null}
      {days === null ? null : (
        <MonthGrid key={current ?? 'none'} days={days} start={current} pressed={(day) => day === current} disabled={busy} onPick={(day) => { play({ day }) }} />
      )}
      <Button size="sm" variant="primary" disabled={busy || days === null || days.length === 0} data-sim-random onClick={() => { play({ random: true }) }}>
        {words.random}
      </Button>
      {packs === null ? null : (
        <div className={styles.packs}>
          <span className={styles.label}>{words.packs}</span>
          {packs.packs.map((pack) => (
            <div key={pack.id} className={styles.pack} data-sim-pack={pack.id}>
              <span className={styles.packName}>{packName(pack, words.packNames)}</span>
              {pack.days.length === 0 ? <span className={styles.said}>{words.empty}</span> : pack.days.map((day) => (
                <button key={day} type="button" className={styles.chip} disabled={busy || !inFile.has(day)} aria-pressed={day === current}
                  title={inFile.has(day) ? jalaliDayLabel(day) : words.notInFile} data-sim-pack-day={day} onClick={() => { play({ day }) }}>
                  <span dir="ltr">{day}</span> · {jalaliDayLabel(day)}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
