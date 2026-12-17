import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, deleteAccount } from './accounts.ts'
import { createCard } from './cards.ts'
import { defineInstrument } from './define-instrument.ts'
import {
  confirmFromFill,
  confirmFromMt5,
  countCardsPricedBy,
  getInstrument,
  listInstruments,
  type Confirmation,
} from './instruments.ts'
import { fillComparisonFor } from '../../shared/fill-confirms-instrument.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import { createApp } from '../http/app.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { NO_EVIDENCE, NO_FRAME, NO_READING } from '../test-support/instrument-row.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * The row a confirmation wrote, or `null` when it refused (D-272). The tests below say which of the two
 * they expect; this only spares every one of them the same two lines.
 */
function wrote(confirmation: Confirmation): Instrument | null {
  return confirmation.ok ? confirmation.instrument : null
}

let temp: TempDb
/**
 * **The account every test below is about** (INSTR-1, migration 0027). A definition is one account's, so there is no
 * read or write here without one. The fixture database gives it the two definitions every journal held before 0027
 * (`temp-db.ts`), stamped with the account's own `created_at`.
 */
let account: string

beforeEach(() => {
  temp = makeTempDb()
  account = createAccount(temp.db, makeAccount({ name: 'Alpari' })).id
})

afterEach(() => {
  temp.cleanup()
})

describe('the instruments repository', () => {
  /**
   * Written out by hand rather than read from the migration, because these four numbers are the
   * multipliers every position he ever sizes is computed from. A mis-seeded
   * `value_per_unit_minor` would size every trade wrong by a constant factor, with nothing
   * anywhere to say so — and a test that took its expected value from the migration would agree
   * with the mistake.
   *
   * Checked against a real fill of his: 0.02 lot XAUUSD, 4394.12 -> 4389.41, profit $9.42, which
   * in these integers is `471 x 2 x 10000 / (100 x 100)` = `942` minor units.
   *
   * **US30 joined on day 22 (migration 0013), first because the list is `ORDER BY symbol`.** Its four, by
   * hand from D-274: one decimal is a scale of 10; tick value 0.1 over tick size 0.1, and contract size
   * 1.0, both give 100 cents per point per lot; 0.01 lot is 1 hundredth. Checked against his fill —
   * position 385787639, 0.01 lot, 51550.9 -> 51641.2, $0.90: `903 x 1 x 100 / (10 x 100)` rounds to `90`.
   * Read through the schema, so `SymbolSchema` and `PriceScaleSchema` are what accept `US30` and `10`.
   *
   * **Rewritten in INSTR-1.** These were the two GLOBAL rows migrations 0002 and 0013 seeded, with those migrations'
   * timestamps. They are now ONE ACCOUNT'S rows — the same eight figures, owned, and with no reading of a terminal.
   */
  it('reads one account’s US30 and XAUUSD definitions back through the schema', () => {
    expect(listInstruments(temp.db, account)).toEqual([
      {
        account_id: account,
        symbol: 'US30',
        price_scale: 10,
        value_per_unit_minor: 100,
        lot_step: 1,
        min_lot: 1,
        value_source: 'SEEDED',
        ...NO_EVIDENCE,
        ...NO_READING,
        ...NO_FRAME,
        created_at: INSTANT,
        updated_at: INSTANT,
      },
      {
        account_id: account,
        symbol: 'XAUUSD',
        price_scale: 100,
        value_per_unit_minor: 10_000,
        lot_step: 1,
        min_lot: 1,
        value_source: 'SEEDED',
        ...NO_EVIDENCE,
        ...NO_READING,
        ...NO_FRAME,
        created_at: INSTANT,
        updated_at: INSTANT,
      },
    ])
  })

  /**
   * A `SEEDED` row names no login: nothing has confirmed it. (Until 0027 this was the one global row carried through
   * 0010's ALTER; `migrate-instruments-per-account.integration.test.ts` now holds what a migration carries over.)
   */
  it('holds a SEEDED definition with no login and its figure as written', () => {
    const row = getInstrument(temp.db, account, 'XAUUSD')
    expect(row?.confirmed_login).toBeNull()
    expect(row?.value_per_unit_minor).toBe(10_000)
  })

  it('finds one by symbol', () => {
    expect(getInstrument(temp.db, account, 'XAUUSD')?.price_scale).toBe(100)
  })

  /** Null, not a throw: "no such symbol" is an answer, and the caller decides what to say. */
  it('returns null for a symbol that is not there', () => {
    expect(getInstrument(temp.db, account, 'BTCUSD')).toBeNull()
  })

  it('is case-sensitive, because the symbol is half the primary key and half the foreign key', () => {
    expect(getInstrument(temp.db, account, 'xauusd')).toBeNull()
  })
})

