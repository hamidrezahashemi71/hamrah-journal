import { describe, expect, it } from 'vitest'

import { foldForMatch } from '../../../shared/search/fold.ts'
import { latinDigits } from './figures.ts'

/**
 * **The search's fold and the AI parser read digits alike** (SEARCH-1 D2; D-1174). Two functions, one reading: every
 * Persian and Arabic-Indic digit, and «٫», is the same Latin character in both. `latinDigits` stays the parser's — the fold
 * is the searches' — and this keeps them from drifting apart. Here, beside the parser, so `shared/` never imports `server/`.
 */
describe('the fold and latinDigits', () => {
  it('agree on every digit and on the decimal sign', () => {
    const local = [
      ...Array.from({ length: 10 }, (_unused, digit) => 0x06f0 + digit),
      ...Array.from({ length: 10 }, (_unused, digit) => 0x0660 + digit),
      0x066b,
    ].map((code) => String.fromCodePoint(code))
    for (const sign of local) expect(foldForMatch(sign), `U+${sign.charCodeAt(0).toString(16)}`).toBe(latinDigits(sign))
    expect(foldForMatch('۱۲۳٫۴۵')).toBe(latinDigits('۱۲۳٫۴۵'))
  })
})
