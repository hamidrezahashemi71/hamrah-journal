import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import type { z } from 'zod'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import { isMadeUnder } from '../../shared/card-kinds/made-under.ts'
import { offersReminder } from '../../shared/card-kinds/reminder.ts'
import { AutosaveInputSchema, CardTextSchema } from '../../shared/schemas/card-autosave.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { NO_RECORDED_STOPS } from '../../shared/schemas/card-blanks.ts'
import { CreateCardInputSchema, UpdateCardInputSchema } from '../../shared/schemas/card-input.ts'
import { NO_PLACE } from '../../shared/schemas/feed-place.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import * as cards from '../repository/cards.ts'
import { autosaveText, sameText } from '../repository/card-autosave.ts'
import { createCardWithBreakout } from '../repository/card-breakout.ts'
import { inheritPlanGrade } from '../repository/card-link.ts'
import { BY_OWNER, latestRevisionId } from '../repository/card-revisions.ts'
import { markNewPlanOnChart } from '../repository/plan-chart.ts'
import { recordOutsideCard } from '../repository/outside-cards.ts'
import { assertBlockNotTaken, takeInboxRow, takePastedBlock } from '../repository/plan-inbox.ts'
import { linkSignalPlan } from '../repository/signal-plans.ts'
import { applyCardReminder } from '../repository/reminders.ts'
import { assertTriggerRequiredAllowed } from '../repository/plan-trigger.ts'
import { assertBornAllowed } from '../repository/day-pauses.ts'
import type { NewPlanOnChart } from '../plan-chart/settings-store.ts'
import { attachUnder, refusedBody, UnderRefused } from './attach-under.ts'
import { balanceAtPlan } from './balance-at-plan.ts'
import { fileLiveMoment } from './live-moment.ts'
import { setRevisionHeader } from './revision-header.ts'

/**
 * **Writing a card: create and patch** — moved out of `app.ts` whole when a #note's reminder, saved with its card in
 * one transaction (FIELD-1C, plan dialog Q4, D-590), would have grown that file past its ceiling (D-141). Mounted at
 * `/api` from `createApp`, so its errors are `toErrorResponse`'s, as before, and the typed client's paths are unchanged.
 */
const notFound = { error: 'not found' } as const

/**
 * **A patch from the #note editor names the text it last read** (NOTE-1A, `data-integrity-reviewer`'s S1, D-966): its save
 * and its close's seal carry `expected`, and a card holding another text — another tab's autosave, his marks set on the read
 * screen — is answered 409 with nothing written, exactly as autosave is. Absent: no check, as every other form's patch —
 * last-write-wins. The editor names it on every save of a card that exists; the one patch it sends without is the retry of
 * a create whose screenshots failed, on the card that same dialog has just written (the re-review's minor 2).
 */
const PatchSchema = UpdateCardInputSchema.extend({ expected: CardTextSchema.optional() })
const CHANGED = { error: 'this note changed elsewhere since the editor read it — nothing was saved; close it and open it again', refused: 'CHANGED' } as const

/**
 * **A new card as `POST /api/cards` writes it** — the four columns the server owns or defaults, the rest as parsed. Also
 * «گفت‌وگو»'s «ذخیره به‌عنوان #analysis» (AI-1A, D-802), so an answer saved as a card is created exactly as one he
 * typed. Call inside the caller's transaction.
 *
 * The position columns ride in on the spread rather than being named one by one, which is what keeps a column added in
 * a future migration out of this function entirely: they are already parsed, already defaulted to null by
 * `CardRowSchema`, and this layer holds no rules about them.
 */
