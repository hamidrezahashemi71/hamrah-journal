/**
 * **A prep level's plan keeps the prep card it was made from** (UX-8 follow-up N3, D-978). Pure.
 *
 * «ساخت #plan» on a prep level opens the form with `trigger_required` and «از تحلیل» on that prep card; the create
 * asks the server for the trigger lock, and the server refuses a lock whose link names no prep card
 * (`assertTriggerRequiredAllowed`) — in English, as every server refusal is (D-159). So the form says it first, in
 * the page's language (D-163), and sends nothing: his text stays on screen.
 *
 * Stricter than the server, on purpose: another prep card would pass there, but a plan drawn from one morning's level
 * and filed under another's is not the plan he made. An edit asks nothing — the lock is written once, at the create.
 */
export function prepLinkRefused(
  seed: { readonly trigger_required?: 1 | null; readonly analysis_card_id?: string | null } | undefined,
  editing: boolean,
  analysisCardId: string | null,
): boolean {
  if (editing || seed?.trigger_required !== 1) return false
  return analysisCardId !== (seed.analysis_card_id ?? null)
}
