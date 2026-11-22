/**
 * The app shell's own words — the not-found screen and the browser tab (`FARSI_COPY_REVIEW.md` §1, `app.*`). Moved
 * out of `App.tsx` on day 16, the next session to touch that file, as `PHASE5_BEFORE_MT5_SPEC.md` §11 required: the
 * "12b-3 remainder" (D-167), and the last entry on `LITERAL_ALLOWLIST`.
 */
const en = {
  title: 'hamrah journal',
  /** The back icon at the start of every bar but the journal's (UX-10A item 5) — `FARSI_COPY_REVIEW.md` §129, PROPOSED. */
  back: 'Back',
  notFound: {
    title: 'Not found',
    body: 'That address does not point anywhere in this journal.',
  },
  /**
   * The sidebar (UX-1 item 4, D-367) — `FARSI_COPY_REVIEW.md` §36, **PROPOSED**. Its other items reuse each page's own
   * approved title (Accounts, MetaTrader, Position size, Backup, Settings), so only these are new.
   */
  nav: {
    label: 'Journal navigation',
    account: 'Account',
    journal: 'Journal',
    calculatorNeedsAccount: "Open an account's journal to size a position against its balance.",
    /** The tools' row of icons under the names, read aloud (UX-11 item 24) — `FARSI_COPY_REVIEW.md` §143, APPROVED 2026-11-22. */
    tools: 'Tools',
    /** The sidebar's own toggle (UX-3 item 5) — `FARSI_COPY_REVIEW.md` §46, **PROPOSED**. */
    hide: 'Hide sidebar',
    show: 'Show sidebar',
  },
}

export default en
