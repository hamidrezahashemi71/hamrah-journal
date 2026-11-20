import type { KindWords } from '../../words.ts'

/**
 * `#balance` (23B-4) — `FARSI_COPY_REVIEW.md` §35: «واریز یا برداشت» **approved** (2026-10-08); deposit and withdrawal
 * are §33's. The form's words (23B-5: his text on every kind) are §34, PROPOSED.
 */
const words = {
  name: 'Deposit/withdrawal', // its chip, as the Farsi one (his §137 Q2, 2026-11-20); sentences keep the words
  label: 'Deposit or withdrawal',
  noun: { one: 'deposit or withdrawal', other: 'deposits or withdrawals' },
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  note: 'Note',
  amount: 'Amount',
  ticket: 'Ticket',
  locked: 'Amount, ticket and time are MetaTrader’s and stay as it wrote them.',
} satisfies KindWords & Record<string, string | KindWords['noun']>

export default words
