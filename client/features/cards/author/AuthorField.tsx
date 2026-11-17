import { useState, type KeyboardEvent } from 'react'

import type { AiSource } from '../../../../shared/schemas/ai-source.ts'
import { AuthorSchema } from '../../../../shared/schemas/card-authorship.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button, Field, Select, TextInput } from '../../../design/index.ts'
import { createAiSource } from '../../settings/api.ts'
import { useSettingsLists } from '../../settings/lists.ts'
import { asAuthor, clampLabel, offeredSources } from './author.ts'
import { AUTHOR_WORDS } from './locale/index.ts'
import type { AuthorState } from './useAuthor.ts'
import styles from './Author.module.css'

/** The select's last choice. Not an id: a source's id is a UUID, and this is never sent. */
const ADD_NEW = '+'

/**
 * **Who wrote this card: me, or an AI — and which** (UX-4, D-467; the second a list since SET-1, D-506).
 *
 * A select whose first choice is "Me" and stores nothing, built from `AuthorSchema` like the timeframe's from its
 * enum. Beside AI, a second select: the sources he keeps on the Settings page — the ones he has not hidden, and the
 * one this card already names — "not named", and **"Add new…"**, which opens one box so a new AI is named here, in
 * the middle of writing, without leaving the card (UX rule 4: nothing typed is lost). The new source is written at
 * once, like an image is; the card names it only when the card is saved.
 *
 * Optional, so nothing here can hold a save back: a source that could not be added leaves the card as it was.
 */
export function AuthorField({ state, error }: { state: AuthorState; error?: string }) {
  const words = useWords(AUTHOR_WORDS)
  const errorText = useErrorText()
  const lists = useSettingsLists()
  const [adding, setAdding] = useState<{ readonly name: string; readonly error: string | null; readonly busy: boolean } | null>(null)
  /** The source just added, shown in the select until the list is read again — so the choice never blinks back to blank. */
  const [added, setAdded] = useState<AiSource | null>(null)

  const offered = offeredSources(lists.sources, state.source)
  const options = added !== null && !offered.some((source) => source.id === added.id) ? [...offered, added] : offered

  async function add(): Promise<void> {
    const name = adding?.name.trim() ?? ''
    if (adding === null || adding.busy || name === '') return
    setAdding({ ...adding, busy: true, error: null })
    try {
      const source = await createAiSource(name)
      setAdded(source)
      state.setSource(source.id)
      setAdding(null)
      lists.reload()
    } catch (cause: unknown) {
      // Nothing is cleared: the name he typed is still in the box, with the reason beside it.
      setAdding({ name: adding.name, busy: false, error: errorText(cause, words.addError) })
    }
  }

  // Enter in the name box adds the source; it must not reach the form, whose Ctrl+Enter saves the card.
  const onNameKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    void add()
  }

  return (
    <div className={styles.row} data-form-part="author">
      <Field label={words.field} {...(error !== undefined ? { error } : {})}>
        {({ id, describedBy, invalid }) => (
          <Select
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            data-author
            value={state.author ?? ''}
            onChange={(event) => { state.setAuthor(asAuthor(event.target.value)) }}
          >
            <option value="">{words.me}</option>
            {AuthorSchema.options.map((option) => (
              <option key={option} value={option}>
                {words.ai}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {state.author !== null && (
        <Field label={words.label}>
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              data-author-source
              value={adding !== null ? ADD_NEW : state.source}
              onChange={(event) => {
                if (event.target.value === ADD_NEW) return void setAdding({ name: '', error: null, busy: false })
                setAdding(null)
                state.setSource(event.target.value)
              }}
            >
              <option value="">{words.unnamed}</option>
              {options.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}
              <option value={ADD_NEW}>{words.addNew}</option>
            </Select>
          )}
        </Field>
      )}
      {state.author !== null && adding !== null && (
        <Field label={words.newName} {...(adding.error !== null ? { error: adding.error } : {})}>
          {({ id, describedBy, invalid }) => (
            <span className={styles.adding}>
              <TextInput
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                dir="auto"
                autoFocus
                data-author-new
                value={adding.name}
                onKeyDown={onNameKey}
                onChange={(event) => { setAdding({ name: clampLabel(event.target.value), error: null, busy: false }) }}
              />
              <Button variant="secondary" size="sm" disabled={adding.busy || adding.name.trim() === ''} data-author-add onClick={() => { void add() }}>
                {words.add}
              </Button>
            </span>
          )}
        </Field>
      )}
    </div>
  )
}
