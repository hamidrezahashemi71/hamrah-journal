import { useState, type CSSProperties } from 'react'

import { tagLabel, type Tag } from '../../../../shared/schemas/tag.ts'
import { readLastAccount } from '../../../app/landing.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, IconButton, Select } from '../../../design/index.ts'
import { listAccounts } from '../../accounts/api.ts'
import { createTag, listTags, patchTag } from '../api.ts'
import { TAG_WORDS } from '../locale/index.ts'
import settings from '../../settings/Settings.module.css'
import styles from '../Tags.module.css'
import { TagFields } from './TagFields.tsx'

/**
 * **Settings → «برچسب‌ها»** (FIELD-1D, D-593): his own tags, per account — create, rename, recolour, change the emoji,
 * archive and restore; never delete. The account whose list is shown starts as the last one he opened. Active tags
 * first in his order, then the archived ones, each of which can be restored. Every change is read back at once.
 */
export function TagsSection() {
  const words = useWords(TAG_WORDS)
  const errorText = useErrorText()
  const accounts = useResource((signal) => listAccounts(signal), [])
  const open = (accounts.data ?? []).filter((account) => account.archived_at === null)
  const [chosen, setChosen] = useState<string | null>(() => readLastAccount(() => window.localStorage))
  const accountId = open.find((account) => account.id === chosen)?.id ?? open[0]?.id ?? null
  const tags = useResource((signal) => (accountId === null ? Promise.resolve([]) : listTags(accountId, signal)), [accountId])
  const [editing, setEditing] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ readonly id: string; readonly error: string } | null>(null)

  const list = tags.data ?? []
  const active = list.filter((tag) => tag.archived_at === null)
  const archived = list.filter((tag) => tag.archived_at !== null)

  async function archive(tag: Tag, on: boolean): Promise<void> {
    setFailed(null)
    try {
      await patchTag(tag.id, { archived: on })
      tags.reload()
    } catch (cause: unknown) {
      setFailed({ id: tag.id, error: errorText(cause, words.error) })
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
            {failed?.id === tag.id && <p className={`${settings.description} ${settings.error}`} role="alert">{failed.error}</p>}
          </div>
          <div className={settings.actions}>
            <IconButton icon="edit" label={words.edit} data-tag-rename onClick={() => { setFailed(null); setEditing(tag.id) }} />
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
      {accounts.data !== null && open.length === 0 && <p className={settings.intro}>{words.noAccount}</p>}
      {accountId !== null && (
        <>
          <Field label={words.account}>
            {({ id }) => (
              <Select id={id} value={accountId} data-tags-account onChange={(event) => { setChosen(event.target.value); setEditing(null) }}>
                {open.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </Select>
            )}
          </Field>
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
