import { localDay } from '../../../shared/time.ts'
import { listAccounts } from '../../features/accounts/api.ts'
import { ACCOUNTS_WORDS } from '../../features/accounts/locale/index.ts'
import { BACKUP_WORDS } from '../../features/backup/locale/index.ts'
import { CALCULATOR_WORDS } from '../../features/calculator/locale/index.ts'
import { monthOf } from '../../features/journal/month.ts'
import { TERMINAL_WORDS } from '../../features/terminal/locale/index.ts'
import { SelectMenu } from '../../design/index.ts'
import { readLastAccount } from '../landing.ts'
import { APP_WORDS } from '../locale/index.ts'
import { useWords } from '../locale/useWords.ts'
import { routeToHash, type Route } from '../routes.ts'
import { navigate } from '../useRoute.ts'
import { useResource } from '../useResource.ts'
import { sectionOf, type Section } from './sectionOf.ts'
import styles from './Sidebar.module.css'

/**
 * **The sidebar** (UX-1 item 4, D-367) — the owner asked for it, with the account switcher at its top, once a second
 * account made going back to `#/accounts` for every switch the slowest part of the day.
 *
 * One fixed 10rem column at every width (`scope-warden`: no second, responsive layout); the minimum supported window is
 * 640px (D-368), which still leaves the content column ~480px. The theme and language stay in the toolbars (D-187).
 *
 * Plain anchors where an item is a place (the browser's own link behaviour, middle-click included), a button where it
 * is an action — the calculator opens over the journal it sizes against, so it is offered only on a journal.
 * Room for statistics: one more item in the list.
 */
interface SidebarProps {
  route: Route
  /** Open the calculator over the journal on screen — `MonthPage` owns it and its account. */
  onOpenCalculator: () => void
}

export function Sidebar({ route, onOpenCalculator }: SidebarProps) {
  const words = useWords(APP_WORDS).nav
  const accountsWords = useWords(ACCOUNTS_WORDS)
  const terminal = useWords(TERMINAL_WORDS)
  const calculator = useWords(CALCULATOR_WORDS)
  const backup = useWords(BACKUP_WORDS)
  // Re-read on every move: an archive or a new account changes the switcher, and nothing else would tell it.
  const hash = routeToHash(route)
  const accounts = useResource(listAccounts, [hash])

  const listed = accounts.data?.filter((account) => account.archived_at === null) ?? []
  const current = route.name === 'month' ? route.accountId : readLastAccount(() => window.localStorage)
  const shown = listed.find((account) => account.id === current) ?? listed[0] ?? null
  const section = sectionOf(route)
  const today = localDay()
  const journalHash = shown === null ? null : routeToHash({ name: 'month', accountId: shown.id, month: monthOf(today), day: today })

  return (
    <nav className={styles.sidebar} aria-label={words.label} data-sidebar>
      <div className={styles.switcher}>
        <label className={styles.switcherLabel} htmlFor="account-switcher">
          {words.account}
        </label>
        <SelectMenu
          id="account-switcher"
          describedBy={undefined}
          invalid={false}
          value={shown?.id ?? null}
          items={listed.map((account) => ({ value: account.id, label: account.name }))}
          onChange={(accountId) => { navigate({ name: 'month', accountId, month: monthOf(today), day: today }) }}
        />
      </div>

      <ul className={styles.items}>
        <Item section="journal" current={section} href={journalHash} label={words.journal} />
        <Item section="accounts" current={section} href="#/accounts" label={accountsWords.title} />
        <Item section="archived" current={section} href="#/archived" label={accountsWords.archived.title} />
        <Item section="terminal" current={section} href="#/terminal" label={terminal.title} />
        <li>
          <button
            type="button"
            className={styles.item}
            disabled={route.name !== 'month'}
            title={route.name === 'month' ? undefined : words.calculatorNeedsAccount}
            data-sidebar-calculator
            onClick={onOpenCalculator}
          >
            {calculator.title}
          </button>
        </li>
        <Item section={null} current={section} href="#/accounts?backups" label={backup.title} />
      </ul>
    </nav>
  )
}

function Item({ section, current, href, label }: { section: Section; current: Section; href: string | null; label: string }) {
  const here = section !== null && section === current
  return (
    <li>
      {href === null ? (
        <span className={styles.item} aria-disabled="true">
          {label}
        </span>
      ) : (
        <a className={styles.item} href={href} aria-current={here ? 'page' : undefined}>
          {label}
        </a>
      )}
    </li>
  )
}
