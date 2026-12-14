import { z } from 'zod'

import { BrokerTimeSchema, MinorAmountSchema, TicketSchema } from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * **A deposit or a withdrawal** — the `#balance` kind (owner's ruling, day 23B-2; column 0015; built 23B-4).
 *
 * One of MetaTrader's balance rows (deal type BALANCE), as the broker wrote it: the signed amount — a deposit positive,
 * a withdrawal negative — its `DEAL:` ticket and the broker's stamp. **Sync-only**: not in the picker, never created by
 * hand; it is written by a day sync or "sync what's missing" and by nothing else, so all three columns are required.
 * Since 23B-5 he edits its text and images like any card's (owner's ruling, D-360); those three stay MetaTrader's.
 *
 * **It moves the balance and nothing else** (D-340, binding): money he added or took out is never profit, never loss.
 * So it has `balanceTerms` and **no `pnlTerms`** — the day's net, the daily-loss %, and any drawdown, high, profit lock
 * or statistic read the latter (D-349), and this kind is the one place the two lists part (`index.test.ts`).
 */
export const BalanceOperationPayloadSchema = z.strictObject({
  body: z.string(),
  /** Signed minor units. Never zero: a balance row of nothing is not a fact (0015's `balance_has_an_amount`). */
  amount_minor: MinorAmountSchema.refine((minor) => minor !== 0, 'a deposit or a withdrawal is never 0'),
  mt5_ticket: TicketSchema,
  mt5_broker_time: BrokerTimeSchema,
})

export const balanceOperationKind = {
  id: 'BALANCE',
  hashtag: '#balance',
  refLetter: 'B',
  label: 'Balance',
  bodyLabel: 'note',
  accent: 'kind-balance',
  schema: BalanceOperationPayloadSchema,
  /** His screenshots, like every kind's (owner's ruling, 23B-5, D-360). */
  hasImages: true,
  /** Written by a sync only — never created from the form or the picker (23B-4); edited for his text only (23B-5, D-360). */
  entry: 'sync-only',
  writing: 'form',
  /** A deposit or a withdrawal is the broker's, and money. */
  copy: 'never',
  priceAlert: 'none',
  reminder: 'none',
  lesson: 'none',
  madeUnder: 'none',
  duplicate: 'none',
  whilePaused: 'written',
  moves: 'never',
  scenario: 'none',
  breakout: 'none',
  /** The amount, with its own sign: it is what the broker's balance moved by. */
  balanceTerms: [{ column: 'amount_minor', sign: 1, whenAbsent: 'refuse' }],
  /** **Nothing** (D-340): a deposit is not a gain and a withdrawal is not a loss. */
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  drawnFrom: null,
  liveOf: null,
  annotated: 'none',
  contextAsk: 'none',
  /** **A balance row** (deal type BALANCE) — `DEAL`, on neither side of any position. */
  filledFromTerminal: [{ namespace: 'DEAL', side: 'balance' }],
} as const satisfies CardKindDefinition

export type BalanceOperationPayload = z.infer<typeof BalanceOperationPayloadSchema>
