import { AuthorSchema } from '../../../../shared/schemas/card-authorship.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Field, Select, TextInput } from '../../../design/index.ts'
import { asAuthor } from './author.ts'
import { AUTHOR_WORDS } from './locale/index.ts'
import type { AuthorState } from './useAuthor.ts'
import styles from './Author.module.css'

/**
 * **Who wrote this card: me, or an AI — and which** (UX-4, D-467).
 *
 * A select whose first choice is "Me" and stores nothing, built from `AuthorSchema` like the timeframe's from its
 * enum. The name box appears only beside AI: a label names an AI, and one typed and then abandoned is not sent
 * (`author.ts`). Optional, so nothing here can hold a save back.
 */
export function AuthorField({ state, error }: { state: AuthorState; error?: string }) {
  const words = useWords(AUTHOR_WORDS)

  return (
    <div className={styles.row}>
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
        <Field label={words.label} hint={words.labelHint}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              data-author-label
              value={state.label}
              onChange={(event) => { state.setLabel(event.target.value) }}
            />
          )}
        </Field>
      )}
    </div>
  )
}
