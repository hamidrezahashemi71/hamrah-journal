import { MAIN_PLAY_NAME, NO_SETUP_ID, type Setup } from '../schemas/setup.ts'

/**
 * **What a setup means to the rest of the app** — pure reads over the list he keeps on the Settings page (migration
 * 0029, SET-1). Until 0029 this file WAS the list: a code registry of two entries (D-450). The owner reversed that for
 * setups (2026-10-12, D-505), so the list is now rows and every function here is given it.
 *
 * A setup is named with its version, because a checklist belongs to a version: `SP2L v1.0`'s eight entry items are not
 * `SP2L v1.1`'s. **An id is never reused or renamed once written**: the statistics group by it (D-450's rule, kept —
 * and held by the table since 0029). A setup he stops trading is retired, never removed, so its cards still read.
 */
export { MAIN_PLAY_NAME, NO_SETUP_ID }

export function getSetup(setups: readonly Setup[], id: string | null): Setup | null {
  return setups.find((setup) => setup.id === id) ?? null
}

/** The checklist item ids a card with this setup may answer; none for an untagged card, or a setup not in the list. */
export function checklistOf(setups: readonly Setup[], id: string | null): readonly string[] {
  return getSetup(setups, id)?.checklist.map((item) => item.item_id) ?? []
}

/** Whether the setup fixes its own exits (D-454). False for no setup at all, and for one the list does not hold. */
export function hasOwnExitPlan(setups: readonly Setup[], id: string | null): boolean {
  return getSetup(setups, id)?.own_exit_plan === 1
}

/** `SP2L v1.0` — the name as he writes it, Latin or not, the same in both languages. Null for "no setup". */
export function setupTitle(setup: Pick<Setup, 'name' | 'version'>): string | null {
  return setup.name === null || setup.version === null ? null : `${setup.name} v${setup.version}`
}

/** **A play as he reads it anywhere** — its title, or «Main» for the built-in (HOUG-1, D-1026). */
export function playTitle(setup: Pick<Setup, 'name' | 'version'>): string {
  return setupTitle(setup) ?? MAIN_PLAY_NAME
}

/**
 * **The setups a picker offers**: every one he still trades, "no setup" among them, in the list's order — and the one
 * the card already names even when it is retired, so opening an old card never drops its setup.
 */
export function pickableSetups(setups: readonly Setup[], current: string | null): readonly Setup[] {
  return setups.filter((setup) => setup.retired_at === null || setup.id === current)
}

/**
 * **A leg's setup is leg 1's until he says otherwise** (owner's brief, item 1) — derived on every read, never copied:
 * no card is written when another changes (D-412). `inherited` says the answer is leg 1's and not the card's own.
 */
export function effectiveSetup(
  own: string | null,
  firstLeg: string | null,
): { readonly id: string; readonly inherited: boolean } | null {
  if (own !== null) return { id: own, inherited: false }
  return firstLeg === null ? null : { id: firstLeg, inherited: true }
}
