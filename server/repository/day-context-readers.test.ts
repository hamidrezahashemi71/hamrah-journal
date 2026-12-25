import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **Every reader of the day's calls has decided what an adopted re-check is to it — held by the source** (UX-10B, D-1019;
 * data-integrity-reviewer's M8). A call he adopted from a re-check is live from the press; the 09:30 reference never reads
 * it. Which of the two a reader is, is a decision: a new reader, on the server, in `shared/` or on the screen, fails here
 * first and must name its reason.
 *
 * Red-proof, against this file alone: `server/prep/read.ts` back on `listDayContexts` — red.
 */
const READERS: Readonly<Record<string, string>> = {
  // The rule and the repository themselves.
  'server/repository/day-contexts.ts': 'the one place the table is read',
  'shared/day-context/alignment.ts': '`contextAt`, `currentContext` and `referenceCalls`: the rule itself',
  // On the day's reference: an adopted re-check never reaches these.
  'server/prep/read.ts': 'REFERENCE — the prep trend a level’s plan follows',
  'shared/day-context/v2.ts': 'REFERENCE — `bucketRows` over the calls its route filters through `referenceCalls`',
  // In force from the press on.
  'server/signals/pass.ts': 'IN FORCE AT ITS MINUTE — every call, an adopted re-check included: the shadow signals’ kept side and context_in_force (0052; UX-11 item 31, D-1053)',
  'server/signals/rows.ts': 'IN FORCE AT ITS MINUTE — judges each hit against its own symbol’s of the calls `pass.ts` hands it (DAY-SYMBOLS-1, D-1223)',
  'server/live/tick.ts': 'IN FORCE — hands R25/R26 every call of the day',
  'shared/live-guard/r25-r26-context.ts': 'IN FORCE — each fill by its own symbol’s call standing at it (DAY-SYMBOLS-1, D-1221); an earlier fill stays judged as it was',
  'server/ai/quality-input.ts': 'IN FORCE at a plan’s save — a prep level’s plan by `referenceCalls`, as its grade was',
  'server/analytics/derive/trades.ts': 'IN FORCE at the fill — context_in_force and context_source_in_force',
  'server/analytics/columns/trades.ts': 'the dictionary’s words for those two columns',
  'client/features/day-context/ContextRow.tsx': 'IN FORCE — the pressed choice, its own symbol’s (DAY-SYMBOLS-1, D-1219)',
  'client/features/day-context/proposal.ts': 'IN FORCE — the 09:30 proposal’s press only while its own symbol’s call in force differs (DAY-SYMBOLS-1, D-1218)',
  'client/features/day-context/weightInputs.ts': 'IN FORCE — the weight of a size, by its own symbol’s call (DAY-SYMBOLS-1, D-1222); `referenceWeights` for a prep level’s',
  'client/features/calculator/ScratchCalculator.tsx': 'IN FORCE — the calculator’s weight',
  'client/features/live-trade/NextAddBlock.tsx': 'IN FORCE — the next add’s weight',
  'client/features/day-status/summary.ts': 'IN FORCE — the folded status line',
  'client/features/plan-build/buildSeed.ts': 'BY KIND — through `sizingInputsOf`: a prep level’s on the reference, an analysis-built plan’s in force',
  'client/features/signals/signalSeed.ts': 'IN FORCE — a plan from a shadow signal is graded by its symbol’s call in force now (`ruleNow`), as any plan but a prep level’s (UX-11 item 29, D-1052)',
  'client/features/plan-build/usePlanBuildForm.ts': 'BY KIND — a typed plan’s rule grade in force; `chooseGrade` through `sizingInputsOf`',
  'client/features/routine/structure.ts': 'IN FORCE — the call the routine shows, the day’s symbol’s (DAY-SYMBOLS-1, D-1220); a different «تأیید» is his own new call',
  // Every call, as the record of the day.
  'server/http/day-context-routes.ts': 'EVERY CALL — the header’s view; the suggested weights filter through `referenceCalls`',
  'server/http/day-review-input.ts': 'EVERY CALL — the review, day.md and the export list what he called',
  'server/backup/export-day-calls.ts': 'EVERY CALL — a backup carries them whole (`dayCallRowsOf`, spread into `export.ts`)',
  'server/scan/read.ts': 'EVERY CALL OF ITS SYMBOL — each file of the market snapshot lists what he called on its own symbol (DAY-SYMBOLS-1 Part S, D-1225), each with its moment and its source, never its note (SCAN-1, D-1194)',
  'server/scan/symbols.ts': 'EVERY CALL — only the symbol each names: which symbols the market snapshot writes a file pair for (DAY-SYMBOLS-1 Part S, D-1224)',
  'server/repository/day-symbols.ts': 'EVERY CALL — only the symbol each names, so a symbol called once stays a row of its day (DAY-SYMBOLS-1, D-1218)',
}

const READS_THE_CALLS = /\b(?:list(?:All|Reference)?DayContexts(?:Between)?|contextAt|currentContext|weightFor|ruleNow)\s*\(/
const READS_THE_REFERENCE = /\blistReferenceDayContexts\s*\(/

describe('every reader of the day’s calls has decided', () => {
  const files = ['server', 'shared', 'client'].flatMap((root) => sourceFilesUnder(root)).filter((file) => !file.includes('.test.') && !file.includes('test-support'))
  const matching = (pattern: RegExp): string[] => files.filter((file) => pattern.test(readFileSync(join(ROOT, file), 'utf8'))).sort()

  it('reads the calls only where a file says why', () => {
    expect(matching(READS_THE_CALLS)).toEqual(Object.keys(READERS).sort())
  }, 60_000)

  it('reads the day’s reference from the table in the one that stays on it', () => {
    expect(matching(READS_THE_REFERENCE)).toEqual(['server/prep/read.ts', 'server/repository/day-contexts.ts'])
  }, 60_000)
})
