import { useState, type FormEvent } from 'react'

import type { AiSourceInUse } from '../../../../shared/schemas/ai-source.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button, Dialog, Field, IconButton, TextInput } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { clampLabel } from '../../cards/author/author.ts'
import { createAiSource, deleteAiSource, updateAiSource } from '../api.ts'
import { useSettingsLists } from '../lists.ts'
import { SETTINGS_WORDS } from '../locale/index.ts'
import styles from '../Settings.module.css'

/**
 * **The AIs a card may name** (SET-1, D-506) — one row each, by name. A source is renamed here and
 * the new name is on every card that names it, because a card holds the source's id, not its name.
 *
 * **A source a card names can be hidden, never deleted** (owner's rule): hidden, it leaves the form's select and stays
 * on its cards. Delete is offered only for a source no card names, and is still confirmed. The table refuses the same
 * delete (its foreign key), and the server says so in words; this only keeps the button from offering it.
 *
 * Each change is its own request and is read back at once. One that fails says why beside the row, and what he typed
 * stays in its box (UX rule 4) — a name already taken, whatever its capitals, is the usual reason.
 */
export function AiSourcesSection() {
  const words = useWords(SETTINGS_WORDS).sources
  const errorText = useErrorText()
  const { sources, reload } = useSettingsLists()
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<{ readonly id: string; readonly name: string } | null>(null)
  const [deleting, setDeleting] = useState<AiSourceInUse | null>(null)
  const [failed, setFailed] = useState<{ readonly at: string; readonly error: string } | null>(null)

  /** One change: run it, read the list again, and say beside `at` why it did not go through. */
  async function change(at: string, run: () => Promise<unknown>, then: () => void = () => undefined): Promise<void> {
    setFailed(null)
    try {
      await run()
      then()
      reload()
    } catch (cause: unknown) {
      setFailed({ at, error: errorText(cause, words.error) })
    }
  }

  const add = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (name.trim() !== '') void change('new', () => createAiSource(name.trim()), () => { setName('') })
  }
  const rename = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (renaming !== null && renaming.name.trim() !== '') void change(renaming.id, () => updateAiSource(renaming.id, { name: renaming.name.trim() }), () => { setRenaming(null) })
  }

  return (
    <section className={styles.section} aria-label={words.title} data-settings="ai-sources">
      <h2 className={styles.title}>{words.title}</h2>
      <p className={styles.intro}>{words.intro()}</p>

      {sources.length === 0 ? (
        <p className={styles.intro}>{words.none}</p>
      ) : (
        <ul className={styles.list}>
          {sources.map((source) => (
            <li key={source.id} className={`${styles.row} ${source.hidden === 0 ? '' : styles.quiet}`} data-ai-source={source.id} data-ai-source-state={source.hidden === 0 ? 'shown' : 'hidden'}>
              {renaming?.id === source.id ? (
                <form className={styles.inline} onSubmit={rename}>
                  <TextInput aria-label={words.rename} autoFocus value={renaming.name} data-ai-source-name onKeyDown={(event) => { if (event.key === 'Escape') setRenaming(null) }} onChange={(event) => { setRenaming({ id: source.id, name: clampLabel(event.target.value) }) }} />
                  <Button variant="primary" size="sm" type="submit" disabled={renaming.name.trim() === ''}>{words.save}</Button>
                </form>
              ) : (
                <div className={styles.what}>
                  <span className={styles.name}><bdi>{source.name}</bdi></span>
                  {source.hidden === 1 && <span className={styles.meta}>{words.hidden}</span>}
                  {failed?.at === source.id && <p className={`${styles.description} ${styles.error}`} role="alert">{failed.error}</p>}
                </div>
              )}
              <div className={styles.actions}>
                {renaming?.id !== source.id && <Button variant="ghost" size="sm" data-ai-source-rename onClick={() => { setFailed(null); setRenaming({ id: source.id, name: source.name }) }}>{words.rename}</Button>}
                <Button variant="ghost" size="sm" data-ai-source-hide onClick={() => { void change(source.id, () => updateAiSource(source.id, { hidden: source.hidden === 0 ? 1 : 0 })) }}>
                  {source.hidden === 0 ? words.hide : words.show}
                </Button>
                <IconButton icon="delete" label={words.delete} disabled={source.cards > 0} data-ai-source-delete onClick={() => { setFailed(null); setDeleting(source) }} />
                {source.cards > 0 && <span className={styles.meta} data-ai-source-in-use>{words.inUse(String(source.cards))}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className={styles.inline} onSubmit={add} data-ai-source-add>
        <Field label={words.newName} {...(failed?.at === 'new' ? { error: failed.error } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={name} onChange={(event) => { setName(clampLabel(event.target.value)); setFailed(null) }} />
          )}
        </Field>
        <Button variant="secondary" type="submit" disabled={name.trim() === ''}>{words.add}</Button>
      </form>

      {deleting !== null && (
        <DeleteDialog
          source={deleting}
          onClose={() => { setDeleting(null) }}
          onConfirm={() => { const id = deleting.id; setDeleting(null); void change(id, () => deleteAiSource(id)) }}
        />
      )}
    </section>
  )
}

/** The confirmation, stating what goes: the source, and — because it is only offered then — nothing on any card. */
function DeleteDialog({ source, onClose, onConfirm }: { source: AiSourceInUse; onClose: () => void; onConfirm: () => void }) {
  const words = useWords(SETTINGS_WORDS).sources
  const common = useWords(COMMON_WORDS)
  return (
    <Dialog
      open
      title={words.deleteTitle(<bdi>{source.name}</bdi>)}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{common.delete.keep}</Button>
          <Button variant="danger" data-ai-source-delete-confirm onClick={onConfirm}>{words.deleteConfirm}</Button>
        </>
      }
    >
      <p className={styles.line}>{words.deleteBody}</p>
    </Dialog>
  )
}
