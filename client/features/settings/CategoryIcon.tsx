import type { CategoryId } from './categories.ts'

/**
 * **A category's icon** (UX-6B, `UI_DESIGN_SYSTEM.md` §4) — drawn inline at 16 px in `currentColor`, so it follows the
 * nav's text in both themes; `aria-hidden`, because the name beside it is what is read. Symmetric shapes, so nothing
 * needs mirroring in a right-to-left page.
 */
const PATHS: Readonly<Record<CategoryId, string>> = {
  // A ledger: the account.
  account: 'M3 2.5h10v11H3z M5.5 5.5h5 M5.5 8h5 M5.5 10.5h3',
  // Two links: the connections.
  connections: 'M6.5 9.5l3-3 M5 7.5L3.8 8.7a2.3 2.3 0 0 0 3.3 3.3L8.3 10.8 M11 8.5l1.2-1.2a2.3 2.3 0 0 0-3.3-3.3L7.7 5.2',
  // A speech balloon: the conversation.
  chat: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
  // A bell: the alerts.
  alerts: 'M4 11V7a4 4 0 0 1 8 0v4l1 1.2H3z M6.8 13.6a1.3 1.3 0 0 0 2.4 0',
  // An open book: the journal.
  journal: 'M8 4.2C6.5 3 4.5 2.8 2.5 3.2v9.3c2-.4 4-.2 5.5 1 1.5-1.2 3.5-1.4 5.5-1V3.2c-2-.4-4-.2-5.5 1z M8 4.2v9.3',
  // A box: the backup.
  backup: 'M2.5 4.5h11v2h-11z M3.5 6.5v7h9v-7 M6.5 9h3',
  // A play mark in a frame: the simulator.
  sim: 'M2.5 3h11v10h-11z M6.5 6v4l3.5-2z',
}

export function CategoryIcon({ category }: { category: CategoryId }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false" data-category-icon={category}>
      <path d={PATHS[category]} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