/** His fill: position 385735537 on login 53196379, 0.01 lot XAUUSD, 4146.74 -> 4152.00, $5.26. */
const HIS_FILL = {
  login: 53_196_379,
  ticket: 'POSITION:385735537',
  open_price_scaled: 414_674,
  close_price_scaled: 415_200,
  volume_lots_hundredths: 1,
  profit_minor: 526,
}

describe('confirmFromMt5', () => {
  const AT = '2026-10-06T14:45:00+03:30'
  const LOGIN = 53_196_379

  /**
   * **The guarantee, stated as the thing it must never do.** The risk figures are derived, never stored
   * (D-003), so moving `value_per_unit_minor` would retroactively change the money at risk shown on every
   * card already written. This function has no parameter that could — the count of affected cards is read
   * from the journal by `countCardsPricedBy` and never quoted from memory, because it moves.
   */
  it('moves the source label and not one figure', () => {
    const before = getInstrument(temp.db, account, 'XAUUSD')
    const after = wrote(confirmFromMt5(temp.db, account, 'XAUUSD', LOGIN, AT))

    expect(after?.value_source).toBe('MT5')
    expect(after?.updated_at).toBe(AT)
    expect({
      price_scale: after?.price_scale,
      value_per_unit_minor: after?.value_per_unit_minor,
      lot_step: after?.lot_step,
      min_lot: after?.min_lot,
      created_at: after?.created_at,
    }).toEqual({
      price_scale: before?.price_scale,
      value_per_unit_minor: before?.value_per_unit_minor,
      lot_step: before?.lot_step,
      min_lot: before?.min_lot,
      created_at: before?.created_at,
    })
  })

  /** The point of migration 0010: a confirmation that cannot say whose terminal made it is not evidence. */
  it('records the login the figures were checked against', () => {
    expect(wrote(confirmFromMt5(temp.db, account, 'XAUUSD', LOGIN, AT))?.confirmed_login).toBe(LOGIN)
  })

  it('names the new login when a different terminal confirms it later', () => {
    confirmFromMt5(temp.db, account, 'XAUUSD', 53_080_421, AT)
    expect(wrote(confirmFromMt5(temp.db, account, 'XAUUSD', LOGIN, AT))?.confirmed_login).toBe(LOGIN)
  })

  /**
   * **Real since day 22.** This asserted `toHaveLength(1)` against a table with no other row, which a
   * statement updating every row would also have passed. With US30 present it asserts the thing it names.
   */
  it('touches no other row', () => {
    const us30Before = getInstrument(temp.db, account, 'US30')
    confirmFromMt5(temp.db, account, 'XAUUSD', LOGIN, AT)
    expect(getInstrument(temp.db, account, 'US30')).toEqual(us30Before)
    expect(us30Before?.value_source).toBe('SEEDED')
  })

  /** A named refusal rather than a silent no-op, so a caller cannot report success for a row it never wrote. */
  it('refuses a symbol that is not there, and writes nothing', () => {
    expect(confirmFromMt5(temp.db, account, 'BTCUSD', LOGIN, AT)).toEqual({
      ok: false,
      reason: 'unknown-instrument',
      fill: null,
    })
    expect(getInstrument(temp.db, account, 'XAUUSD')?.value_source).toBe('SEEDED')
  })

  it('is idempotent — confirming an already-confirmed row is not an error', () => {
    confirmFromMt5(temp.db, account, 'XAUUSD', LOGIN, AT)
    expect(wrote(confirmFromMt5(temp.db, account, 'XAUUSD', LOGIN, '2026-10-07T09:00:00+03:30'))?.value_source).toBe('MT5')
  })

  /**
   * **A specification reading does not take the place of a fill** (owner's ruling, 2026-10-06; D-272).
   *
   * The broker describing itself is weaker evidence than the broker having paid out, so the stronger
   * record does not give way because a button was pressed. The refusal carries the fill, because the
   * screen has to name the execution that stands in the way.
   */
  it('is refused while a real fill proves the row, and the fill is untouched', () => {
    confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT)

    const refused = confirmFromMt5(temp.db, account, 'XAUUSD', LOGIN, '2026-10-07T09:00:00+03:30')

    expect(refused).toEqual({ ok: false, reason: 'already-proved-by-a-fill', fill: HIS_FILL })
    const row = getInstrument(temp.db, account, 'XAUUSD')
    expect(row?.value_source).toBe('MANUAL')
    expect(row?.fill_ticket).toBe('POSITION:385735537')
    expect(row?.confirmed_login).toBeNull()
    expect(row?.updated_at).toBe(AT) // not even the timestamp moved
  })
})

