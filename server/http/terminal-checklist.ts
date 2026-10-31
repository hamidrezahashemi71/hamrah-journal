import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { LEAST_PROVING_PROFIT_MINOR } from '../../shared/instrument-definition.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import { fromWorkJournal } from '../../shared/sim/work-instruments.ts'
import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import type { Db } from '../db/connection.ts'
import type { NotifyFiles } from '../live/notify-files.ts'
import { accountBoundTo, getAccount, listAccounts } from '../repository/accounts.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { recorderBeat, type RecorderBeat } from '../terminal/heartbeats.ts'
import { NO_OUTCOME, type AutoOutcome, type InstrumentAuto } from '../terminal/instrument-auto.ts'
import { historyWindowFor } from './deal-windows.ts'

/**
 * **«آیا همه‌چیز وصل است؟» — what the «متاتریدر» checklist reads** (TERM-1 item 3, D-833). One read of the terminal,
 * the journal account its login is linked to (and the one the page was opened for, so a mismatch can name both), the
 * recorder's heartbeat, and that account's instruments after the journal has confirmed what it could by itself
 * (`instrument-auto.ts`, items 1–2). The executor's heartbeat and token the page reads from `/api/executor`, where they
 * already are. Read on his request — opening the page, «خواندن دوباره» — never on a timer.
 *
 * **The page records nothing by itself** but the automatic confirmations, each with its evidence, and the one answer
 * «بله» to «با معاملهٔ بعدی دوباره بسنجم؟», which is kept in memory only (D-832).
 */
type Named = Pick<Account, 'id' | 'name' | 'currency' | 'mt5_account_number'>

export interface ChecklistAnswer {
  readonly connector_url: string | null
  readonly reading: TerminalReading
  /** The account the terminal's login is linked to — null when unread or linked to none. */
  readonly bound: Named | null
  /** The account the page was opened for (`?account=`); null when none was named, or it does not exist. */
  readonly asked: Named | null
  readonly recorder: RecorderBeat | null
  readonly instruments: readonly Instrument[]
  /** In the simulator's journal: the symbols of `instruments` his journal handed over at its start, said «از ژورنال کار» (D-842). */
  readonly work_copies: readonly string[]
  readonly auto: AutoOutcome
  /** The least a deal must pay to prove a figure, in minor units — the refusal says it in his words (item 2). */
  readonly proving_minor: number
}

const named = (account: Account | null): Named | null =>
  account === null ? null : { id: account.id, name: account.name, currency: account.currency, mt5_account_number: account.mt5_account_number }

export function checklistRoutes(deps: { readonly db: Db; readonly terminal: TerminalSource; readonly auto: InstrumentAuto; readonly files: Pick<NotifyFiles, 'read'>; readonly now: () => Date; readonly instance: JournalInstance }) {
  return new Hono()
    .get('/', async (c) => {
      const signal = c.req.raw.signal
      const reading = await deps.terminal.read(signal)
      const askedId = IdSchema.safeParse(c.req.query('account'))
      const asked = askedId.success ? getAccount(deps.db, askedId.data) : null
      const login = reading.state === 'present' ? reading.snapshot.account.number : null
      const bound = login === null ? null : accountBoundTo(deps.db, login)
      const now = deps.now()
      let auto: AutoOutcome = NO_OUTCOME
      if (bound !== null) {
        const window = historyWindowFor(bound.opened_on, now)
        const history = await deps.terminal.readHistory(window.from, window.to, signal)
        // Whole, and this login's: with a deal the connector refused, nothing is judged from the read (D-518).
        const whole = history.state === 'present' && history.snapshot.account.number === login && history.snapshot.deals_refused.length === 0
        if (whole) auto = await deps.auto.look({ account: bound, snapshot: history.snapshot, now, signal })
      }
      const instruments = bound === null ? [] : listInstruments(deps.db, bound.id)
      const logins = new Set(listAccounts(deps.db).flatMap((account) => (account.mt5_account_number === null ? [] : [account.mt5_account_number])))
      const answer: ChecklistAnswer = {
        connector_url: deps.terminal.url, reading, bound: named(bound), asked: named(asked),
        recorder: login === null ? null : recorderBeat(deps.files, login, Math.floor(now.getTime() / 1000)),
        instruments, work_copies: instruments.filter((row) => fromWorkJournal(deps.instance, row, logins)).map((row) => row.symbol),
        auto, proving_minor: LEAST_PROVING_PROFIT_MINOR,
      }
      return c.json(answer)
    })

    /** «بله» to «با معاملهٔ بعدی دوباره بسنجم؟»: that deal is not asked about again until the journal restarts — and is still evidence (D-832). */
    .post('/set-aside', zValidator('json', z.strictObject({ account: IdSchema, ticket: z.string().regex(/^POSITION:[0-9]{1,20}$/) })), (c) => {
      const { account, ticket } = c.req.valid('json')
      if (getAccount(deps.db, account) === null) return c.json({ error: 'not found' } as const, 404)
      deps.auto.setAside(account, ticket)
      return c.body(null, 204)
    })
}

export const CHECKLIST_PATH = '/api/checklist'

export type ChecklistAppType = ReturnType<typeof checklistRoutes>
