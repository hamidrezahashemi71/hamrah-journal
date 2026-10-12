/**
 * Who wrote an `#analysis` or a `#note` (UX-4, D-467) — `FARSI_COPY_REVIEW.md` §50. The field's name, "Me" and the
 * Latin `AI` are **the owner's choices (2026-10-12)**.
 *
 * Since SET-1 the AI's name is chosen from the list he keeps on the Settings page, with a way to add one from here —
 * §54. A source's own name is his word, never one of these.
 */
const en = {
  /** Over the select in the form. */
  field: 'Written by',
  /** The select's first choice, and the default: nothing is stored for it. */
  me: 'Me',
  /** The select's other choice, and the badge on the card — a Latin code in both languages, like a hashtag. */
  ai: 'AI',
  /** Over the second select, which appears beside the first once it says AI. */
  label: 'AI name',
  /** Its first choice: an AI wrote it, and which one is not said. */
  unnamed: 'Not named',
  /** Its last choice, which opens the box below. */
  addNew: 'Add new…',
  /** Over that box, and its button. */
  newName: 'New AI name',
  add: 'Add',
  addError: 'The name was not added.',
}

export default en
