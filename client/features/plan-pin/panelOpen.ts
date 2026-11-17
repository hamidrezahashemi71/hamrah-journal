/**
 * **Whether the plans panel is open — the guard's read keeps going while it is** (PIN-1, his Q1; amends D-386).
 *
 * The guard's five-second read (`useAlerts`) is what notices MetaTrader filling a plan, and it skips a hidden journal:
 * "a hidden journal asks nothing". Windows counts a Chrome window covered by MetaTrader as hidden — exactly when the
 * panel is in use. So while the panel is open the read runs as if the journal were seen: today's tab only, the same GET,
 * and a filled plan leaves the panel within one beat.
 *
 * A module flag rather than a context or a store (scope-warden's cut): one writer (`PlanPinButton`), one reader.
 */
let open = false

export function setPanelOpen(value: boolean): void {
  open = value
}

/** The guard's gate: the journal is visible, or its panel is open. */
export function guardMayRead(visibility: DocumentVisibilityState): boolean {
  return visibility === 'visible' || open
}
