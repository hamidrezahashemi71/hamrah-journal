import type { ReactNode } from 'react'

import { bpText, tenthsText } from '../../../shared/live-guard/prop.ts'
import type { Challenge } from '../../../shared/prop-challenge/challenge.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'

const MISSING = '?'

/** Tenths of a percent, signed — a loss with its minus, a gain with its plus, nothing as 0.0. */
const signedTenths = (tenths: number | null): string =>
  tenths === null ? MISSING : `${tenths < 0 ? '−' : tenths > 0 ? '+' : ''}${tenthsText(tenths)}`

/**
 * **The header's challenge line, as its parts** (PROP-2, D-677): the phase, the target, what is reached, the trading
 * days, and the total drawdown when R31 is set. Pure. `hidden` is G8's veil (D-667): what is reached is the balance's
 * own progress, so it reads «••••» with the balance — the days, the target and the drawdown are not money, and stay.
 */
export function challengeParts(challenge: Challenge, words: Words<typeof en>, hidden: string | null): ReactNode[] {
  return [
    words.phase[challenge.phase],
    ...(challenge.target_bp === null ? [] : [words.target(bpText(challenge.target_bp))]),
    words.reached(hidden ?? signedTenths(challenge.reached_tenths)),
    words.days(String(challenge.trading_days), challenge.min_days === null ? null : String(challenge.min_days)),
    ...(challenge.total_dd === null ? [] : [words.total(challenge.total_dd.used_tenths === null ? MISSING : tenthsText(challenge.total_dd.used_tenths), bpText(challenge.total_dd.limit_bp))]),
  ]
}
