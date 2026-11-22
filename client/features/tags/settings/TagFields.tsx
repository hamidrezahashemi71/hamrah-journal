import { useState, type CSSProperties, type FormEvent } from 'react'

import { TAG_COLOURS, TagEmojiSchema, TagNameSchema, tagNamed, type Tag, type TagColour, type TagCreate } from '../../../../shared/schemas/tag.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button, Field, Select, TextInput } from '../../../design/index.ts'
import { TAG_WORDS } from '../locale/index.ts'
import styles from '../Tags.module.css'
import { EmojiField } from './EmojiField.tsx'

/**
 * **One tag's three fields — name, colour, emoji** — for a new tag and for one being changed (FIELD-1D). Judged here
 * before any request, as the server will judge them: a name of 1 to 20 characters with no edge space, unique in this
 * account whatever its capitals (archived ones too), and an emoji of a few characters. What he typed stays in its box
 * when a save fails (UX rule 4); the server's sentence is shown as it came.
 */
export function TagFields({ start, others, saveLabel, onSave, onCancel, dataAttr }: {
  start: TagCreate
  /** The account's other tags, archived ones too: a name they hold is taken. */
  others: readonly Tag[]
  saveLabel: string
  onSave: (input: TagCreate) => Promise<void>
  onCancel?: (() => void) | undefined
  dataAttr: string
}) {
  const words = useWords(TAG_WORDS)
  const errorText = useErrorText()
  const [name, setName] = useState(start.name)
  const [colour, setColour] = useState<TagColour>(start.colour)
  const [emoji, setEmoji] = useState(start.emoji ?? '')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const trimmed = name.trim()
    if (!TagNameSchema.safeParse(trimmed).success) return void setProblem(words.nameProblem)
    if (tagNamed(others, trimmed) !== undefined) return void setProblem(words.nameTaken)
    const glyph = emoji.trim() === '' ? null : emoji.trim()
    if (glyph !== null && !TagEmojiSchema.safeParse(glyph).success) return void setProblem(words.emojiProblem)
    setSaving(true)
    setProblem(null)
    try {
      await onSave({ name: trimmed, colour, emoji: glyph })
      if (onCancel === undefined) { setName(''); setEmoji('') }
    } catch (cause: unknown) {
      setProblem(errorText(cause, words.error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className={styles.fields} onSubmit={(event) => { void submit(event) }} {...{ [dataAttr]: '' }}
      onKeyDown={(event) => { if (event.key === 'Escape' && onCancel !== undefined) onCancel() }}>
      <Field label={words.name} hint={words.nameHint} {...(problem === null ? {} : { error: problem })}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={name} maxLength={40} data-tag-name
            onChange={(event) => { setName(event.target.value); setProblem(null) }} />
        )}
      </Field>
      <Field label={words.colour}>
        {({ id }) => (
          <span className={styles.colour} style={{ '--tag': `var(--tag-${colour})` } as CSSProperties}>
            <span className={styles.dot} aria-hidden="true" />
            <Select id={id} value={colour} data-tag-colour onChange={(event) => { setColour(TAG_COLOURS.find((one) => one === event.target.value) ?? colour) }}>
              {TAG_COLOURS.map((one) => <option key={one} value={one}>{words.colours[one]}</option>)}
            </Select>
          </span>
        )}
      </Field>
      {/* A box of emoji under it on a press or the focus (UX-11 item 21); typing into it still works. */}
      <Field label={words.emoji}>
        {({ id }) => <EmojiField id={id} value={emoji} onChange={(next) => { setEmoji(next); setProblem(null) }} />}
      </Field>
      <span className={styles.buttons}>
        <Button variant="secondary" size="sm" type="submit" disabled={saving || name.trim() === ''}>{saving ? words.saving : saveLabel}</Button>
        {onCancel !== undefined && <Button variant="ghost" size="sm" onClick={onCancel}>{words.cancel}</Button>}
      </span>
    </form>
  )
}
