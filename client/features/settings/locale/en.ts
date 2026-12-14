import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * The Settings page (SET-1, migration 0029) — `FARSI_COPY_REVIEW.md` §54. Two lists: the setups a `#trade` may name,
 * and the AIs an `#analysis` or a `#note` may name. A setup's name, its checklist's wording and a source's name are
 * his own words and never one of these; counts are figures, isolated left to right.
 */
const en = {
  /** The page's heading, and its item in the sidebar. */
  title: 'Settings',

  setups: {
    title: 'Plays',
    intro: 'A play is one version of how you take a trade: its entry checklist, and whether it has its own exit plan. A version a card already names is never changed — a change to it is saved as a new version.',
    loadError: 'The plays could not be read.',
    add: 'New play',
    edit: 'Edit',
    retire: 'Retire',
    /** Beside "no setup", which is the app's own row. */
    builtIn: 'built in',
    /** Beside a version he no longer trades. */
    retired: 'retired',
    /** Beside a version that fixes its own exits. */
    ownExit: 'own exit plan',
    /** How long its entry checklist is. */
    items: (count: string): ReactNode => sentence(ltr(count), ' checklist items'),
    noItems: 'no checklist',
  },

  form: {
    newTitle: 'New play',
    editTitle: (name: ReactNode): ReactNode => sentence('Edit ', name),
    name: 'Name',
    nameError: '1 to 24 characters.',
    version: 'Version',
    versionHint: 'For example 1.0',
    versionError: '1 to 12 characters.',
    description: 'Description',
    descriptionHint: 'Optional.',
    descriptionError: 'At most 280 characters.',
    rrMin: 'Minimum R:R of this version',
    rrMinHint: 'Optional, like 1.00. Shown beside the computed R:R in place of the account’s; it never blocks.',
    rrMinError: 'Enter an R:R above 0, like 1.00 — or leave it empty to use the account’s.',
    ownExit: 'It has its own exit plan',
    ownExitHint: 'A first leg under the account’s minimum R:R is then shown as information, not as a warning.',
    dayContext: 'This play’s day',
    dayContextChip: { TREND: 'Trend day', RANGE: 'Range day' },
    dayContextHint: 'A plan made from a prep level opens with this play on a day of that context. Optional.',
    dayContextHeld: (name: string, day: string): string => `${name} already has “${day}” — one play per day. Clear one of them.`,
    checklist: 'Entry checklist',
    checklistHint: 'One line each, worded so it reads for a long and a short alike. Each is answered yes or no on the trade.',
    checklistError: 'A line is at most 120 characters.',
    /** The accessible name of one line's box: "Item 3". */
    item: (place: string): string => `Item ${place}`,
    addItem: 'Add a line',
    moveUp: 'Move up',
    moveDown: 'Move down',
    remove: 'Remove',
    save: 'Save',
    saveNewVersion: 'Save as a new version',
    saving: 'Saving…',
    saveError: 'The play was not saved.',
    /** Over the form of a version a card names, once its checklist or its exit plan is changed. */
    newVersion: (title: ReactNode, cards: string): ReactNode =>
      sentence(ltr(cards), ' card(s) name ', title, ', so it stays as it is. Your change is saved as a new version: give it its own version label.'),
    /** The same, of a version no card names any more because a bulk change took them off it — its undo would put them back (§172, D-1189). */
    newVersionMoved: (title: ReactNode): ReactNode =>
      sentence('A bulk change of plays took its cards off ', title, ', so it stays as it is. Your change is saved as a new version: give it its own version label.'),
    /** Under the version box, when that change is saved under the label the old version holds. */
    needsNewLabel: 'Give the new version a label of its own, and keep the name.',
    /** When only the name or the label of a version in use was changed. */
    renamesInUse: 'A card names this version, so its name and its version label cannot be changed. Its description can.',
    renamesMoved: 'A bulk change of plays took its cards off this version, so its name and its version label cannot be changed. Its description can.',
  },

  retire: {
    title: (name: ReactNode): ReactNode => sentence('Retire ', name, '?'),
    body: (cards: string): ReactNode =>
      sentence('It leaves the play lists and stays on the ', ltr(cards), ' card(s) that name it. A retired version is not brought back: to trade it again, save a new version.'),
    confirm: 'Retire',
    retiring: 'Retiring…',
    error: 'The play was not retired.',
  },

  sources: {
    title: 'AI sources',
    intro: (): ReactNode => sentence('The AIs an analysis or a note may name as its writer. Renaming one renames it on every card that names it.'),
    loadError: 'The AI sources could not be read.',
    none: 'No source yet. Add one below, or from a card’s form.',
    newName: 'New AI name',
    add: 'Add',
    rename: 'Rename',
    save: 'Save',
    hide: 'Hide',
    show: 'Show',
    hidden: 'hidden',
    delete: 'Delete',
    /** The delete button's tooltip on a source a card names. */
    inUse: (cards: string): ReactNode => sentence('Named on ', ltr(cards), ' card(s): it can be hidden, not deleted.'),
    error: 'The change was not saved.',
    deleteTitle: (name: ReactNode): ReactNode => sentence('Delete ', name, '?'),
    deleteBody: 'No card names it, so nothing else changes.',
    deleteConfirm: 'Delete source',
  },
  /**
   * UX-6B (D-819) — the category page. `FARSI_COPY_REVIEW.md` §95, **APPROVED 2026-10-29**; the seven category names are the
   * owner's own words (his brief, 2026-10-29).
   */
  categories: {
    label: 'Settings categories',
    account: 'Account',
    connections: 'Connections',
    chat: 'Conversation',
    alerts: 'Alerts',
    journal: 'Journal',
    backup: 'Backup',
    /** MOD-1 (§140, APPROVED: Q1 "Add-ons", the code's word stays `modules`): every part of the app, what it contacts and what it needs. */
    modules: 'Add-ons',
    sim: 'Simulator',
  },
  search: {
    label: 'Search settings',
    empty: 'No setting by that name.',
  },
  archivedFacts: 'An archived account’s details cannot be edited here; restore it first.',
  /** BATCH 7 session 3, item 00 (D-1171): an address naming none of his accounts — said in a per-account category. §168 row 1, approved 2026-12-06. */
  unknownAccount: 'No account of yours has this address.',
  save: {
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    failed: (block: string, reason: string): string => `${block}: not saved — ${reason}`,
    refused: (block: string): string => `${block}: not saved — correct the marked boxes.`,
    savedBefore: (blocks: string): string => `(Saved before it: ${blocks}.)`,
  },
  leave: {
    title: 'Not saved — leave?',
    stay: 'Stay',
    leave: 'Leave',
  },
}

export default en
