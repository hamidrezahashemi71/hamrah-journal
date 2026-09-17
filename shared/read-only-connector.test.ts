import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

import { connectorViolations, MT5_CLIENT_FILE } from './connector-guard.ts'
import { ROOT } from './source-files.ts'

/**
 * **Nothing in this repository can place an order** — the guard `SPEC.md` §2 names, built before any
 * connector code existed (D-234), and what it actually checks (D-236).
 *
 * It reads every file under `connector/` with the rules in `connector-guard.ts`. Its limits are that
 * module's: a token scan, not a syntax tree, and calls rather than fields. It was proven red on day 16
 * against four real files — an `order_send`, a `getattr`-built call, an `importlib` import and an
 * `eval` — each for its stated reason, before a single connector file was ported.
 *
 * **Green on an empty folder proves nothing**, which is why it was proven red, and why the connector,
 * once it exists, must be where this expects it (the floor below).
 */

const CONNECTOR = 'connector'

/** Caches and build metadata, all gitignored — compiled or generated from files that are scanned. */
const SKIPPED_DIRECTORIES = new Set(['__pycache__', '.pytest_cache', '.venv', 'venv'])
const isSkipped = (name: string): boolean => SKIPPED_DIRECTORIES.has(name) || name.endsWith('.egg-info')

/**
 * R7 — the file types the connector may hold. Anything else could carry code this scan cannot read: a
 * `.pth` runs at interpreter start, a `.pyd` is native, a notebook is JSON around code.
 */
const ALLOWED_EXTENSIONS = ['.py', '.md', '.toml', '.gitignore']

function everyFileUnder(directory: string): string[] {
  const found: string[] = []
  const walk = (absolute: string): void => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!isSkipped(entry.name)) walk(join(absolute, entry.name))
        continue
      }
      found.push(relative(ROOT, join(absolute, entry.name)).split(sep).join('/'))
    }
  }
  walk(join(ROOT, directory))
  return found
}

describe('the MetaTrader connector is read-only', () => {
  it('has a connector folder to scan', () => {
    expect(existsSync(join(ROOT, CONNECTOR)), `${CONNECTOR}/ is missing — the guard would scan nothing`).toBe(true)
  })

  const files = existsSync(join(ROOT, CONNECTOR)) ? everyFileUnder(CONNECTOR) : []

  it('holds only file types the scan can read (R7)', () => {
    const unreadable = files.filter((path) => !ALLOWED_EXTENSIONS.some((extension) => path.endsWith(extension)))
    expect(unreadable, 'R7: these files could carry code the token scan cannot read').toEqual([])
  })

  /**
   * **The floor** (day 16, with the port). Without it, a connector moved, renamed or emptied would leave this
   * guard scanning nothing and passing — the one way a green run here could mean nothing.
   */
  it('scans the connector where the rules expect it: one client file, the only one importing MetaTrader5', () => {
    const importers = files.filter(
      (path) => path.endsWith('.py') && /^import MetaTrader5 as mt5\b/m.test(readFileSync(join(ROOT, path), 'utf8')),
    )
    expect(importers).toEqual([MT5_CLIENT_FILE])
    expect(files.filter((path) => path.startsWith('connector/src/') && path.endsWith('.py')).length).toBeGreaterThanOrEqual(6)
  })

  it('calls nothing but the read-only allow-list, and cannot build a call by name (R1–R6)', () => {
    const violations = files
      .filter((path) => path.endsWith('.py'))
      .flatMap((path) => connectorViolations(path, readFileSync(join(ROOT, path), 'utf8')))
      .map((violation) => `${violation.path}:${String(violation.line)} ${violation.rule} ${violation.reason}`)
    expect(violations).toEqual([])
  })
})
