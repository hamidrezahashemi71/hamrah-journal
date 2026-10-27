import { useEffect, useState } from 'react'

import { BUILT_IN_PACKS, type BuiltInPack, type SimPack, type SimPacks } from '../../../shared/sim/packs.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { jalaliDayLabel, jalaliMonthRange } from '../journal/jalali.ts'
import { readSimDays, readSimPacks } from './api.ts'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import { useSimEngine } from './useSimEngine.ts'
import styles from './DayPicker.module.css'

/**
 * **«روز بازی» — which day the simulator plays** (SIM-3 item 3, D-754, D-755): a month of the bar file's own days (the
 * replay's reading of it, so nothing is offered that will not play), «روز تصادفی با تاریخ پنهان» as one button, and his
 * packs — named lists of days, data he edits in the settings. A pack's day the file does not hold is shown, disabled:
 * the list is his, the file decides what plays. Choosing a day restarts the engine on it — a fresh book (D-746).
 */
const monthOf = (day: string): string => day.slice(0, 7)

function shiftMonth(month: string, by: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number)
  const at = new Date(Date.UTC(year, number - 1 + by, 1))
  return `${String(at.getUTCFullYear())}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`
}

const isBuiltIn = (id: string): id is BuiltInPack => (BUILT_IN_PACKS as readonly string[]).includes(id)

export function DayPicker({ onPicked }: { readonly onPicked: () => void }) {
  const words = useWords(SIM_SWITCH_WORDS).day
  const engine = useSimEngine()
  const [days, setDays] = useState<readonly string[] | null>(null)
  const [unread, setUnread] = useState<string | null>(null)
  const [packs, setPacks] = useState<SimPacks | null>(null)
  const [month, setMonth] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const current = engine?.status?.day ?? null

  useEffect(() => {
    let live = true
    readSimDays().then((read) => {
      if (!live) return
      setDays(read.days)
      setUnread(read.error)
      const last = read.days?.at(-1)
      setMonth((before) => before ?? (current !== null ? monthOf(current) : last === undefined ? null : monthOf(last)))
    }, (cause: unknown) => { if (live) setUnread(cause instanceof Error ? cause.message : String(cause)) })
    readSimPacks().then((read) => { if (live) setPacks(read.packs) }, () => undefined)
    return () => { live = false }
  }, [current])

  if (engine === null) return null
  const inFile = new Set(days ?? [])
  const play = (choice: { day: string } | { random: true }): void => {
    setBusy(true)
    engine.playDay(choice)
      .then((error) => { setSaid(error); if (error === null) onPicked() }, () => undefined)
      .finally(() => { setBusy(false) })
  }
  const packName = (pack: SimPack): string => pack.name ?? (isBuiltIn(pack.id) ? words.packNames[pack.id] : pack.id)

  return (
    <section className={styles.picker} aria-label={words.title} data-sim-day-picker>
      {unread !== null ? <p className={styles.said} role="alert" dir="auto">{words.unread} {unread}</p> : null}
      {days === null && unread === null ? <p className={styles.said} role="status">{words.reading}</p> : null}
      {month !== null && days !== null ? (
        <div className={styles.month} data-sim-month={month}>
          <div className={styles.row}>
            <Button size="sm" variant="ghost" aria-label={words.earlier} onClick={() => { setMonth(shiftMonth(month, -1)) }}>‹</Button>
            <span className={styles.monthName} dir="ltr">{month} · {jalaliMonthRange(month)}</span>
            <Button size="sm" variant="ghost" aria-label={words.later} onClick={() => { setMonth(shiftMonth(month, 1)) }}>›</Button>
          </div>
          <div className={styles.grid}>
            {Array.from({ length: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate() }, (_, index) => {
              const day = `${month}-${String(index + 1).padStart(2, '0')}`
              return (
                <button key={day} type="button" className={styles.day} disabled={busy || !inFile.has(day)} aria-pressed={day === current}
                  title={`${day} · ${jalaliDayLabel(day)}`} data-sim-day={day} onClick={() => { play({ day }) }}>
                  {String(index + 1)}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
      <Button size="sm" variant="primary" disabled={busy || days === null || days.length === 0} data-sim-random onClick={() => { play({ random: true }) }}>
        {words.random}
      </Button>
      {packs === null ? null : (
        <div className={styles.packs}>
          <span className={styles.label}>{words.packs}</span>
          {packs.packs.map((pack) => (
            <div key={pack.id} className={styles.pack} data-sim-pack={pack.id}>
              <span className={styles.packName}>{packName(pack)}</span>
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
      {said === null ? null : <p className={styles.said} role="alert" dir="auto">{said}</p>}
    </section>
  )
}