/**
 * **Migration 0010's CHECK, proven in both directions it forbids.**
 *
 * `confirmFromMt5` cannot reach either state — it writes both columns in one statement — so these go
 * through raw SQL on purpose. The schema is what has to refuse, not the one function that happens to be
 * careful today (CLAUDE.md rule 4). Each was watched fail for the reason it states before being written
 * as a passing expectation.
 */
describe('a confirmation and its login cannot come apart', () => {
  // **Strengthened in INSTR-1:** 0010's CHECK was unnamed, so these could only match "a CHECK failed". 0027 names it.
  const refuses = /CHECK constraint failed: confirmed_login_iff_mt5/

  it('refuses MT5 with no login named', () => {
    expect(() => temp.db.exec(`UPDATE instruments SET value_source = 'MT5' WHERE account_id = '${account}' AND symbol = 'XAUUSD'`)).toThrow(refuses)
  })

  it('refuses a login on a row MetaTrader never confirmed', () => {
    expect(() =>
      temp.db.exec(`UPDATE instruments SET confirmed_login = 53196379 WHERE account_id = '${account}' AND symbol = 'XAUUSD'`),
    ).toThrow(refuses)
  })

  /** A hand-corrected figure is not a broker-checked one, whatever was read first (0010's note). */
  it('refuses a login on a hand-corrected row', () => {
    expect(() =>
      temp.db.exec(
        `UPDATE instruments SET value_source = 'MANUAL', confirmed_login = 53196379 WHERE account_id = '${account}' AND symbol = 'XAUUSD'`,
      ),
    ).toThrow(refuses)
  })

  it('refuses a login that is not a real account number', () => {
    expect(() =>
      temp.db.exec(`UPDATE instruments SET value_source = 'MT5', confirmed_login = 0 WHERE account_id = '${account}' AND symbol = 'XAUUSD'`),
    ).toThrow(refuses)
  })

  it('allows the pair together, and allows it being cleared again', () => {
    temp.db.exec(`UPDATE instruments SET value_source = 'MT5', confirmed_login = 53196379 WHERE account_id = '${account}' AND symbol = 'XAUUSD'`)
    expect(getInstrument(temp.db, account, 'XAUUSD')?.confirmed_login).toBe(53_196_379)

    temp.db.exec(`UPDATE instruments SET value_source = 'SEEDED', confirmed_login = NULL WHERE account_id = '${account}' AND symbol = 'XAUUSD'`)
    expect(getInstrument(temp.db, account, 'XAUUSD')?.confirmed_login).toBeNull()
  })
})

/**
 * **The second confirmation — a real fill, stored with the figures it proved** (day 20, migration 0011).
 *
 * The fill is his: position 385735537 on login 53196379, 0.01 lot XAUUSD, 4146.74 → 4152.00, $5.26.
 */
