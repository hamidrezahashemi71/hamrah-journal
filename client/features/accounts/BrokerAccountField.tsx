import { useWords } from '../../app/locale/useWords.ts'
import { Field, TextInput } from '../../design/index.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'

/**
 * **Which broker account this journal account is** (day 18, D-244, migration 0008).
 *
 * Its own component for the reason `ThresholdFields` is: `AccountForm.tsx` reached the ~250-line rule
 * when this field was added, and a ratchet is never paid for by deleting the reasoning around it — when
 * the choice is *trim the comments or extract*, it is always extract (owner's ruling, day 18).
 *
 * **Optional, and empty means unbound**, which is where every account starts. The day sync asks once when it
 * finds an empty one; this field is the deliberate way to change or clear a binding afterwards, for a
 * real change of broker. It is the only escape hatch from D-244's refusal, so it must stay reachable.
 *
 * `dir="ltr"` and `inputMode="numeric"`: an account number is digits, and read in the other direction it
 * is a different account.
 */
interface BrokerAccountFieldProps {
  value: string
  /** The last submit could not read it as an account number. */
  refused: boolean
  onChange: (value: string) => void
}

export function BrokerAccountField({ value, refused, onChange }: BrokerAccountFieldProps) {
  const words = useWords(ACCOUNTS_WORDS).form

  return (
    <Field
      label={words.mt5Account}
      hint={words.mt5AccountHint}
      {...(refused ? { error: words.mt5AccountError } : {})}
    >
      {({ id, describedBy, invalid }) => (
        <TextInput
          id={id}
          aria-describedby={describedBy}
          invalid={invalid}
          inputMode="numeric"
          dir="ltr"
          value={value}
          placeholder="53080421"
          onChange={(event) => { onChange(event.target.value) }}
        />
      )}
    </Field>
  )
}
