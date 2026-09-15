import { useEffect } from 'react'

import { localDay } from '../../shared/time.ts'
import { listAccounts } from '../features/accounts/api.ts'
import { AccountsPage } from '../features/accounts/AccountsPage.tsx'
import { MonthPage } from '../features/journal/MonthPage.tsx'
import { monthOf } from '../features/journal/month.ts'
import { Button, Toolbar, ToolbarEndContext } from '../design/index.ts'
import { Preferences } from './Preferences.tsx'
import { navigateReplacing, useRoute } from './useRoute.ts'
import styles from './App.module.css'

/**
 * The preferences, filled into every toolbar's slot from here (13b). Hoisted so it is not a new element on
 * every render, and written once so no screen decides for itself whether to offer them.
 */
const PREFERENCES = <Preferences />

/**
 * The whole app is three routes. Rendering is a plain match on the parsed route — no route
 * table, no nested layouts, because there is nothing here that needs them.
 */
export function App() {
  const route = useRoute()

  // An empty hash is not a destination. Send it to the first account's current month, or to the
  // accounts screen when there are none — replacing the entry, so `#/` never becomes a place the
  // back button returns to.
  useEffect(() => {
    if (window.location.hash !== '' && window.location.hash !== '#/') return

    const controller = new AbortController()
    listAccounts(controller.signal)
      .then((accounts) => {
        const first = accounts[0]
        navigateReplacing(
          first === undefined
            ? { name: 'accounts' }
            : {
                name: 'month',
                accountId: first.id,
                month: monthOf(localDay()),
                day: localDay(),
              },
        )
      })
      .catch(() => {
        // The accounts screen shows the real error; landing there is the right fallback.
        navigateReplacing({ name: 'accounts' })
      })

    return () => { controller.abort() }
  }, [])

  return (
    // Every screen sits in one centred column, whatever the window's width (PHASE4 spec §3). One wrapper here
    // rather than a width on each page, so a fourth route cannot forget it.
    <ToolbarEndContext value={PREFERENCES}>
      <div className={styles.column}>
        {route.name === 'month' ? (
          <MonthPage accountId={route.accountId} month={route.month} day={route.day} />
        ) : route.name === 'unknown' ? (
          <div className={styles.page}>
            <Toolbar title="Not found" />
            <div className={styles.body}>
              <p className={styles.muted}>That address does not point anywhere in this journal.</p>
              <Button variant="secondary" onClick={() => { window.location.hash = '#/accounts' }}>
                Back to accounts
              </Button>
            </div>
          </div>
        ) : (
          <AccountsPage />
        )}
      </div>
    </ToolbarEndContext>
  )
}
