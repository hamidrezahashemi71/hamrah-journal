import { useState } from 'react'

import { SIM_SPEEDS, type SimClock, type SimClockOp } from '../../../shared/sim/clock.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, ChipGroup } from '../../design/index.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { controlSim, useSimClock } from './simClock.ts'
import { SIM_WORDS } from './locale/index.ts'
import styles from './TransportBar.module.css'

/**
 * **The simulator's transport bar, SIM-1's plain one** (brief item 6; SIM-3 replaces it with the full bar and the
 * scenario packs). At the top of the SIM journal's column, on every view: the played moment on the broker's clock, and
 * play / pause, the speed, one bar, the next day, hide dates. Rendered only on the simulator's page (`App.tsx`).
 *
 * The moment is T itself — broker-clock seconds (SIM-K1), so its digits are the broker's wall clock, read with UTC
 * getters. With dates hidden it says the weekday and the time only (SIM-K3; the journal's own date hiding is SIM-3's).
 */
const pad = (value: number): string => String(value).padStart(2, '0')
/** `getUTCDay()`'s order, Sunday first. */
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const

function moment(t: number): { day: string; time: string; weekday: (typeof WEEKDAYS)[number] } {
  const at = new Date(t * 1000)
  return {
    day: `${String(at.getUTCFullYear())}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`,
    time: `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}`,
    weekday: WEEKDAYS[at.getUTCDay()] ?? 'sunday',
  }
}

export function TransportBar() {
  const clock = useSimClock()
  return clock === null ? null : <Bar clock={clock} />
}

function Bar({ clock }: { readonly clock: SimClock }) {
  const words = useWords(SIM_WORDS)
  const [down, setDown] = useState(false)
  const [busy, setBusy] = useState(false)
  const { day, time, weekday } = moment(clock.t)
  const { playing, speed, hide_dates: hidden } = clock.anchor

  const run = (op: SimClockOp): void => {
    setBusy(true)
    controlSim(op)
      .then((ok) => { setDown(!ok) }, () => { setDown(true) })
      .finally(() => { setBusy(false) })
  }

  return (
    <section className={styles.bar} aria-label={words.bar} data-sim-bar data-playing={playing}>
      <span className={styles.name}>{words.name}</span>
      <span className={styles.clock} aria-label={words.clock} data-sim-clock={clock.t} dir="ltr">
        <span>{words.weekdays[weekday]}</span>
        {hidden ? null : <span data-sim-day={day}>{day} · {jalaliDayLabel(day)}</span>}
        <span className={styles.time}>{time}</span>
      </span>
      <span className={styles.controls}>
        <Button size="sm" variant={playing ? 'secondary' : 'primary'} disabled={busy} data-sim-op={playing ? 'pause' : 'play'}
          onClick={() => { run({ op: playing ? 'pause' : 'play' }) }}>
          {playing ? words.pause : words.play}
        </Button>
        <ChipGroup
          name="sim-speed" label={words.speed} value={String(speed)} disabled={busy}
          chips={SIM_SPEEDS.map((value) => ({ value: String(value), label: `${String(value)}×` }))}
          onChange={(value) => {
            const chosen = SIM_SPEEDS.find((one) => String(one) === value)
            if (chosen !== undefined) run({ op: 'speed', speed: chosen })
          }}
        />
        <Button size="sm" disabled={busy} data-sim-op="step" onClick={() => { run({ op: 'step' }) }}>{words.step}</Button>
        <Button size="sm" disabled={busy} data-sim-op="next_day" onClick={() => { run({ op: 'next_day' }) }}>{words.nextDay}</Button>
        <Button size="sm" variant="ghost" aria-pressed={hidden} disabled={busy} data-sim-op="hide_dates"
          onClick={() => { run({ op: 'hide_dates', on: !hidden }) }}>
          {words.hideDates}
        </Button>
      </span>
      {down ? <p className={styles.down} role="alert">{words.replayDown}</p> : null}
    </section>
  )
}
