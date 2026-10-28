import { useEffect } from 'react'

import { useResource } from '../../app/useResource.ts'
import { readGuardSettings, RULES_CHANGED } from '../live-guard/api.ts'
import { survivalOf } from './surviveText.ts'

/**
 * **R32's survival risk of an account, as stored** (SURVIVE-1 §2, D-777) — what the account editor's risk-per-trade row
 * warns against in place. Read again when any form saves (`RULES_CHANGED`). Null while R32 is off, for an account not
 * yet created, or while the read is on its way: no warning is guessed.
 */
export function useSurvivalBp(accountId: string | null): number | null {
  const read = useResource(async (signal) => (accountId === null ? null : survivalOf(await readGuardSettings(accountId, signal))), [accountId])
  const { reload } = read
  useEffect(() => {
    window.addEventListener(RULES_CHANGED, reload)
    return () => { window.removeEventListener(RULES_CHANGED, reload) }
  }, [reload])
  return read.data ?? null
}
