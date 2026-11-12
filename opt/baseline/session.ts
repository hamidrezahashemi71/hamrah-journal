import { performance } from 'node:perf_hooks'

import type { Browser, BrowserContext, Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../../client/app/language.ts'
import { THEME_STORAGE_KEY } from '../../client/app/theme.ts'
import { HARNESS_PINS } from '../../e2e/harness-pins.ts'
import { blockingBefore, installProbe, type PageProbe, routeOf } from './probes.ts'

/**
 * **The browser half of the OPT runtime baselines** (OPT-0 §6): cold loads of the 30-card day, typing in the plan form,
 * writes and what they make the page read again, and a walk through the other pages — every `/api` request timed on
 * the way. Farsi, dark, 1280 px: how he uses it. The server is the run's own (`run.ts`).
 */
export interface ApiTiming { readonly method: string; readonly route: string; readonly url: string; readonly ms: number }
export interface ColdLoad { readonly readyMs: number; readonly blockingMs: number; readonly domContentLoadedMs: number; readonly jsHeapMb: number | null }
export interface WriteEcho { readonly refetches: number; readonly spanMs: number; readonly routes: readonly string[] }

const CARDS = 30
/** Requests started this long after a save's answer count as its echo; `idleTraffic` says how many of them a timer would have made anyway. */
export const ECHO_WINDOW_MS = 1500
const IDLE_MS = 20_000

export async function contextOf(browser: Browser, api: ApiTiming[]): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark', locale: 'en-US', timezoneId: 'Asia/Tehran', serviceWorkers: 'block' })
  const storage = [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, { name: THEME_STORAGE_KEY, value: 'dark' }, ...HARNESS_PINS]
  await context.addInitScript((entries) => {
    for (const { name, value } of entries) window.localStorage.setItem(name, value)
  }, storage)
  await context.addInitScript(installProbe, CARDS)
  context.on('requestfinished', (request) => {
    const url = new URL(request.url())
    if (!url.pathname.startsWith('/api/')) return
    const timing = request.timing()
    if (timing.responseEnd < 0) return
    api.push({ method: request.method(), route: routeOf(url.pathname), url: request.url(), ms: timing.responseEnd - Math.max(0, timing.requestStart) })
  })
  return context
}

async function dayReady(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await page.waitForFunction(() => window.__opt.ready !== null, null, { timeout: 60_000 })
}

