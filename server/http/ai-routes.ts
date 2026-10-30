import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { z } from 'zod'

import { AI_KEY_WRITE_FAILED, AiKeyInputSchema } from '../../shared/ai/key.ts'
import { AiQuestionSchema, type AiStreamEvent, type EveningOutcome, type EveningRefusal, type MorningOutcome, type MorningRefusal } from '../../shared/ai/wire.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { localDay } from '../../shared/time.ts'
import { makeEveningDraft } from '../ai/evening.ts'
import { makeMorningCard, type MorningDeps } from '../ai/morning.ts'
import { saveAnswerAsAnalysis } from '../ai/save.ts'
import { NO_BARS } from '../terminal/bars-source.ts'
import { aiToday, createAiAsker, keyStatusOf, type AiDeps } from '../ai/service.ts'
import { latestRevisionId } from '../repository/card-revisions.ts'
import { getAccount } from '../repository/accounts.ts'
import { PLAN_BUILD_PATH, planBuildRoutes } from './plan-build.ts'
import { setRevisionHeader } from './revision-header.ts'

/**
 * **«گفت‌وگو»'s routes** (AI-1A, D-795…D-802), mounted at `/api/ai` beside the live guard, whose status says whether a
 * position is open. **No answer of these ever carries the key**: the key route answers whether one is set, its last
 * four characters and the days left; the rest never read it at all.
 */
const notFound = { error: 'not found' } as const
const id = zValidator('param', z.strictObject({ id: IdSchema }))

export function aiRoutes(deps: AiDeps) {
  // One lock and one set of notes for the questions, «کارت صبح», «پیش‌نویس مرور» and — when the live guard passes its own — the passes.
  const shared: MorningDeps & { eveningNotes: Map<string, EveningRefusal> } = {
    ...deps, bars: deps.bars ?? NO_BARS, busy: deps.busy ?? new Set<string>(), notes: deps.notes ?? new Map<string, MorningRefusal>(), eveningNotes: deps.eveningNotes ?? new Map<string, EveningRefusal>(),
  }
  const ask = createAiAsker(shared)

  return new Hono()
    /** The box's state for today: the gate's verdict, the meter, the key's status and the day's conversation. */
    .get('/accounts/:id/today', id, (c) => {
      const account = getAccount(deps.db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      return c.json(aiToday(shared, account))
    })

    /**
     * «کارت صبح» — today's morning card on his press (AI-1B): the pass's own steps, budget and gate. A second press
     * adds a second card; the first stays. The answer is the card, or the one line saying why there is none.
     */
    .post('/accounts/:id/morning', id, async (c) => {
      const account = getAccount(deps.db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      const outcome: MorningOutcome = await makeMorningCard(shared, account)
      return c.json(outcome, outcome.state === 'made' ? 201 : 200)
    })

    /**
     * «پیش‌نویس مرور» — today's evening draft on his press (AI-1C): the pass's own steps, budget and gate, after
     * «پایان روز» only. A second press writes a second draft; the review form opens with the newest. The answer is the
     * draft, or the one line saying why there is none.
     */
    .post('/accounts/:id/evening', id, async (c) => {
      const account = getAccount(deps.db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      const outcome: EveningOutcome = await makeEveningDraft(shared, account)
      return c.json(outcome, outcome.state === 'made' ? 201 : 200)
    })

    /**
     * One question, answered as server-sent events (`AiStreamEvent`): pieces of the answer, then `done` or `refused`.
     * If the page goes away, the call still runs to its end and is written — what it spent is in the meter either way.
     */
    .post('/accounts/:id/messages', id, zValidator('json', AiQuestionSchema), (c) => {
      const account = getAccount(deps.db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      const question = c.req.valid('json')
      return streamSSE(c, async (stream) => {
        let gone = false
        stream.onAbort(() => { gone = true })
        let written = Promise.resolve()
        const emit = (event: AiStreamEvent): void => {
          if (gone) return
          written = written.then(() => stream.writeSSE({ data: JSON.stringify(event) })).catch(() => { gone = true })
        }
        await ask(account, question, emit)
        await written
      })
    })

    /** «ذخیره به‌عنوان #analysis»: the card, with its revision 0 in the header for his screenshots to join (D-604). */
    .post('/messages/:id/save-analysis', id, (c) => {
      const saved = saveAnswerAsAnalysis(deps.db, c.req.valid('param').id, deps.now, deps.newId)
      if (!saved.ok) return c.json({ error: saved.refused }, saved.refused === 'NOT_FOUND' ? 404 : 409)
      setRevisionHeader(c, latestRevisionId(deps.db, saved.card.id))
      return c.json(saved.card, 201)
    })

    /** «ساخت #plan» on a saved answer (PLAN-3): the bar pack's facts a whole plan is derived from — read, never written. */
    .route(PLAN_BUILD_PATH, planBuildRoutes(shared.bars, deps.db, deps.now))

    /** Settings → «حساب»: whether a key is set, its last four, the day it expires and the days left — never the key. */
    .get('/key', (c) => c.json(keyStatusOf(deps.keys, localDay(deps.now()))))

    /**
     * The key, into `data/secrets/` — the answer never carries it (D-795). A write that fails is its own answer, so the
     * form can say «ذخیره در secrets ناموفق» and not a format error (AI-1B item 00, D-804).
     */
    .put('/key', zValidator('json', AiKeyInputSchema), (c) => {
      const { key, expires_on } = c.req.valid('json')
      try {
        deps.keys.write({ key, expires_on })
      } catch (cause: unknown) {
        console.error(cause instanceof Error ? cause.message : 'the key could not be written')
        return c.json({ error: AI_KEY_WRITE_FAILED }, 500)
      }
      return c.json(keyStatusOf(deps.keys, localDay(deps.now())))
    })
}

export const AI_PATH = '/api/ai'
export type AiAppType = ReturnType<typeof aiRoutes>
