import { hc } from 'hono/client'

import type { PriceAlert, PriceAlertInput } from '../../../shared/schemas/price-alert.ts'
import type { PriceAlertAppType, PriceAlertRefusal } from '../../../server/http/price-alert-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'

/**
 * His price alerts (5L-D part B, D-551) — a typed client built from the route's own type, mounted beside the app as
 * the live guard's routes are. Nothing here reaches MetaTrader: the server reads the quote when it is set, and the
 * guard's loop judges it.
 */
const routes = hc<PriceAlertAppType>('/api/price-alerts')

export type SetOutcome = { readonly state: 'set'; readonly alert: PriceAlert } | { readonly state: 'refused'; readonly reason: PriceAlertRefusal }

export async function readPriceAlerts(accountId: string, signal: AbortSignal): Promise<PriceAlert[]> {
  return unwrap<PriceAlert[]>(await routes.accounts[':id'].$get({ param: { id: accountId } }, { init: { signal } }))
}

/** A refusal is an answer, said under the box concerned; anything else that is not a 2xx is thrown. */
async function outcomeOf(response: Response): Promise<SetOutcome> {
  if (response.status === 409) return { state: 'refused', reason: ((await response.json()) as { refused: PriceAlertRefusal }).refused }
  return { state: 'set', alert: await unwrap<PriceAlert>(response) }
}

export async function setPriceAlert(accountId: string, input: PriceAlertInput): Promise<SetOutcome> {
  return announced(outcomeOf(await routes.accounts[':id'].$post({ param: { id: accountId }, json: input })))
}

export async function rearmPriceAlert(accountId: string, alertId: string): Promise<SetOutcome> {
  return announced(outcomeOf(await routes.accounts[':id'][':alertId'].rearm.$post({ param: { id: accountId, alertId } })))
}

/** «منقضی کردن» (D-575): a refusal — it fired or expired meanwhile — is an answer, as on the re-arm. */
export async function expirePriceAlert(accountId: string, alertId: string): Promise<SetOutcome> {
  return announced(outcomeOf(await routes.accounts[':id'][':alertId'].expire.$post({ param: { id: accountId, alertId } })))
}

export async function deletePriceAlert(accountId: string, alertId: string): Promise<void> {
  const response = await routes.accounts[':id'][':alertId'].$delete({ param: { id: accountId, alertId } })
  if (!response.ok) await unwrap<unknown>(response)
  announceDayChanged()
}
