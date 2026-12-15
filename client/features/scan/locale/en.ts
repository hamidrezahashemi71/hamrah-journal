import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * Settings → «حساب» → «تصویر بازار» (SCAN-1 commit 5, D-1195) — `FARSI_COPY_REVIEW.md` §173 rows 2–3, **APPROVED by the owner
 * 2026-12-15 15:10** as the plan's §11 has them; §174 rows 1–2 PROPOSED. English is the source (O4). The block's title is the
 * area's own name, `MODULES_WORDS.areas.scan.name` (§173 row 1 is row 4's words): one string, so Settings' search finds the
 * words the block shows without reaching this module's locale.
 *
 * **`line` is the consent line, version 1** — the press consents to it, with the folder it names isolated left to right. A
 * change of either text is a new `SCAN_CONSENT_VERSION`: `consent-line.test.ts` holds both to it by a pinned digest.
 */
const en = {
  /** The switch's own words — its accessible name. */
  switch: 'Write a market snapshot for this account',
  line: (folder: string): ReactNode => sentence(
    'Once a minute while MetaTrader is on this account, writes its login, balance, equity and risk, its open plans and positions with their plays, today’s trades, the day’s levels, signals, calls, stop or pause and news, and M1 bars to ',
    ltr(folder),
    ', for any program you choose to read. No card text, picture or key. Off: its files are marked ended, never deleted.',
  ),
  /** Said under the switch: an ON press the journal refused, and the state with no folder to write to (the same sentence). */
  refused: {
    FOLDER: 'The folder has changed — the line now names the new one. Read it, then switch on again.',
    NO_FOLDER: 'There is no folder the snapshot may be written to now, so it cannot be switched on.',
  },
  /** The Settings blocks' own load error, and §150 row 19's save error — both approved. */
  loadError: 'These settings could not be read.',
  saveError: 'The setting was not saved — it is as it was.',
}

export default en
