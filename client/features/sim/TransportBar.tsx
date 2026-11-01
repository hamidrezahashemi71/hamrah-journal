import { useContext, useEffect, useEffectEvent, useState } from 'react'

import { formatScaled } from '../../../shared/price.ts'
import { SIM_SPEEDS, type SimClock, type SimClockOp } from '../../../shared/sim/clock.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, ChipGroup } from '../../design/index.ts'
import { DayRulesContext } from '../day-rules/dayRules.ts'
import { WEEKDAYS, type Weekday } from './dateVeil.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { useFollowClockDay } from './followClockDay.ts'
import { ManualTrade } from './ManualTrade.tsx'
import { PlayerSwitch } from './player/PlayerSwitch.tsx'
import { sessionOver, sessionProgress } from './progress.ts'
import { SessionResult } from './SessionResult.tsx'
import { controlSim, usePlayedT, useSimClock } from './simClock.ts'
import { useSimKeys } from './useSimKeys.ts'
import { SIM_WORDS } from './locale/index.ts'
import styles from './TransportBar.module.css'

/**
 * **The simulator's transport bar** (SIM-1's, made whole by SIM-3 item 4). At the top of the SIM journal's column, on
 * every view: the played moment on the broker's clock, the session's progress 01:00 → 23:59, and play / pause, the
 * speed, one bar, the next day, hide dates, the day's result — Space, the forward arrow and Shift with it from the
 * keyboard (`useSimKeys`). Rendered only on the simulator's page (`App.tsx`). No jump to the next signal: there is
 * no signal to jump to yet (SIG-C).
 *
 * The moment is T itself — broker-clock seconds (SIM-K1), so its digits are the broker's wall clock, read with UTC
 * getters. With dates hidden it says the weekday and the time only (SIM-K3; the journal's own date hiding is SIM-3's).
 * While it plays, T is re-computed on the page (`usePlayedT`), a dot pulses, and the played symbol's bid / ask stands
 * beside it (owner's first run F5, D-743). The page's day follows the clock (`useFollowClockDay`, F3, D-742).
 */
const pad = (value: number): string => String(value).padStart(2, '0')

function moment(t: number): { day: string; time: string; weekday: Weekday } {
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
  const t = usePlayedT(clock)
  useFollowClockDay(clock)
  const { day, time, weekday } = moment(t)
  const { playing, speed, hide_dates: hidden } = clock.anchor
  const { quote } = clock
  const progress = sessionProgress(t)

  const run = (op: SimClockOp): void => {
    setBusy(true)
    controlSim(op)
      .then((ok) => { setDown(!ok) }, () => { setDown(true) })
      .finally(() => { setBusy(false) })
  }
  useSimKeys((key) => {
    if (busy) return
    run(key === 'toggle' ? { op: playing ? 'pause' : 'play' } : { op: key })
  })

  // The result (SIM-3 item 5): opened by «پایان روز» on the played day, by the clock reaching 23:59 — which pauses it —
  // or by its button; once of itself per day, so closing it is not undone by the next clock read.
  const rules = useContext(DayRulesContext)
  const ended = rules.status === 'ready' && rules.today?.day === day && rules.today.day_end !== null
  const over = sessionOver(t)
  const [asked, setAsked] = useState<string | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set())
  const resultDay = asked ?? ((ended || over) && !closed.has(day) ? day : null)
  const closeResult = (): void => {
    if (resultDay !== null) setClosed((days) => new Set([...days, resultDay]))
    setAsked(null)
  }
  const pauseAtEnd = useEffectEvent(() => { if (playing) run({ op: 'pause' }) })
  useEffect(() => { if (over) pauseAtEnd() }, [over])

  return (
    <section className={styles.bar} aria-label={words.bar} data-sim-bar data-playing={playing}>
      <span className={styles.name}>{words.name}</span>
      <span className={styles.clock} aria-label={words.clock} data-sim-clock={t} dir="ltr">
        <span className={styles.live} data-live={playing} aria-hidden />
        <span>{words.weekdays[weekday]}</span>
        {hidden ? null : <span data-sim-day={day}>{day} · {jalaliDayLabel(day)}</span>}
        <span className={styles.time}>{time}</span>
      </span>
      <span className={styles.progress} role="progressbar" aria-label={words.progress} aria-valuemin={0} aria-valuemax={1000} aria-valuenow={progress} data-sim-progress={progress}>
        <span className={styles.gone} style={{ inlineSize: `${String(progress / 10)}%` }} />
      </span>
      {quote === null ? null : (
        <span className={styles.quote} data-sim-quote dir="ltr">
          {clock.symbol} {words.quote(formatScaled(quote.bid_scaled, quote.price_scale), formatScaled(quote.ask_scaled, quote.price_scale))}
        </span>
      )}
      <span className={styles.slippage} data-sim-slippage={clock.slippage_points} dir="ltr">{words.slippage(String(clock.slippage_points))}</span>
      <ManualTrade clock={clock} />
      {/* The mechanical player (SIM-4): its switch and the played day's line, for the account on screen. */}
      {rules.accountId === null ? null : <PlayerSwitch accountId={rules.accountId} day={day} />}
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
        {rules.accountId === null ? null : (
          <Button size="sm" variant="ghost" data-sim-result-open onClick={() => { setAsked(day) }}>{words.result.open}</Button>
        )}
      </span>
      {down ? <p className={styles.down} role="alert">{words.replayDown}</p> : null}
      {resultDay === null || rules.accountId === null ? null : (
        <SessionResult accountId={rules.accountId} day={resultDay} revealed={!hidden || ended} onClose={closeResult}
          onNextDay={() => { closeResult(); run({ op: 'next_day' }) }} />
      )}
    </section>
  )
}
