import fs from 'node:fs'
import path from 'node:path'

/**
 * **Every wait that took longer than 5 s, by spec and line** (FLAKY-4, his ruling of 2026-11-21, D-1062).
 *
 * The gate's `expect` timeout went from Playwright's default 5 s to 10 s (`playwright.config.ts`) after SEC-1's gate was
 * red five times on shard 2, each time on a different 5-s wait, on this machine's slow evening — and HEAD the same. The
 * longer wait must not hide the slowness it absorbs: every `expect` (and `expect.poll`) step over 5 s — a red at the old
 * default, unless it carries a longer timeout of its own — is named after every run, by the reporter
 * (`slow-waits-reporter.ts`) and in `pnpm verify`'s summary. Pure, but for the one file read.
 */
export const SLOW_WAIT_MS = 5_000

export interface SlowWait {
  /** `e2e/<spec>.ts:<line>`, forward slashes. */
  readonly where: string
  readonly ms: number
  readonly title: string
  readonly project: string
}

/** What the reporter is handed about a step — Playwright's `TestStep`, narrowed to what is read. */
export interface StepFacts {
  readonly category: string
  readonly duration: number
  readonly title: string
  readonly location?: { readonly file: string; readonly line: number } | undefined
}

export function slowWaitOf(step: StepFacts, project: string, root: string): SlowWait | null {
  if (step.category !== 'expect' || step.duration <= SLOW_WAIT_MS || step.location === undefined) return null
  const file = path.relative(root, step.location.file).split(path.sep).join('/')
  return { where: `${file}:${String(step.location.line)}`, ms: step.duration, title: step.title, project }
}

/** One line each, longest first: `e2e/x.spec.ts:143  7.2 s  [e2e] Expect "toHaveAttribute"`. */
export function slowWaitLines(waits: readonly SlowWait[]): string[] {
  return [...waits].sort((a, b) => b.ms - a.ms).map((wait) => `${wait.where}  ${(wait.ms / 1000).toFixed(1)} s  [${wait.project}] ${wait.title}`)
}

/** The reporter's file: missing, empty or unreadable is none — a shard that died before its end wrote nothing. */
export function readSlowWaits(file: string): SlowWait[] {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    return Array.isArray(parsed) ? (parsed as SlowWait[]) : []
  } catch {
    return []
  }
}
