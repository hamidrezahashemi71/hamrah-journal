import type { KindWords } from '../../types.ts'

/** `#balance` (23B-4) — `FARSI_COPY_REVIEW.md` §35, PROPOSED. Deposit and withdrawal reuse §33's approved words. */
const words = { label: 'Deposit or withdrawal', deposit: 'Deposit', withdrawal: 'Withdrawal' } satisfies KindWords & Record<string, string>

export default words
