import type { ReactNode } from 'react'

import type { Words } from '../../app/locale/words.ts'
import { formatLots } from '../cards/risk/format.ts'
import type { CeilingCaps } from './ceilingCap.ts'
import type en from './locale/en.ts'

/**
 * **«سقف حاکم: افت روزانهٔ پراپ — 250.00 جا — حداکثر 0.25 لات»** (PROP-2, D-678) — the binding cap's line and, when a
 * ceiling's room is not known, that it capped nothing. Said the same way by the sizing panel and by «افزودن بعدی», as
 * PROP-1's open-risk line is (`openRiskCap.ts`). Empty when no ceiling is set.
 */
export function ceilingCapLines(caps: CeilingCaps | null | undefined, words: Words<typeof en>, money: (minor: number) => string): { key: string; text: ReactNode }[] {
  if (caps === null || caps === undefined) return []
  const { binding } = caps
  return [
    ...(binding === null ? [] : [{
      key: 'ceiling-cap',
      text: binding.volume_lots_hundredths === null || binding.volume_lots_hundredths === 0
        ? words.bindingCap(words.capName[binding.key], money(binding.room_minor))
        : words.bindingCapLots(words.capName[binding.key], money(binding.room_minor), formatLots(binding.volume_lots_hundredths)),
    }]),
    ...(caps.unknown.length === 0 ? [] : [{ key: 'ceiling-unknown', text: words.capUnknown(caps.unknown.map((key) => words.capName[key]).join(' · ')) }]),
  ]
}
