/**
 * The words more than one feature says — `common.*`, `delete.*` and `errors.*` in `FARSI_COPY_REVIEW.md`. In
 * `design/`, the layer every feature already draws on, so no feature imports another feature's locale for "Try
 * again". The delete dialogs' shared words moved here from the cards locale on 12b-3, when the account's dialog
 * became their second reader.
 */
const en = {
  loading: 'Loading…',
  tryAgain: 'Try again',
  cancel: 'Cancel',
  close: 'Close',
  /** A modal with unsaved edits, asked on Esc or × (FIELD-1A, D-574) — `FARSI_COPY_REVIEW.md` §68, **APPROVED 2026-10-18**. */
  discard: {
    title: 'Unsaved changes — close?',
    close: 'Close',
    keepEditing: 'Keep editing',
  },
  backToAccounts: 'Back to accounts',
  somethingWrong: 'Something went wrong.',
  /**
   * The two app preferences, together in every toolbar (13b, PHASE4 spec §5). Here rather than in the
   * accounts locale because they are no longer one screen's words — `accounts.language` moved out.
   */
  preferences: {
    language: 'Language',
    /**
     * UX-6B: the pair's labels in Settings → «ژورنال» (D-821) — «ظاهر», «روشن», «تیره» are his approved words (§13). Since
     * THEME-1 (D-1023) `theme` also names the toolbar's menu, and the three names are its items.
     */
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    /** THEME-1: «طلوع» is his word, and "Sunrise" his ruling for the English (2026-11-19) — `FARSI_COPY_REVIEW.md` §132. */
    sunrise: 'Sunrise',
    /** WRAP-1 item 5 — `FARSI_COPY_REVIEW.md` §61; the Farsi is his own word. */
    reload: 'Reload',
  },
  /** The two step buttons beside a number box (UX-3 item 2) — `FARSI_COPY_REVIEW.md` §46, **PROPOSED**. */
  step: {
    increase: 'Increase',
    decrease: 'Decrease',
  },
  requestFailed: (status: number): string => `Request failed (${String(status)})`,
  delete: {
    keep: 'Keep it',
    deleting: 'Deleting…',
    counting: 'Counting what this would remove…',
    cannotUndo: 'This cannot be undone.',
    countError: 'Could not count what this would remove:',
  },
  /** The (i) beside a field's label whose tooltip holds its hint (UX-6A item 6, D-814) — `FARSI_COPY_REVIEW.md` §94, **PROPOSED**. */
  hint: 'Help',
  /** The toast's × (UX-6B, D-818) — `FARSI_COPY_REVIEW.md` §95, **APPROVED 2026-10-29**. */
  toast: {
    close: 'Dismiss',
  },
}

export default en
