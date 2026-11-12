/**
 * **What the page measures about itself** (OPT-0 §6) — one init script, run before the app's own code in every
 * baseline page. Read back through `window.__opt`.
 *
 * - `ready`: `performance.now()` when the day shows its 30 cards **and** the «#plan» button can be pressed — "day view
 *   interactive" (a MutationObserver, so it is the first frame that is true, not the first poll that sees it).
 * - `longTasks`: every long task's start and duration, so the blocking time before `ready` can be summed.
 * - `keys`: for each keydown, the time from the event to the frame after it painted — `requestAnimationFrame`, then a
 *   message (the frame has been produced once the message runs). The interaction latency a person feels, approximately.
 */
export interface PageProbe {
  ready: number | null
  longTasks: { start: number; duration: number }[]
  keys: number[]
}

declare global {
  interface Window { __opt: PageProbe }
}

/** Serialisable: Playwright sends its source to the page. `cards` is how many `article`s mean "the day is drawn". */
export function installProbe(cards: number): void {
  const probe: PageProbe = { ready: null, longTasks: [], keys: [] }
  window.__opt = probe
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) probe.longTasks.push({ start: entry.startTime, duration: entry.duration })
    }).observe({ type: 'longtask', buffered: true })
  } catch {
    // No long-task timing in this browser: the blocking time is reported as not measured.
  }
  const planReady = (): boolean => [...document.querySelectorAll('button')].some((button) => (button.textContent ?? '').includes('#plan') && !button.disabled)
  const check = (): void => {
    if (probe.ready !== null) return
    if (document.querySelectorAll('article').length >= cards && planReady()) probe.ready = performance.now()
  }
  new MutationObserver(check).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })
  window.addEventListener('keydown', (event) => {
    const started = event.timeStamp
    requestAnimationFrame(() => {
      const channel = new MessageChannel()
      channel.port1.onmessage = () => { probe.keys.push(performance.now() - started) }
      channel.port2.postMessage(null)
    })
  }, { capture: true })
}

/** Nearest-rank percentile of a list (p in 0..100). Pure. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))] ?? null
}

/** Blocking time before an instant: the part of each long task over 50 ms. Pure. */
export function blockingBefore(tasks: readonly { start: number; duration: number }[], until: number): number {
  return tasks.filter((task) => task.start < until).reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0)
}

/** `/api/accounts/3f…/days/2026-11-11` → `/api/accounts/:id/days/:day`: ids, days, months and numbers become their names. Pure. */
export function routeOf(pathname: string): string {
  return pathname
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d{4}-\d{2}-\d{2}(?=\/|$)/g, '/:day')
    .replace(/\/\d{4}-\d{2}(?=\/|$)/g, '/:month')
    .replace(/\/\d+(?=\/|$)/g, '/:n')
}
