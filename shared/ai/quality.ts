import { z } from 'zod'

import { QualityWhySchema } from '../schemas/ai-quality-label.ts'

/**
 * **The blind quality call's machine block, as both sides read it** (SIG-A engine, D-860; the owner's ruling: a second
 * call after the evening draft, whose pack holds only what was known before entry). Pure.
 *
 * Claude labels each of the day's shadow signals (`S1` …) and #plans (`P1` …) high or low with one sentence, or leaves
 * one out. The server judges the block against the pack and keeps a label per item, by its id — never the ref.
 */
export const QUALITY_FENCE = /```quality[ \t]*\r?\n([\s\S]*?)\r?\n```/
export const QUALITY_REF = /^[SP][1-9][0-9]?$/
/** The most items one call is asked about; the rest wait for no later call — a day holds far fewer. */
export const QUALITY_ITEMS_MAX = 40

export const QualityAnswerSchema = z.strictObject({
  quality: z.array(z.strictObject({
    ref: z.string().regex(QUALITY_REF),
    label: z.enum(['high', 'low']),
    why: QualityWhySchema,
  })).max(QUALITY_ITEMS_MAX),
})
export type QualityAnswer = z.infer<typeof QualityAnswerSchema>

/** Claude's block, or null when there is none or it does not read. */
export function parseQualityAnswer(text: string): QualityAnswer | null {
  const block = QUALITY_FENCE.exec(text)?.[1]
  if (block === undefined) return null
  let json: unknown
  try {
    json = JSON.parse(block)
  } catch {
    return null
  }
  const parsed = QualityAnswerSchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

/**
 * **The day's thread's record that the call was made** — a machine mark, never shown: the thread, the chat's history
 * and `day.md` leave it and its answer out (`listAiMessages`), so no later call reads a label and nothing is alerted.
 * Its answer's tokens are still on the day's meter: what was spent is spent.
 */
export const QUALITY_MARK = '⟨quality-labels⟩'
