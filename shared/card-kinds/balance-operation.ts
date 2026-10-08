import { z } from 'zod'

import { BrokerTimeSchema, MinorAmountSchema, TicketSchema } from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * **A deposit or a withdrawal** — the `#balance` kind (owner's ruling, day 23B-2; column 0015; built 23B-4).
 *
 * One of MetaTrader's balance rows (deal type BALANCE), as the broker wrote it: the signed amount — a deposit positive,
 * a withdrawal negative — its `DEAL:` ticket and the broker's stamp. **Sync-only**: no form, not in the picker, and no
 * edit; it is written by a day sync or "sync what's missing" and by nothing else, so all three columns are required.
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
  label: 'Balance',
  accent: 'kind-balance',
  schema: BalanceOperationPayloadSchema,
  hasImages: false,
  /** Written by a sync only — never by the form, the picker or an edit (owner's ruling, 23B-4). */
  entry: 'sync-only',
  /** The amount, with its own sign: it is what the broker's balance moved by. */
  balanceTerms: [{ column: 'amount_minor', sign: 1, whenAbsent: 'refuse' }],
  /** **Nothing** (D-340): a deposit is not a gain and a withdrawal is not a loss. */
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  /** **A balance row** (deal type BALANCE) — `DEAL`, on neither side of any position. */
  filledFromTerminal: [{ namespace: 'DEAL', side: 'balance' }],
} as const satisfies CardKindDefinition

export type BalanceOperationPayload = z.infer<typeof BalanceOperationPayloadSchema>
