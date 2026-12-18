import { useSyncExternalStore } from 'react'

/**
 * **«دیالوگ ارسال را برای این پلن باز کن»** (FAST-PLAN-1, D-1211) — one small request from core to whatever draws a plan's send
 * button, so the fast plan's last press opens the send dialog without core importing the executor (MOD-0: a core file never
 * imports a module).
 *
 * It **asks for a dialog and nothing more**: no order is in it, no gate, no confirm — the dialog that opens is the one his own
 * press on the card opens, and «ارسال» in it stays his (E-1). One request at a time, taken once; a card that never takes it —
 * hidden by a filter, the account's switch unread — lets it lapse, and the asker then says where the press is.
 */

/** How long a request waits for its card: the create's own re-read of the day, with room for a slow one — never a surprise minutes later. */
export const SEND_REQUEST_MS = 8_000

let waiting: { readonly cardId: string; readonly timer: ReturnType<typeof setTimeout> } | null = null
const listeners = new Set<() => void>()

function put(next: typeof waiting): void {
  if (waiting !== null) clearTimeout(waiting.timer)
  waiting = next
  for (const listener of listeners) listener()
}

/** Ask for the send dialog of this card; `lapsed` runs once if nothing took the request in time. A newer request replaces an older one, silently. */
export function requestSend(cardId: string, lapsed: () => void): void {
  put({ cardId, timer: setTimeout(() => { put(null); lapsed() }, SEND_REQUEST_MS) })
}

export const isSendRequested = (cardId: string): boolean => waiting?.cardId === cardId

/** Take the request for this card — true once, for the first that asks: a card drawn twice opens one dialog. */
export function takeSendRequest(cardId: string): boolean {
  if (!isSendRequested(cardId)) return false
  put(null)
  return true
}

const subscribe = (onChange: () => void): (() => void) => {
  listeners.add(onChange)
  return () => { listeners.delete(onChange) }
}

export function useSendRequested(cardId: string): boolean {
  return useSyncExternalStore(subscribe, () => isSendRequested(cardId), () => false)
}
