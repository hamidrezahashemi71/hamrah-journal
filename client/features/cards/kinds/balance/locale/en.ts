import type { KindWords } from '../../types.ts'

/**
 * `#balance` (23B-4) — `FARSI_COPY_REVIEW.md` §35: «واریز یا برداشت» **approved** (2026-10-08); deposit and withdrawal
 * are §33's. The form's words (23B-5: his text on every kind) are §34, PROPOSED.
 */
const words = {
  label: 'Deposit or withdrawal',
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  note: 'Note',
  amount: 'Amount',
  ticket: 'Ticket',
  locked: 'Amount, ticket and time are MetaTrader’s and stay as it wrote them.',
} satisfies KindWords & Record<string, string>

export default words
