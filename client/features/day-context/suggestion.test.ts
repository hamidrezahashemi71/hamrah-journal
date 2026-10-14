import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { weightOf } from '../live-guard/settings/guardSettingsText.ts'
import { suggestionsToOffer } from './suggestionsToOffer.ts'

/**
 * **«پیشنهاد از آمار» only fills a box, and never saves** (CTX-1 item 6; scope-warden's redirect, D-563). Applied by
 * him, by the form's own save, never by this: the button's source names nothing that sends, and what it offers is only
 * a bucket his trades have answered.
 *
 * Red-proofs, each against this file alone (two): `saveGuardSettings` named in `SuggestionButtons.tsx`; the gate's
 * `offered` not asked — each turned a case below red.
 */
const at = (offered: boolean, suggested_bp: number | null, n_bucket = 20) => ({ suggested_bp, n_bucket, n_with: 20, offered })

describe('what is offered', () => {
  it('offers a bucket at the gate with a weight, and its box', () => {
    expect(suggestionsToOffer({ RANGE: at(true, 4_230), AGAINST: at(false, 2_000, 19) })).toEqual([{ box: 'ctxRange', bucket: 'RANGE', bp: 4_230, n: 20 }])
  })
  it('offers nothing below the gate, nothing without a weight, and nothing before the read', () => {
    expect(suggestionsToOffer({ RANGE: at(false, 4_230, 19), AGAINST: at(false, null) })).toEqual([])
    expect(suggestionsToOffer(null)).toEqual([])
  })
  it('fills the box with the weight as the form would show it — floored to a hundredth, as it would be saved', () => {
    expect(weightOf(4_230)).toBe('0.42')
  })
})

describe('the button', () => {
  it('names nothing that sends, saves or stores', () => {
    const sources = ['SuggestionButtons.tsx', 'suggestionsToOffer.ts'].map((file) => readFileSync(join(import.meta.dirname, file), 'utf8'))
    for (const source of sources) {
      expect(source).not.toMatch(/\bsave[A-Z]\w*|live-guard\/api\.ts|\$post|\$put|\$patch|\$delete|\bfetch\s*\(|localStorage|sessionStorage/)
    }
  })
})