export function createCardNow(
  db: Db, input: Omit<z.infer<typeof CreateCardInputSchema>, 'reminder' | 'outside'>, at: string, now: () => Date, newId: () => string,
  /** `duplicated` (PLAN-DUP-1, D-1116): the trigger's lock is its source's own, written once at that plan's create, and its link is its source's — neither is judged or made here. */
  made: 'typed' | 'duplicated' = 'typed',
): Card {
  const instant = now()
  const day = input.day ?? localDay(instant)
  assertBornAllowed(db, input, instant) // PAUSE-1 (D-1120): a new plan, refused while the day is paused — first, so nothing is written
  if (made === 'typed') assertTriggerRequiredAllowed(db, input) // UX-8 A2: the trigger lock only on a plan made from a prep card (D-978)
  // With BRK-1's automatic #analysis link and its pending snapshot (D-869, D-870).
  return createCardWithBreakout(db, {
    ...input,
    day,
    occurred_at: input.occurred_at ?? at,
    timeframe: input.timeframe ?? null,
    body: input.body ?? '',
    profit_minor: input.profit_minor ?? null,
    loss_minor: input.loss_minor ?? null,
    balance_at_plan_minor: balanceAtPlan(db, input.kind, input.account_id),
    deleted_at: null, settles_card_id: null, starred: 0, show_on_chart: 0, day_tack: null, ...NO_PLACE, triggered_at: null, ref: null, ...NO_RECORDED_STOPS, // only the day sync links a result (D-334) or sets these (D-375); `createCard` writes the ref (D-975)
    live_of_card_id: null, live_revision_id: null, attached_to_card_id: null, // a #live is born, never sent; a drag nests (LIVE-1); marks and paragraphs ride in parsed — an editor kind's only (NOTE-1A)
    sort_index: nextSortIndex(cards.getMaxSortIndex(db, input.account_id, day)),
    id: newId(),
    created_at: at,
    updated_at: at,
  }, BY_OWNER, made === 'typed' ? 'automatic' : 'as-sent')
}

