import { cardsOfAnOlderBackup, SEEDED_AT } from '../../shared/settings-before-0029.ts'

/**
 * **A backup file from before migration 0029, with its cards as cards are now** (SET-1) — applied to what was read off
 * disk, before `BackupSchema` judges it.
 *
 * Until 0029 a card held its AI's name as text (`author_label`). The row schema is strict and no longer has that
 * column, so an older file — and a week of them is always on disk (14d) — would simply stop parsing: *"the backup you
 * are restoring because something went wrong is itself refused"* (`card.ts`'s own words for it). So each label becomes
 * the id of a source, by 0029's own mapping (`cardsOfAnOlderBackup`), and the file gains the sources its cards name.
 *
 * **Told apart by one key**: a backup written since 0029 always holds `ai_sources`, even empty; one that does not is
 * from before it. Nothing else about the file is read here, and a file this cannot make sense of is handed on as it
 * is, for the schema to refuse in its own words.
 *
 * The ids given to labels that are not `Claude` or `ChatGPT` are made here and are not kept: a restore matches an
 * older file's sources to the journal's own by name (`restore-accounts.ts`). The clock and the randomness are here, at
 * the edge, and not in the shared rule.
 */
export function asCardsAreNow(parsed: unknown): unknown {
  if (typeof parsed !== 'object' || parsed === null || 'ai_sources' in parsed) return parsed
  const file = parsed as { cards?: unknown; created_at?: unknown }
  if (!Array.isArray(file.cards)) return parsed
  const at = typeof file.created_at === 'string' ? file.created_at : SEEDED_AT
  return { ...parsed, ...cardsOfAnOlderBackup(file.cards as unknown[], () => crypto.randomUUID(), at) }
}
