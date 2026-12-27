import { runInNewContext } from 'node:vm'

import { describe, expect, it } from 'vitest'

import { clockAt, type SimClock } from '../../shared/sim/clock.ts'
import { BROWSER_CLOCK_TAG, browserClockScript, withBrowserClock } from './browser-clock.ts'

/**
 * **The SIM page's clock** (D-735): the served script, run in a page-like context, gives the T `clockAt` gives — one
 * formula — and moves only `Date.now()` and the no-argument `new Date()`.
 */
const CLOCK: SimClock = {
  ok: true, t: 1_741_741_500, broker_offset_minutes: 120, symbol: 'XAUUSD', spread: 'file', first_time: 1_741_741_500, quote: null, slippage_points: 0,
  anchor: { t: 1_741_741_500, wall_ms: 1_000_000, speed: 30, playing: true, hide_dates: false },
}

function page(answer: { status: number; body: string }, realNow: number): { window: Record<string, unknown>; events: string[] } {
  class FixedDate extends Date {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(realNow)
      else super(...(args as [number]))
    }
    static override now(): number { return realNow }
  }
  const events: string[] = []
  const window: Record<string, unknown> = {
    dispatchEvent: (event: { type: string }) => { events.push(event.type); return true },
  }
  const context: Record<string, unknown> = {
    window, Date: FixedDate, Proxy, Reflect, JSON, Math, events,
    document: { documentElement: { textContent: '' } },
    CustomEvent: class {
      type: string
      init: unknown
      constructor(type: string, init: unknown) {
        this.type = type
        this.init = init
      }
    },
    XMLHttpRequest: class {
      status = 0
      responseText = ''
      open(): void { /* synchronous, as the page's */ }
      send(): void { this.status = answer.status; this.responseText = answer.body }
    },
    setInterval: () => 0,
    fetch: () => new Promise(() => undefined),
  }
  runInNewContext(browserClockScript(), context)
  return { window, events }
}

describe('the SIM page’s clock', () => {
  it('reads the clock before the app and makes now T less the offset, by clockAt itself', () => {
    const realNow = 1_000_000 + 7_000 // 30×: a minute every 2 s, so three minutes on
    const { window, events } = page({ status: 200, body: JSON.stringify(CLOCK) }, realNow)
    const SimDate = window.Date as DateConstructor
    const expected = (clockAt(CLOCK.anchor, realNow) - 120 * 60) * 1000
    expect(clockAt(CLOCK.anchor, realNow)).toBe(CLOCK.t + 180)
    expect(SimDate.now()).toBe(expected)
    expect(new SimDate().getTime()).toBe(expected)
    expect(new SimDate(0).getTime()).toBe(0)
    expect(SimDate.parse('2026-01-01T00:00:00Z')).toBe(Date.parse('2026-01-01T00:00:00Z'))
    expect(new SimDate() instanceof SimDate).toBe(true)
    expect(window.__hamrahSim).toMatchObject({ instance: 'SIM', clock: CLOCK })
    expect(events).toEqual(['hamrah-sim-clock'])
  })

  it('follows a control’s answer at once', () => {
    const { window } = page({ status: 200, body: JSON.stringify(CLOCK) }, 1_000_000)
    const paused = { ...CLOCK, anchor: { ...CLOCK.anchor, t: CLOCK.t + 3600, playing: false } }
    ;(window.__hamrahSim as { follow: (clock: SimClock) => void }).follow(paused)
    expect((window.Date as DateConstructor).now()).toBe((CLOCK.t + 3600 - 120 * 60) * 1000)
  })

  it('stops the page with a sentence when the clock does not answer — never on his real date', () => {
    const run = (): unknown => page({ status: 502, body: '' }, 1_000_000)
    expect(run).toThrow(/hamrah SIM: no clock/)
  })

  it('goes first in the page’s head', () => {
    const html = '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n  </head>\n</html>\n'
    expect(withBrowserClock(html)).toBe(html.replace('<head>', `<head>\n    ${BROWSER_CLOCK_TAG}`))
  })
})
