/**
 * A kind's own words (D-163), in each language — moved out of `types.ts` (at its ceiling) by UX-11 item 5.
 *
 * - **`name`** — what the kind is called on screen: the card's chip, the picker, the filter, every list and every row
 *   label (UX-11 item 5, D-1040). Plan · Result · Trade · Note · Analysis · Live in English; in
 *   Farsi the words the forms already used (his plan-mode answer of 2026-11-20). The `#plan` hashtag is no longer drawn:
 *   it stays the exports' token (day.md's headings, the AI packs, `server/ai/refs.ts`), never a display name.
 * - **`label`** — the word the cards locale's sentences embed: "New plan", "Edit trade", "Delete this note?". It is the
 *   name but for `#live` ("Mid-trade" in a sentence, "Live" on its chip).
 * - **`noun`** — the kind inside a sentence that counts or points at one (his §137 Q4, 2026-11-20): English an ordinary
 *   lower-case noun with its plural — "2 plans were drawn from this analysis"; Farsi the label, which a number does not
 *   inflect («2 پلن»), so `#balance`'s sentences keep «واریز یا برداشت» while its chip reads «واریز/برداشت» (Q2).
 *
 * The shared registry keeps its English `label` for the server, which builds refusals from it (D-159).
 */
export interface KindWords {
  readonly name: string
  readonly label: string
  readonly noun: { readonly one: string; readonly other: string }
}
