import { z } from 'zod'

import { MISTAKE_IDS, type MistakeId } from '../mistakes/index.ts'
import { ReviewAnswerSchema } from '../schemas/day-review.ts'
import { ExitWhySchema, type ExitWhy } from '../schemas/exit-why.ts'
import type { HypoOutcome } from '../schemas/missed-facts.ts'
import { IdSchema } from '../schemas/primitives.ts'

/**
 * **The evening draft's machine block, as both sides read it** (AI-1C, D-827). Pure.
 *
 * Claude writes the draft once as one fenced `evening` block: his three answers in the review's own order — the best
 * thing first (the owner's rule: strengths before mistakes) — then, per trade of the pack, a proposed reason for the
 * close and mistake tags from the registry, and one line per plan that was not acted on. Claude names trades and plans
 * by the pack's refs (`T1`, `P1`); the server judges the block against the pack and keeps the **draft** it writes from
 * it, with the cards' ids in place of the refs (`server/domain/ai/evening-draft.ts`). One schema each, no versions.
 */
export const EVENING_FENCE = /```evening[ \t]*\r?\n([\s\S]*?)\r?\n```/

/** An answer of the review, as the review holds it: one line, at most 120 characters (D-541). */
const Line = ReviewAnswerSchema
/** A plan's line says something: an empty one is no line. */
const PlanLine = ReviewAnswerSchema.refine((text) => text !== '', 'a plan’s line is not empty')
const Mistakes = z.array(z.enum(MISTAKE_IDS)).max(MISTAKE_IDS.length).refine((tags) => new Set(tags).size === tags.length, 'a tag once')

export const TRADE_REF = /^T[1-9][0-9]?$/
export const PLAN_REF = /^P[1-9][0-9]?$/

/** What Claude writes. */
export const EveningAnswerSchema = z.strictObject({
  best: Line,
  mistake: Line,
  tomorrow: Line,
  trades: z.array(z.strictObject({ ref: z.string().regex(TRADE_REF), exit_why: ExitWhySchema.nullable(), mistakes: Mistakes })).max(99),
  plans: z.array(z.strictObject({ ref: z.string().regex(PLAN_REF), line: PlanLine })).max(99),
})
export type EveningAnswer = z.infer<typeof EveningAnswerSchema>

/** What the server keeps, written by code from a judged answer: the cards themselves, never a ref. */
export const EveningDraftSchema = z.strictObject({
  best: Line,
  mistake: Line,
  tomorrow: Line,
  trades: z.array(z.strictObject({ card_id: IdSchema, exit_why: ExitWhySchema.nullable(), mistakes: Mistakes })),
  plans: z.array(z.strictObject({ card_id: IdSchema, line: PlanLine })),
})
export type EveningDraft = z.infer<typeof EveningDraftSchema>

/**
 * **The draft as the review form reads it** (AI-1C): the three lines, and each proposal beside what the card holds
 * now — so «اعمال» knows what it adds to, and a proposal already on the card reads as done. Built by the server from
 * the day's newest draft and the day's live cards; a card deleted since is left out.
 */
export interface DraftTradeView {
  readonly card_id: string
  /** The trade's time, `HH:MM`, and `SYMBOL SIDE`. */
  readonly time: string
  readonly label: string
  readonly mistake_tags: readonly MistakeId[]
  readonly proposed_mistakes: readonly MistakeId[]
  /** The card that closed it, with his reason as it stands; null while it is open. */
  readonly closing: { readonly card_id: string; readonly exit_why: ExitWhy | null } | null
  readonly proposed_exit_why: ExitWhy | null
}

export interface DraftPlanView {
  readonly card_id: string
  readonly time: string
  readonly label: string
  /** The «از دست رفت» verdict, when he marked it missed and the bars were read; null otherwise. */
  readonly verdict: HypoOutcome | null
  readonly line: string
}

export interface DraftView {
  readonly made_at: string
  readonly best: string
  readonly mistake: string
  readonly tomorrow: string
  readonly trades: readonly DraftTradeView[]
  readonly plans: readonly DraftPlanView[]
}

/** The three answers a draft prefills, in the form's order. */
export const DRAFT_FIELDS = ['best', 'mistake', 'tomorrow'] as const
export type DraftField = (typeof DRAFT_FIELDS)[number]

function blockOf<T>(text: string, schema: z.ZodType<T>): T | null {
  const block = EVENING_FENCE.exec(text)?.[1]
  if (block === undefined) return null
  let json: unknown
  try {
    json = JSON.parse(block)
  } catch {
    return null
  }
  const parsed = schema.safeParse(json)
  return parsed.success ? parsed.data : null
}

/** Claude's block, or null when there is none or it does not read. */
export const parseEveningAnswer = (answer: string): EveningAnswer | null => blockOf(answer, EveningAnswerSchema)

/** A kept draft read back from its message, or null. */
export const parseEveningDraft = (body: string): EveningDraft | null => blockOf(body, EveningDraftSchema)

/** The message body a draft is kept as — the same fence, so one reader serves both. */
export const eveningDraftBody = (draft: EveningDraft): string => `\`\`\`evening\n${JSON.stringify(EveningDraftSchema.parse(draft))}\n\`\`\``

/**
 * **The mark that a day's evening draft was asked for** — the question row the server writes before the call, as the
 * morning card's (D-807). The day's thread holding it is the fact "asked today"; a question he types may not begin
 * with it (`AiQuestionSchema`), so it cannot be forged from the box.
 */
export const EVENING_MARK = '⟨پیش‌نویس مرور⟩'
