import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  AccountBindingTaken,
  countAccountChildren,
  createAccount,
  deleteAccount,
  getAccount,
  listAccounts,
  updateAccount,
} from './accounts.ts'
import { createCardImage } from './card-images.ts'
import { createCard } from './cards.ts'
import { addDayContext } from './day-contexts.ts'
import { addDayEnd } from './day-ends.ts'
import { addDayMood } from './day-moods.ts'
import { deleteCard as softDeleteCard } from './deleted-cards.ts'
import { setReminderOfCard, writeReminder } from './reminders.ts'
import { createTag, updateTag } from './tags.ts'
import { INSTANT, makeAccount, makeCard, makeImage, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

describe('createAccount / getAccount', () => {
  it('round-trips every column unchanged', () => {
    const account = makeAccount()
    createAccount(temp.db, account)
    expect(getAccount(temp.db, account.id)).toEqual(account)
  })

  it('keeps money as an exact integer, not a float', () => {
    const account = makeAccount({ initial_balance_minor: 1_000_033 })
    createAccount(temp.db, account)
    const stored = getAccount(temp.db, account.id)
    expect(stored?.initial_balance_minor).toBe(1_000_033)
    expect(Number.isInteger(stored?.initial_balance_minor)).toBe(true)
  })

  it('returns null for an id that does not exist', () => {
    expect(getAccount(temp.db, makeAccount().id)).toBeNull()
  })

  it('rejects an account_type the CHECK constraint forbids', () => {
    // Bypassing the Zod layer on purpose: this proves the constraint is in the file that ran.
    expect(() =>
      temp.db
        .prepare(
          `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on,
                                 initial_balance_minor, created_at, updated_at)
           VALUES ('x', 'n', 'REAL', 'b', 'USD', '2026-09-01', 0, 'now', 'now')`,
        )
        .run(),
    ).toThrow(/CHECK/)
  })
})

describe('listAccounts', () => {
  it('returns them oldest first', () => {
    const first = makeAccount({ created_at: '2026-09-01T09:00:00+03:30', name: 'First' })
    const second = makeAccount({ created_at: '2026-09-02T09:00:00+03:30', name: 'Second' })
    createAccount(temp.db, second)
    createAccount(temp.db, first)

    expect(listAccounts(temp.db).map((account) => account.name)).toEqual(['First', 'Second'])
  })

  it('is empty on a fresh database', () => {
    expect(listAccounts(temp.db)).toEqual([])
  })
})

describe('updateAccount', () => {
  it('changes only the given fields and stamps updated_at', () => {
    const account = makeAccount()
    createAccount(temp.db, account)

    const updated = updateAccount(
      temp.db,
      account.id,
      { broker: 'Pepperstone' },
      '2026-09-10T08:00:00+03:30',
    )

    expect(updated?.broker).toBe('Pepperstone')
    expect(updated?.name).toBe(account.name)
    expect(updated?.updated_at).toBe('2026-09-10T08:00:00+03:30')
    expect(updated?.created_at).toBe(account.created_at)
  })

  it('rejects a patch that would make the row invalid, leaving the row untouched', () => {
    const account = makeAccount()
    createAccount(temp.db, account)

    expect(() =>
      updateAccount(temp.db, account.id, { initial_balance_minor: 1.5 }, account.updated_at),
    ).toThrow()
    expect(getAccount(temp.db, account.id)).toEqual(account)
  })

  it('returns null for an account that does not exist', () => {
    expect(updateAccount(temp.db, makeAccount().id, { broker: 'x' }, '2026-09-10T08:00:00+03:30')).toBeNull()
  })

  /**
   * **A patch that does not name a field leaves it alone — including a field with a default** (D-139).
   *
   * Zod 4 applies `.default()` inside `.partial()`, so an update schema derived from the create schema
   * filled `currency: 'USD'` into every patch. With 0005's thresholds defaulting to null, renaming the
   * account would have erased his 1.00% and 2.00 with nothing on screen to say so.
   */
  it('keeps the currency and both thresholds when a patch names only something else', () => {
    const account = makeAccount({ currency: 'EUR', risk_pct_max_bp: 100, rr_min_hundredths: 200 })
    createAccount(temp.db, account)

    updateAccount(temp.db, account.id, { name: 'Renamed' }, '2026-09-10T08:00:00+03:30')

    const stored = getAccount(temp.db, account.id)
    expect(stored?.currency).toBe('EUR')
    expect(stored?.risk_pct_max_bp).toBe(100)
    expect(stored?.rr_min_hundredths).toBe(200)
  })

  /**
   * **The daily limit's `SET` clause, read back from the store** (0006, D-205) — the Class B hole the
   * day-18 audit found.
   *
   * Every existing assertion about patching this column reads `updateAccount`'s **return value**
   * (`migrate-daily-limit.integration.test.ts`), and that proves the merge, not the write: the function
   * returns the row it validated, not the row the table now holds. With the column missing from the
   * `SET`, all of them pass. Editing the daily limit on the account form is a shipped feature, so this
   * path gets a test that re-reads.
   */
  it('sets and clears the daily limit, proven by reading it back', () => {
    const account = makeAccount({ daily_loss_max_bp: 300 })
    createAccount(temp.db, account)
    const AT = '2026-09-18T08:00:00+03:30'

    for (const limit of [500, 1, null]) {
      updateAccount(temp.db, account.id, { daily_loss_max_bp: limit }, AT)
      expect(getAccount(temp.db, account.id)?.daily_loss_max_bp).toBe(limit)
    }
  })

  it('sets and clears a threshold when a patch names it', () => {
    const account = makeAccount({ risk_pct_max_bp: 100, rr_min_hundredths: 200 })
    createAccount(temp.db, account)

    updateAccount(temp.db, account.id, { risk_pct_max_bp: 50, rr_min_hundredths: null }, account.updated_at)

    const stored = getAccount(temp.db, account.id)
    expect(stored?.risk_pct_max_bp).toBe(50)
    expect(stored?.rr_min_hundredths).toBeNull()
  })
})

/**
 * **The broker binding (migration 0008, D-244), and why `null` is not enough to test it with.**
 *
 * `round-trips every column unchanged` above uses `makeAccount()`, whose `mt5_account_number` is null —
 * and a column the repository never writes *still reads back null*, because `AccountSchema` defaults it
 * (D-086). So that test passes whether or not the column is in the repository's list, and it did: the
 * column reached the DDL and the schema on day 18 and was left out of `COLUMNS`, where nothing noticed.
 *
 * What that would have cost is the whole of D-244. The binding would have read null forever, so the fill
 * would ask to link the account on **every** fill, and *set and not matching* — the state that refuses —
 * could never occur. A feature quietly absent, with every test green.
 *
 * The lesson is the ratchet's, one level up: **a round-trip test proves nothing about a column whose
 * empty value is also its default.** Give it a value only the round trip could produce.
 */
describe('the broker account binding (migration 0008, D-244)', () => {
  it('round-trips a bound account number, and starts unbound', () => {
    const bound = makeAccount({ mt5_account_number: 53_080_421 })
    createAccount(temp.db, bound)
    expect(getAccount(temp.db, bound.id)?.mt5_account_number).toBe(53_080_421)

    const unbound = makeAccount()
    createAccount(temp.db, unbound)
    expect(getAccount(temp.db, unbound.id)?.mt5_account_number).toBeNull()
  })

  /**
   * The account form is D-244's escape hatch, so a deliberate rebind has to survive the patch path.
   *
   * **Read back with `getAccount`, not off `updateAccount`'s return value**, and that is the whole point
   * of the test. `updateAccount` returns the merged row it validated, not the row the table now holds —
   * so asserting its return proves the merge and says nothing about the `SET` clause. Checked: with
   * `mt5_account_number` missing from the UPDATE, the return-value form of this test passed.
   */
  it('binds, rebinds and unbinds through a patch', () => {
    const account = makeAccount()
    createAccount(temp.db, account)
    const AT = '2026-09-18T08:00:00+03:30'

    for (const bound of [53_080_421, 12_345_678, null]) {
      updateAccount(temp.db, account.id, { mt5_account_number: bound }, AT)
      expect(getAccount(temp.db, account.id)?.mt5_account_number).toBe(bound)
    }
  })

  /** D-139's rule, which 0005 and 0006 each had to prove: a patch that says nothing changes nothing. */
  it('keeps the binding when a patch names only something else', () => {
    const account = makeAccount({ mt5_account_number: 53_080_421 })
    createAccount(temp.db, account)

    expect(updateAccount(temp.db, account.id, { name: 'Renamed' }, '2026-09-18T08:00:00+03:30')?.mt5_account_number).toBe(53_080_421)
  })

  /**
   * **One journal account per broker account** (migration 0009, `data-integrity-reviewer` day 18).
   *
   * D-244's model is that this journal account *is* that broker account, and 0008's column permitted
   * the inverse. Two accounts on one login makes `bindingOf` answer `matching` for both, so one order
   * can become a live `#plan` in each — and `idx_cards_ticket` cannot see it, because that index keys
   * on `account_id` precisely so two brokers may issue the same number. One execution, counted twice,
   * reached by a typo in the account form.
   */
  it('refuses a second account on one login, naming the account that already holds it', () => {
    createAccount(temp.db, makeAccount({ name: 'Prop challenge', mt5_account_number: 53_080_421 }))

    expect(() => createAccount(temp.db, makeAccount({ name: 'Second', mt5_account_number: 53_080_421 })))
      .toThrow(AccountBindingTaken)
    expect(() => createAccount(temp.db, makeAccount({ name: 'Second', mt5_account_number: 53_080_421 })))
      .toThrow(/53080421 is already linked to "Prop challenge"/)
  })

  it('refuses it through a patch as well, which is the path the account form takes', () => {
    createAccount(temp.db, makeAccount({ name: 'Prop challenge', mt5_account_number: 53_080_421 }))
    const other = makeAccount({ name: 'Second' })
    createAccount(temp.db, other)

    expect(() =>
      updateAccount(temp.db, other.id, { mt5_account_number: 53_080_421 }, '2026-09-18T08:00:00+03:30'),
    ).toThrow(AccountBindingTaken)
    expect(getAccount(temp.db, other.id)?.mt5_account_number).toBeNull()
  })

  /** Rebinding an account to the login it already has is not a collision with itself. */
  it('lets an account keep its own login through an unrelated patch', () => {
    const account = makeAccount({ mt5_account_number: 53_080_421 })
    createAccount(temp.db, account)

    expect(() => updateAccount(temp.db, account.id, { name: 'Renamed' }, '2026-09-18T08:00:00+03:30')).not.toThrow()
    expect(getAccount(temp.db, account.id)?.mt5_account_number).toBe(53_080_421)
  })

  /**
   * **Refused by the DATABASE, not only by the check above** — the D-087 rule, applied to the binding.
   * The check is the sentence; `idx_accounts_mt5` is the guarantee, and a caller that bypasses the
   * repository still cannot do it.
   */
  it('is refused by the index even when the repository is bypassed', () => {
    createAccount(temp.db, makeAccount({ mt5_account_number: 53_080_421 }))
    const second = makeAccount({ name: 'Second' })
    createAccount(temp.db, second)

    expect(() =>
      temp.db.prepare('UPDATE accounts SET mt5_account_number = ? WHERE id = ?').run(53_080_421, second.id),
    ).toThrow(/UNIQUE constraint failed: accounts\.mt5_account_number/)
  })

  /** Unbound is not a value: every account starts null, and a second null must not collide. */
  it('lets any number of accounts stay unbound', () => {
    for (let i = 0; i < 3; i += 1) {
      expect(() => createAccount(temp.db, makeAccount({ name: `Account ${String(i)}` }))).not.toThrow()
    }
  })

  // Bypassing the Zod layer on purpose: the constraint must be in the file that ran.
  it.each([
    ['zero', 0],
    ['a negative login', -53_080_421],
  ])('the CHECK refuses %s', (_what, value) => {
    const account = makeAccount()
    createAccount(temp.db, account)

    expect(() =>
      temp.db.prepare('UPDATE accounts SET mt5_account_number = ? WHERE id = ?').run(value, account.id),
    ).toThrow(/CHECK constraint failed/)
  })
})

describe('the thresholds (migration 0005, D-138)', () => {
  it('round-trip, and start empty when not given', () => {
    const ruled = makeAccount({ risk_pct_max_bp: 100, rr_min_hundredths: 200 })
    createAccount(temp.db, ruled)
    expect(getAccount(temp.db, ruled.id)).toEqual(ruled)

    const plain = makeAccount()
    createAccount(temp.db, plain)
    expect(getAccount(temp.db, plain.id)?.risk_pct_max_bp).toBeNull()
    expect(getAccount(temp.db, plain.id)?.rr_min_hundredths).toBeNull()
  })

  // Bypassing the Zod layer on purpose, as above: the constraint must be in the file that ran.
  it.each([
    ['a ceiling of 0%', 'risk_pct_max_bp', 0],
    ['a ceiling above 100%', 'risk_pct_max_bp', 10_001],
    ['a floor of 0 R', 'rr_min_hundredths', 0],
    ['a negative floor', 'rr_min_hundredths', -200],
  ])('the CHECK refuses %s', (_what, column, value) => {
    const account = makeAccount()
    createAccount(temp.db, account)

    expect(() =>
      temp.db.prepare(`UPDATE accounts SET ${column} = ? WHERE id = ?`).run(value, account.id),
    ).toThrow(/CHECK/)
  })
})

describe('countAccountChildren', () => {
  it('counts cards and their images, and nothing from another account', () => {
    const mine = makeAccount()
    const theirs = makeAccount()
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)

    const cardA = makeCard(mine.id)
    const cardB = makeCard(mine.id)
    createCard(temp.db, cardA, { by: 'owner' })
    createCard(temp.db, cardB, { by: 'owner' })
    createCardImage(temp.db, makeImage(cardA.id), { by: 'owner' })
    createCardImage(temp.db, makeImage(cardA.id, { sort_index: 1 }), { by: 'owner' })
    createCardImage(temp.db, makeImage(cardB.id), { by: 'owner' })

    const otherCard = makeCard(theirs.id)
    createCard(temp.db, otherCard, { by: 'owner' })
    createCardImage(temp.db, makeImage(otherCard.id), { by: 'owner' })

    expect(countAccountChildren(temp.db, mine.id)).toEqual({ cards: 2, images: 3, reviews: 0, price_alerts: 0, contexts: 0, reminders: 0, tags: 0, revisions: 3, moods: 0, day_ends: 0, pauses: 0, chart_levels: 0, executor_orders: 0, settlements: 0, live_orders: 0, wait_tasks: 0, ai_days: 0, lessons: 0, routines: 0, tagged_lessons: 0 })
  })

  /** Rule 6 (CTX-1), counted in days by his ruling (§63 Q4): a day whose call he changed is still one day. */
  it('counts the days with a context call, a day changed twice once, and none of another’s', () => {
    const [mine, theirs] = [makeAccount(), makeAccount()]
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)
    const call = (accountId: string, context: 'UP' | 'RANGE', day = '2026-10-14') => addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day, context, set_at: INSTANT, source: 'OWNER', note: '', symbol: 'XAUUSD' })
    call(mine.id, 'UP')
    call(mine.id, 'RANGE')
    call(mine.id, 'UP', '2026-10-15')
    call(theirs.id, 'UP')
    expect(countAccountChildren(temp.db, mine.id)).toMatchObject({ contexts: 2 })
    expect(deleteAccount(temp.db, temp.mediaRoot, mine.id)).toMatchObject({ contexts: 2 })
    expect(countAccountChildren(temp.db, theirs.id)).toMatchObject({ contexts: 1 })
  })

  /** Rule 6 (FIELD-1C): the reminders on his notes go with the account — done ones too, and those of a note in the bin. */
  it('counts the reminders of the account’s cards, done and binned ones too, and none of another’s', () => {
    const [mine, theirs] = [makeAccount(), makeAccount()]
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)
    const note = (accountId: string) => createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null }), { by: 'owner' }).id
    const input = { due_at: INSTANT, repeat: 'none' as const, channels: { browser: true, telegram: false } }
    const [first, second, other] = [note(mine.id), note(mine.id), note(theirs.id)]
    const done = setReminderOfCard(temp.db, first, input, INSTANT, () => testId('rem'))
    writeReminder(temp.db, { ...done, status: 'done' }, 'pending')
    setReminderOfCard(temp.db, first, input, INSTANT, () => testId('rem'))
    setReminderOfCard(temp.db, second, input, INSTANT, () => testId('rem'))
    softDeleteCard(temp.db, second, INSTANT)
    setReminderOfCard(temp.db, other, input, INSTANT, () => testId('rem'))
    expect(countAccountChildren(temp.db, mine.id)).toMatchObject({ reminders: 3 })
    expect(deleteAccount(temp.db, temp.mediaRoot, mine.id)).toMatchObject({ reminders: 3 })
    expect(countAccountChildren(temp.db, theirs.id)).toMatchObject({ reminders: 1 })
  })

  /** Rule 6 (WAIT-1): an account's own waiting-list tasks go with it; the journal's — of no account — stay. */
  it('counts the account’s own waiting-list tasks, none of another’s or the journal’s, and deletes only its own', () => {
    const [mine, theirs] = [makeAccount(), makeAccount()]
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)
    const task = (accountId: string | null) => temp.db.prepare(`INSERT INTO wait_tasks (id, account_id, title, note, kind, minutes, status, order_index, created_at)
      VALUES (?, ?, 'x', '', 'NONE', 10, 'TODO', 99, ?)`).run(testId('wait'), accountId, INSTANT)
    task(mine.id)
    task(mine.id)
    task(theirs.id)
    const journalWide = (temp.db.prepare('SELECT COUNT(*) AS n FROM wait_tasks WHERE account_id IS NULL').get() as { n: number }).n
    expect(countAccountChildren(temp.db, mine.id)).toMatchObject({ wait_tasks: 2 })
    expect(deleteAccount(temp.db, temp.mediaRoot, mine.id)).toMatchObject({ wait_tasks: 2 })
    expect(countAccountChildren(temp.db, theirs.id)).toMatchObject({ wait_tasks: 1 })
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM wait_tasks WHERE account_id IS NULL').get()).toEqual({ n: journalWide })
  })

  it('counts his tags, archived ones too, and none of another’s (FIELD-1D, rule 6)', () => {
    const [mine, theirs] = [makeAccount(), makeAccount()]
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)
    const news = createTag(temp.db, mine.id, testId('tag'), { name: 'news', colour: 'jade', emoji: null }, INSTANT)
    createTag(temp.db, mine.id, testId('tag'), { name: 'A+', colour: 'gold', emoji: null }, INSTANT)
    updateTag(temp.db, news.id, { archived: true }, INSTANT)
    createTag(temp.db, theirs.id, testId('tag'), { name: 'news', colour: 'jade', emoji: null }, INSTANT)
    expect(countAccountChildren(temp.db, mine.id)).toMatchObject({ tags: 2 })
    expect(deleteAccount(temp.db, temp.mediaRoot, mine.id)).toMatchObject({ tags: 2 })
    expect(countAccountChildren(temp.db, theirs.id)).toMatchObject({ tags: 1 })
  })

  it('counts every mood he set, and none of another’s (FIELD-1F, rule 6)', () => {
    const [mine, theirs] = [makeAccount(), makeAccount()]
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)
    const mood = (accountId: string, at: string, value: 'CALM' | 'TIRED') => addDayMood(temp.db, { id: testId('mood'), account_id: accountId, broker_day: '2026-10-18', at, mood: value, note: null })
    mood(mine.id, '2026-10-18T05:00:00.000Z', 'CALM')
    mood(mine.id, '2026-10-18T09:00:00.000Z', 'TIRED')
    mood(theirs.id, '2026-10-18T05:00:00.000Z', 'CALM')
    expect(countAccountChildren(temp.db, mine.id)).toMatchObject({ moods: 2 })
    expect(deleteAccount(temp.db, temp.mediaRoot, mine.id)).toMatchObject({ moods: 2 })
    expect(countAccountChildren(temp.db, theirs.id)).toMatchObject({ moods: 1 })
  })

  it('counts every day he ended, and none of another’s (GREEN-3 D, rule 6)', () => {
    const [mine, theirs] = [makeAccount(), makeAccount()]
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)
    const end = (accountId: string, day: string) => addDayEnd(temp.db, { id: testId('end'), account_id: accountId, broker_day: day, ended_at: `${day}T08:00:00.000Z`, ended_by: 'MANUAL', end_note: null })
    end(mine.id, '2026-10-20')
    end(mine.id, '2026-10-21')
    end(theirs.id, '2026-10-21')
    expect(countAccountChildren(temp.db, mine.id)).toMatchObject({ day_ends: 2 })
    expect(deleteAccount(temp.db, temp.mediaRoot, mine.id)).toMatchObject({ day_ends: 2 })
    expect(countAccountChildren(temp.db, theirs.id)).toMatchObject({ day_ends: 1 })
  })

  it('reports zeroes for an account with nothing under it', () => {
    const account = makeAccount()
    createAccount(temp.db, account)
    expect(countAccountChildren(temp.db, account.id)).toEqual({ cards: 0, images: 0, reviews: 0, price_alerts: 0, contexts: 0, reminders: 0, tags: 0, revisions: 0, moods: 0, day_ends: 0, pauses: 0, chart_levels: 0, executor_orders: 0, settlements: 0, live_orders: 0, wait_tasks: 0, ai_days: 0, lessons: 0, routines: 0, tagged_lessons: 0 })
  })
})

describe('deleteAccount', () => {
  it('returns null for an account that does not exist, and deletes nothing', () => {
    const account = makeAccount()
    createAccount(temp.db, account)

    expect(deleteAccount(temp.db, temp.mediaRoot, makeAccount().id)).toBeNull()
    expect(getAccount(temp.db, account.id)).not.toBeNull()
  })
})
