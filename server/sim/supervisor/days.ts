import { spawn } from 'node:child_process'
import { randomInt } from 'node:crypto'
import fs from 'node:fs'

import { ROOT } from '../../../shared/source-files.ts'
import { RUN_PY, replayPython } from '../replay-process.ts'

/**
 * **The days a bar file holds, as the replay reads it** (SIM-3 item 3, D-754): `run.py --list-days`, so the calendar
 * offers exactly the days the replay will play — one parser for the file (D-729), never a second one here. A year of
 * M1 bars takes the replay a few seconds, so the answer is kept per file and remembered until the file changes (its
 * size or its time). A file the replay refuses gives its sentence, by its line.
 */
export interface BarDays {
  readonly days: readonly string[] | null
  readonly error: string | null
}

export type DayLister = (bars: string, digits: number) => Promise<BarDays>

function runListDays(bars: string, digits: number, env: NodeJS.ProcessEnv): Promise<BarDays> {
  return new Promise((resolve) => {
    const child = spawn(replayPython(env), ['-I', RUN_PY, '--list-days', bars, '--digits', String(digits)], {
      cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    })
    let out = ''
    let err = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => { out += chunk })
    child.stderr.on('data', (chunk: string) => { err += chunk })
    child.once('error', (cause) => { resolve({ days: null, error: cause.message }) })
    child.once('close', (code) => {
      if (code !== 0) return void resolve({ days: null, error: err.trim() || `the replay exited with ${String(code)}` })
      try {
        const parsed = JSON.parse(out) as { days?: unknown }
        const days = Array.isArray(parsed.days) ? parsed.days.filter((day): day is string => typeof day === 'string') : null
        resolve(days === null ? { days: null, error: `the replay said ${out.trim()}` } : { days, error: null })
      } catch {
        resolve({ days: null, error: `the replay said ${out.trim()}` })
      }
    })
  })
}

export function createDayLister(env: NodeJS.ProcessEnv): DayLister {
  const known = new Map<string, Promise<BarDays>>()
  return (bars, digits) => {
    let key: string
    try {
      const stat = fs.statSync(bars)
      key = `${bars}|${String(digits)}|${String(stat.size)}|${String(stat.mtimeMs)}`
    } catch {
      return Promise.resolve({ days: null, error: `there is no file at ${bars}` })
    }
    const cached = known.get(key)
    if (cached !== undefined) return cached
    const listing = runListDays(bars, digits, env)
    known.clear() // one file at a time: the last one asked for
    known.set(key, listing)
    return listing
  }
}

/** A day of the file other than the one just played, at random — or the only day, when the file holds one. */
export function randomOtherDay(days: readonly string[], current: string | null, pick: (count: number) => number = randomInt): string | null {
  const others = days.filter((day) => day !== current)
  const from = others.length > 0 ? others : days
  return from.length === 0 ? null : (from[pick(from.length)] ?? null)
}
