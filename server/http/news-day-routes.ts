import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { daysBetween } from '../domain/day-export/names.ts'
import { getAccount } from '../repository/accounts.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { newsDaysOf } from '../live/news-day.ts'

export function newsDayRoutes({ db, calendar }: { db: Db; calendar: CalendarSource }) {
  return new Hono().get(
    '/:id',
    zValidator('param', z.strictObject({ id: IdSchema })),
    zValidator('query', z.strictObject({ from: LocalDaySchema, to: LocalDaySchema })),
    (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { from, to } = c.req.valid('query')
      const days = daysBetween(from, to)
      if (days === null) return c.json({ error: 'range' } as const, 400)
      return c.json({ days: newsDaysOf(db, calendar, account, days) })
    },
  )
}

export const NEWS_DAYS_PATH = '/api/news-days'
export type NewsDaysAppType = ReturnType<typeof newsDayRoutes>
