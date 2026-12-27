import { hc } from 'hono/client'
import { z } from 'zod'

import type { planDoorRoutes } from '../../../../server/scan/door-routes.ts'
import { DOOR_REFUSALS, type DoorPressInput, type PlanDoorsView } from '../../../../shared/scan/doors.ts'
import { unwrap } from '../../../app/useResource.ts'

/**
 * **«پلن از چت»'s two switches, read and pressed** (SCAN-2, D-1263) — typed from their routes (D-007). A refused ON press is a
 * 409 with its code alone, read here so the page says each in his words; any other answer throws, as `unwrap` says it.
 */
const scan = hc<ReturnType<typeof planDoorRoutes>>('/api/scan')

export type DoorRefusal = (typeof DOOR_REFUSALS)[number]
export type DoorAnswer = { readonly state: 'stored'; readonly view: PlanDoorsView } | { readonly state: 'refused'; readonly refused: DoorRefusal }

const RefusalSchema = z.object({ refused: z.enum(DOOR_REFUSALS) })

export async function readPlanDoors(accountId: string, signal: AbortSignal): Promise<PlanDoorsView> {
  return unwrap<PlanDoorsView>(await scan.accounts[':id'].doors.$get({ param: { id: accountId } }, { init: { signal } }))
}

export async function pressPlanDoor(accountId: string, press: DoorPressInput): Promise<DoorAnswer> {
  return doorAnswerOf(await scan.accounts[':id'].doors.$put({ param: { id: accountId }, json: press }))
}

export async function doorAnswerOf(response: Response): Promise<DoorAnswer> {
  if (response.status === 409) {
    const body = RefusalSchema.safeParse(await response.json().catch(() => null))
    if (body.success) return { state: 'refused', refused: body.data.refused }
  }
  return { state: 'stored', view: await unwrap<PlanDoorsView>(response) }
}
