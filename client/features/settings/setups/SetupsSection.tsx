import { useState } from 'react'

import type { SetupInUse } from '../../../../shared/schemas/setup.ts'
import { setupTitle } from '../../../../shared/setups/index.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button, Dialog, IconButton } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { REVIEW_WORDS } from '../../cards/kinds/trade/review/locale/index.ts'
import { retireSetup } from '../api.ts'
import { useSettingsLists } from '../lists.ts'
import { SETTINGS_WORDS } from '../locale/index.ts'
import { SetupForm } from './SetupForm.tsx'
import styles from '../Settings.module.css'

/**
 * **His setups, one row per version** (SET-1) — a setup's versions together, oldest first, and "no setup" last, as the
 * server orders them. A retired version stays in the list, one step quieter: it is still on its cards.
 *
 * Each row can be edited; what an edit does — in place, or a new version — is the versioning rule's to say
 * (`shared/setups/edit.ts`), and the form says it before he saves. A version he no longer trades is retired, which is
 * confirmed with the true count of cards that keep it and cannot be undone; nothing here deletes a setup. "No setup"
 * is the app's own row: it has nothing to edit and cannot be retired.
 *
 * **A dialog reads its setup from the list as it is now, by id** (FIELD-3, D-642): the page reads the lists again on
 * arriving, and a dialog opened before that answer landed kept the old copy — "0 cards" in the new-version notice, and
 * in the retire confirmation, whose count must be the true one (rule 6).
 */
export function SetupsSection() {
  const words = useWords(SETTINGS_WORDS)
  const none = useWords(REVIEW_WORDS).setup.none
  const { setups, reload } = useSettingsLists()
  // A setup's id, or 'new' for the form of a new one; ids are UUIDs, so the two never meet.
  const [editing, setEditing] = useState<string | null>(null)
  const [retiringId, setRetiring] = useState<string | null>(null)
  const current = (id: string | null): SetupInUse | null => setups.find((setup) => setup.id === id) ?? null
  const edited = editing === 'new' ? null : current(editing)
  const retiring = current(retiringId)

  return (
    <section className={styles.section} aria-label={words.setups.title} data-settings="setups">
      <div className={styles.head}>
        <h2 className={styles.title}>{words.setups.title}</h2>
        <Button variant="primary" size="sm" data-setup-add onClick={() => { setEditing('new') }}>{words.setups.add}</Button>
      </div>
      <p className={styles.intro}>{words.setups.intro}</p>

      <ul className={styles.list}>
        {setups.map((setup) => {
          const title = setupTitle(setup)
          return (
            <li key={setup.id} className={`${styles.row} ${setup.retired_at === null ? '' : styles.quiet}`} data-setup={setup.id} data-setup-state={setup.retired_at === null ? 'active' : 'retired'}>
              <div className={styles.what}>
                <span className={styles.name}>{title === null ? none : <bdi>{title}</bdi>}</span>
                {title === null && <span className={styles.meta}>{words.setups.builtIn}</span>}
                {setup.retired_at !== null && <span className={styles.meta}>{words.setups.retired}</span>}
                {title !== null && <span className={styles.meta}>{setup.checklist.length === 0 ? words.setups.noItems : words.setups.items(String(setup.checklist.length))}</span>}
                {setup.own_exit_plan === 1 && <span className={styles.meta}>{words.setups.ownExit}</span>}
                {setup.description !== '' && <p className={styles.description} dir="auto">{setup.description}</p>}
              </div>
              {title !== null && (
                <div className={styles.actions}>
                  <IconButton icon="edit" label={words.setups.edit} data-setup-edit onClick={() => { setEditing(setup.id) }} />
                  {setup.retired_at === null && <Button variant="ghost" size="sm" data-setup-retire onClick={() => { setRetiring(setup.id) }}>{words.setups.retire}</Button>}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {(editing === 'new' || edited !== null) && (
        <SetupForm
          key={editing === 'new' ? 'new' : edited?.id}
          setup={edited}
          onClose={() => { setEditing(null) }}
          onSaved={() => { setEditing(null); reload() }}
        />
      )}
      {retiring !== null && <RetireDialog setup={retiring} onClose={() => { setRetiring(null) }} onRetired={() => { setRetiring(null); reload() }} />}
    </section>
  )
}

/** The confirmation for the one thing on this page that is not undone, stating the true count (CLAUDE.md rule 6). */
function RetireDialog({ setup, onClose, onRetired }: { setup: SetupInUse; onClose: () => void; onRetired: () => void }) {
  const words = useWords(SETTINGS_WORDS).retire
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const [state, setState] = useState<{ readonly busy: boolean; readonly error: string | null }>({ busy: false, error: null })

  async function retire(): Promise<void> {
    setState({ busy: true, error: null })
    try {
      await retireSetup(setup.id)
      onRetired()
    } catch (cause: unknown) {
      setState({ busy: false, error: errorText(cause, words.error) })
    }
  }

  return (
    <Dialog
      open
      title={words.title(<bdi>{setupTitle(setup)}</bdi>)}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{common.cancel}</Button>
          <Button variant="danger" disabled={state.busy} data-setup-retire-confirm onClick={() => { void retire() }}>{state.busy ? words.retiring : words.confirm}</Button>
        </>
      }
    >
      <p className={styles.line}>{words.body(String(setup.cards))}</p>
      {state.error !== null && <p className={styles.error} role="alert">{state.error}</p>}
    </Dialog>
  )
}
