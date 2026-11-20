import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { cruise } from 'dependency-cruiser'
import extractTSConfig from 'dependency-cruiser/config-utl/extract-ts-config'
import { z } from 'zod'

import { compare, violationsOf, type Baseline, type Verdict, type Violation } from './imports-ratchet.ts'
import { CRUISED, cruiseOptions, RULE_NAMES, TS_CONFIG } from './imports-rules.ts'

/**
 * **`pnpm imports` — the gate's import ratchet** (MOD-0, D-1054): dependency-cruiser over `client server shared` with the
 * five rules of `imports-rules.ts`, judged against `imports.baseline.json` by `imports-ratchet.ts`. Exit 1 on an edge
 * the baseline does not hold, and only then. A stage of `pnpm verify` between lint and the unit tests; not part of
 * `verify:fast` (scope-warden, MOD-0).
 */
const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
export const BASELINE_FILE = fileURLToPath(new URL('./imports.baseline.json', import.meta.url))

const BaselineFileSchema = z.object({
  recorded: z.string(),
  rules: z.object(Object.fromEntries(RULE_NAMES.map((rule) => [rule, z.array(z.string())])) as Record<(typeof RULE_NAMES)[number], z.ZodArray<z.ZodString>>).strict(),
})

export function readBaseline(file: string = BASELINE_FILE): Baseline {
  return BaselineFileSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8'))).rules
}

/** The cruise, from the repository root whatever the caller's folder — its paths are the baseline's keys. */
export async function cruiseViolations(): Promise<Violation[]> {
  process.chdir(REPO_ROOT)
  const result = await cruise([...CRUISED], cruiseOptions(), {}, { tsConfig: extractTSConfig(path.join(REPO_ROOT, TS_CONFIG)) })
  if (typeof result.output === 'string') throw new Error('dependency-cruiser answered text, not a result')
  return violationsOf(result.output.summary.violations)
}

const pad = (text: string | number, width: number): string => String(text).padEnd(width)

export function report(verdict: Verdict, seconds: number): string[] {
  const lines = [`imports — ${pad('rule', 26)} ${pad('recorded', 9)} ${pad('now', 6)} ${pad('new', 5)} gone`]
  for (const rule of RULE_NAMES) {
    const { recorded, now } = verdict.counts[rule]
    const added = verdict.added.filter((violation) => violation.rule === rule).length
    const gone = verdict.gone.filter((violation) => violation.rule === rule).length
    lines.push(`          ${pad(rule, 26)} ${pad(recorded, 9)} ${pad(now, 6)} ${pad(added, 5)} ${String(gone)}`)
  }
  if (verdict.gone.length > 0) {
    lines.push('', `imports — ${String(verdict.gone.length)} recorded edge(s) no longer found: a debt paid, never a failure.`)
    lines.push(`  Take each line out of ${path.relative(REPO_ROOT, BASELINE_FILE)} (the file may only shrink):`)
    for (const { rule, from, to } of verdict.gone) lines.push(`  gone  ${rule}  ${from} -> ${to}`)
  }
  if (verdict.added.length > 0) {
    lines.push('', `imports — ${String(verdict.added.length)} NEW edge(s) across a boundary. Each fails the gate:`)
    for (const { rule, from, to } of verdict.added) lines.push(`  NEW   ${rule}  ${from} -> ${to}`)
    lines.push(
      '  Import a feature through its index.ts; keep core from a module (a registry or a slot, spec §3 rule 5); move what',
      '  both sides need to shared/; break the cycle. The baseline is never widened (D-1054).',
    )
  }
  lines.push('', `imports — ${verdict.added.length === 0 ? 'green' : 'RED'} in ${String(seconds)} s`)
  return lines
}

async function main(): Promise<void> {
  const started = Date.now()
  const verdict = compare(readBaseline(), await cruiseViolations())
  for (const line of report(verdict, Math.round((Date.now() - started) / 100) / 10)) console.log(line)
  if (verdict.added.length > 0) process.exitCode = 1
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
