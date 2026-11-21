import fs from 'node:fs'
import path from 'node:path'

import type { FullConfig, Reporter, TestCase, TestResult, TestStep } from '@playwright/test/reporter'

import { SLOW_WAIT_MS, slowWaitLines, slowWaitOf, type SlowWait } from './slow-waits.ts'

/**
 * **The Playwright reporter that names every wait over 5 s** (FLAKY-4, D-1062; `slow-waits.ts`). In the config's list for
 * `pnpm test:e2e` and a single run; `e2e-shards.ts` adds it to the gate's `--reporter=list,json`, with
 * `HAMRAH_SLOW_WAITS_FILE` naming where its findings go for `pnpm verify`'s summary. It reports; it never fails a test.
 */
export default class SlowWaitsReporter implements Reporter {
  private root = process.cwd()
  private readonly found: SlowWait[] = []

  onBegin(config: FullConfig): void {
    this.root = config.configFile === undefined ? config.rootDir : path.dirname(config.configFile)
  }

  onStepEnd(test: TestCase, _result: TestResult, step: TestStep): void {
    const wait = slowWaitOf(step, test.parent.project()?.name ?? '', this.root)
    if (wait !== null) this.found.push(wait)
  }

  onEnd(): void {
    const file = process.env.HAMRAH_SLOW_WAITS_FILE
    if (file !== undefined && file !== '') fs.writeFileSync(file, JSON.stringify(this.found))
    const lines = slowWaitLines(this.found)
    console.log(`\nslow waits (an expect over ${String(SLOW_WAIT_MS / 1000)} s): ${String(lines.length)}`)
    for (const line of lines) console.log(`  ${line}`)
  }

  printsToStdio(): boolean {
    return true
  }
}
