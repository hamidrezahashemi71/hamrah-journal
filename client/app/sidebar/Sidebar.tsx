import { useEffect } from 'react'

import { localDay } from '../../../shared/time.ts'
import { listAccounts } from '../../features/accounts/api.ts'
import { ACCOUNTS_WORDS } from '../../features/accounts/locale/index.ts'
import { BACKUP_WORDS } from '../../features/backup/locale/index.ts'
import { SETTINGS_WORDS } from '../../features/settings/locale/index.ts'
import { STATS_WORDS } from '../../features/stats/locale/index.ts'
import { LESSONS_WORDS } from '../../features/lessons/locale/index.ts'
import { CALCULATOR_WORDS } from '../../features/calculator/locale/index.ts'
import { monthOf } from '../../features/journal/month.ts'
import { TERMINAL_WORDS } from '../../features/terminal/locale/index.ts'
import { Arrow, Button, IconButton, SelectMenu } from '../../design/index.ts'
import { readLastAccount } from '../landing.ts'
import { APP_WORDS } from '../locale/index.ts'
import { useWords } from '../locale/useWords.ts'
import { routeToHash, type Route } from '../routes.ts'
import { SidebarReminders } from '../../features/reminders/SidebarReminders.tsx'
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
 * «آمار» (STATS-1A) is the shown account's statistics; on that page the switcher changes the page's account.
 *
 * **The places to read stay a list of names; the tools are one row of icons under it** (UX-11 item 24, D-1069): «متاتریدر»,
 * «محاسبهٔ حجم», «پشتیبان», «تنظیمات» — each named by its tooltip and its spoken name in today's words, the page on screen
 * marked as the list marks a name. Off a journal the calculator is `aria-disabled`, not `disabled`, so the keyboard still
 * reaches it and its tooltip says why. «حساب‌های بایگانی‌شده» left the rail (item 25): it is reached from «حساب‌ها»' bar, which is marked while it is open.
 *
 * **It can be put away** (UX-3 item 5, D-438): the rail slides to nothing and the column takes the room. The toggle is
 * outside the `<nav>` — fixed at the window's bottom start corner, where the rail is empty — so it is in the same place
 * whether the sidebar is there or not; hidden, the `<nav>` is `inert`, so nothing in it can be tabbed to or read.
 *
 * **At phone width it is a drawer** (WRAP-1 item 6, owner's brief 2026-10-14; D-368's 640px floor relaxed this far):
 * over the page, on a backdrop, taking none of the page's width. It closes on the backdrop, on `Esc`, and on choosing
 * an item — `App.tsx` closes it on every move. On a desktop nothing changes.
 */
interface SidebarProps {
  route: Route
  /** Shown, or put away. */
  open: boolean
  onToggle: () => void
  /** Changes when a restore replaced the journal: the switcher's accounts are read again. */
  journal: number
  /** Open the calculator over the journal on screen — `MonthPage` owns it and its account. */
  onOpenCalculator: () => void
  /** Phone width: the sidebar is a drawer, and `onClose` is its backdrop's and `Esc`'s (WRAP-1 item 6). */
  drawer: { readonly phone: boolean; readonly onClose: () => void }
}

export function Sidebar({ route, open, onToggle, journal, onOpenCalculator, drawer }: SidebarProps) {
  const words = useWords(APP_WORDS).nav
  const accountsWords = useWords(ACCOUNTS_WORDS)
  const terminal = useWords(TERMINAL_WORDS)
  const calculator = useWords(CALCULATOR_WORDS)
  const backup = useWords(BACKUP_WORDS)
  const settings = useWords(SETTINGS_WORDS)
  const stats = useWords(STATS_WORDS)
  const lessons = useWords(LESSONS_WORDS)
  // Re-read on every move: an archive or a new account changes the switcher, and nothing else would tell it.
  const hash = routeToHash(route)
  const accounts = useResource(listAccounts, [hash, journal])

  const listed = accounts.data?.filter((account) => account.archived_at === null) ?? []
  const current = route.name === 'month' || (route.name === 'stats' && route.accountId !== null) ? route.accountId : readLastAccount(() => window.localStorage)
  const shown = listed.find((account) => account.id === current) ?? listed[0] ?? null
  const section = sectionOf(route)
  const today = localDay()
  const journalHash = shown === null ? null : routeToHash({ name: 'month', accountId: shown.id, month: monthOf(today), day: today })

  const onJournal = route.name === 'month'
  const toggleLabel = open ? words.hide : words.show
  const drawerOpen = drawer.phone && open
  const { onClose } = drawer
  useEffect(() => {
    if (!drawerOpen) return
    const close = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => { window.removeEventListener('keydown', close) }
  }, [drawerOpen, onClose])

  return (
    <>
      <span className={styles.toggle}>
        <Button variant="secondary" size="sm" aria-expanded={open} aria-controls="sidebar" aria-label={toggleLabel} title={toggleLabel} data-sidebar-toggle onClick={onToggle}>
          <Arrow towards={open ? 'start' : 'end'} />
        </Button>
      </span>
      {/* The drawer's backdrop, at phone width only: a press beside the drawer closes it. Not a control of its own. */}
      {drawerOpen && <div className={styles.backdrop} aria-hidden="true" data-sidebar-backdrop onClick={onClose} />}
      <div className={styles.rail} data-rail={open ? 'shown' : 'hidden'}>
    <nav className={styles.sidebar} id="sidebar" aria-label={words.label} inert={!open} data-sidebar>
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
          onChange={(accountId) => { navigate(route.name === 'stats' ? { name: 'stats', accountId } : { name: 'month', accountId, month: monthOf(today), day: today }) }}
        />
      </div>

      <ul className={styles.items}>
        <Item section="journal" current={section} href={journalHash} label={words.journal} />
        <Item section="stats" current={section} href={shown === null ? null : routeToHash({ name: 'stats', accountId: shown.id })} label={stats.title} />
        <Item section="lessons" current={section} href={routeToHash({ name: 'lessons' })} label={lessons.title} />
        <Item section="accounts" current={section} href="#/accounts" label={accountsWords.title} />
      </ul>
      <div className={styles.tools} role="group" aria-label={words.tools} data-sidebar-tools>
        <IconButton href="#/terminal" icon="monitor" label={terminal.title} current={section === 'terminal'} />
        <IconButton
          icon="calculator"
          label={calculator.title}
          {...(onJournal ? {} : { 'aria-disabled': true, hint: words.calculatorNeedsAccount })}
          data-sidebar-calculator
          onClick={() => { if (!onJournal) return; onOpenCalculator(); if (drawer.phone) onClose() }}
        />
        <IconButton href={routeToHash({ name: 'settings', category: 'backup', accountId: null })} icon="databaseBackup" label={backup.title} current={section === 'backups'} />
        <IconButton href={routeToHash({ name: 'settings', category: 'account', accountId: shown?.id ?? null })} icon="gear" label={settings.title} current={section === 'settings'} />
      </div>
      {/* The open account's reminders, soonest first (FIELD-1C; §70 Q3): read once above every page, filtered here. */}
      <SidebarReminders accountId={shown?.id ?? null} />
    </nav>
      </div>
    </>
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
