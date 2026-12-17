import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { RiskFrame } from '../../../../shared/schemas/risk-frame.ts'
import { announced } from '../../../app/dayChanged.ts'
import { api } from '../../../app/rpc.ts'
import { unwrap } from '../../../app/useResource.ts'

/**
 * «ریسک هر نماد»'s two requests (RISK-FRAME-1, D-1207), through the typed client (D-007): the account's instruments — their
 * frames with them — and one symbol's frame written.
 */
export async function readFrames(accountId: string, signal: AbortSignal): Promise<Instrument[]> {
  return unwrap<Instrument[]>(await api.api.accounts[':id'].instruments.$get({ param: { id: accountId } }, { init: { signal } }))
}

/**
 * Written on «ذخیره» only, and said on the write bus once answered (D-845): the day view's instruments carry the frame — the
 * plan form's default and its ceiling, «پنل»'s sizing read it.
 */
export async function saveFrame(accountId: string, symbol: string, frame: RiskFrame): Promise<Instrument> {
  return announced(unwrap<Instrument>(await api.api.accounts[':id'].instruments[':symbol']['risk-frame'].$put({ param: { id: accountId, symbol }, json: frame })))
}
