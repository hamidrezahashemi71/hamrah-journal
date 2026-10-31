import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { WorkInstrumentsSchema, workCopyFor, type WorkCopyOutcome } from '../../shared/sim/work-instruments.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import { defineInstrument, definitionRow } from '../repository/define-instrument.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { InstrumentAuto } from '../terminal/instrument-auto.ts'

/**
 * **The simulator's journal takes his journal's trade-proved definition of the played symbol** (UX-7 item 9, D-841) —
 * mounted by `boot.ts`, so only in SIM; his journal has no such route and takes rows from nowhere.
 *
 * His journal's supervisor posts its MANUAL rows when the engine's health first answers (`supervisor.ts`). This reads
 * the replay's specification itself, binds the account by that reading's login (D-264), and writes only onto that
 * account and only a symbol it does not define: `defineInstrument`'s one INSERT, the row his journal's fill proves,
 * judged against THIS reading (`workCopyFor` → `reuseFor`), with the reading in its `spec_` columns and the fill in its
 * six. A refusal is noted on the shared pass, so the simulator's checklist says why (in memory, as D-832's «بله»).
 */
export function workInstrumentRoutes(deps: { readonly db: Db; readonly terminal: Pick<TerminalSource, 'readSpecification'>; readonly auto: InstrumentAuto; readonly now: () => Date }) {
  return new Hono().post('/', zValidator('json', WorkInstrumentsSchema), async (c) => {
    const { symbol, sources } = c.req.valid('json')
    const said = (outcome: WorkCopyOutcome) => c.json(outcome)

    const reading = await deps.terminal.readSpecification(symbol, c.req.raw.signal)
    if (reading.state !== 'present' || reading.spec.symbol !== symbol) return said({ outcome: 'unread' })
    const { spec } = reading
    const account = accountBoundTo(deps.db, spec.account_login)
    if (account === null || account.archived_at !== null) return said({ outcome: 'unread' })
    if (getInstrument(deps.db, account.id, symbol) !== null) return said({ outcome: 'held' })

    const copy = workCopyFor(spec, sources)
    if (!copy.ok) {
      if (copy.reason === 'none') return said({ outcome: 'none' })
      deps.auto.noteRefused(account.id, { symbol, from_login: copy.from_login, reason: copy.reason, source: 'work' })
      return said({ outcome: 'refused', reason: copy.reason, from_login: copy.from_login })
    }
    const written = defineInstrument(deps.db, definitionRow(account.id, symbol, copy.figures, copy.fill, spec, nowIsoWithOffset(deps.now())))
    return said(written.ok ? { outcome: 'copied', from_login: copy.fill.login, ticket: copy.fill.ticket } : { outcome: 'held' })
  })
}
