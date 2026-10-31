import { z } from 'zod'

import { decimalProblem, parsePriceToScaled } from '../price.ts'
import { GRADE_WHY_MAX, GradeSchema } from '../schemas/grade.ts'

/**
 * **A scenario in Claude's answer, as the starting values of a #plan** (AI-1A item 2, D-802). Pure.
 *
 * The contract (`server/ai/contract.ts`) asks every scenario to be written twice: in Farsi for him to read, and once
 * more as a fenced `scenario` block — one JSON object, its prices **as strings** exactly as the context pack prints
 * them. «ساخت #plan» appears only when that block reads; its numbers go into the plan form through the price parser,
 * so no float ever holds a price (rule 1's spirit for prices, D-022). One schema, no versions, no extra fields
 * (scope-warden's cut).
 */
export const SCENARIO_FENCE = /```scenario[ \t]*\r?\n([\s\S]*?)\r?\n```/

const Price = z.string().trim().min(1).max(24)
const Line = z.string().trim().min(1).max(500)

export const ScenarioSchema = z.strictObject({
  symbol: z.string().trim().min(1).max(32),
  direction: z.enum(['LONG', 'SHORT']),
  entry: Price,
  stop: Price,
  target: Price,
  trigger: Line,
  invalidation: Line,
  /**
   * **Claude's proposed grade, with one sentence** (PLAN-3 item 1, D-837) — optional, so every answer written before
   * still reads. Shown beside the rule's grade in the plan form, never applied: the rule's stands until he changes it.
   */
  grade: GradeSchema.optional(),
  grade_why: z.string().trim().min(1).max(GRADE_WHY_MAX).optional(),
})
export type Scenario = z.infer<typeof ScenarioSchema>

/** The first scenario block of an answer, or null when there is none or it does not read. */
export function parseScenario(answer: string): Scenario | null {
  const block = SCENARIO_FENCE.exec(answer)?.[1]
  if (block === undefined) return null
  let json: unknown
  try {
    json = JSON.parse(block)
  } catch {
    return null
  }
  const parsed = ScenarioSchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

/** The answer as he reads it: the machine block taken out, the Farsi left. */
export function withoutScenarioBlock(answer: string): string {
  return answer.replace(SCENARIO_FENCE, '').trim()
}

/**
 * **A card's body with his own scenario in it** (UX-7 item 8, D-844) — the block the parser reads, written by
 * «افزودن سناریو», never typed: what he wrote, a blank line, then the fenced JSON. No scenario: his words as they are.
 */
export function composeBody(text: string, scenario: Scenario | null): string {
  if (scenario === null) return text
  const block = `\`\`\`scenario\n${JSON.stringify(scenario)}\n\`\`\``
  return text.trim() === '' ? block : `${text.trimEnd()}\n\n${block}`
}

/** The other way: what the box shows him, and the scenario the form edits. A block that does not read stays his text. */
export function splitBody(body: string): { readonly text: string; readonly scenario: Scenario | null } {
  const scenario = parseScenario(body)
  return scenario === null ? { text: body, scenario: null } : { text: withoutScenarioBlock(body), scenario }
}

export interface ScenarioSeed {
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  readonly entry_price_scaled: number
  readonly stop_price_scaled: number
  readonly target_price_scaled: number
  readonly trigger: string
  readonly invalidation: string
}

/**
 * The scenario's numbers at the instrument's scale — or null, and no button, when a price does not read at that scale,
 * the stop is not on the losing side or the target not on the winning side. A plan opened from a scenario that cannot
 * be saved would be a form he must repair with nothing to say which number came from Claude.
 */
export function scenarioSeedOf(scenario: Scenario, priceScale: number): ScenarioSeed | null {
  const prices = [scenario.entry, scenario.stop, scenario.target]
  if (prices.some((price) => decimalProblem(price, priceScale) !== null)) return null
  const [entry, stop, target] = prices.map((price) => parsePriceToScaled(price, priceScale)) as [number, number, number]
  const long = scenario.direction === 'LONG'
  if (long ? !(stop < entry && entry < target) : !(target < entry && entry < stop)) return null
  return {
    symbol: scenario.symbol,
    direction: scenario.direction,
    entry_price_scaled: entry,
    stop_price_scaled: stop,
    target_price_scaled: target,
    trigger: scenario.trigger,
    invalidation: scenario.invalidation,
  }
}
