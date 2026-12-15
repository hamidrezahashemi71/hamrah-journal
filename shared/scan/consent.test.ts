import { describe, expect, it } from 'vitest'

import { manifestOf } from '../modules/registry.ts'
import { SCAN_CONSENT_VERSION } from './consent.ts'

/** **The consent's version is one number** (SCAN-1, D-1193): the module's constant and the manifest's literal agree. */
describe('the switch’s consent version', () => {
  it('is the manifest’s', () => {
    expect(manifestOf('scan').consent).toEqual({ id: 'scan', version: SCAN_CONSENT_VERSION })
  })
})
