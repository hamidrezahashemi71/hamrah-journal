import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { liveRootOf } from './layout.ts'

/**
 * **Which checkout `install-startup.ps1` starts his journal and connector from** (DEPLOY-1, D-969).
 *
 * The script's own function, `Resolve-ServingCheckout`, is lifted out of it by PowerShell's parser and run alone, on
 * folders laid out in a temp root — **nothing else of the script runs**: no shortcut, no stop, no start, no port. Its
 * body acts on his real services; this never evaluates it.
 */
const SCRIPT = fileURLToPath(new URL('../../scripts/install-startup.ps1', import.meta.url))
let root: string
let probe: string

const PROBE = [
  'param([string]$Script, [string]$ScriptsDir)',
  "$ErrorActionPreference = 'Stop'",
  '$ast = [System.Management.Automation.Language.Parser]::ParseFile($Script, [ref]$null, [ref]$null)',
  "$found = $ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Resolve-ServingCheckout' }, $true)",
  "if ($found.Count -ne 1) { throw 'install-startup.ps1 must define Resolve-ServingCheckout exactly once' }",
  '. ([scriptblock]::Create($found[0].Extent.Text))',
  '(Resolve-ServingCheckout -ScriptsDir $ScriptsDir).Root',
].join('\r\n')

function servingFrom(scriptsDir: string): string {
  const run = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', probe, '-Script', SCRIPT, '-ScriptsDir', scriptsDir], { encoding: 'utf8' })
  if (run.status !== 0) throw new Error(`the probe failed: ${run.stderr}`)
  return run.stdout.trim()
}

const checkout = (name: string, live: boolean): string => {
  const scripts = path.join(root, name, 'scripts')
  fs.mkdirSync(scripts, { recursive: true })
  if (live) fs.writeFileSync(path.join(root, name, 'live.json'), '{}')
  return scripts
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-serving-'))
  probe = path.join(root, 'probe.ps1')
  fs.writeFileSync(probe, PROBE)
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe.runIf(process.platform === 'win32')('install-startup.ps1 — which checkout serves', () => {
  it('before any release: the checkout it is run from, as always', () => {
    const dev = checkout('alone', false)
    expect(servingFrom(dev)).toBe(path.dirname(dev))
  }, 30_000)

  it('after a release: the sibling hamrah-live, from the development tree too — the same folder release.ps1 uses', () => {
    const dev = checkout('hamrah-journal', false)
    checkout('hamrah-live', true)
    expect(servingFrom(dev)).toBe(path.join(root, 'hamrah-live'))
    expect(servingFrom(dev)).toBe(liveRootOf(path.dirname(dev)))
    expect(servingFrom(path.join(root, 'hamrah-live', 'scripts'))).toBe(path.join(root, 'hamrah-live'))
  }, 30_000)

  it('a hamrah-live without live.json — a setup never finished, or set aside on the way back — is not the live one', () => {
    fs.renameSync(path.join(root, 'hamrah-live', 'live.json'), path.join(root, 'hamrah-live', 'live.json.off'))
    const dev = path.join(root, 'hamrah-journal', 'scripts')
    expect(servingFrom(dev)).toBe(path.join(root, 'hamrah-journal'))
  }, 30_000)
})
