import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { cardsOfKind } from '../../../shared/card-kinds/link.ts'
import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { PlayerQuerySchema, PlayerSwitchSchema, type PlayerView } from '../../../shared/sim/player/api.ts'
import { playerDayOf } from '../../../shared/sim/player/summary.ts'
import { M1_SECONDS } from '../../../shared/sp2l/bars.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import type { Db } from '../../db/connection.ts'
import { getAccount } from '../../repository/accounts.ts'
import { listCardsByDay } from '../../repository/cards.ts'
import { getInstrument } from '../../repository/instruments.ts'
import { listSettlingCards } from '../../repository/settling-cards.ts'
import { isTwin, playerOf, PlayerRefused, turnPlayer, twinOf } from '../../repository/sim-players.ts'
import type { PlayerReplay } from './replay.ts'
import { ensureTwin, TwinLoginHeld } from './twin.ts'

/**
 * **The switch and the day's line** (SIM-4, the brief's item 5) — the SIM journal's only route of the player, mounted by
 * `boot.ts` alone. Refused for an account that is not his own SIM account (another type, or a twin itself).
 *
 * **The first switch-on makes the twin** (`ensureTwin`, R1, made off) **and steps its book to the clock with no
 * decision, then switches it on**: the hits already passed are before the player existed, and are not his to back-fill —
 * every hit from then on is decided (taken, or recorded OFF while the switch is off). A login an orphaned twin holds is
 * refused by name (`login-held`), never cleared by a delete of the route's own.
 */
export interface PlayerRouteDeps {
  readonly db: Db
  readonly replay: PlayerReplay
  readonly now: () => Date
  readonly newId: () => string
}

export function playerRoutes({ db, replay, now, newId }: PlayerRouteDeps): Hono {
  const app = new Hono()
  const hisOf = (accountId: string): Account | null => {
    const his = getAccount(db, accountId)
    return his === null || his.account_type !== 'SIM' || isTwin(db, his.id) ? null : his
  }

  app.get('/', zValidator('query', PlayerQuerySchema), (c) => {
    const { account_id, day } = c.req.valid('query')
    // The twin's own page asks too: it is answered as its account's, saying it is the twin.
    const of = playerOf(db, account_id)?.of_account_id ?? null
    const his = hisOf(of ?? account_id)
    return his === null ? c.json({ refused: 'not-a-sim-account' } as const, 400) : c.json(viewOf(db, his, day, of === null ? 'OWNER' : 'TWIN'))
  })

  app.post('/', zValidator('json', PlayerSwitchSchema), async (c) => {
    const { account_id, day, on } = c.req.valid('json')
    const his = hisOf(account_id)
    if (his === null) return c.json({ refused: 'not-a-sim-account' } as const, 400)
    try {
      if (on) {
        // Made off, its book stepped to the clock, then on — so no look of the pass between the two can decide a hit
        // already passed (data-integrity-reviewer): a look reads the switch before the book, and the book moves first.
        const state = await replay.state()
        const player = ensureTwin({ db, his, playerLogin: state.account, now: now(), newId })
        const through = state.t - (state.t % M1_SECONDS) - M1_SECONDS
        if (!player.is_on && through > state.cursor) await replay.step(through)
        turnPlayer(db, 'SIM', player.account_id, true, nowIsoWithOffset(now()))
      } else {
        const standing = twinOf(db, his.id)
        if (standing !== null) turnPlayer(db, 'SIM', standing.account_id, false, nowIsoWithOffset(now()))
      }
      return c.json(viewOf(db, his, day, 'OWNER'))
    } catch (cause: unknown) {
      if (cause instanceof TwinLoginHeld) return c.json({ refused: 'login-held', error: cause.message } as const, 400)
      if (cause instanceof PlayerRefused) return c.json({ refused: 'player', error: cause.message } as const, 400)
      return c.json({ refused: 'replay', error: cause instanceof Error ? cause.message : String(cause) } as const, 502)
    }
  })
  return app
}

/** His switch, and the twin's day: its trades of the day priced by `tradeOutcome`, whatever day their closes fell on. */
function viewOf(db: Db, his: Account, day: string, self: PlayerView['self']): PlayerView {
  const player = twinOf(db, his.id)
  const twin = player === null ? null : getAccount(db, player.account_id)
  const base = { self, twin_id: player?.account_id ?? null, on: player?.is_on ?? false, no_risk_pct: his.risk_pct_max_bp === null, currency: his.currency }
  if (twin === null) return { ...base, day: null }
  const tradeKind = kindFilledFrom('DEAL', 'opening')?.id
  const trades = tradeKind === undefined ? [] : cardsOfKind(listCardsByDay(db, twin.id, day), tradeKind)
  const settling = listSettlingCards(db, twin.id, trades.map((trade) => trade.id))
  return { ...base, day: playerDayOf(trades, settling, (symbol) => (symbol === null ? undefined : getInstrument(db, twin.id, symbol) ?? undefined)) }
}
