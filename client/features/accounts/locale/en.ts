import { createElement, type ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/**
 * The accounts screen, the account form and its two rules, and deleting an account — `FARSI_COPY_REVIEW.md` §9
 * and §10. Byte-identical to what the components said before 12b-3: `e2e/helpers.ts` and `e2e/bidi.spec.ts`
 * find the form's boxes by these labels.
 *
 * **Not here, on purpose:** `Demo`/`Live`/`Prop` (R4) and the two language names, each written in its own
 * script. They read the same in both languages, so they are not words to translate — the way month names are
 * not (D-162) — and a locale entry identical in both files is exactly what parity refuses.
 */

/** "1 card" / "2 cards" / "no cards" — the counts are the point, so they read as language. */
function describe(count: number, noun: string): string {
  if (count === 0) return `no ${noun}s`
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`
}

const en = {
  title: 'Accounts',
  new: 'New account',
  empty: {
    title: 'Start with an account',
    body: 'A trading account holds the days you log against it. You can add more later.',
    create: 'Create an account',
  },
  /** The name arrives as an element with its own `dir="auto"`: it is his text, and decides its own direction (D-066). */
  editTitle: (name: ReactNode): ReactNode => sentence('Edit ', name),
  row: {
    meta: (type: string, broker: ReactNode, openedOn: string): ReactNode =>
      sentence(`${type} · `, broker, ` · opened ${openedOn}`),
    starting: 'starting',
    edit: 'Edit',
    delete: 'Delete',
    /** UX-1 item 4 — `FARSI_COPY_REVIEW.md` §36, **PROPOSED**. */
    archive: 'Archive',
    archiveError: 'Could not archive the account.',
  },
  /**
   * Archiving asks first (UX-3 item 6, D-439) — `FARSI_COPY_REVIEW.md` §46; the Farsi title, body and button as the owner
   * chose them in the session's dialog. No counts: nothing is removed.
   */
  archive: {
    title: (name: ReactNode): ReactNode => sentence('Archive ', name, '?'),
    body: 'It moves to Archived accounts with all its cards and images. You can put it back any time.',
    button: 'Archive',
  },
  /** The archived accounts (UX-1 item 4, D-366) — §36, **PROPOSED**. */
  archived: {
    title: 'Archived accounts',
    empty: 'No archived accounts. Archive one from Accounts to keep it out of the way without deleting anything.',
    on: (day: string): ReactNode => sentence('archived ', day),
    open: 'Open',
    restore: 'Back to accounts',
    restoreError: 'Could not put the account back.',
    note: 'An archived account keeps its cards, images and backups. It is only off the list and the switcher.',
  },
  form: {
    name: 'Name',
    type: 'Type',
    broker: 'Broker',
    currency: 'Currency',
    openedOn: 'Opened on',
    startingBalance: 'Starting balance',
    balanceHint: 'Two decimal places, e.g. 10000.00',
    balanceError: 'Enter an amount like 10000.00 — at most two decimal places.',
    /**
     * D-244's escape hatch, and the only place a binding can be changed deliberately. Proposed Farsi,
     * `FARSI_COPY_REVIEW.md` §22.
     */
    mt5Account: 'MetaTrader account',
    mt5AccountHint: 'Optional. The login this account trades on — the sync asks once if it is empty.',
    mt5AccountError: 'Enter the account number as digits, e.g. 53080421, or leave it empty.',
    maxRisk: 'Max risk per trade (%)',
    maxRiskHint: 'A plan above this is flagged. Empty for no warning.',
    maxRiskError: 'Enter a percentage from 0.01 to 100.00, like 1.00 — or leave it empty for no warning.',
    minRr: 'Minimum R:R',
    minRrHint: 'A plan below this is flagged. Empty for no warning.',
    minRrError: 'Enter an R:R above zero, like 2.00 — or leave it empty for no warning.',
    dailyLoss: 'Max loss per day (%)',
    dailyLossHint: "Of the day's starting balance. Today's loss is flagged against it. Empty for no warning.",
    dailyLossError: 'Enter a percentage from 0.01 to 100.00, like 3.00 — or leave it empty for no warning.',
    create: 'Create account',
    saveChanges: 'Save changes',
    saving: 'Saving…',
    saveError: 'Could not save the account.',
  },
  delete: {
    title: (name: ReactNode): ReactNode => sentence('Delete ', name, '?'),
    button: 'Delete account',
    body: (cards: number, images: number): ReactNode =>
      sentence(
        'This deletes ',
        createElement('strong', null, describe(cards, 'card')),
        ' and ',
        createElement('strong', null, describe(images, 'image')),
        ', including the image files on disk.',
      ),
    /** His saved daily reviews go with the account too (0031) — said only when there are any (`FARSI_COPY_REVIEW.md` §59). */
    reviews: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'daily review')), '.'),
    /** His price alerts go with the account too (0032) — said only when there are any (`FARSI_COPY_REVIEW.md` §61). */
    priceAlerts: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'price alert')), '.'),
    /** The days he gave a context (0033), counted in days — a day changed twice is one (§63 Q4). */
    contexts: (count: number): ReactNode => sentence(createElement('strong', null, describe(count, 'day')), count === 1 ? ' has a day structure; it is deleted too.' : ' have a day structure; they are deleted too.'),
    /** FIELD-1C — `FARSI_COPY_REVIEW.md` §70, PROPOSED: the reminders on its notes (rule 6). */
    reminders: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'reminder')), '.'),
    /** FIELD-1D — `FARSI_COPY_REVIEW.md` §71, PROPOSED: his tags, archived ones too (rule 6). */
    tags: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'tag')), '.'),
    /** TAG-2 — §147, **APPROVED 2026-11-23**: the library's lessons that lose one of its tags; the lessons stay (rule 6, D-1084). */
    taggedLessons: (count: number): ReactNode => sentence('Its tags also come off ', createElement('strong', null, describe(count, 'lesson')), ' of the library; the lessons stay.'),
    /** FIELD-1E — `FARSI_COPY_REVIEW.md` §72, APPROVED 2026-10-18: the edits in its cards' history (rule 6). */
    revisions: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'recorded edit')), ' from its cards’ history.'),
    /** FIELD-1F — `FARSI_COPY_REVIEW.md` §73, PROPOSED: every mood he set (rule 6). */
    moods: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'recorded mood')), '.'),
    dayEnds: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'ended day')), '.'),
    /** PAUSE-1 — `FARSI_COPY_REVIEW.md` §156 row 1, APPROVED 2026-12-02: his pauses of the trading day (rule 6, 0088). */
    pauses: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'recorded pause')), '.'),
    /** CHART-1 — `FARSI_COPY_REVIEW.md` §157 row 36, APPROVED 2026-12-03: his chart levels not removed (rule 6, 0089). */
    chartLevels: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'chart level')), '.'),
    /** EXEC-1 — `FARSI_COPY_REVIEW.md` §82, APPROVED with the EXEC-1 plan (2026-10-23): the orders he sent from a plan, and the live ones by themselves (rule 6). */
    executorOrders: (count: number): ReactNode => sentence('It also deletes the record of ', createElement('strong', null, describe(count, 'order sent from a plan')), '.'),
    /** EXEC-SENT-1 — `FARSI_COPY_REVIEW.md` §152, APPROVED: the decisions on orders MetaTrader answered unclearly (rule 6, 0086). */
    settlements: (count: number): ReactNode => sentence('And ', createElement('strong', null, describe(count, 'decision')), ' on orders MetaTrader answered unclearly — whether each was placed.'),
    liveOrders: (count: number): ReactNode => sentence(createElement('strong', null, describe(count, 'pending order')), ' sent from a plan may still be waiting in MetaTrader. The account is not deleted while it is — press «Cancel order» on its plan first.'),
    /** WAIT-1 — `FARSI_COPY_REVIEW.md` §90, PROPOSED: the account's own waiting-list tasks (rule 6). */
    waitTasks: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'waiting-list task')), ' of its own.'),
    aiDays: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'day')), ' of conversation with Claude.'),
    /** MENTOR-1A — §111, APPROVED 2026-11-03: an account's own lessons go with it; the journal's library stays (rule 6). */
    lessons: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'lesson')), ' of its own.'),
    /** SMB7-C — §116, PROPOSED: the days of his pre-market routine go with the account (rule 6). */
    routines: (count: number): ReactNode => sentence('It also deletes ', createElement('strong', null, describe(count, 'day')), ' of the pre-market routine.'),
    error: 'Could not delete the account.',
  },
}

export default en
