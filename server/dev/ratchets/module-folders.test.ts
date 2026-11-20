import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { AREA_IDS } from '../../../shared/modules/registry.ts'
import { ROOT } from '../../../shared/source-files.ts'
import { areaOf, DEV_FOLDERS, MODULE_FOLDERS, MODULE_IDS, modulePathPattern, notCorePathPattern } from './module-folders.ts'

/**
 * **The module map is true of the tree** (MOD-0, D-1054). Both ratchets read it, so a stale or overlapping prefix would
 * turn every later result into noise — a module that moved would leave its files counted as core, and a prefix two
 * modules share would hide a core → module edge behind the first one listed.
 */
const PREFIXES = MODULE_IDS.flatMap((id) => MODULE_FOLDERS[id].map((prefix) => ({ id, prefix })))

function matchesOnDisk(prefix: string): boolean {
  if (prefix.endsWith('/')) return existsSync(join(ROOT, prefix)) && statSync(join(ROOT, prefix)).isDirectory()
  const folder = join(ROOT, dirname(prefix))
  const stem = prefix.slice(prefix.lastIndexOf('/') + 1)
  return existsSync(folder) && readdirSync(folder).some((name) => name.startsWith(stem))
}

describe('the module map', () => {
  it('names only folders and file stems that exist', () => {
    for (const { id, prefix } of PREFIXES) expect(matchesOnDisk(prefix), `${id}: ${prefix}`).toBe(true)
    for (const prefix of DEV_FOLDERS) expect(matchesOnDisk(prefix), `dev: ${prefix}`).toBe(true)
  })

  it('never lets one prefix claim another module’s files', () => {
    for (const a of PREFIXES) {
      for (const b of PREFIXES) {
        if (a === b) continue
        expect(b.prefix.startsWith(a.prefix), `${a.id} ${a.prefix} also claims ${b.id} ${b.prefix}`).toBe(false)
      }
      for (const dev of DEV_FOLDERS) expect(a.prefix.startsWith(dev) || dev.startsWith(a.prefix), `${a.prefix} overlaps dev`).toBe(false)
    }
  })

  it('reads each area the way the spec’s §2 says', () => {
    expect(areaOf('server/executor/service.ts')).toBe('executor')
    expect(areaOf('server/live/telegram-text.ts')).toBe('telegram')
    expect(areaOf('server/live/mount.ts')).toBe('core')
    expect(areaOf('client/features/settings/telegram/TelegramBlock.tsx')).toBe('telegram')
    expect(areaOf('client/features/settings/registry.ts')).toBe('core')
    expect(areaOf('client/features/sim-switch/ModeSwitch.tsx')).toBe('sim')
    expect(areaOf('client/features/simulated/x.ts')).toBe('core')
    expect(areaOf('server/domain/ai/morning-prep.ts')).toBe('ai')
    expect(areaOf('server/dev/verify.ts')).toBe('dev')
    expect(areaOf('client/features/cards/CardList.tsx')).toBe('core')
  })

  it('names only areas the module registry has — one list of ids (MOD-1, D-1057)', () => {
    expect(MODULE_IDS.filter((id) => !(AREA_IDS as readonly string[]).includes(id))).toEqual([])
  })

  it('gives dependency-cruiser patterns that agree with areaOf', () => {
    const module = new RegExp(modulePathPattern(), 'u')
    const notCore = new RegExp(notCorePathPattern(), 'u')
    for (const path of ['server/executor/a.ts', 'server/live/telegram.ts', 'shared/breakout/levels.ts', 'server/dev/verify.ts', 'server/live/mount.ts', 'client/features/simulated/x.ts']) {
      const area = areaOf(path)
      expect(module.test(path), path).toBe(area !== 'core' && area !== 'dev')
      expect(notCore.test(path), path).toBe(area !== 'core')
    }
  })
})
