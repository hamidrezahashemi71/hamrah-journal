import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { chromium } from '@playwright/test'

import { FIXTURE, readFixtureFacts } from '../fixture/facts.ts'
import { OPT_OUT, REPO_ROOT } from '../lib/harness.ts'
import { copyFixtureInto, newRunRoot, startOptServer } from '../lib/server-process.ts'
import { contextOf, type ApiTiming } from './session.ts'

/**
 * **OPT-0 §6 — memory after 30 minutes**, run on its own (nothing else measuring), sampled every 2 minutes
 * (scope-warden's cut): the server's working set and private bytes (the OS's figures), and the open day view's JS heap,
 * DOM nodes and listeners (Chrome's `Performance.getMetrics`). Server with the guard **on** against the dead connector, so
 * the loop runs every pass it runs for him; the page Farsi, dark, idle on the 30-card day.
 *
 *     node opt/baseline/memory.ts [--minutes 30] [--every 2]   → opt/out/baseline/memory-<commit>-<stamp>.json
 */
const { values } = parseArgs({ options: { minutes: { type: 'string', default: '30' }, every: { type: 'string', default: '2' } } })
const MINUTES = Number(values.minutes)
const EVERY_MS = Number(values.every) * 60_000

function processMemory(pid: number): { workingSetMb: number; privateMb: number } {
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `$p = Get-Process -Id ${String(pid)}; "$($p.WorkingSet64) $($p.PrivateMemorySize64)"`], { encoding: 'utf8' }).trim()
  const [workingSet = '0', privateBytes = '0'] = out.split(/\s+/)
  return { workingSetMb: Math.round(Number(workingSet) / 1024 / 1024), privateMb: Math.round(Number(privateBytes) / 1024 / 1024) }
}

async function main(): Promise<void> {
  const facts = readFixtureFacts()
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim()
  const root = newRunRoot('memory')
  copyFixtureInto(root)
  const server = await startOptServer({ root, guard: 'on' })
  const browser = await chromium.launch()
  const api: ApiTiming[] = []
  const samples: Record<string, number | string>[] = []
  try {
    const context = await contextOf(browser, api)
    const page = await context.newPage()
    await page.goto(`${server.url}/#/accounts/${facts.accountId}/${FIXTURE.day.slice(0, 7)}?day=${FIXTURE.day}`)
    await page.waitForFunction(() => window.__opt.ready !== null, null, { timeout: 60_000 })
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    const started = Date.now()
    for (let minute = 0; minute <= MINUTES; minute += EVERY_MS / 60_000) {
      const target = started + minute * 60_000
      if (Date.now() < target) await page.waitForTimeout(target - Date.now())
      const { metrics } = await cdp.send('Performance.getMetrics')
      const metric = (name: string): number => metrics.find((one) => one.name === name)?.value ?? Number.NaN
      const pid = server.child.pid ?? 0
      samples.push({
        minute, ...processMemory(pid), pageHeapMb: Math.round((metric('JSHeapUsedSize') / 1024 / 1024) * 10) / 10,
        domNodes: metric('Nodes'), listeners: metric('JSEventListeners'), apiRequestsSoFar: api.length,
      })
      console.log(JSON.stringify(samples.at(-1)))
    }
    await context.close()
  } finally {
    await browser.close()
    await server.stop()
    fs.rmSync(root, { recursive: true, force: true })
  }
  const out = path.join(OPT_OUT, 'baseline')
  fs.mkdirSync(out, { recursive: true })
  const file = path.join(out, `memory-${commit}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  fs.writeFileSync(file, `${JSON.stringify({ commit, minutes: MINUTES, everyMinutes: EVERY_MS / 60_000, samples }, null, 2)}\n`)
  console.log(`memory → ${path.relative(REPO_ROOT, file)}`)
}

await main()
