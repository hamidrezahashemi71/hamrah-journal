import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from './source-files.ts'

/**
 * **CLAUDE.md rule 11 — no file over ~250 lines — as a ratchet** (11e, D-141).
 *
 * The rule was a sentence until now, and six source files had grown past it with nothing to say so.
 * Refactoring all six today would be a session of its own, so this does not demand it. It makes the
 * debt only able to go **down**:
 *
 * - a file **not** on the list that goes over the limit fails;
 * - a file on the list that **grows** fails;
 * - a file on the list that **shrinks** fails until its ceiling is lowered to match — so every line
 *   paid off stays paid off;
 * - a file on the list that gets **under** the limit fails until its entry is removed;
 * - an entry that was **not** on the list below when it was written, or a ceiling raised above the one
 *   recorded there, fails.
 *
 * ## Tests are not scanned
 *
 * A test file is a table of cases for one subject, and splitting it by line count scatters the cases a
 * reader needs side by side. Fourteen test files are over the limit on 11e, and none is on this list.
 * `e2e/` is not scanned either; it is all specs.
 *
 * ## What this cannot see, said plainly
 *
 * `RECORDED_ON_11E` lives in this file, so an edit to it is possible. It is frozen history, and a diff
 * that touches it is the thing to refuse in review — a test cannot stop someone editing the test. It
 * also counts lines, not functions: the ~50-line function rule is still a sentence.
 */

const LIMIT = 250

/** The files already over the limit when the guard was written, and their length that day. Never edit. */
const RECORDED_ON_11E: Readonly<Record<string, number>> = Object.freeze({
  'server/http/app.ts': 490,
  'client/features/cards/CardFormFrame.tsx': 396,
  'server/repository/cards.ts': 361,
  'client/features/cards/risk/RiskFields.tsx': 312,
  'client/features/cards/risk/recompute.ts': 310,
  'shared/schemas/card.ts': 307,
})

/** Today's ceilings. Lower one when a file shrinks; delete one when a file gets under the limit. Never add. */
const GRANDFATHERED: Readonly<Record<string, number>> = {
  // Day 22: `/api/health`'s build identity (D-308) would have taken this past its ceiling, so the route and
  // its D-070 reasoning moved to `health.ts` whole. Eighteen lines paid off. Day 23A-2: `balanceAtPlan` moved
  // to `balance-at-plan.ts` when the day sync became a second caller — thirty-one more. Day 23B-4: the clock
  // notice's mount would have grown it, so the card counts route moved to `deleted-cards.ts`, beside its delete.
  // Day 23B-5: the open-plans read moved to `plans.ts`, beside the withdrawal that changes what it answers.
  // UX-1: the archive's routes would have grown it, so they went to `account-routes.ts` with the account counts route.
  // UX-2: the day read's settling cards would have grown it, so what rides along with a day went to `day-attachments.ts`.
  // SET-1: mounting the Settings routes would have grown it, so the month read went to `account-routes.ts`, beside
  // the account's other reads. Ten lines paid off. FIELD-1C: a #note's reminder, saved with its card, would have grown
  // it, so the card create and patch routes went to `card-write-routes.ts` whole. Fifty lines paid off. FIELD-1E: the
  // image routes went to `card-image-routes.ts` whole when the history gave them a revision to join, and `app.ts` came
  // in at 250 — its debt paid off, and it left this list. An entry removed, never to return.
  // Day 21C: the deal fill's instant would have taken this past its ceiling, so the three "when" values
  // and the two rules relating them moved to `useWhenFields.ts` — which is also where the date/time
  // defect class now lives in one place, beside `time.ts`'s arithmetic. Twelve lines paid off. UX-6B: a failed save
  // became a toast (D-818), and its line under the form went — seven more. NOTE-1A: the editor's Ctrl+S and autosave
  // needed two props and a branch; the draft's content went onto one line, and four more were paid off. UX-11 item 23:
  // the actions became the shared ActionRow, the refusal its `message` — five more. UX-12 item 1: the save chord moved
  // to `useSaveChord.ts` with its window listener (D-1091) — thirty-seven more. UX-12 item 5: the strip's two new props went on its one line — four more.
  // PAUSE-1 (D-1124): the form's paste listener moved to `clipboard.ts`'s `pasteInto` with its reasoning, whole, and the pause's
  // door came in (its hook, a guard, a held refusal) — twenty-nine more. FAST-PLAN-1 (D-1210): the draft and the save moved to
  // `useCardFormSave.ts` whole, so the fast plan's slides save the way a form does, and the frame came in at 121 — its debt paid
  // off, and it left this list. An entry removed, never to return.
  // Day 22: the inert price box (D-305) and a third notice would have grown this, so the three sentences a
  // form says instead of boxes moved to `RiskNotices.tsx`. Eleven lines paid off. PLAN-2: «اصلاح» opens on a box, so
  // four boxes take `autoFocus`; their props moved onto one line each, and seven more lines paid off. FAST-PLAN-1 (D-1212): the
  // live refusal came in with its rule in `livePrecision.ts`, and the price box's props went onto one line — four more.
  'client/features/cards/risk/RiskFields.tsx': 280,
  // `client/features/cards/risk/recompute.ts` paid its debt off with PLAN-3 and left this list: §11's seeded stop and 2R
  // target were removed (D-835), and it came in at 249. An entry removed, never to return.
  // `server/repository/cards.ts` paid its debt off on day 23B-5 and left this list: the closures' predicate would have
  // grown it, so the open plans moved to `open-plans.ts` whole (D-141's note — extract, never trim the reasoning).
  // `shared/schemas/card.ts` paid its debt off on day 18 and left this list. `mt5_ticket` could not be
  // added to a file 57 lines over the limit, so the two cross-column rules — pure, and naming no kind —
  // moved to `card-rules.ts` and the row schema came in at 244. An entry removed, never to return.
}

