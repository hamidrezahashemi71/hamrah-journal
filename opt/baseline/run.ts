import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

import { chromium } from '@playwright/test'

import { FIXTURE, readFixtureFacts } from '../fixture/facts.ts'
import { OPT_OUT, REPO_ROOT } from '../lib/harness.ts'
import { copyFixtureInto, newRunRoot, startOptServer } from '../lib/server-process.ts'
import { gateRuns } from './gate.ts'
import { percentile } from './probes.ts'
import { coldLoads, type ApiTiming, idleTraffic, typingLatency, walkPages, writeEchoes } from './session.ts'
import { tickTimes } from './tick.ts'

/**
 * **OPT-0 §6 — the runtime baselines, one command** (except memory: `memory.ts`, 30 minutes, run on its own):
 *
 *     node opt/baseline/run.ts        → opt/out/baseline/<commit>-<stamp>.{json,md}
 *
 * On a fresh copy of the fixture, real clock, guard off (as the e2e run has it), the built page from `opt/out/bundle`
 * (build it first: opt/vite.opt.config.ts). Run before and after a slice, back to back, nothing else measuring.
 */
const RUNS = { cold: 10, keys: 50, writes: 5, direct: 50, busiest: 10, ticks: 50 } as const

const round = (value: number | null): number | null => (value === null || Number.isNaN(value) ? null : Math.round(value * 10) / 10)
const stats = (values: readonly number[]): { n: number; p50: number | null; p90: number | null; p95: number | null; max: number | null } => ({
  n: values.length, p50: round(percentile(values, 50)), p90: round(percentile(values, 90)), p95: round(percentile(values, 95)), max: round(values.length === 0 ? null : Math.max(...values)),
})

async function directGets(api: readonly ApiTiming[]): Promise<Record<string, ReturnType<typeof stats>>> {
  const counts = new Map<string, { n: number; url: string }>()
  for (const call of api.filter((one) => one.method === 'GET')) {
    const entry = counts.get(call.route) ?? { n: 0, url: call.url }
    entry.n += 1
    counts.set(call.route, entry)
  }
  const result: Record<string, ReturnType<typeof stats>> = {}
  for (const [route, { url }] of [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, RUNS.busiest)) {
    const times: number[] = []
    for (let call = 0; call < RUNS.direct; call += 1) {
      const started = performance.now()
      const response = await fetch(url)
      await response.arrayBuffer()
      times.push(performance.now() - started)
    }
    result[route] = stats(times)
  }
  return result
}

async function main(): Promise<void> {
  const facts = readFixtureFacts()
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim()
  const dirty = execFileSync('git', ['status', '--porcelain', '--', 'client', 'server', 'shared'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim() !== ''
  const root = newRunRoot('baseline')
  copyFixtureInto(root)
  const server = await startOptServer({ root })
  const browser = await chromium.launch()
  const api: ApiTiming[] = []
  const dayUrl = `${server.url}/#/accounts/${facts.accountId}/${FIXTURE.day.slice(0, 7)}?day=${FIXTURE.day}`
  let report: Record<string, unknown>
  try {
    const loads = await coldLoads(browser, dayUrl, RUNS.cold, api)
    console.log(`cold loads: ${String(loads.length)}`)
    const idle = await idleTraffic(browser, dayUrl, api)
    console.log(`idle: ${JSON.stringify(idle.byRoute)}`)
    const keys = await typingLatency(browser, dayUrl, RUNS.keys, api)
    console.log(`typing: ${String(keys.length)} keys`)
    const echoes = await writeEchoes(browser, dayUrl, RUNS.writes, api)
    console.log(`writes: ${JSON.stringify(echoes.map((echo) => echo.refetches))}`)
    await walkPages(browser, server.url, facts.accountId, api)
    console.log('pages walked')
    const direct = await directGets(api)
    console.log('direct GETs done')
    const byRoute: Record<string, ReturnType<typeof stats>> = {}
    for (const route of [...new Set(api.map((call) => `${call.method} ${call.route}`))].sort()) {
      byRoute[route] = stats(api.filter((call) => `${call.method} ${call.route}` === route).map((call) => call.ms))
    }
    report = {
      commit, dirty, at: new Date().toISOString(), fixture: { day: facts.day, cards: facts.dayCards, builtAt: facts.builtAt },
      coldLoad: { readyMs: stats(loads.map((load) => load.readyMs)), blockingMs: stats(loads.map((load) => load.blockingMs)), domContentLoadedMs: stats(loads.map((load) => load.domContentLoadedMs)), jsHeapMb: stats(loads.flatMap((load) => (load.jsHeapMb === null ? [] : [load.jsHeapMb]))) },
      idleRequests: idle,
      typingMs: stats(keys),
      writeEcho: { refetches: stats(echoes.map((echo) => echo.refetches)), spanMs: stats(echoes.map((echo) => echo.spanMs)), routesOfFirst: echoes[0]?.routes ?? [] },
      apiInSession: byRoute,
      apiDirect: direct,
    }
  } finally {
    await browser.close()
    await server.stop()
  }
  const tickRoot = newRunRoot('tick')
  copyFixtureInto(tickRoot)
  const off = await tickTimes(tickRoot, RUNS.ticks, 'off')
  console.log('ticks (guard off) done')
  const on = await tickTimes(tickRoot, Math.min(10, RUNS.ticks), 'on')
  console.log('ticks (guard on) done')
  report.loopTick = {
    passesOnly: { passes: off.passes, tickMs: stats(off.tickMs), drainedMs: stats(off.drainedMs) },
    guardOnDeadConnector: { tickMs: stats(on.tickMs), drainedMs: stats(on.drainedMs) },
  }
  report.gate = gateRuns(5)
  fs.rmSync(root, { recursive: true, force: true })
  fs.rmSync(tickRoot, { recursive: true, force: true })

  const out = path.join(OPT_OUT, 'baseline')
  fs.mkdirSync(out, { recursive: true })
  const name = `${commit}${dirty ? '-dirty' : ''}-${new Date().toISOString().replace(/[:.]/g, '-')}`
  fs.writeFileSync(path.join(out, `${name}.json`), `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report, null, 2))
  console.log(`baseline → ${path.relative(REPO_ROOT, path.join(out, `${name}.json`))}`)
}

await main()
