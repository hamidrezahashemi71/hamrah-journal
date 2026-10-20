import type { ReactNode } from 'react'

import type { Words } from '../../app/locale/words.ts'
import { formatLots } from '../cards/risk/format.ts'
import type en from './locale/en.ts'
import type { OpenRiskCap } from './sizingAnswer.ts'

/**
 * **«حد ریسک باز: 400.00 جا — حداکثر 0.35 لات»** (PROP-1, D-649) — the cap's one line, said the same way by the sizing
 * panel and by «افزودن بعدی», as the allowed risk is. The lots only once the entry and the stop are typed.
 */
export function openRiskCapText(cap: OpenRiskCap, words: Words<typeof en>, money: (minor: number) => string): ReactNode {
  return cap.volume_lots_hundredths === null
    ? words.openRiskCap(money(cap.room_minor))
    : words.openRiskCapLots(money(cap.room_minor), formatLots(cap.volume_lots_hundredths))
}
