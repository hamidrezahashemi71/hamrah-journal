import { useEffect, useState } from 'react'

const SECOND_MS = 1_000

/**
 * **Milliseconds to the next whole second** — 1000 on a whole second, never 0: on the simulator's page every read of the
 * clock IS a whole second (its `Date` moves in whole minutes, D-735), and a 0 would spin the timer (CLOCK-1 §2.5).
 */
export function msToNextSecond(nowMs: number): number {
  return SECOND_MS - (((nowMs % SECOND_MS) + SECOND_MS) % SECOND_MS)
}

/**
 * **The instant, once a second, on the second** (CLOCK-1 C2, D-1167) — `useMinuteNow`'s shape at a second's step: each tick
 * set for the next whole second, so the face steps when the wall clock does; a tab woken from sleep reads the clock again
 * at once. Its state lives in the one component that reads it — the day's clock — so nothing else re-renders, and it is
 * mounted only while that clock is drawn: no timer when the start column is not.
 */
export function useSecondNow(): number {
  return useSecondSample(theInstant)
}

const theInstant = (nowMs: number): number => nowMs

/**
 * **What a tick reads, read together with its instant** (data-integrity-reviewer's MINOR on CLOCK-1 C3a, D-1169): `sample`
 * is called with `Date.now()` in the very tick — so a value that moves on its own (the simulator's played offset, which a
 * seek can change) is never paired with another tick's instant by a render between ticks. `sample` must be stable — a
 * module-level function — or every render would restart the timer.
 */
export function useSecondSample<T>(sample: (nowMs: number) => T): T {
  const [value, setValue] = useState(() => sample(Date.now()))

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const schedule = (): void => {
      timer = setTimeout(() => {
        setValue(sample(Date.now()))
        schedule()
      }, msToNextSecond(Date.now()))
    }
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') setValue(sample(Date.now()))
    }
    schedule()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [sample])

  return value
}
