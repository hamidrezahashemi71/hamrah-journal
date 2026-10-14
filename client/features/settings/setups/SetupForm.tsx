import { useState, type FormEvent } from 'react'

import type { SetupInUse } from '../../../../shared/schemas/setup.ts'
import { isSetupInUse, planSetupEdit, type SetupEdit } from '../../../../shared/setups/edit.ts'
import { setupTitle } from '../../../../shared/setups/index.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button, Dialog, Field, TextArea, TextInput } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { createSetup, saveSetup } from '../api.ts'
import { SETTINGS_WORDS } from '../locale/index.ts'
import { addItem, formInput, formProblems, moveItem, openingForm, removeItem, typeItem, type SetupFormProblems, type SetupFormState } from './setupForm.ts'
import styles from '../Settings.module.css'

type Refusal = Extract<SetupEdit, { how: 'refused' }>['reason']

/**
 * **One setup, new or being edited** (SET-1): its name and version, his note on it, whether it has its own exit plan,
 * and its entry checklist — lines he adds, removes and moves with buttons, so the keyboard reaches every one and
 * nothing depends on dragging (UX rule 2).
 *
 * **What a save will do is said before he saves.** For a version a card already names, the versioning rule
 * (`planSetupEdit`, the same function the server decides with) is asked on every keystroke: a change to the checklist
 * or the exit plan turns the button into "Save as a new version" and says how many cards keep the old one; saving it
 * under the old label, or renaming a version in use, is refused in words under the box concerned. The server decides
 * again when it is sent, and its answer is shown the same way.
 *
 * A save that fails keeps everything typed (UX rule 4). `Ctrl+Enter` saves and `Esc` cancels, as on a card.
 */
export function SetupForm({ setup, onClose, onSaved }: { setup: SetupInUse | null; onClose: () => void; onSaved: () => void }) {
  const words = useWords(SETTINGS_WORDS).form
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const [form, setForm] = useState<SetupFormState>(() => openingForm(setup))
  const [problems, setProblems] = useState<SetupFormProblems>({})
  const [state, setState] = useState<{ readonly busy: boolean; readonly error: string | null; readonly refused: Refusal | null }>({ busy: false, error: null, refused: null })

  const input = formInput(form)
  const plan = setup === null ? null : planSetupEdit(setup, isSetupInUse(setup), input)
  const refused = plan?.how === 'refused' ? plan.reason : state.refused
  const asNewVersion = plan?.how === 'new-version' || refused === 'needs-a-new-version-label'

  const change = (next: SetupFormState): void => {
    setForm(next)
    setState({ busy: false, error: null, refused: null })
  }

  async function save(): Promise<void> {
    const found = formProblems(form)
    setProblems(found)
    if (state.busy || Object.keys(found).length > 0 || plan?.how === 'refused') return
    if (plan?.how === 'unchanged') return void onClose()

    setState({ busy: true, error: null, refused: null })
    try {
      if (setup === null) {
        await createSetup(input)
        return void onSaved()
      }
      const result = await saveSetup(setup.id, input)
      if (result.state === 'saved') return void onSaved()
      setState({ busy: false, error: null, refused: result.reason })
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed.
      setState({ busy: false, error: errorText(cause, words.saveError), refused: null })
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    void save()
  }

  const title = setup === null ? words.newTitle : words.editTitle(<bdi>{setupTitle(setup)}</bdi>)

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      dismiss="explicit"
      // Esc closes only a new setup with nothing typed yet (D-538); a version being edited is never empty.
      escapeWhen={() => setup === null && form.name === '' && form.version === '' && form.description === '' && form.items.every((item) => item.wording === '')}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void save() }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{common.cancel}</Button>
          <Button variant="primary" disabled={state.busy} data-setup-save onClick={() => { void save() }}>
            {state.busy ? words.saving : asNewVersion ? words.saveNewVersion : words.save}
          </Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit} noValidate data-setup-form>
        {setup !== null && asNewVersion && (
          <p className={styles.notice} role="status" data-setup-new-version>{words.newVersion(<bdi>{setupTitle(setup)}</bdi>, String(setup.cards))}</p>
        )}
        <div className={styles.pair}>
          <Field label={words.name} {...(problems.name === true ? { error: words.nameError } : refused === 'renames-a-version-in-use' ? { error: words.renamesInUse } : {})}>
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} aria-describedby={describedBy} invalid={invalid} autoFocus={setup === null} value={form.name} data-setup-field="name" onChange={(event) => { change({ ...form, name: event.target.value }) }} />
            )}
          </Field>
          <Field label={words.version} hint={words.versionHint} {...(problems.version === true ? { error: words.versionError } : refused === 'needs-a-new-version-label' ? { error: words.needsNewLabel } : {})}>
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={form.version} data-setup-field="version" onChange={(event) => { change({ ...form, version: event.target.value }) }} />
            )}
          </Field>
        </div>
        <Field label={words.description} hint={words.descriptionHint} {...(problems.description === true ? { error: words.descriptionError } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextArea id={id} aria-describedby={describedBy} invalid={invalid} rows={2} value={form.description} data-setup-field="description" onChange={(event) => { change({ ...form, description: event.target.value }) }} />
          )}
        </Field>
        <Field label={words.rrMin} hint={words.rrMinHint} {...(problems.rrMin === true ? { error: words.rrMinError } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} invalid={invalid} inputMode="decimal" dir="ltr" value={form.rrMin} placeholder="1.00" data-setup-field="rr-min" onChange={(event) => { change({ ...form, rrMin: event.target.value }) }} />
          )}
        </Field>
        <label className={styles.tick}>
          <input type="checkbox" checked={form.ownExitPlan} data-setup-field="own-exit" onChange={(event) => { change({ ...form, ownExitPlan: event.target.checked }) }} />
          <span>{words.ownExit}</span>
          <span className={styles.tickHint}>{words.ownExitHint}</span>
        </label>

        <fieldset className={styles.checklist} data-setup-checklist>
          <legend className={styles.legend}>{words.checklist}</legend>
          <p className={styles.intro}>{words.checklistHint}</p>
          <ol className={styles.items}>
            {form.items.map((item, index) => (
              <li key={item.key} className={styles.item} data-setup-item={item.item_id ?? ''}>
                <span className={styles.place} aria-hidden="true">{index + 1}</span>
                <TextInput aria-label={words.item(String(index + 1))} value={item.wording} onChange={(event) => { change(typeItem(form, item.key, event.target.value)) }} />
                <span className={styles.actions}>
                  <Button variant="ghost" size="sm" aria-label={words.moveUp} title={words.moveUp} disabled={index === 0} data-setup-item-up onClick={() => { change(moveItem(form, item.key, -1)) }}>↑</Button>
                  <Button variant="ghost" size="sm" aria-label={words.moveDown} title={words.moveDown} disabled={index === form.items.length - 1} data-setup-item-down onClick={() => { change(moveItem(form, item.key, 1)) }}>↓</Button>
                  <Button variant="ghost" size="sm" aria-label={words.remove} title={words.remove} data-setup-item-remove onClick={() => { change(removeItem(form, item.key)) }}>×</Button>
                </span>
              </li>
            ))}
          </ol>
          {problems.checklist === true && <p className={styles.error} role="alert">{words.checklistError}</p>}
          <div>
            <Button variant="secondary" size="sm" data-setup-item-add onClick={() => { change(addItem(form)) }}>{words.addItem}</Button>
          </div>
        </fieldset>
        {state.error !== null && <p className={styles.error} role="alert">{state.error}</p>}
      </form>
    </Dialog>
  )
}
