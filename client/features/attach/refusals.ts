import { ATTACH_REFUSALS, type AttachRefusal } from '../../../shared/attach/rules.ts'
import { ClientRefusal } from '../../app/errors.ts'
import { ATTACH_WORDS } from './locale/index.ts'

/** The attach's own reason in a 409, or null — read off a clone, so the caller can still read the body. */
export async function attachRefusalIn(response: Response): Promise<AttachRefusal | null> {
  if (response.status !== 409) return null
  const body: unknown = await response.clone().json().catch(() => null)
  const refusal = typeof body === 'object' && body !== null && 'refusal' in body ? body.refusal : null
  return ATTACH_REFUSALS.find((one) => one === refusal) ?? null
}

/** A create refused because the card could not be drawn where it was made (UX-12 item 7): said in the attach's own words. */
export async function throwIfNotUnder(response: Response): Promise<Response> {
  const refusal = await attachRefusalIn(response)
  if (refusal !== null) throw ClientRefusal.of(ATTACH_WORDS, (words) => words.refused[refusal])
  return response
}