describe('confirmFromFill', () => {
  const AT = '2026-10-06T14:45:00+03:30'

  /**
   * **The mirror, and the case D-264 reproduced by hand — now standing** (day 22). His US30 fill, position
   * 385787639, proves the seeded row (checked here through `fillComparisonFor`, so a mis-seeded 0013 goes
   * red on this line), the confirmation writes US30's evidence, and XAUUSD is untouched in every column.
   */
  it('confirms US30 from his fill and leaves XAUUSD untouched', () => {
    const us30Fill = {
      login: 53_196_379,
      ticket: 'POSITION:385787639',
      open_price_scaled: 515_509,
      close_price_scaled: 516_412,
      volume_lots_hundredths: 1,
      profit_minor: 90,
    }
    const seeded = getInstrument(temp.db, account, 'US30')
    if (seeded === null) throw new Error('migration 0013 did not seed US30')
    expect(fillComparisonFor(seeded, us30Fill)).toEqual({ verdict: 'confirmable', predictedMinor: 90, reportedMinor: 90, refusals: [] })

    const goldBefore = getInstrument(temp.db, account, 'XAUUSD')
    const after = wrote(confirmFromFill(temp.db, account, 'US30', us30Fill, AT))

    expect(after).toMatchObject({ value_source: 'MANUAL', fill_login: 53_196_379, confirmed_login: null, fill_ticket: 'POSITION:385787639' })
    expect(after?.value_per_unit_minor).toBe(100)
    expect(getInstrument(temp.db, account, 'XAUUSD')).toEqual(goldBefore)
  })

  /** The same guarantee `confirmFromMt5` has, for the same reason: there is no parameter for a figure. */
  it('moves the source label and the evidence, and not one figure', () => {
    const before = getInstrument(temp.db, account, 'XAUUSD')
    const after = wrote(confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT))

    expect(after?.value_source).toBe('MANUAL')
    expect(after?.updated_at).toBe(AT)
    expect(after?.value_per_unit_minor).toBe(before?.value_per_unit_minor)
    expect(after?.price_scale).toBe(before?.price_scale)
    expect(after?.created_at).toBe(before?.created_at)
  })

  it('stores every part of the fill, so the claim can be re-checked later', () => {
    const after = wrote(confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT))

    expect({
      fill_login: after?.fill_login,
      fill_ticket: after?.fill_ticket,
      fill_open_price_scaled: after?.fill_open_price_scaled,
      fill_close_price_scaled: after?.fill_close_price_scaled,
      fill_volume_lots_hundredths: after?.fill_volume_lots_hundredths,
      fill_profit_minor: after?.fill_profit_minor,
    }).toEqual({
      fill_login: 53_196_379,
      fill_ticket: 'POSITION:385735537',
      fill_open_price_scaled: 414_674,
      fill_close_price_scaled: 415_200,
      fill_volume_lots_hundredths: 1,
      fill_profit_minor: 526,
    })
  })

  /** `confirmed_login` means `symbol_info` agreed. A fill is not that, and must not borrow the column. */
  it('leaves confirmed_login null', () => {
    expect(wrote(confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT))?.confirmed_login).toBeNull()
  })

  /** A row names its current evidence, so one kind replaces the other — in one statement, never half. */
  it('replaces a MetaTrader confirmation, clearing its login', () => {
    confirmFromMt5(temp.db, account, 'XAUUSD', 53_196_379, AT)
    const after = wrote(confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT))

    expect(after?.value_source).toBe('MANUAL')
    expect(after?.confirmed_login).toBeNull()
    expect(after?.fill_ticket).toBe('POSITION:385735537')
  })

  /** D-307 (owner's ruling; 23B-5, D-359): the confirmation it replaced is kept — whose terminal agreed, and when. */
  it('…and keeps the replaced MetaTrader confirmation as history, in the same write', () => {
    const MT5_AT = '2026-10-06T10:00:00+03:30'
    confirmFromMt5(temp.db, account, 'XAUUSD', 53_196_379, MT5_AT)
    confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT)
    expect(temp.db.prepare('SELECT symbol, confirmed_login, confirmed_at, replaced_at, replaced_by_fill_ticket FROM instrument_confirmation_history').all()).toEqual([
      { symbol: 'XAUUSD', confirmed_login: 53_196_379, confirmed_at: MT5_AT, replaced_at: AT, replaced_by_fill_ticket: 'POSITION:385735537' },
    ])
  })

  it('keeps no history when there was no MetaTrader confirmation to replace, nor when the fill is refused', () => {
    confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT)
    confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT) // refused: already proved by a fill
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM instrument_confirmation_history').get()).toEqual({ n: 0 })
  })

  it('refuses a symbol that is not there, and writes nothing', () => {
    expect(confirmFromFill(temp.db, account, 'BTCUSD', HIS_FILL, AT)).toEqual({
      ok: false,
      reason: 'unknown-instrument',
      fill: null,
    })
    expect(getInstrument(temp.db, account, 'XAUUSD')?.value_source).toBe('SEEDED')
  })

  /**
   * **A second fill is REFUSED, and the first one stands** (owner's ruling, 2026-10-06; D-272).
   *
   * The first cut of this feature let the newer fill overwrite the older, which `data-integrity-reviewer`
   * found and D-271b recorded as a loss. The owner's ruling is that evidence is never discarded silently,
   * so the second fill does not get written at all — and the refusal carries the fill that stands, so the
   * screen can name it rather than just saying no.
   */
  it('refuses a second fill, keeps the first, and moves not even the timestamp', () => {
    confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT)
    const second = {
      ...HIS_FILL,
      ticket: 'POSITION:379255155',
      open_price_scaled: 439_412,
      close_price_scaled: 438_941,
      volume_lots_hundredths: 2,
      profit_minor: -942,
    }

    const refused = confirmFromFill(temp.db, account, 'XAUUSD', second, '2026-10-07T09:00:00+03:30')

    expect(refused).toEqual({ ok: false, reason: 'already-proved-by-a-fill', fill: HIS_FILL })
    const row = getInstrument(temp.db, account, 'XAUUSD')
    expect(row?.fill_ticket).toBe('POSITION:385735537')
    expect(row?.fill_profit_minor).toBe(526)
    expect(row?.updated_at).toBe(AT)
  })

  /** Including the identical fill: the screen already shows it, so a second press says so (D-272). */
  it('refuses even the very same fill a second time', () => {
    confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT)

    expect(confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, '2026-10-07T09:00:00+03:30')).toEqual({
      ok: false,
      reason: 'already-proved-by-a-fill',
      fill: HIS_FILL,
    })
  })

  it('accepts a losing fill, whose profit is negative', () => {
    const losing = { ...HIS_FILL, open_price_scaled: 415_200, close_price_scaled: 414_674, profit_minor: -526 }
    expect(wrote(confirmFromFill(temp.db, account, 'XAUUSD', losing, AT))?.fill_profit_minor).toBe(-526)
  })
})

