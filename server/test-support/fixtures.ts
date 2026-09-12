import type { CardKindDefinition } from '../../shared/card-kinds/types.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import type { Card } from '../../shared/schemas/card.ts'

/**
 * Builders for integration tests. Every value is fixed and explicit — no randomness, no
 * clock — so a failing test fails the same way twice.
 *
 * Ids are readable UUIDs (`…-0001`) rather than generated ones, so a failure message tells you
 * which row it was about.
 */

let sequence = 0

/** A valid, distinct UUID per call. Deterministic within a test file run. */
export function testId(label = ''): string {
  sequence += 1
  const suffix = String(sequence).padStart(12, '0')
  const prefix = label.padEnd(8, '0').slice(0, 8).replaceAll(/[^0-9a-f]/g, '0')
  return `${prefix}-0000-4000-8000-${suffix}`
}

export const INSTANT = '2026-09-09T23:30:00+03:30'

export function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: testId('acc'),
    name: 'Prop challenge',
    account_type: 'PROP',
    broker: 'FTMO',
    currency: 'USD',
    opened_on: '2026-09-01',
    initial_balance_minor: 1_000_000,
    created_at: INSTANT,
    updated_at: INSTANT,
    ...overrides,
  }
}

export function makeCard(accountId: string, overrides: Partial<Card> = {}): Card {
  return {
    id: testId('card'),
    account_id: accountId,
    day: '2026-09-09',
    kind: 'ANALYSIS',
    occurred_at: INSTANT,
    timeframe: 'M15',
    body: 'EURUSD sweeping the Asia high.',
    profit_minor: null,
    loss_minor: null,
    sort_index: 0,
    created_at: INSTANT,
    updated_at: INSTANT,
    ...overrides,
  }
}

/** A RESULT card, with the two money columns the kind requires. */
export function makeResultCard(accountId: string, overrides: Partial<Card> = {}): Card {
  return makeCard(accountId, {
    kind: 'RESULT',
    timeframe: null,
    profit_minor: 0,
    loss_minor: 0,
    body: 'Closed.',
    ...overrides,
  })
}

/**
 * A valid card of **any** kind, built by reading that kind's payload schema.
 *
 * The kind-conditional columns are filled exactly when the kind declares them and nulled when it
 * does not, which is the same rule the DDL's CHECKs and `CardSchema` (D-015) enforce. So a test
 * that iterates `CARD_KIND_LIST` gets a legal row for every kind — including a fifth one — without
 * this file, or the test, learning what any of them are.
 *
 * `makeCard` and `makeResultCard` above stay: they name a kind because the tests that use them are
 * *about* that kind, which is the one place naming it is the point.
 */
export function makeCardOfKind(
  accountId: string,
  kind: CardKindDefinition,
  overrides: Partial<Card> = {},
): Card {
  const declares = (column: string): boolean => Object.hasOwn(kind.schema.shape, column)

  return makeCard(accountId, {
    kind: kind.id,
    timeframe: declares('timeframe') ? 'M15' : null,
    profit_minor: declares('profit_minor') ? 0 : null,
    loss_minor: declares('loss_minor') ? 0 : null,
    ...overrides,
  })
}

export function makeImage(cardId: string, overrides: Partial<CardImage> = {}): CardImage {
  const id = testId('img')
  return {
    id,
    card_id: cardId,
    file_path: `2026/09/${id}.png`,
    thumb_path: `2026/09/${id}.webp`,
    original_name: 'Screenshot 2026-09-09 233000.png',
    mime_type: 'image/png',
    byte_size: 482_113,
    width: 1920,
    height: 1080,
    sort_index: 0,
    created_at: INSTANT,
    ...overrides,
  }
}
