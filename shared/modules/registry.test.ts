import { readdirSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { PRICE_EA_VERSION } from '../executor/cancel-conditions.ts'
import { EXECUTOR_EA, PREP_INDICATOR } from './artifacts.ts'
import { ARTIFACT_IDS } from './manifest.ts'
import { AREA_IDS, MANIFESTS, manifestOf, type AreaId } from './registry.ts'

/**
 * **The registry is whole, and only `scan` in it is switchable** (MOD-1, D-1057; SCAN-1, D-1192). A conversion session changes
 * a `kind`, an entitlement or a consent on purpose — and this test with it.
 */
describe('the module registry', () => {
  it('has one manifest per area, its id its own, and one file per area in areas/', () => {
    expect(new Set(AREA_IDS).size).toBe(AREA_IDS.length)
    for (const id of AREA_IDS) expect(manifestOf(id).id, id).toBe(id)
    expect(MANIFESTS.map((one) => one.id)).toEqual([...AREA_IDS])
    const files = readdirSync(new URL('./areas', import.meta.url)).map((name) => name.replace(/\.ts$/, '')).sort()
    expect(files).toEqual([...AREA_IDS].sort())
  })

  it('every area is core, for every plan, with no consent asked — but the market snapshot, the first module, which asks one', () => {
    expect(Object.fromEntries(MANIFESTS.map((one) => [one.id, one.kind]))).toEqual(Object.fromEntries(AREA_IDS.map((id) => [id, id === 'scan' ? 'module' : 'core'])))
    expect(MANIFESTS.filter((one) => one.entitlement !== null).map((one) => one.id)).toEqual([])
    expect(MANIFESTS.filter((one) => one.consent !== null).map((one) => [one.id, one.consent])).toEqual([['scan', { id: 'scan', version: 1 }]])
    expect(manifestOf('scan')).toMatchObject({ requires: ['metatrader'], egress: [], secrets: [], tables: ['scan_accounts', 'plan_door_accounts', 'outside_cards', 'plan_inbox'], external: [] })
  })

  it('requires only registered areas, never itself, and has no cycle', () => {
    const known = new Set<string>(AREA_IDS)
    for (const one of MANIFESTS) {
      expect(one.requires.filter((id) => !known.has(id)), one.id).toEqual([])
      expect(one.requires, one.id).not.toContain(one.id)
    }
    const visiting = new Set<AreaId>()
    const done = new Set<AreaId>()
    const visit = (id: AreaId, path: readonly AreaId[]): void => {
      if (done.has(id)) return
      if (visiting.has(id)) throw new Error(`a cycle: ${[...path, id].join(' → ')}`)
      visiting.add(id)
      for (const next of manifestOf(id).requires) visit(next, [...path, id])
      visiting.delete(id)
      done.add(id)
    }
    for (const id of AREA_IDS) visit(id, [])
  })

  it('names each external artifact once, the same object wherever it is needed', () => {
    const seen = new Map<string, unknown>()
    for (const one of MANIFESTS) {
      for (const artifact of one.external) {
        expect(ARTIFACT_IDS, one.id).toContain(artifact.id)
        expect(seen.get(artifact.id) ?? artifact, artifact.id).toBe(artifact)
        seen.set(artifact.id, artifact)
      }
    }
  })

  it('says the executor EA’s minimum the journal checks: the version below which a price condition is refused', () => {
    const [major, minor] = (EXECUTOR_EA.minimum ?? '').split('.').map(Number)
    expect([major, minor]).toEqual([...PRICE_EA_VERSION])
    expect(manifestOf('executor').external).toContain(EXECUTOR_EA)
  })

  it('says the prep indicator’s minimum: the version its source declares and its status file says (CHART-1, 1.03)', () => {
    const source = readFileSync(new URL('../../indicator/HamrahPrep.mq5', import.meta.url), 'utf8')
    expect(source).toContain(`#property version   "${PREP_INDICATOR.minimum ?? ''}"`)
    expect(source).toContain(`const string PREP_VERSION = "${PREP_INDICATOR.minimum ?? ''}";`)
    expect(PREP_INDICATOR.heartbeat).toBe('prep-status')
    expect(manifestOf('chart-lines').external).toContain(PREP_INDICATOR)
  })
})
