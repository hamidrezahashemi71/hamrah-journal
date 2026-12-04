import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { askReadNow } from './api.ts'
import type { ReadState } from './freshness.ts'
import { againFor, IDLE, pressSays, type Again, type Press } from './readAgain.ts'

/**
 * **«خواندن دوباره» on the page** (GUARD-READ-1 G2, D-1148) — held once per day panel by `MtReadScope`, beside the read it
 * makes current: the press, its answer, and what it says (`pressSays`), stepped by the ONE timer's clock (`nowPerf`). Null
 * while there is no read of this account to read again — MetaTrader not answering, the guard on another account, starting
 * or off: the route would refuse, and the line already says why.
 *
 * A press while one is on its way sends nothing more; a press after it was answered asks again (the guard joins an ask
 * still waiting). The status in hand when the answer comes is kept beside it: only a later one can say "read" (B1).
 */
export function useReadAgain(accountId: string, status: GuardStatus | null, read: ReadState, nowPerf: number): Again | null {
  const [press, setPress] = useState<Press>(IDLE)
  const latest = useRef(status)
  useLayoutEffect(() => {
    latest.current = status
  })
  const sending = press.state === 'sending' && press.accountId === accountId
  const ask = useCallback(() => {
    if (sending) return
    const atPerf = performance.now()
    setPress({ state: 'sending', accountId, atPerf })
    void askReadNow(accountId).then((asked) => {
      const answered: Press = asked === null ? { state: 'refused', accountId, atPerf } : { state: 'asked', accountId, atPerf, asked, before: latest.current }
      // Only this press's own answer: a press made since (another account's) is not overwritten by it.
      setPress((was) => (was.state === 'sending' && was.accountId === accountId && was.atPerf === atPerf ? answered : was))
    })
  }, [accountId, sending])
  return againFor(read, pressSays(press, status, accountId, nowPerf), ask)
}
