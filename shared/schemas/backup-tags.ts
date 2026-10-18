import { z } from 'zod'

import { CardTagSchema, foldTagName, TagSchema, type CardTag, type Tag } from './tag.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **His tags and the cards that carry them, in a backup** (0036, FIELD-1D, D-593) — spread into `BackupShapeSchema`.
 * Optional, as every list since 0015: a file from before 0036 holds none, and the journal is replaced as it was (D-541's
 * rule — tags are an account's, and go with it a moment before). A card's ★ is a column of the card, carried with it.
 */
export const TAG_BACKUP_SHAPE = {
  tags: z.array(TagSchema).optional(),
  card_tags: z.array(CardTagSchema).optional(),
}

/**
 * **0036's two lists, judged before a restore touches anything** — the *when* argument of `BackupSchema`. Each key once
 * (`tags.id`, `(card_id, tag_id)`); each parent in the file — a tag's account, a card tag's card and tag; a name once
 * per account whatever its capitals (`uq_tags_account_name`); and **a tag only on cards of its own account**, which the
 * repository holds on every other write and no table rule does (scope-warden: no trigger).
 */
export function tagIssues(
  backup: { readonly tags?: readonly Tag[] | undefined; readonly card_tags?: readonly CardTag[] | undefined },
  accountIds: ReadonlySet<string>,
  cardAccounts: ReadonlyMap<string, string>,
): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  const once = (key: string, path: (string | number)[], what: string): void => {
    if (seen.has(key)) issues.push({ path, message: `${what} is in this backup twice — this backup is damaged` })
    seen.add(key)
  }
  const missing = (path: (string | number)[], what: string): void => { issues.push({ path, message: `${what}, which is not in this backup` }) }

  const tagAccounts = new Map<string, string>()
  ;(backup.tags ?? []).forEach((tag, index) => {
    once(`tag/${tag.id}`, ['tags', index, 'id'], `tag ${tag.id}`)
    once(`tag-name/${tag.account_id}/${foldTagName(tag.name)}`, ['tags', index, 'name'], `the tag name ${tag.name} of account ${tag.account_id}`)
    if (!accountIds.has(tag.account_id)) missing(['tags', index, 'account_id'], `tag ${tag.id} belongs to account ${tag.account_id}`)
    tagAccounts.set(tag.id, tag.account_id)
  })
  ;(backup.card_tags ?? []).forEach((row, index) => {
    once(`card-tag/${row.card_id}/${row.tag_id}`, ['card_tags', index], `tag ${row.tag_id} on card ${row.card_id}`)
    const cardAccount = cardAccounts.get(row.card_id)
    const tagAccount = tagAccounts.get(row.tag_id)
    if (cardAccount === undefined) missing(['card_tags', index, 'card_id'], `a card's tag belongs to card ${row.card_id}`)
    if (tagAccount === undefined) missing(['card_tags', index, 'tag_id'], `card ${row.card_id} carries tag ${row.tag_id}`)
    if (cardAccount !== undefined && tagAccount !== undefined && cardAccount !== tagAccount) {
      issues.push({ path: ['card_tags', index, 'tag_id'], message: `card ${row.card_id} carries tag ${row.tag_id} of another account — this backup is damaged` })
    }
  })
  return issues
}