/**
 * **Migration 0011's CHECKs, proven in every direction they forbid.**
 *
 * `confirmFromFill` cannot reach any of these states — it writes `value_source` and all six columns in
 * one statement — so these go through raw SQL on purpose. The schema is what has to refuse, not the one
 * function that happens to be careful today (CLAUDE.md rule 4). Each CHECK is **named**, so the
 * expectation can say which one fired; a bare `/CHECK constraint failed/` would also match 0010's and
 * pass for the wrong reason.
 */
describe('a fill confirmation and its evidence cannot come apart', () => {
  const EVIDENCE = `fill_login = 53196379, fill_ticket = 'POSITION:385735537',
                    fill_open_price_scaled = 414674, fill_close_price_scaled = 415200,
                    fill_volume_lots_hundredths = 1, fill_profit_minor = 526`

  function set(assignments: string): () => void {
    return () => temp.db.exec(`UPDATE instruments SET ${assignments} WHERE account_id = '${account}' AND symbol = 'XAUUSD'`)
  }

  function refusedBy(constraint: string): RegExp {
    return new RegExp(`CHECK constraint failed: ${constraint}`)
  }

  it('refuses MANUAL with no fill behind it', () => {
    expect(set(`value_source = 'MANUAL'`)).toThrow(refusedBy('fill_login_iff_manual'))
  })

  it.each([
    ['fill_login = 53196379', 'fill_login_iff_manual'],
    [`fill_ticket = 'POSITION:385735537'`, 'fill_ticket_iff_manual'],
    ['fill_open_price_scaled = 414674', 'fill_open_price_iff_manual'],
    ['fill_close_price_scaled = 415200', 'fill_close_price_iff_manual'],
    ['fill_volume_lots_hundredths = 1', 'fill_volume_iff_manual'],
    ['fill_profit_minor = 526', 'fill_profit_iff_manual'],
  ])('refuses %s on a row that was never confirmed by a fill', (assignment, constraint) => {
    expect(set(assignment)).toThrow(refusedBy(constraint))
  })

  /** Half a fill is not a fill: the five that are present would describe an execution nobody can find. */
  it('refuses MANUAL with five of the six', () => {
    expect(set(`value_source = 'MANUAL', fill_login = 53196379, fill_ticket = 'POSITION:385735537',
                fill_open_price_scaled = 414674, fill_close_price_scaled = 415200,
                fill_volume_lots_hundredths = 1`)).toThrow(refusedBy('fill_profit_iff_manual'))
  })

  /** 0010 and 0011 together: a row cannot claim both kinds of evidence, in either order. */
  it('refuses a fill stored on an MT5-confirmed row', () => {
    expect(set(`value_source = 'MT5', confirmed_login = 53196379, ${EVIDENCE}`)).toThrow(/CHECK constraint failed/)
  })

  /** 0010's CHECK was unnamed until 0027, so SQLite quoted its whole expression here; it is asserted by its name now. */
  it('refuses a MetaTrader login on a fill-confirmed row', () => {
    expect(set(`value_source = 'MANUAL', confirmed_login = 53196379, ${EVIDENCE}`)).toThrow(refusedBy('confirmed_login_iff_mt5'))
  })

  it.each([
    ['a login that is not an account', 'fill_login = 0', 'fill_login_is_an_account'],
    ['an ORDER ticket, which has not executed', `fill_ticket = 'ORDER:385735537'`, 'fill_ticket_is_a_filled_namespace'],
    ['a bare ticket number', `fill_ticket = '385735537'`, 'fill_ticket_is_a_filled_namespace'],
    ['a ticket with no number', `fill_ticket = 'POSITION:'`, 'fill_ticket_is_a_filled_namespace'],
    ['a negative open price', 'fill_open_price_scaled = -1', 'fill_open_price_is_positive'],
    ['a zero close price', 'fill_close_price_scaled = 0', 'fill_close_price_is_positive'],
    ['a zero volume', 'fill_volume_lots_hundredths = 0', 'fill_volume_is_positive'],
    ['a profit of zero, which proves nothing', 'fill_profit_minor = 0', 'fill_profit_is_not_zero'],
  ])('refuses %s', (_what, broken, constraint) => {
    const assignments = `value_source = 'MANUAL', ${EVIDENCE}, ${broken}`
    expect(set(assignments)).toThrow(refusedBy(constraint))
  })

  it('allows the whole fill together, and allows it being cleared again', () => {
    temp.db.exec(`UPDATE instruments SET value_source = 'MANUAL', ${EVIDENCE} WHERE account_id = '${account}' AND symbol = 'XAUUSD'`)
    expect(getInstrument(temp.db, account, 'XAUUSD')?.fill_ticket).toBe('POSITION:385735537')

    temp.db.exec(`UPDATE instruments SET value_source = 'SEEDED', fill_login = NULL, fill_ticket = NULL,
                    fill_open_price_scaled = NULL, fill_close_price_scaled = NULL,
                    fill_volume_lots_hundredths = NULL, fill_profit_minor = NULL WHERE account_id = '${account}' AND symbol = 'XAUUSD'`)
    expect(getInstrument(temp.db, account, 'XAUUSD')?.fill_login).toBeNull()
  })
})

