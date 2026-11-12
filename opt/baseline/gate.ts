import fs from 'node:fs'
import path from 'node:path'

import { REPO_ROOT } from '../lib/harness.ts'

/**
 * **The gate's stage durations, as `pnpm verify` records them** (D-959) — read only, from the history it keeps beside its
 * passes. Complete runs only (every stage ran, nothing resumed), the latest `count`.
 */
export interface GateRun { readonly at: string; readonly totalS: number; readonly stages: Readonly<Record<string, number>> }

interface Line { at: string; resume: boolean; ready: boolean; total_s: number; stages: { stage: string; result: string; s: number | null }[] }

export function gateRuns(count: number): GateRun[] {
  const file = path.join(REPO_ROOT, 'node_modules', '.cache', 'hamrah-verify', 'history.jsonl')
  if (!fs.existsSync(file)) return []
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line) as Line)
  return lines
    .filter((line) => !line.resume && line.ready && line.stages.every((stage) => stage.result === 'ok' && stage.s !== null))
    .slice(-count)
    .map((line) => ({ at: line.at, totalS: line.total_s, stages: Object.fromEntries(line.stages.map((stage) => [stage.stage, stage.s ?? 0])) }))
}
