import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { AiSourceCreateSchema, AiSourcePatchSchema } from '../../shared/schemas/ai-source.ts'
import { SessionIdSchema, SessionNoteInputSchema } from '../../shared/schemas/session-notes.ts'
import { SetupInputSchema } from '../../shared/schemas/setup.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { createAiSource, deleteAiSource, listAiSources, updateAiSource } from '../repository/ai-sources.ts'
import { listSessionNotes, saveSessionNote } from '../repository/session-notes.ts'
import { createSetup, listSetups, retireSetup, saveSetup } from '../repository/setups.ts'

/**
 * **The Settings page's lists: setups and AI sources** (SET-1, migration 0029), **and his session notes** (FIELD-3,
 * migration 0039, D-637), mounted at `/api` by `app.ts` — in
 * a file of their own for D-215's reason, `app.ts` being at its ceiling.
 *
 * Both lists are the journal's, not an account's, so no route here takes an account. Every write is an ordinary one:
 * the day's automatic backup is taken after it, and a backup carries both lists.
 *
 * **What a save of a setup does is the server's to decide** (`saveSetup` → `shared/setups/edit.ts`): the page sends
 * what he typed, and the answer says whether it was saved in place, saved as a new version, or refused — and why. A
 * refusal of that kind is a 409 with its reason, not an error: the page asks him for a new version label and sends
 * again. A name already taken, or a source still in use, is a 400 with a sentence (`WriteRefused`, in `app.ts`).
 *
 * There is no delete for a setup and no way to un-retire one: a version that is retired stays on its cards, and a
 * setup he trades again is a new version (`scope-warden`'s cut, D-510).
 */
export function settingsRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const stamp = (): string => nowIsoWithOffset(now())
  const notFound = { error: 'not found' } as const

  return new Hono()
    .get('/setups', (c) => c.json(listSetups(db)))
    .post('/setups', zValidator('json', SetupInputSchema), (c) => c.json(createSetup(db, newId(), c.req.valid('json'), stamp()), 201))
    .put('/setups/:id', zValidator('json', SetupInputSchema), (c) => {
      const saved = saveSetup(db, c.req.param('id'), c.req.valid('json'), newId, stamp())
      if (saved === null) return c.json(notFound, 404)
      if (saved.edit.how === 'refused') return c.json({ refused: saved.edit.reason }, 409)
      return c.json({ saved: saved.edit.how, setup: 'setup' in saved ? saved.setup : null })
    })
    .post('/setups/:id/retire', (c) => {
      const setup = retireSetup(db, c.req.param('id'), stamp())
      return setup === null ? c.json(notFound, 404) : c.json(setup)
    })

    .get('/ai-sources', (c) => c.json(listAiSources(db)))
    .post('/ai-sources', zValidator('json', AiSourceCreateSchema), (c) => c.json(createAiSource(db, newId(), c.req.valid('json').name, stamp()), 201))
    .patch('/ai-sources/:id', zValidator('json', AiSourcePatchSchema), (c) => {
      const source = updateAiSource(db, c.req.param('id'), c.req.valid('json'), stamp())
      return source === null ? c.json(notFound, 404) : c.json(source)
    })
    .delete('/ai-sources/:id', (c) => {
      const source = deleteAiSource(db, c.req.param('id'))
      return source === null ? c.json(notFound, 404) : c.json({ deleted: source.id })
    })

    /** Settings → «سشن‌ها»: one line per session; an empty line removes it. The answer is every note. */
    .get('/session-notes', (c) => c.json(listSessionNotes(db)))
    .put('/session-notes/:session', zValidator('param', z.strictObject({ session: SessionIdSchema })), zValidator('json', SessionNoteInputSchema), (c) =>
      c.json(saveSessionNote(db, c.req.valid('param').session, c.req.valid('json').note, stamp())))
}
