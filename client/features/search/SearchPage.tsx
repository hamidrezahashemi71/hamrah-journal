import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'

import { localDay } from '../../../shared/time.ts'
import { hasTerms, searchTermsOf } from '../../../shared/search/terms.ts'
import { toJournal } from '../../app/BackButton.tsx'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { goBack, navigate, navigateReplacing, useVeil } from '../../app/useRoute.ts'
import { TextInput, Toolbar } from '../../design/index.ts'
import { listAccounts } from '../accounts/index.ts'
import { readSearch } from './api.ts'
import { SearchResults } from './ResultGroups.tsx'
import { SEARCH_WORDS } from './locale/index.ts'
import { FIELD, landingOf, shownAnswer, stepOf } from './results.ts'
import styles from './Search.module.css'

/** He pauses this long before the words are read (D9); Enter reads them at once. */
const SETTLE_MS = 250

/**
 * **«جست‌وجو» — one search of the journal** (SEARCH-1 commit 3, D1 · D9 · D10; D-1177; `#/search?account=:id&q=…`). A page,
 * never a modal: it opens only by his key or his press, Back is the browser's own and returns to the results, Esc goes
 * back. The account is the one the address names, else the one the journal is on.
 */
export function SearchPage({ accountId, q }: { readonly accountId: string | null; readonly q: string }) {
  const words = useWords(SEARCH_WORDS)
  const accounts = useResource(listAccounts, [])
  const name = accounts.data?.find((one) => one.id === accountId)?.name
  useEscapeGoesBack()
  return (
    <div className={styles.page} data-search-page>
      <Toolbar title={name === undefined ? words.open : words.title(name)} />
      <div className={styles.body}>
        {accountId === null ? <p className={styles.quiet} data-search-no-account>{words.noAccount}</p> : <Search key={accountId} accountId={accountId} q={q} />}
      </div>
    </div>
  )
}

/** Esc on the page = «بازگشت» (D1): the page he came from, else the journal — never while a dialog or a list holds it. */
function useEscapeGoesBack(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (document.querySelector('dialog[open], [role="listbox"], [role="menu"]') !== null) return
      event.preventDefault() // the search box's own Esc would empty it first
      goBack(toJournal)
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])
}

function Search({ accountId, q }: { readonly accountId: string; readonly q: string }) {
  const words = useWords(SEARCH_WORDS)
  const veil = useVeil()
  const [text, setText] = useState(q)
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(0)

  // The settled words live in the address (D10): replaced, never pushed, so Back never steps through keystrokes.
  const settle = (value: string): void => { navigateReplacing({ name: 'search', accountId, q: value }) }
  useEffect(() => {
    if (text === q) return
    const timer = window.setTimeout(() => { navigateReplacing({ name: 'search', accountId, q: text }) }, SETTLE_MS)
    return () => { window.clearTimeout(timer) }
  }, [text, q, accountId])
  useEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [])

  const wanted = q.trim()
  const terms = searchTermsOf(wanted)
  const asked = hasTerms(terms) ? wanted : ''
  // Under the simulator's hidden dates only the played day is read, and not before its day is known (D6).
  const day = veil?.day ?? null
  const waiting = veil !== null && day === null
  const read = useResource((signal) => (asked === '' || waiting ? Promise.resolve(null) : readSearch(accountId, asked, day, signal)), [accountId, asked, day])
  const answer = shownAnswer(read.data, wanted, read.loading)
  const place = { accountId, today: localDay() }
  const rows = answer?.groups.flatMap((group) => group.items.map((item) => ({ of: group.of, item }))) ?? []

  const focusRow = (at: number): void => {
    if (at === FIELD) return void field.current?.focus()
    list.current?.querySelectorAll<HTMLElement>('[data-search-row]')[at]?.focus()
    setCurrent(at)
  }
  const onFieldKey = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown' && rows.length > 0) {
      event.preventDefault()
      focusRow(0)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const first = rows[0]
      // Enter reads at once; on words already read, it opens the first row (D9).
      if (text.trim() !== wanted || answer === null || first === undefined) settle(text)
      else navigate(landingOf(first.of, first.item, place))
    }
  }
  const onListKey = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const at = [...(list.current?.querySelectorAll('[data-search-row]') ?? [])].findIndex((row) => row === document.activeElement)
    focusRow(stepOf(at === -1 ? current : at, rows.length, event.key))
  }

  return (
    <>
      <div className={styles.field}>
        <TextInput ref={field} type="search" dir="auto" aria-label={words.field} placeholder={words.field}
          value={text} data-search-field onChange={(event) => { setText(event.target.value) }} onKeyDown={onFieldKey} />
      </div>
      <p className={styles.faint}>{words.keys}</p>
      {veil !== null && <p className={styles.faint} data-search-veiled>{words.veiled}</p>}
      <SearchResults ref={list} answer={answer} tooShort={terms.tooShort} error={read.error} place={place} veil={veil}
        current={Math.min(current, rows.length - 1)} onKeyDown={onListKey} />
    </>
  )
}