/** Lines as `wc -l` counts them: a trailing newline ends the last line rather than starting another. */
function linesOf(path: string): number {
  const text = readFileSync(join(ROOT, path), 'utf8')
  const breaks = text.split('\n').length - 1
  return text.endsWith('\n') ? breaks : breaks + 1
}

const isTest = (path: string): boolean => /\.test\.tsx?$/.test(path)

const SOURCE = SCANNED_DIRECTORIES.flatMap((directory) => sourceFilesUnder(directory)).filter((path) => !isTest(path))

describe('the ~250-line rule, as a ratchet', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('scans real files, and finds every grandfathered one among them', () => {
    // §7: a guard whose walk found nothing would pass everything.
    expect(SOURCE.length).toBeGreaterThan(100)
    expect(Object.keys(GRANDFATHERED).filter((path) => !SOURCE.includes(path))).toEqual([])
  }, 60_000)

  it('no source file outside the list is over the limit', () => {
    const over = SOURCE.filter((path) => !(path in GRANDFATHERED))
      .map((path) => ({ path, lines: linesOf(path) }))
      .filter(({ lines }) => lines > LIMIT)
      .map(({ path, lines }) => `${path} is ${String(lines)} lines — split it; the list below may not grow`)

    expect(over).toEqual([])
  }, 60_000)

  it('no grandfathered file has moved from its ceiling', () => {
    const moved = Object.entries(GRANDFATHERED).flatMap(([path, ceiling]) => {
      const lines = linesOf(path)
      if (lines > ceiling) return [`${path} grew to ${String(lines)} lines, past its ceiling of ${String(ceiling)}`]
      if (lines <= LIMIT) return [`${path} is ${String(lines)} lines, under the limit — remove its entry`]
      if (lines < ceiling) return [`${path} shrank to ${String(lines)} lines — lower its ceiling to ${String(lines)}`]
      return []
    })

    expect(moved).toEqual([])
  })

  it('the list only ever shrinks', () => {
    const grown = Object.entries(GRANDFATHERED).flatMap(([path, ceiling]) => {
      const recorded = RECORDED_ON_11E[path]
      if (recorded === undefined) return [`${path} was added to the list — split the file instead`]
      if (ceiling > recorded) return [`${path}'s ceiling was raised from ${String(recorded)} to ${String(ceiling)}`]
      return []
    })

    expect(grown).toEqual([])
  })
})
