import type { Account } from './account.ts'
import type { Card } from './card.ts'
import type { CardImage } from './card-image.ts'

/**
 * **The uniqueness rules a backup must pass before a restore touches anything** — moved out of `backup.ts` whole,
 * reasoning and all, when the setups and AI sources (0029, SET-1) took that file past the ~250-line rule
 * (`clockMeasurementIssues`' precedent; D-141: extract, never trim). `BackupSchema`'s refinement adds each issue.
 */
export function uniquenessIssues(backup: {
  readonly accounts: readonly Account[]
  readonly cards: readonly Card[]
  readonly card_images: readonly CardImage[]
}): { message: string; path: (string | number)[] }[] {
  const issues: { message: string; path: (string | number)[] }[] = []

  /**
   * Duplicate ids, checked **here** rather than left to the primary key.
   *
   * SQLite would refuse them — but only at step 4, inside the transaction, by which point the
   * restore has already copied image files onto the disk. The rows roll back and the copies are
   * swept, so nothing is lost; what breaks is the promise this file's own header makes, that
   * nothing is touched until validation passes. And the person gets a raw
   * `SQLITE_CONSTRAINT_PRIMARYKEY` string rather than a sentence saying their backup is damaged.
   *
   * `data-integrity-reviewer` found this: the referential checks below were written and the
   * uniqueness ones were not, which made "validate everything first" true of three relationships
   * and false of three others.
   */
  for (const [table, rows] of [
    ['accounts', backup.accounts],
    ['cards', backup.cards],
    ['card_images', backup.card_images],
  ] as const) {
    const seen = new Set<string>()
    rows.forEach((row: { id: string }, index: number) => {
      if (seen.has(row.id)) {
        issues.push({
          path: [table, index, 'id'],
          message: `${table} contains ${row.id} twice — this backup is damaged`,
        })
      }
      seen.add(row.id)
    })
  }

  /**
   * **The second uniqueness rule, added day 18 with `idx_cards_ticket`** (`data-integrity-reviewer`).
   *
   * Exactly the duplicate-id argument above, one index along: SQLite would refuse two live cards on one
   * `(account_id, kind, mt5_ticket)` — but at step 4, after the image files are on disk, as
   * `UNIQUE constraint failed: cards.account_id, cards.kind, cards.mt5_ticket`.
   *
   * **Live cards only**, because the index is partial on `deleted_at IS NULL`. A deleted card and a live
   * card on one ticket is a legal journal (D-229) and must restore — refusing it here is the exact
   * defect that made a valid backup unrestorable earlier the same day.
   */
  const heldTickets = new Map<string, string>()
  backup.cards.forEach((card, index) => {
    if (card.mt5_ticket === null || card.deleted_at !== null) return

    const key = `${card.account_id}/${card.kind}/${card.mt5_ticket}`
    const first = heldTickets.get(key)
    if (first !== undefined) {
      issues.push({
        path: ['cards', index, 'mt5_ticket'],
        message: `${card.mt5_ticket} is on two live ${card.kind} cards in one account (${first} and ${card.id}) — this backup is damaged`,
      })
    }
    heldTickets.set(key, card.id)
  })

  /**
   * The same rule for `idx_cards_ref` (NOTE-1B, 0067, D-975): a reference id names one card in the journal — every card,
   * deleted ones too. A file written before 0067 holds none; the restore gives them (`withRecordedRefs`).
   */
  const heldRefs = new Map<string, string>()
  backup.cards.forEach((card, index) => {
    if (card.ref === null) return
    const first = heldRefs.get(card.ref)
    if (first !== undefined) {
      issues.push({ path: ['cards', index, 'ref'], message: `${card.ref} names two cards (${first} and ${card.id}) — this backup is damaged` })
    }
    heldRefs.set(card.ref, card.id)
  })

  /**
   * The same rule for `idx_cards_day_tack` (DAY-PIN-1, 0087, D-1117): one live card a place, at most two a day. **Keyed on
   * `deleted_at` alone**, the index's own predicate — a card in the bin keeps its old place beside a live one on it, and that is a
   * legal journal; a #live whose trade is in the bin holds its place here, as the index has it.
   */
  const heldPlaces = new Map<string, string>()
  backup.cards.forEach((card, index) => {
    if (card.day_tack === null || card.deleted_at !== null) return
    const key = `${card.account_id}/${card.day}/${String(card.day_tack)}`
    const first = heldPlaces.get(key)
    if (first !== undefined) {
      issues.push({
        path: ['cards', index, 'day_tack'],
        message: `place ${String(card.day_tack)} of ${card.day} is held by two live cards in one account (${first} and ${card.id}) — this backup is damaged`,
      })
    }
    heldPlaces.set(key, card.id)
  })

  /** The same rule for `idx_accounts_mt5` (D-244, migration 0009): one journal account per broker login. */
  const boundLogins = new Map<number, string>()
  backup.accounts.forEach((account, index) => {
    if (account.mt5_account_number === null) return

    const first = boundLogins.get(account.mt5_account_number)
    if (first !== undefined) {
      issues.push({
        path: ['accounts', index, 'mt5_account_number'],
        message: `MetaTrader account ${String(account.mt5_account_number)} is on two journal accounts (${first} and ${account.id}) — this backup is damaged`,
      })
    }
    boundLogins.set(account.mt5_account_number, account.id)
  })

  return issues
}
