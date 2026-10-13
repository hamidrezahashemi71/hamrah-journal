import { pickableSetups } from '../../../../../../shared/setups/index.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { Field, Select } from '../../../../../design/index.ts'
import { useSettingsLists } from '../../../../settings/lists.ts'
import { REVIEW_WORDS } from './locale/index.ts'
import { setupName } from './setupName.ts'

/**
 * **Which setup** — one select, for the two cards that name one: a `#trade`, and since 0030 the `#plan` it is recorded
 * from (PLAN-1). Lifted out of `ReviewFields` so the two say the same thing and offer the same list.
 *
 * The setups are the Settings page's (SET-1): the ones he still trades, and the one this card already names even if he
 * has retired it since — opening an old card never drops its setup. The blank choice is "not tagged", which the card
 * stores as nothing.
 */
export function SetupSelect({ value, onChange, hint }: {
  /** A setup's id, or `''` for "not tagged". */
  value: string
  onChange: (next: string) => void
  /** Said under the box while it is blank — on a leg, the setup it counts under. */
  hint?: string
}) {
  const words = useWords(REVIEW_WORDS)
  const { setups } = useSettingsLists()
  return (
    <Field label={words.setup.label} {...(hint === undefined ? {} : { hint })}>
      {({ id, describedBy, invalid }) => (
        <Select id={id} aria-describedby={describedBy} invalid={invalid} value={value} data-review="setup" onChange={(event) => { onChange(event.target.value) }}>
          <option value="">{words.setup.blank}</option>
          {pickableSetups(setups, value === '' ? null : value).map((setup) => <option key={setup.id} value={setup.id}>{setupName(setup.id, words, setups)}</option>)}
        </Select>
      )}
    </Field>
  )
}
