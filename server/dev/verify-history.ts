import fs from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

/**
 * **Every `pnpm verify` keeps its stage durations, so the next change has a "before" for free** (the owner's ruling of
 * 2026-11-11, VERIFY-3b; D-959). VERIFY-3b had to measure its "before" by hand because the gate kept nothing; now each run
 * appends one line to `history.jsonl` beside the passes (`node_modules/.cache/hamrah-verify/`: ignored, so outside the
 * tree hash — writing it can never change what a pass was recorded against), and the summary prints the last complete
 * run's figures above its own verdict.
 *
 * **Complete** = not a `--resume` run, and every stage ran to a result (ok or failed). A resumed run skipped stages, so its
 * total says nothing about the suite; it is recorded, never offered as a "before". No rotation, no retention: a line a run.
 */
const StageRecordSchema = z.object({
  stage: z.string(),
  result: z.enum(['ok', 'failed', 'skipped', 'not run']),
  s: z.number().nullable(),
})
const VerifyRecordSchema = z.object({
  at: z.string(),
  tree: z.string(),
  resume: z.boolean(),
  ready: z.boolean(),
  total_s: z.number(),
  /** The summary's own start-time line, copied as printed (D-957) — or null when the integration stage did not run. */
  start_time: z.string().nullable(),
  stages: z.array(StageRecordSchema),
  /** The gate's refusals `--owner-go` overrode (GATE-1, D-1011) — absent on a run he did not have to say go for. */
  owner_go: z.array(z.string()).optional(),
  /** What the gate could not check, and why — MetaTrader closed, the connector down, a closed market (his Q1). */
  unchecked: z.array(z.string()).optional(),
})

export type StageRecord = z.infer<typeof StageRecordSchema>
export type VerifyRecord = z.infer<typeof VerifyRecordSchema>

export interface HistoryStore {
  /** The last complete run recorded, or null when there is none. */
  lastComplete(): VerifyRecord | null
  append(record: VerifyRecord): void
}

export function isComplete(record: VerifyRecord): boolean {
  return !record.resume && record.stages.length > 0 && record.stages.every((stage) => stage.result === 'ok' || stage.result === 'failed')
}

/** The summary's `before` line, in the stage lines' shape. Pure. */
export function beforeLine(before: VerifyRecord | null): string {
  const label = `  ${'before'.padEnd(12)} `
  if (before === null) return `${label}none recorded   — the next run compares itself with this one`
  const stages = before.stages.map((stage) => `${stage.stage} ${String(stage.s ?? 0)}s`).join(' · ')
  return `${label}${before.at.slice(0, 16).replace('T', ' ')}, tree ${before.tree.slice(0, 8)}${before.ready ? '' : ' (red)'}: ${stages} · total ${String(before.total_s)}s`
}

/** The summary's `total` line: this run's wall clock. Pure. */
export function totalLine(seconds: number): string {
  return `  ${'total'.padEnd(12)} ${`${String(seconds)}s`.padEnd(18)}   — this run, wall clock (recorded for the next run's "before")`
}

export function fileHistory(file: string): HistoryStore {
  return {
    lastComplete() {
      let text: string
      try {
        text = fs.readFileSync(file, 'utf8')
      } catch {
        return null
      }
      const lines = text.split('\n').filter((entry) => entry.trim() !== '')
      for (let at = lines.length - 1; at >= 0; at -= 1) {
        const record = parsed(lines[at] ?? '')
        if (record !== null && isComplete(record)) return record
      }
      return null
    },
    append(record) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.appendFileSync(file, `${JSON.stringify(record)}\n`)
    },
  }
}

/**
 * **Every record a history file holds, in order** — what `scripts\release.ps1` reads to refuse a commit whose own tree has
 * no green gate (DEPLOY-1, D-971). Damaged lines are passed over, as `lastComplete` passes them; never a throw.
 */
export function recordsIn(text: string): VerifyRecord[] {
  return text.split('\n').flatMap((line) => {
    if (line.trim() === '') return []
    const record = parsed(line)
    return record === null ? [] : [record]
  })
}

/** A line that is not a record — damaged, or from a shape this file no longer writes — is passed over, never a throw. */
function parsed(line: string): VerifyRecord | null {
  try {
    const result = VerifyRecordSchema.safeParse(JSON.parse(line))
    return result.success ? result.data : null
  } catch {
    return null
  }
}