/**
 * **How many cards a change to this row would rewrite — counted, never estimated.**
 *
 * It is the sentence that stands between him and a retroactive rewrite of his own history, so the count
 * itself needs holding. It had no test until now: the only assertion on it was an e2e mock asserting its
 * own number, and the figure quoted in prose had already been wrong twice.
 */
describe('countCardsPricedBy', () => {
  const PRICED = { symbol: 'XAUUSD', entry_price_scaled: 439_412, stop_price_scaled: 438_941, volume_lots_hundredths: 2 } as const

  function accountId(name: string): string {
    return createAccount(temp.db, makeAccount({ name })).id
  }

  it('counts a live card whose risk is computed from the row', () => {
    createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED }), { by: 'owner' })
    expect(countCardsPricedBy(temp.db, account, 'XAUUSD')).toBe(1)
  })

  /** Deleted cards are on no screen; counting them would overstate the damage while looking precise. */
  it('excludes a deleted card', () => {
    createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED }), { by: 'owner' })
    createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED, deleted_at: '2026-10-06T10:00:00+03:30' }), { by: 'owner' })
    expect(countCardsPricedBy(temp.db, account, 'XAUUSD')).toBe(1)
  })

  it.each([
    ['entry', { entry_price_scaled: null }],
    ['stop', { stop_price_scaled: null }],
    ['volume', { volume_lots_hundredths: null }],
  ])('excludes a card with no %s, because no money figure is derived from it', (_what, missing) => {
    createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED, ...missing }), { by: 'owner' })
    expect(countCardsPricedBy(temp.db, account, 'XAUUSD')).toBe(0)
  })

  /**
   * **Zero is not missing, and the count never has to ask.** `IS NOT NULL` treats a volume of 0 as
   * present, while a card with no size derives no money at all — so the two would have to be told apart
   * here if a zero could ever be stored. It cannot, and this pins *both* layers that stop it, because
   * the count runs against the database and would not be protected by the parser alone.
   */
  it('cannot be reached by a zero volume: the repository refuses one', () => {
    expect(() =>
      createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED, volume_lots_hundredths: 0 }), { by: 'owner' }),
    ).toThrow(/volume_lots_hundredths/)
  })

  it('cannot be reached by a zero volume: the database refuses one too', () => {
    const card = createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED }), { by: 'owner' })
    expect(countCardsPricedBy(temp.db, account, 'XAUUSD')).toBe(1) // the row is really there to be zeroed

    expect(() =>
      temp.db.prepare('UPDATE cards SET volume_lots_hundredths = 0 WHERE id = ?').run(card.id),
    ).toThrow(/CHECK constraint failed/)
  })

  it('excludes a card on another symbol', () => {
    createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED }), { by: 'owner' })
    expect(countCardsPricedBy(temp.db, account, 'EURUSD')).toBe(0)
  })

  /**
   * **Rewritten in INSTR-1.** The row was global, so the count ran across every account (two cards on two accounts
   * counted 2). A definition is now one account's, and so is its blast radius: each account counts its own cards and
   * never the other's — the closed account's cards are priced by the closed account's row.
   */
  it('counts the cards of the definition’s own account, and never another account’s', () => {
    const closed = accountId('closed')
    const current = accountId('current')
    createCard(temp.db, makeCard(closed, { kind: 'PLAN', ...PRICED }), { by: 'owner' })
    createCard(temp.db, makeCard(closed, { kind: 'TRADE', ...PRICED }), { by: 'owner' })
    createCard(temp.db, makeCard(current, { kind: 'TRADE', ...PRICED }), { by: 'owner' })
    expect(countCardsPricedBy(temp.db, closed, 'XAUUSD')).toBe(2)
    expect(countCardsPricedBy(temp.db, current, 'XAUUSD')).toBe(1)
    expect(countCardsPricedBy(temp.db, account, 'XAUUSD')).toBe(0)
  })

  it('is zero for a symbol the journal has never priced', () => {
    expect(countCardsPricedBy(temp.db, account, 'BTCUSD')).toBe(0)
  })
})

