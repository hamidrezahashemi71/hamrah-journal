import { useState, type CSSProperties } from 'react'

import { tagLabel, type Tag } from '../../../../shared/schemas/tag.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, IconButton, useToast } from '../../../design/index.ts'
import type { BlockProps } from '../../settings/CategoryForm.tsx'
import { createTag, listTags, patchTag } from '../api.ts'
import { TAG_WORDS } from '../locale/index.ts'
import settings from '../../settings/Settings.module.css'
import styles from '../Tags.module.css'
import { TagFields } from './TagFields.tsx'

/**
 * **Settings → «برچسب‌ها»** (FIELD-1D, D-593): his own tags, per account — create, rename, recolour, change the emoji,
 * archive and restore; never delete. Active tags first in his order, then the archived ones, each of which can be
 * restored. Every change is read back at once. In Settings → «ژورنال» since UX-6B, for the page's account (D-819);
 * a press that did not go through is a toast (D-818).
 */
export function TagsSection({ account }: BlockProps) {
  const words = useWords(TAG_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const accountId = account?.id ?? null
  const tags = useResource((signal) => (accountId === null ? Promise.resolve([]) : listTags(accountId, signal)), [accountId])
  const [editing, setEditing] = useState<string | null>(null)

  const list = tags.data ?? []
  const active = list.filter((tag) => tag.archived_at === null)
  const archived = list.filter((tag) => tag.archived_at !== null)

  async function archive(tag: Tag, on: boolean): Promise<void> {
    try {
      await patchTag(tag.id, { archived: on })
      tags.reload()
    } catch (cause: unknown) {
      say({ key: `tag-${tag.id}`, tone: 'error', text: errorText(cause, words.error) })
    }
  }

  const row = (tag: Tag) => (
    <li key={tag.id} className={settings.row} data-tag-row={tag.name} data-tag-state={tag.archived_at === null ? 'active' : 'archived'}>
      {editing === tag.id ? (
        <TagFields
          start={{ name: tag.name, colour: tag.colour, emoji: tag.emoji }} others={list.filter((one) => one.id !== tag.id)} saveLabel={words.save} dataAttr="data-tag-edit"
          onSave={async (input) => { await patchTag(tag.id, input); setEditing(null); tags.reload() }}
          onCancel={() => { setEditing(null) }}
        />
      ) : (
        <>
          <div className={settings.what}>
            <span className={styles.chip} style={{ '--tag': `var(--tag-${tag.colour})` } as CSSProperties}>
              <span className={styles.dot} aria-hidden="true" />
              <bdi dir="auto">{tagLabel(tag)}</bdi>
            </span>
          </div>
          <div className={settings.actions}>
            <IconButton icon="edit" label={words.edit} data-tag-rename onClick={() => { setEditing(tag.id) }} />
            <Button variant="ghost" size="sm" data-tag-archive onClick={() => { void archive(tag, tag.archived_at === null) }}>
              {tag.archived_at === null ? words.archive : words.restore}
            </Button>
          </div>
        </>
      )}
    </li>
  )

  return (
    <section className={settings.section} aria-label={words.title} data-settings="tags">
      <h2 className={settings.title}>{words.title}</h2>
      <p className={settings.intro}>{words.intro}</p>
      {accountId !== null && (
        <>
          {tags.error !== null && <p className={settings.error} role="alert">{words.loadError}</p>}
          {tags.data !== null && active.length === 0 && <p className={settings.intro}>{words.empty}</p>}
          {active.length > 0 && <ul className={settings.list}>{active.map(row)}</ul>}
          <TagFields
            key={accountId} start={{ name: '', colour: 'jade', emoji: null }} others={list} saveLabel={words.add} dataAttr="data-tag-add"
            onSave={async (input) => { await createTag(accountId, input); tags.reload() }}
          />
          {archived.length > 0 && (
            <>
              <h3 className={settings.legend}>{words.archivedList}</h3>
              <ul className={settings.list}>{archived.map(row)}</ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