export async function coldLoads(browser: Browser, dayUrl: string, runs: number, api: ApiTiming[]): Promise<ColdLoad[]> {
  const loads: ColdLoad[] = []
  for (let run = 0; run < runs; run += 1) {
    const context = await contextOf(browser, api)
    const page = await context.newPage()
    await dayReady(page, dayUrl)
    const seen: { probe: PageProbe; dcl: number; heap: number | null } = await page.evaluate(() => {
      // `window.performance`: this body runs in the page, and this file's `performance` is Node's.
      const nav = window.performance.getEntriesByType('navigation').find((entry): entry is PerformanceNavigationTiming => 'domContentLoadedEventEnd' in entry)
      const memory = (window.performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
      return { probe: window.__opt, dcl: nav?.domContentLoadedEventEnd ?? -1, heap: memory?.usedJSHeapSize ?? null }
    })
    const ready = seen.probe.ready ?? Number.NaN
    loads.push({ readyMs: ready, blockingMs: blockingBefore(seen.probe.longTasks, ready), domContentLoadedMs: seen.dcl, jsHeapMb: seen.heap === null ? null : seen.heap / 1024 / 1024 })
    await context.close()
  }
  return loads
}

const SAMPLE = 'Long the reclaim of the Asian low after London; one position, stop under the sweep. '

/** Keydown → next frame, for `keys` characters typed into the plan form's body at a typist's pace. */
export async function typingLatency(browser: Browser, dayUrl: string, keys: number, api: ApiTiming[]): Promise<number[]> {
  const context = await contextOf(browser, api)
  const page = await context.newPage()
  await dayReady(page, dayUrl)
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('2')
  const body = page.locator('dialog textarea').first()
  await body.waitFor({ state: 'visible' })
  await body.click()
  await page.evaluate(() => { window.__opt.keys = [] })
  await page.keyboard.type(SAMPLE.repeat(2).slice(0, keys), { delay: 60 })
  await page.waitForTimeout(500)
  const latencies = await page.evaluate(() => window.__opt.keys)
  await context.close()
  return latencies
}

/** A #note written with the keyboard and saved with Ctrl+Enter; then every request the page makes until it is quiet. */
export async function writeEchoes(browser: Browser, dayUrl: string, writes: number, api: ApiTiming[]): Promise<WriteEcho[]> {
  const context = await contextOf(browser, api)
  const page = await context.newPage()
  await dayReady(page, dayUrl)
  const echoes: WriteEcho[] = []
  for (let write = 0; write < writes; write += 1) {
    await page.locator('body').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('5')
    const editor = page.locator('dialog [contenteditable="true"]').first()
    await editor.waitFor({ state: 'visible' })
    await editor.click()
    await page.keyboard.type(`OPT write ${String(write + 1)}`)
    const after: { url: string; method: string; started: number; ended: number | null }[] = []
    let savedAt: number | null = null
    const onRequest = (request: { url: () => string; method: () => string }): void => {
      if (savedAt !== null && new URL(request.url()).pathname.startsWith('/api/')) after.push({ url: request.url(), method: request.method(), started: performance.now(), ended: null })
    }
    const onFinished = (request: { url: () => string }): void => {
      const entry = after.find((one) => one.url === request.url() && one.ended === null)
      if (entry !== undefined) entry.ended = performance.now()
    }
    page.on('request', onRequest)
    page.on('requestfinished', onFinished)
    const saved = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/cards')
    await page.keyboard.press('Control+Enter')
    await saved
    savedAt = performance.now()
    // The echo is what starts within the window after the save; the page's own timers keep polling, so "quiet" never comes.
    await page.waitForTimeout(ECHO_WINDOW_MS)
    page.off('request', onRequest)
    for (let waited = 0; after.some((one) => one.ended === null) && waited < 10_000; waited += 100) await page.waitForTimeout(100)
    page.off('requestfinished', onFinished)
    const reads = after.filter((one) => one.method === 'GET')
    echoes.push({ refetches: reads.length, spanMs: reads.length === 0 ? 0 : Math.max(...reads.map((one) => one.ended ?? savedAt ?? 0)) - (savedAt ?? 0), routes: reads.map((one) => routeOf(new URL(one.url).pathname)) })
    await page.locator('dialog').first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => undefined)
  }
  await context.close()
  return echoes
}

/** What the day view asks the server for while nobody touches it: requests per route over `IDLE_MS`, after it is ready. */
export async function idleTraffic(browser: Browser, dayUrl: string, api: ApiTiming[]): Promise<{ seconds: number; byRoute: Record<string, number> }> {
  const context = await contextOf(browser, api)
  const page = await context.newPage()
  await dayReady(page, dayUrl)
  await page.waitForTimeout(3000)
  const byRoute: Record<string, number> = {}
  const onRequest = (request: { url: () => string; method: () => string }): void => {
    const url = new URL(request.url())
    if (!url.pathname.startsWith('/api/')) return
    const key = `${request.method()} ${routeOf(url.pathname)}`
    byRoute[key] = (byRoute[key] ?? 0) + 1
  }
  page.on('request', onRequest)
  await page.waitForTimeout(IDLE_MS)
  page.off('request', onRequest)
  await context.close()
  return { seconds: IDLE_MS / 1000, byRoute }
}

/** The rest of the app, once each, so every page's reads are in the API timings. */
export async function walkPages(browser: Browser, base: string, accountId: string, api: ApiTiming[]): Promise<void> {
  const context = await contextOf(browser, api)
  const page = await context.newPage()
  for (const hash of [`#/stats?account=${accountId}`, `#/settings/account?account=${accountId}`, `#/terminal?account=${accountId}`, '#/lessons', '#/accounts', '#/archived']) {
    await page.goto(`${base}/${hash}`)
    await page.waitForLoadState('networkidle')
  }
  await context.close()
}
