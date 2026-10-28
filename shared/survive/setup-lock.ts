import { NO_SETUP_ID } from '../schemas/setup.ts'

/**
 * **The setup lock — "don't switch strategy mid-challenge", made visible, never enforced** (SURVIVE-1 §3, owner's
 * ruling 2026-10-28; D-781). An account's list names setups by NAME: every version of a setup is the same strategy, so
 * SP2L 1.0 → 1.1 is no switch. Pure.
 *
 *   list off (null)           → never outside
 *   card not tagged yet       → not outside: there is nothing to judge until he tags it
 *   «بدون ستاپ» (NONE)        → outside a list: trading without a setup is the switch the list is there to show
 *   a named setup             → outside when its name is not on the list
 */
export function setupOutside(allowed: readonly string[] | null, setup: { readonly id: string; readonly name: string | null } | null): boolean {
  if (allowed === null || setup === null) return false
  if (setup.id === NO_SETUP_ID || setup.name === null) return true
  return !allowed.includes(setup.name)
}
