/**
 * **The setup registry — the only place that knows which setups there are** (session 6, D-449; owner's ruling,
 * 2026-10-11: a code registry, no table and no settings screen).
 *
 * A setup is named with its version, because a checklist belongs to a version: `SP2L@1.0`'s eight entry items are not
 * `SP2L@1.1`'s. **Adding a setup or a version is one entry here plus its words** (`trade/review/locale`) — never a
 * migration: `cards.setup_id` carries no list in its CHECK, and `SetupIdSchema` reads this one.
 *
 * An id is never reused or renamed once a card may hold it: the statistics group by it. A setup he stops trading stays
 * here so its cards still read.
 */
export interface SetupDefinition {
  readonly id: string
  /** The name as he writes it — Latin, the same in both languages. Null for the one entry that is not a setup. */
  readonly name: string | null
  /**
   * **The setup fixes its own exits**, so a first leg under the account's minimum R:R is information, never a warning
   * (D-418's ruling, now read from here by the sizing panel and the trade's form).
   */
  readonly ownExitPlan: boolean
  /** The entry checklist's item ids, in order. Each is answered yes / no, or left unanswered — never read as "no". */
  readonly checklist: readonly string[]
}

/** "No setup (discretionary)": a decision he made, as against a card he has not tagged yet, which holds null. */
export const NO_SETUP_ID = 'NONE'

export const SETUPS = [
  /** `SP2L_CHECKLIST_v1.md`, locked 2026-10-06: items 1–8 are the entry checklist; 9–17 are execution and exit. */
  { id: 'SP2L@1.0', name: 'SP2L v1.0', ownExitPlan: true, checklist: ['1', '2', '3', '4', '5', '6', '7', '8'] },
  { id: NO_SETUP_ID, name: null, ownExitPlan: false, checklist: [] },
] as const satisfies readonly SetupDefinition[]

export type SetupId = (typeof SETUPS)[number]['id']

export const SETUP_IDS = SETUPS.map((setup) => setup.id) as [SetupId, ...SetupId[]]

export function getSetup(id: string | null): SetupDefinition | null {
  return SETUPS.find((setup) => setup.id === id) ?? null
}

/** The checklist items a card with this setup may answer; none for an untagged card. */
export function checklistOf(id: string | null): readonly string[] {
  return getSetup(id)?.checklist ?? []
}

export function hasOwnExitPlan(id: string | null): boolean {
  return getSetup(id)?.ownExitPlan ?? false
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
