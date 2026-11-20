import { useEffect } from 'react'

import { pingLapseHold } from './api.ts'

/** Seven pings within the server's two and a half minutes (`HOLD_MS`) — two even when a hidden tab's timers wake once a minute. */
export const PING_MS = 20_000

/**
 * **While this is on screen, the plan is held** (UX-11 item 14 (iv), D-1037): a ping at once and every 20 s, from the
 * plan's edit form and its send dialog. Null holds nothing. No re-read, no toast — it is his screen telling the server,
 * nothing he pressed; a ping that fails is left unsaid (the hold outlives several lost pings).
 */
export function useLapseHold(cardId: string | null): void {
  useEffect(() => {
    if (cardId === null) return undefined
    const ping = (): void => { pingLapseHold(cardId).catch(() => undefined) }
    ping()
    const timer = window.setInterval(ping, PING_MS)
    return () => { window.clearInterval(timer) }
  }, [cardId])
}

/** The same, as a part to place beside a form that knows nothing of the rule — it draws nothing. */
export function LapseHold({ cardId }: { readonly cardId: string }) {
  useLapseHold(cardId)
  return null
}