export function cardWriteRoutes({ db, now, newId, newPlanOnChart }: { db: Db; now: () => Date; newId: () => string; newPlanOnChart: NewPlanOnChart }) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    /**
     * A new card — `createCardNow`, and a #note's reminder with it. **Made under another** (`under_card_id`, UX-12 item 7,
     * D-1115): attached as his drag would have been, in this same transaction — all or nothing, so a refusal (409, the
     * attach's own) leaves no card behind and the form keeps every word. Only a kind the registry offers (400).
     */
    .post('/cards', zValidator('json', CreateCardInputSchema), (c) => {
      const { reminder, signal_id: signalId, under_card_id: under, outside, ...input } = c.req.valid('json')
      // A #note's «یادآور» rides in the same request (FIELD-1C, Q4): written with the card in one transaction, or neither.
      if (reminder !== undefined && !offersReminder(input.kind)) return c.json({ error: 'this kind has no reminder' } as const, 400)
      if (under !== undefined && !isMadeUnder(input.kind)) return c.json({ error: 'this kind is not made under another card' } as const, 400)

      const instant = now() // one reading: the card's stamp and the pause it is judged against (PAUSE-1)
      const at = nowIsoWithOffset(instant)
      const create = db.transaction(() => {
        // A file's plan already saved, its answer lost: said before a pause or any other refusal could stand in its place (D-1270).
        if (outside?.source === 'PLAN_FILE') assertBlockNotTaken(db, { blockSha: outside.block_sha256, accountId: input.account_id })
        const made = createCardNow(db, input, at, () => instant, newId)
        // A plan's first save, on the chart while the journal's switch is on (UX-11 item 28, D-1051) — every maker alike.
        const created = newPlanOnChart() ? markNewPlanOnChart(db, made) : made
        // A plan made from a shadow signal keeps it, or nothing is written (UX-11 item 29, D-1052).
        if (signalId !== undefined) linkSignalPlan(db, { signalId, card: created, madeAt: new Date(created.created_at).toISOString() })
        // A plan born from outside text keeps what the text said of itself, and its file is taken — or nothing is written (SCAN-2, D-1262).
        // The file's age and first read are its row's, never the page's; a pasted block that also waits in the folder is no longer offered (D-1270).
        const taken = outside?.source === 'PLAN_FILE' ? takeInboxRow(db, { blockSha: outside.block_sha256, card: created }) : null
        if (outside !== undefined) recordOutsideCard(db, created, taken === null ? outside : { ...outside, age_seconds: taken.age_seconds, seen_at: taken.seen_at })
        if (outside?.source === 'PLAN_BLOCK') takePastedBlock(db, { blockSha: outside.block_sha256, card: created })
        applyCardReminder(db, created, reminder, now(), newId)
        // «ثبت معامله» from a graded plan: the trade takes the plan's grade into its revision 0 (PLAN-3, D-837).
        if (created.from_plan_card_id !== null) inheritPlanGrade(db, created.id, created.updated_at, { ...BY_OWNER, join: latestRevisionId(db, created.id) })
        return under === undefined ? (cards.getCard(db, created.id) ?? created) : attachUnder(db, created.id, under, at)
      })
      let card: Card
      try {
        card = create()
      } catch (cause: unknown) {
        if (cause instanceof UnderRefused) return c.json(refusedBody(cause.refusal), 409)
        throw cause
      }
      // Its revision 0, for the save's images to join (FIELD-1E, D-604).
      setRevisionHeader(c, latestRevisionId(db, card.id))
      return c.json(card, 201)
    })

    /**
     * Patch a card. Moving one to another day re-positions it at the END of that day
     * (SPEC.md §5) — otherwise it would keep the index it held in its old day and collide with
     * whatever already sits there.
     */
    .patch('/cards/:id', zValidator('json', PatchSchema), (c) => {
      const id = c.req.param('id')
      const { reminder, expected, ...patch } = c.req.valid('json')

      const current = cards.getCard(db, id)
      if (current === null) return c.json(notFound, 404)
      if (reminder !== undefined && !offersReminder(current.kind)) return c.json({ error: 'this kind has no reminder' } as const, 400)
      if (expected !== undefined && getCardKind(current.kind).writing !== 'editor') return c.json({ error: 'this kind is not written in the editor' } as const, 400)

      const movedTo = patch.day !== undefined && patch.day !== current.day ? patch.day : null
      const withPosition: cards.CardUpdate =
        movedTo === null
          ? patch
          : {
              ...patch,
              sort_index: nextSortIndex(cards.getMaxSortIndex(db, current.account_id, movedTo)),
            }

      const held = latestRevisionId(db, id)
      const updated = db.transaction(() => {
        // Read inside the write, so nothing lands between the check and the save.
        const stored = expected === undefined ? null : cards.getCard(db, id)
        if (stored !== null && expected !== undefined && !sameText(stored, expected)) return 'changed' as const
        const written = cards.updateCard(db, id, withPosition, stamp(), BY_OWNER)
        if (written !== null) applyCardReminder(db, written, reminder, now(), newId)
        // His edit of an open trade is a moment of it, filed as a #live in the same transaction (LIVE-1).
        const opened = latestRevisionId(db, id)
        if (written !== null && opened !== held) fileLiveMoment(db, { cardId: id, revisionId: opened, written: BY_OWNER }, { now, newId })
        return written
      })()
      if (updated === null) return c.json(notFound, 404)
      if (updated === 'changed') return c.json(CHANGED, 409)
      // The revision this save wrote, for its images to join; none when it changed no column (D-604).
      const revision = latestRevisionId(db, id)
      setRevisionHeader(c, revision === held ? null : revision)
      return c.json(updated)
    })

    /**
     * **The editor's autosave** (NOTE-1A, D-966): an editor kind's text, written with no revision — the seal, the patch
     * above, records it. 409 `{ refused: 'CHANGED' }` when the card no longer holds the text the editor last read.
     */
    .put('/cards/:id/autosave', zValidator('json', AutosaveInputSchema), (c) => {
      const { expected, ...text } = c.req.valid('json')
      const saved = autosaveText(db, c.req.param('id'), text, expected, stamp())
      if (saved === null) return c.json(notFound, 404)
      if (saved === 'changed') return c.json({ refused: 'CHANGED' } as const, 409)
      return c.json(saved)
    })
}
