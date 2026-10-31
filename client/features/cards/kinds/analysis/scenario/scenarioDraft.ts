import { z } from 'zod'

import { ScenarioSchema, type Scenario } from '../../../../../../shared/ai/scenario.ts'
import { definitionFor } from '../../../../../../shared/instrument-definition.ts'
import { decimalProblem } from '../../../../../../shared/price.ts'
import { GRADES } from '../../../../../../shared/schemas/grade.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'

/**
 * **«افزودن سناریو» on a hand-written #analysis — the boxes, as text** (UX-7 item 8, D-844). Pure, so every case is a
 * test. The form never shows him JSON (the owner's no-JSON ruling): it edits these boxes, and the scenario block the
 * parser reads (`composeBody`) is written from them only once every box reads. The draft keeps them as they stand.
 */
export const ScenarioDraftSchema = z.strictObject({
  symbol: z.string().max(32),
  direction: z.enum(['', 'LONG', 'SHORT']),
  entry: z.string().max(24),
  stop: z.string().max(24),
  target: z.string().max(24),
  trigger: z.string().max(500),
  invalidation: z.string().max(500),
  grade: z.enum(['', ...GRADES] as const),
})
export type ScenarioDraft = z.infer<typeof ScenarioDraftSchema>

/** In the order he fills them in — the order a refusal names them, and Tab's (S3). */
export const SCENARIO_FIELDS = ['symbol', 'direction', 'entry', 'stop', 'target', 'trigger', 'invalidation'] as const
export type ScenarioField = (typeof SCENARIO_FIELDS)[number]
const PRICES = ['entry', 'stop', 'target'] as const

/** An open, empty scenario — its symbol already the account's when the account defines one only (S1). */
export function emptyScenario(instruments: readonly Pick<Instrument, 'symbol'>[]): ScenarioDraft {
  const [only] = instruments
  return { symbol: instruments.length === 1 && only !== undefined ? only.symbol : '', direction: '', entry: '', stop: '', target: '', trigger: '', invalidation: '', grade: '' }
}

export function draftOfScenario(scenario: Scenario): ScenarioDraft {
  const { symbol, direction, entry, stop, target, trigger, invalidation } = scenario
  return { symbol, direction, entry, stop, target, trigger, invalidation, grade: scenario.grade ?? '' }
}

export type ScenarioCheck =
  | { readonly ok: true; readonly scenario: Scenario }
  /** Boxes left empty, in his order; prices that do not read at the symbol's decimals. */
  | { readonly ok: false; readonly missing: readonly ScenarioField[]; readonly unreadable: readonly (typeof PRICES)[number][] }

/**
 * The scenario the boxes say, or what stops it. A price must read at the chosen symbol's decimals — the parser's own
 * question (`decimalProblem`), never a float. No reason is written for his grade: a reason is Claude's (`grade_why`).
 */
export function scenarioOfDraft(draft: ScenarioDraft, instruments: readonly Pick<Instrument, 'symbol' | 'price_scale'>[]): ScenarioCheck {
  const missing = SCENARIO_FIELDS.filter((field) => draft[field].trim() === '')
  const scale = definitionFor(instruments, draft.symbol === '' ? null : draft.symbol)?.price_scale ?? null
  const unreadable = PRICES.filter((field) => draft[field].trim() !== '' && (scale === null || decimalProblem(draft[field].trim(), scale) !== null))
  if (missing.length > 0 || unreadable.length > 0) return { ok: false, missing, unreadable }
  const parsed = ScenarioSchema.safeParse({
    symbol: draft.symbol, direction: draft.direction, entry: draft.entry, stop: draft.stop, target: draft.target,
    trigger: draft.trigger, invalidation: draft.invalidation, ...(draft.grade === '' ? {} : { grade: draft.grade }),
  })
  return parsed.success ? { ok: true, scenario: parsed.data } : { ok: false, missing: [], unreadable: [] }
}

/** For the form's draft (`draft.ts` keeps strings): the open scenario's boxes, or '' for none. */
export function scenarioDraftText(draft: ScenarioDraft | null): string {
  return draft === null ? '' : JSON.stringify(draft)
}

/** And back. A draft is untrusted input like any other: anything that is not the boxes' shape is no scenario. */
export function scenarioDraftOf(text: string | undefined): ScenarioDraft | null {
  if (text === undefined || text === '') return null
  try {
    const parsed = ScenarioDraftSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