/**
 * **Rewritten in INSTR-1.** `GET /api/instruments` served the one global table; it is gone, and the list is one
 * account's: `GET /api/accounts/:id/instruments`.
 */
describe('GET /api/accounts/:id/instruments', () => {
  const app = () => createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })

  it('serves the definitions the risk calculator cannot work without — this account’s', async () => {
    const response = await app().request(`/api/accounts/${account}/instruments`)
    expect(response.status).toBe(200)
    const served = (await response.json()) as Instrument[]
    expect(served).toEqual(listInstruments(temp.db, account))
    expect(served.map((row) => [row.account_id, row.symbol])).toEqual([[account, 'US30'], [account, 'XAUUSD']])
  })

  it('serves nothing of another account’s, and an empty list for an account that defines nothing', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'FeneFX' })).id
    temp.db.prepare('DELETE FROM instruments WHERE account_id = ?').run(other)
    const response = await app().request(`/api/accounts/${other}/instruments`)
    expect(await response.json()).toEqual([])
  })

  it('no longer serves a list across accounts', async () => {
    expect((await app().request('/api/instruments')).status).toBe(404)
  })
})

/**
 * **A definition is written once, by one statement, for one account** (INSTR-1, `define-instrument.ts`).
 *
 * The row below is synthetic: a broker shaped like the second one he met on 2026-10-12, quoting XAUUSD to three
 * decimals. The login, the server and every figure are made up for the test; only the shape is his.
 */
