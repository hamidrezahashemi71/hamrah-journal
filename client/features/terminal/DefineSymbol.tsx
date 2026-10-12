import { useState, type FormEvent } from 'react'

import { SymbolSchema } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, TextInput } from '../../design/index.ts'
import type { InstrumentsAnswer } from './api.ts'
import { DefineInstrument } from './DefineInstrument.tsx'
import { TERMINAL_WORDS } from './locale/index.ts'
import pageStyles from './TerminalPage.module.css'
import styles from './DefineInstrument.module.css'

/**
 * **Whose definitions this page shows, and the way to add one before the first trade** (INSTR-1, `#/terminal`).
 *
 * A definition is one account's (migration 0027), so the page says which account's it is listing — the journal
 * account linked to the login the terminal is on — and, when that login is linked to none, what to do about it.
 * The sizing panel and the card form cannot price a symbol the account does not define, and the day sync only asks
 * once a deal exists; this is the same question (`DefineInstrument`), asked for a symbol he types.
 *
 * Drawn only while the terminal answers: with no terminal there is no login, and the page already says that above.
 */
interface DefineSymbolProps {
  account: InstrumentsAnswer['account']
  /** How many symbols the account defines — none gets the sentence that says what to do next (UX rule 8). */
  defined: number
  /** A definition was written: the page re-reads its list. */
  onDefined: () => void
}

export function DefineSymbol({ account, defined, onDefined }: DefineSymbolProps) {
  const { define } = useWords(TERMINAL_WORDS)
  const [text, setText] = useState('')
  const [asked, setAsked] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const ask = (event: FormEvent): void => {
    event.preventDefault()
    const symbol = SymbolSchema.safeParse(text.trim())
    setDone(null)
    setInvalid(!symbol.success)
    setAsked(symbol.success ? symbol.data : null)
  }

  return (
    <section className={pageStyles.section} aria-label={define.title} data-definitions={account?.id ?? 'none'}>
      <h2 className={pageStyles.heading}>{define.title}</h2>
      {account === null ? (
        <p className={pageStyles.absent} role="status">{define.noAccount}</p>
      ) : (
        <>
          <p className={pageStyles.muted}>{define.account(account.name)}</p>
          {defined === 0 && asked === null && done === null && <p className={pageStyles.absent} role="status">{define.none}</p>}
          <form className={styles.ask} onSubmit={ask}>
            <Field label={define.symbol} {...(invalid ? { error: define.notASymbol } : {})}>
              {({ id, describedBy, invalid: bad }) => (
                <TextInput
                  id={id} aria-describedby={describedBy} invalid={bad} dir="ltr" autoCapitalize="characters" spellCheck={false} value={text}
                  onChange={(event) => { setText(event.target.value.toUpperCase()) }}
                />
              )}
            </Field>
            <Button type="submit" variant="secondary" size="sm" disabled={text.trim() === ''}>{define.read}</Button>
          </form>
          {done !== null && <p className={pageStyles.muted} role="status">{define.done(done)}</p>}
          {asked !== null && (
            <DefineInstrument
              key={asked} symbol={asked}
              onDefined={() => { setDone(asked); setAsked(null); setText(''); onDefined() }}
              onCancel={() => { setAsked(null) }}
            />
          )}
        </>
      )}
    </section>
  )
}
