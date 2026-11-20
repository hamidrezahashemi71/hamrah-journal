import fs from 'node:fs'
import path from 'node:path'

import { DEFAULT_SHARDS } from './test-ports.ts'

/**
 * **A stage's pass, written down against the exact tree it passed on** (VERIFY-RETRY, D-691).
 *
 * One file, `{ tree, stages }`, holding the passes of **one tree only**. The hash is the whole key: change any
 * file and the hash changes, the old tree's passes are not looked at, and the next pass overwrites them —
 * there is no invalidation step that could be forgotten, and nothing is ever deleted (one caller removes files,
 * `permanent-delete.test.ts`). The file lives under `node_modules/.cache`, which git ignores (so a pass never
 * moves the hash it is keyed by) and Playwright does not empty (as it does `test-results/` on every run).
 */
/** `imports` is MOD-0's import ratchet (D-1054): whole-tree and seconds long, so it runs before the unit tests. */
export const CHAIN = ['typecheck', 'lint', 'imports', 'unit', 'integration'] as const
export type Stage = (typeof CHAIN)[number] | `e2e-s${number}`

/** Each e2e shard is its own stage, so a resume re-runs only the shard that was red. */
export const e2eStage = (shard: number): Stage => `e2e-s${String(shard)}` as `e2e-s${number}`

export function allStages(shards: number = DEFAULT_SHARDS): Stage[] {
  return [...CHAIN, ...Array.from({ length: shards }, (_unused, offset) => e2eStage(offset + 1))]
}

export interface MarkerStore {
  passed(tree: string): ReadonlySet<string>
  record(tree: string, stage: Stage): void
}

const TREE = /^[0-9a-f]{40,64}$/

interface Passes {
  readonly tree: string
  readonly stages: readonly string[]
}

export function fileMarkers(file: string): MarkerStore {
  const read = (): Passes | null => {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Passes>
      return typeof parsed.tree === 'string' && Array.isArray(parsed.stages) ? { tree: parsed.tree, stages: parsed.stages } : null
    } catch {
      // Missing or damaged: no pass is trusted, so every stage runs. Never the reverse.
      return null
    }
  }
  const checked = (tree: string): string => {
    if (!TREE.test(tree)) throw new Error(`not a tree hash: ${JSON.stringify(tree)}`)
    return tree
  }

  return {
    passed(tree) {
      checked(tree)
      const passes = read()
      return new Set(passes !== null && passes.tree === tree ? passes.stages : [])
    },
    record(tree, stage) {
      checked(tree)
      const passes = read()
      const kept = passes !== null && passes.tree === tree ? passes.stages.filter((name) => name !== stage) : []
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, `${JSON.stringify({ tree, stages: [...kept, stage], recorded_at: new Date().toISOString() }, null, 2)}\n`)
    },
  }
}

/** Which stages this run executes: all of them, or — with `--resume` — those with no pass for this tree. */
export function stagesToRun(all: readonly Stage[], passed: ReadonlySet<string>, resume: boolean): Stage[] {
  return resume ? all.filter((stage) => !passed.has(stage)) : [...all]
}
