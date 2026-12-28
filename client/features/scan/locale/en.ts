import type { ReactNode } from 'react'

import { refusalParts, type BlockRefusal } from '../../../../shared/scan/plan-block-refusal.ts'
import { ltr, quoted, sentence } from '../../../app/locale/isolate.ts'
import { drawnPart } from './drawnPart.ts'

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
  /**
   * «پلن از چت»'s two doors (SCAN-2, D-1263) — `FARSI_COPY_REVIEW.md` §188, APPROVED. **`pasteLine` and `filesLine` are consent
   * lines, version 1 each**: a change of either's text is a new version of its own (`door-consent.ts`), held by `door-lines.test.ts`.
   */
  doors: {
    paste: 'Paste a plan (Ctrl+V)',
    pasteLine: (): ReactNode => sentence(
      ltr('Ctrl+V'), ' on today’s page, with a «', ltr('HAMRAH-PLAN'), '» block copied, opens a new ', ltr('#plan'),
      ' filled from it. Its lots can only lower the journal’s own sizing. It saves nothing and sends nothing — you check every figure, save, and press Send yourself. Text from outside the journal can be wrong.',
    ),
    files: 'Plan folder',
    filesLine: (folder: string): ReactNode => sentence(
      'Every 5 seconds the journal reads plan files a program writes to ', ltr(folder),
      ' for this account’s login, and shows each as a ready row on today’s page. One press saves the plan and opens the send dialog; nothing is sent until you confirm there. The file’s lots can only lower the journal’s own sizing. Files are never changed or deleted.',
    ),
    refused: {
      FOLDER: 'The folder has changed — the line now names the new one. Read it, then switch on again.',
      NO_FOLDER: 'There is no folder plan files may be read from now, so it cannot be switched on.',
    },
  },
  /** Ctrl+V on a day's page (SCAN-2, D-1267) — `FARSI_COPY_REVIEW.md` §189 C, APPROVED 2026-12-27. A refusal's own sentence is `plan-block-refusal.ts`'s. */
  paste: {
    said: {
      NONE: (): ReactNode => sentence('There is no «', ltr('HAMRAH-PLAN'), '» block on the clipboard'),
      NOT_TODAY: (): ReactNode => 'A pasted plan is today’s — open today’s page.',
      NOT_READY: (): ReactNode => 'The page has not read the account’s balance and symbols yet — paste again in a moment.',
      OPENED: (): ReactNode => 'The block is read — its plan form is open; nothing is saved.',
    },
    refused: (refusal: BlockRefusal): ReactNode => sentence('The block was not read — ', ...refusalParts(refusal, 'en').map(drawnPart)),
  },
  /** The plan folder's ready rows and its line in Settings (SCAN-2, D-1271) — `FARSI_COPY_REVIEW.md` §190, APPROVED 2026-12-28. */
  inbox: {
    title: 'Plan ready from the chat',
    inForm: 'Open in the form',
    aside: 'Set aside',
    asideError: 'It was not set aside — press again.',
    more: (count: string): ReactNode => sentence('and ', ltr(count), ' more'),
    facts: (play: string, expiry: string | null): ReactNode => sentence(ltr(play), ...(expiry === null ? [' · no expiry'] : [' · expires ', ltr(expiry), ' broker'])),
    counts: (folder: string, ready: string, taken: string, refused: string): ReactNode => sentence('Folder: ', ltr(folder), ' · today: ', ltr(ready), ' ready, ', ltr(taken), ' taken, ', ltr(refused), ' refused'),
    newest: (file: string, refusal: string): ReactNode => sentence('Last refused: ', ltr(file), ' — ', quoted(refusal)),
    tooFull: 'The plan folder holds more than 500 files, so none is read — move the old ones.',
    noClock: 'The broker’s clock has not been measured today, so no plan file is read yet.',
    noLogin: 'This account has no MetaTrader login yet, so no plan file can be its own.',
  },
  /** The Settings blocks' own load error, and §150 row 19's save error — both approved. */
  loadError: 'These settings could not be read.',
  saveError: 'The setting was not saved — it is as it was.',
}

export default en
