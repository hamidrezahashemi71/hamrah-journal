import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/**
 * **One search for the whole journal** (SEARCH-1 commit 3, D-1177; plan §7) — `FARSI_COPY_REVIEW.md` §169, approved by
 * the owner 2026-12-07, every row as proposed. English is the source (O4). The card kinds' names are the registry's (`useKindName`), never words here.
 */
const en = {
  /** The magnifier's name and tooltip, first in the top bar. */
  open: 'Search',
  title: (account: string): string => `Search · ${account}`,
  /** The field's name and its placeholder. */
  field: 'Words, #tag or a reference',
  /** One faint line under the field. */
  keys: '↑↓ move · Enter open · Esc back',
  tooShort: 'Type at least 2 letters.',
  count: (n: number): string => `${String(n)} found`,
  /** Nothing found — what to do next (UX rule 8). The query is handed in already isolated: its direction is its own. */
  none: (query: ReactNode): ReactNode => sentence('Nothing found for «', query, '». Try fewer words or another spelling.'),
  /** The groups after the card kinds, whose names are the registry's. */
  group: { lesson: 'Lessons', review: 'Day reviews', wait: 'Waiting list', play: 'Plays' },
  /**
   * A group past its first 30 (D5): "first", not "newest" — cards, lessons and reviews are read newest first, but tasks
   * keep the box's order and plays go by name (data-integrity-reviewer, D-1175).
   */
  capped: (shown: number, total: number): string => `The first ${String(shown)} of ${String(total)} — add a word to narrow it.`,
  /** A retired play — Settings' own word. */
  retired: 'retired',
  /** A lesson not active — «درس‌ها»' own words. */
  states: { DRAFT: 'draft', ARCHIVED: 'archived' },
  noAccount: 'Choose an account first — the search reads one account’s cards.',
  failed: (reason: string): string => `Search failed: ${reason}`,
  /** Under the simulator's hidden dates (D6): only the played day's cards and review are read. */
  veiled: 'In the simulator with hidden dates, only the played day is searched.',
  /** The results' accessible name. */
  results: 'Results',
  /** In place of a date under the simulator's hidden dates — the simulator's own word (SIM-3d). */
  playedDay: 'Played day',
}

export default en
