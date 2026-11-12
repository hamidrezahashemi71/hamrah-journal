import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

/**
 * **A fresh checkout installs with no compiler** (DEPLOY-1b, D-974). better-sqlite3 ships its binaries (`prebuilds/`,
 * which `lib/binding.js` loads first) but also a `binding.gyp`, and pnpm 10 runs `node-gyp rebuild` for a package with
 * one whenever it is allowed to build — this machine has no node-gyp, so `release.ps1`'s first install exited 1 at the
 * cut-over. Listing it in `ignoredBuiltDependencies` keeps that compile from ever running, without a warning.
 */
describe('package.json pnpm builds', () => {
  it('never asks pnpm to compile better-sqlite3 — the prebuilt binary is the one the journal loads', () => {
    const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { pnpm?: { onlyBuiltDependencies?: string[]; ignoredBuiltDependencies?: string[] } }
    expect(pkg.pnpm?.onlyBuiltDependencies ?? []).not.toContain('better-sqlite3')
    expect(pkg.pnpm?.ignoredBuiltDependencies ?? []).toContain('better-sqlite3')
  })
})