describe('defineInstrument', () => {
  const AT = '2026-10-12T10:00:00+03:30'

  function threeDecimalGold(accountId: string, overrides: Partial<Instrument> = {}): Instrument {
    return {
      account_id: accountId,
      symbol: 'XAUUSD',
      price_scale: 1000,
      value_per_unit_minor: 10_000,
      lot_step: 1,
      min_lot: 1,
      value_source: 'MT5',
      ...NO_EVIDENCE,
      confirmed_login: 96_938,
      spec_server: 'FeneFX-Server',
      spec_login: 96_938,
      spec_contract_value_per_unit_minor: 10_000,
      spec_tick_value_per_unit_minor: 10_000,
      max_lot: 10_000,
      spec_read_at: AT,
      ...NO_FRAME,
      created_at: AT,
      updated_at: AT,
      ...overrides,
    }
  }

  /** An account as a real journal makes one: with no definition at all. */
  function bareAccount(db: TempDb['db'], name: string): string {
    return createAccount(db, makeAccount({ name })).id
  }

  it('gives a new account nothing: a real journal’s account defines no symbol until its terminal is read', () => {
    const bare = makeTempDb('none')
    try {
      const fenefx = bareAccount(bare.db, 'FeneFX')
      expect(listInstruments(bare.db, fenefx)).toEqual([])
      expect(getInstrument(bare.db, fenefx, 'XAUUSD')).toBeNull()
      // …so a card naming a symbol there is refused by the composite foreign key, not priced by someone else's row.
      expect(() => createCard(bare.db, makeCard(fenefx, { kind: 'PLAN', symbol: 'XAUUSD' }), { by: 'owner' })).toThrow(/FOREIGN KEY constraint failed/)
    } finally {
      bare.cleanup()
    }
  })

  it('writes the row whole, and reads it back equal through the schema', () => {
    const bare = makeTempDb('none')
    try {
      const fenefx = bareAccount(bare.db, 'FeneFX')
      const row = threeDecimalGold(fenefx)
      expect(defineInstrument(bare.db, row)).toEqual({ ok: true, instrument: row })
      expect(getInstrument(bare.db, fenefx, 'XAUUSD')).toEqual(row)
      expect(listInstruments(bare.db, fenefx)).toEqual([row])
    } finally {
      bare.cleanup()
    }
  })

  /** The ruling: a figure never moves under the cards it prices, so a second definition is refused with the first. */
  it('is write-once: a second definition is refused carrying the one that stands, and no figure moves', () => {
    const bare = makeTempDb('none')
    try {
      const fenefx = bareAccount(bare.db, 'FeneFX')
      const first = threeDecimalGold(fenefx)
      defineInstrument(bare.db, first)

      const later = '2026-10-13T09:00:00+03:30'
      const second = threeDecimalGold(fenefx, { price_scale: 100, value_per_unit_minor: 1000, min_lot: 10, max_lot: 5000, created_at: later, updated_at: later, spec_read_at: later })
      expect(defineInstrument(bare.db, second)).toEqual({ ok: false, reason: 'already-defined', instrument: first })
      expect(getInstrument(bare.db, fenefx, 'XAUUSD')).toEqual(first)
      expect(bare.db.prepare('SELECT COUNT(*) AS n FROM instruments').get()).toEqual({ n: 1 })
    } finally {
      bare.cleanup()
    }
  })

  /** Under the read, the primary key: a caller that skipped `defineInstrument` still cannot write a second row. */
  it('is write-once in the table too: a raw second INSERT for the same account and symbol is refused by the key', () => {
    expect(() =>
      temp.db.exec(`INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
                    VALUES ('${account}', 'XAUUSD', 1000, 10000, 1, 1, 'SEEDED', '${AT}', '${AT}')`),
    ).toThrow(/UNIQUE constraint failed: instruments.account_id, instruments.symbol/)
  })

  it('refuses a row the schema would not read back — a reading with no evidence — before anything is written', () => {
    const bare = makeTempDb('none')
    try {
      const fenefx = bareAccount(bare.db, 'FeneFX')
      expect(() => defineInstrument(bare.db, threeDecimalGold(fenefx, { value_source: 'SEEDED', confirmed_login: null }))).toThrow(/says what vouches for it/)
      expect(listInstruments(bare.db, fenefx)).toEqual([])
    } finally {
      bare.cleanup()
    }
  })

  /**
   * **The reason the migration exists, as one test.** Two brokers, one symbol, two scales: each account reads its own
   * and never the other's, through every read this file has.
   */
  it('keeps two accounts’ definitions of one symbol apart, at their own scales', () => {
    const fenefx = bareAccount(temp.db, 'FeneFX')
    temp.db.prepare('DELETE FROM instruments WHERE account_id = ?').run(fenefx) // the fixture's two; this account defines its own
    const three = threeDecimalGold(fenefx)
    expect(defineInstrument(temp.db, three).ok).toBe(true)

    expect(getInstrument(temp.db, fenefx, 'XAUUSD')?.price_scale).toBe(1000)
    expect(getInstrument(temp.db, account, 'XAUUSD')?.price_scale).toBe(100)
    expect(listInstruments(temp.db, fenefx)).toEqual([three])
    expect(listInstruments(temp.db, account).map((row) => [row.account_id, row.symbol, row.price_scale])).toEqual([
      [account, 'US30', 10],
      [account, 'XAUUSD', 100],
    ])
    expect(getInstrument(temp.db, fenefx, 'US30')).toBeNull()
  })

  it('confirms one account’s definition and leaves the other account’s row of the same symbol untouched', () => {
    const other = bareAccount(temp.db, 'second Alpari')
    const before = getInstrument(temp.db, other, 'XAUUSD')
    expect(wrote(confirmFromFill(temp.db, account, 'XAUUSD', HIS_FILL, AT))?.value_source).toBe('MANUAL')
    expect(wrote(confirmFromMt5(temp.db, account, 'US30', 53_196_379, AT))?.value_source).toBe('MT5')
    expect(getInstrument(temp.db, other, 'XAUUSD')).toEqual(before)
    expect(getInstrument(temp.db, other, 'US30')?.value_source).toBe('SEEDED')
  })

  /** Rule 5: whatever removes an account removes what is its own. The history goes with its definition. */
  it('goes with its account: deleting the account removes its definitions and their history, and no other account’s', () => {
    const doomed = bareAccount(temp.db, 'doomed')
    confirmFromMt5(temp.db, doomed, 'XAUUSD', 53_196_379, '2026-10-06T10:00:00+03:30')
    confirmFromFill(temp.db, doomed, 'XAUUSD', HIS_FILL, AT) // leaves one history row behind the fill
    const count = (table: string, id: string) => (temp.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE account_id = ?`).get(id) as { n: number }).n
    expect([count('instruments', doomed), count('instrument_confirmation_history', doomed)]).toEqual([2, 1])

    deleteAccount(temp.db, temp.mediaRoot, doomed)

    expect([count('instruments', doomed), count('instrument_confirmation_history', doomed)]).toEqual([0, 0])
    expect(count('instruments', account)).toBe(2)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })
})
