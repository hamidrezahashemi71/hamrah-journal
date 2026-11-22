import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { offersReminder } from '../../shared/card-kinds/reminder.ts'
import { canSnooze, done, snooze } from '../../shared/reminders/schedule.ts'
import { ReminderInputSchema } from '../../shared/schemas/reminder.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getCard } from '../repository/cards.ts'
import { getReminder, listOpenReminders, setReminderOfCard, writeReminder } from '../repository/reminders.ts'

/**
 * **His reminders** (FIELD-1C, owner's brief of 2026-10-18; D-587) — the sidebar's list, the card's «یادآور» dialog,
 * «۱۰ دقیقه بعد» and «دیده شد» (its `done`; «انجام شد» until UX-11 item 27). A journal read and write only: ringing is the server loop's pass, and the browser's
 * notification the page's own. Every answer is the whole open list, so the sidebar, the bell and the page's one timer
 * re-read nothing.
 */
const notFound = { error: 'not found' } as const

export function reminderRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const list = () => ({ reminders: listOpenReminders(db) })

  return new Hono()
    .get('/reminders', (c) => c.json(list()))
    /** Set a note's reminder, or change its open one. A card in the bin is a 404; a kind with no reminder a 400. */
    .put('/reminders/card/:cardId', zValidator('json', ReminderInputSchema), (c) => {
      const card = getCard(db, c.req.param('cardId'))
      if (card === null) return c.json(notFound, 404)
      if (!offersReminder(card.kind)) return c.json({ error: 'this kind has no reminder' } as const, 400)
      setReminderOfCard(db, card.id, c.req.valid('json'), nowIsoWithOffset(now()), newId)
      return c.json(list())
    })
    /** «۱۰ دقیقه بعد»: a ring only (`canSnooze`) — a done one is not brought back, and one not yet rung keeps its time. */
    .post('/reminders/:id/snooze', (c) => {
      const reminder = getReminder(db, c.req.param('id'))
      if (reminder === null || reminder.status === 'done') return c.json(notFound, 404)
      if (!canSnooze(reminder)) return c.json({ error: 'only a reminder that has rung can be snoozed' } as const, 409)
      writeReminder(db, snooze(reminder, now()), reminder.status)
      return c.json(list())
    })
    /** «دیده شد» (`done`): kept, hidden, never rings again. Pressing it twice is harmless. */
    .post('/reminders/:id/done', (c) => {
      const reminder = getReminder(db, c.req.param('id'))
      if (reminder === null) return c.json(notFound, 404)
      if (reminder.status !== 'done') writeReminder(db, done(reminder, now()), reminder.status)
      return c.json(list())
    })
}
