import { hc } from 'hono/client'
import { z } from 'zod'

import type { scanRoutes } from '../../../server/scan/routes.ts'
import { SCAN_REFUSALS, type ScanPressInput, type ScanSwitchView } from '../../../shared/scan/switch.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **The switch of «تصویر بازار», read and pressed** (SCAN-1 commit 5, D-1195) — the module's two routes (`server/scan/routes.ts`,
 * commit 4), typed from them (D-007). Read on open; a press writes this account's switch and nothing else.
 *
 * A refused ON press answers 409 with its code alone — `{ refused }`, no sentence — so it is read here, never through
 * `unwrap` (which would say only the status): the page says each in his words.
 */
const scan = hc<ReturnType<typeof scanRoutes>>('/api/scan')

export type ScanRefusal = (typeof SCAN_REFUSALS)[number]

export type PressAnswer =
  | { readonly state: 'stored'; readonly view: ScanSwitchView }
  | { readonly state: 'refused'; readonly refused: ScanRefusal }

const RefusalSchema = z.object({ refused: z.enum(SCAN_REFUSALS) })

export async function readScanSwitch(accountId: string, signal: AbortSignal): Promise<ScanSwitchView> {
  return unwrap<ScanSwitchView>(await scan.accounts[':id'].$get({ param: { id: accountId } }, { init: { signal } }))
}

export async function pressScanSwitch(accountId: string, press: ScanPressInput): Promise<PressAnswer> {
  return pressAnswerOf(await scan.accounts[':id'].$put({ param: { id: accountId }, json: press }))
}

/** A press's answer: the switch as stored, or the code of a refusal. Any other answer throws, as `unwrap` says it. */
export async function pressAnswerOf(response: Response): Promise<PressAnswer> {
  if (response.status === 409) {
    const body = RefusalSchema.safeParse(await response.json().catch(() => null))
    if (body.success) return { state: 'refused', refused: body.data.refused }
  }
  return { state: 'stored', view: await unwrap<ScanSwitchView>(response) }
}
