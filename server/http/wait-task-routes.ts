import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { WaitOrderSchema, WaitStartSchema, WaitTaskInputSchema } from '../../shared/schemas/wait-task.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import {
  addWaitTask, countRemindersOfWaitTask, deleteWaitTask, editWaitTask, finishWaitTask, getWaitTask, listWaitTasks, reorderWaitTasks,
  skipWaitTask, startWaitTask,
} from '../repository/wait-tasks.ts'

/**
 * **«فهرست انتظار»** (WAIT-1, D-785) — the box beside the day: the list, add, edit, delete, a drag's order, and «شروع» /
 * «تمام» / «رد». Every answer is the whole list as the box draws it, so the box re-reads nothing. One list for the
 * journal, the same on every account (D-785).
 */
const notFound = { error: 'not found' } as const

export function waitTaskRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const list = () => ({ tasks: listWaitTasks(db) })

  return new Hono()
    .get('/wait-tasks', (c) => c.json(list()))
    .post('/wait-tasks', zValidator('json', WaitTaskInputSchema), (c) => {
      addWaitTask(db, c.req.valid('json'), nowIsoWithOffset(now()), newId)
      return c.json(list())
    })
    .put('/wait-tasks/order', zValidator('json', WaitOrderSchema), (c) => {
      if (!reorderWaitTasks(db, c.req.valid('json').ids)) {
        return c.json({ error: 'the list has changed since it was drawn — read it again' } as const, 409)
      }
      return c.json(list())
    })
    .put('/wait-tasks/:id', zValidator('json', WaitTaskInputSchema), (c) => {
      if (!editWaitTask(db, c.req.param('id'), c.req.valid('json'))) return c.json(notFound, 404)
      return c.json(list())
    })
    /** What its delete takes: its reminders, done ones too (rule 6) — asked before the box's confirmation. */
    .get('/wait-tasks/:id/delete-counts', (c) => {
      if (getWaitTask(db, c.req.param('id')) === null) return c.json(notFound, 404)
      return c.json({ reminders: countRemindersOfWaitTask(db, c.req.param('id')) })
    })
    .delete('/wait-tasks/:id', (c) => {
      if (!deleteWaitTask(db, c.req.param('id'))) return c.json(notFound, 404)
      return c.json(list())
    })
    .post('/wait-tasks/:id/start', zValidator('json', WaitStartSchema), (c) => {
      const started = startWaitTask(db, c.req.param('id'), c.req.valid('json').remind, now(), newId)
      if (started === 'missing') return c.json(notFound, 404)
      if (started === 'busy') return c.json({ error: 'another task is under way — finish or skip it first' } as const, 409)
      if (started === 'not-waiting') return c.json({ error: 'this task is not waiting to be started' } as const, 409)
      return c.json(list())
    })
    /** «تمام» and «رد» pressed twice are harmless: the second finds nothing to change and answers the list. */
    .post('/wait-tasks/:id/done', (c) => {
      finishWaitTask(db, c.req.param('id'), now())
      return c.json(list())
    })
    .post('/wait-tasks/:id/skip', (c) => {
      skipWaitTask(db, c.req.param('id'), now())
      return c.json(list())
    })
}
