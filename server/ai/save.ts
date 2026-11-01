import { withoutScenarioBlock } from '../../shared/ai/scenario.ts'
import { answerSymbolOf } from '../../shared/analysis-symbol.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { sourceNamed, type AiSource } from '../../shared/schemas/ai-source.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { CreateCardInputSchema } from '../../shared/schemas/card-input.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { createCardNow } from '../http/card-write-routes.ts'
import { listAllAiSources } from '../repository/ai-sources.ts'
import { answerToBuild, getAiMessage, markAiMessageSaved } from '../repository/ai-threads.ts'
import { analysisSymbolFor } from '../repository/analysis-symbol.ts'

/** 0029's seeded "Claude" — found by its id first, so a source he renamed is still the one (D-466's rule). */
export const CLAUDE_SOURCE_ID = 'a15c0000-0000-4000-8000-000000000001'

export type SaveRefusal = 'NOT_FOUND' | 'NOT_AN_ANSWER' | 'ALREADY_SAVED' | 'NO_SOURCE'

/** The source an AI card is signed with: the seeded Claude by its id, else one named Claude — the morning card's too (AI-1B). */
export function claudeSourceOf(db: Db): AiSource | undefined {
  const sources = listAllAiSources(db)
  return sources.find((source) => source.id === CLAUDE_SOURCE_ID) ?? sourceNamed(sources, 'Claude')
}

/**
 * **«ذخیره به‌عنوان #analysis»: one answer, one card, on his click** (AI-1A item 2, D-802). In one transaction: an
 * ANALYSIS card on the conversation's day, created exactly as one he typed (`createCardNow`), with the existing fields
 * only — `author` 'AI' and `author_source_id` the journal's Claude — and the answer marked saved, so it is never saved
 * twice. The card holds the Farsi; the machine `scenario` block is left out (its numbers are in the Farsi too). His
 * screenshots, if he sent any, follow through the card's own image route.
 */
export function saveAnswerAsAnalysis(db: Db, messageId: string, now: () => Date, newId: () => string): { readonly ok: true; readonly card: Card } | { readonly ok: false; readonly refused: SaveRefusal } {
  return db.transaction((): { readonly ok: true; readonly card: Card } | { readonly ok: false; readonly refused: SaveRefusal } => {
    const message = getAiMessage(db, messageId)
    if (message === null) return { ok: false, refused: 'NOT_FOUND' }
    if (message.role !== 'AI' || message.outcome !== 'ANSWERED') return { ok: false, refused: 'NOT_AN_ANSWER' }
    if (message.saved_card_id !== null) return { ok: false, refused: 'ALREADY_SAVED' }
    const claude = claudeSourceOf(db)
    if (claude === undefined) return { ok: false, refused: 'NO_SOURCE' }

    // Its symbol, filled as every #analysis's is (BRK-1, D-871): the answer's own, its question read with it.
    const asked = answerToBuild(db, message.account_id, message.id)
    const input = CreateCardInputSchema.parse({
      account_id: message.account_id,
      kind: CARD_KINDS.ANALYSIS.id,
      day: message.broker_day,
      body: withoutScenarioBlock(message.body),
      timeframe: null,
      author: 'AI',
      author_source_id: claude.id,
      analysis_symbol: analysisSymbolFor(db, message.account_id, message.broker_day, asked === null ? null : answerSymbolOf(asked.answer, asked.question)),
    })
    const card = createCardNow(db, input, nowIsoWithOffset(now()), now, newId)
    markAiMessageSaved(db, message.id, card.id)
    return { ok: true, card }
  })()
}
