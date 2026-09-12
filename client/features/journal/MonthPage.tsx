import { useRef, useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { localDay } from '../../../shared/time.ts'
import { navigate } from '../../app/useRoute.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Money, Toolbar } from '../../design/index.ts'
import { CardFormDialog, type CardFormTarget } from '../cards/CardFormDialog.tsx'
import { CardList } from '../cards/CardList.tsx'
import { DeleteCardDialog } from '../cards/DeleteCardDialog.tsx'
import { NewCardBar } from '../cards/NewCardBar.tsx'
import { readInstruments } from '../cards/risk/api.ts'
import { useCardKeymap } from '../cards/useCardKeymap.ts'
import { DayTabs } from './DayTabs.tsx'
import { readAccount, readDay, readMonth } from './api.ts'
import { monthLabel, shiftMonth } from './month.ts'
import styles from './MonthPage.module.css'

/**
 * A month of the journal: the account and its derived balance, navigation between months, and a
 * tab per day.
 *
 * The panel below the tabs is day 6's — the card list. Today it states the day's count, which is
 * true, rather than a placeholder pretending to be the list.
 */
interface MonthPageProps {
  accountId: string
  month: string
  day: string | null
}

/** Hoisted so the fallback is not a new array on every render (`rerender-memo-with-default-value`). */
const NO_INSTRUMENTS: readonly Instrument[] = []

export function MonthPage({ accountId, month, day }: MonthPageProps) {
  const account = useResource((signal) => readAccount(accountId, signal), [accountId])
  const view = useResource((signal) => readMonth(accountId, month, signal), [accountId, month])
  const dayView = useResource(
    (signal) =>
      day === null ? Promise.resolve(null) : readDay(accountId, day, signal),
    [accountId, day],
  )

  /**
   * The instruments table, read once for the page and handed to every card form and view.
   *
   * It belongs here rather than inside the forms for the reason the day's images do: a day renders
   * several cards, and fetching the same three-field table per card would be an N+1 the app has no
   * cache to absorb (D-036). It is also genuinely page-level data — the table changes when a symbol
   * is added, which is never, so re-reading it per keystroke would be absurd.
   *
   * A failure is not fatal. The risk fields say they cannot price a position and the rest of every
   * card still writes and saves — an instruments table that did not load must not cost him the
   * entry he was making (UX rule 4).
   */
  const instruments = useResource(readInstruments, [])

  const [composing, setComposing] = useState<CardFormTarget | null>(null)
  const [deleting, setDeleting] = useState<Card | null>(null)

  const pickerRef = useRef<HTMLDivElement>(null)

  /**
   * The keyboard map (UX rule 2). The digits come from the registry, so a fifth kind is reachable
   * by `5` with no edit here or anywhere else — see `keymap.ts`.
   *
   * Off unless a day is selected and no dialog is open: with no day there is nothing to write in,
   * and with a dialog open the keys belong to it.
   */
  useCardKeymap({
    enabled: day !== null && composing === null && deleting === null,
    onPickKind: (kind) => { setComposing({ mode: 'create', kind }) },
    // `N` does not open anything — it moves focus to the picker, which is where the digits are
    // shown. The app has no "New card" step to open (the four buttons *are* the picker), so a key
    // that invented one would add the keystroke the bar exists to remove.
    onFocusPicker: () => { pickerRef.current?.querySelector('button')?.focus() },
  })

  // Derived during render, not copied into state by an effect
  // (`rerender-derived-state-no-effect`).
  const counts = new Map((view.data?.days ?? []).map((entry) => [entry.day, entry.count]))
  const today = localDay()
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0)

  function goToMonth(delta: number): void {
    navigate({ name: 'month', accountId, month: shiftMonth(month, delta), day: null })
  }

  /**
   * Re-read after a write. **Both** resources, always: a new card changes the day's list and the
   * count on its tab, and a Result also moves the balance in the header — three numbers derived
   * from two requests.
   *
   * This is what `useResource` having no cache costs and buys (D-036): the caller says when data
   * is stale, because it is the only thing that knows. The alternative is cache keys and
   * invalidation, which is where a hand-rolled data layer becomes the state manager SPEC.md §2
   * rules out.
   */
  function reloadAfterWrite(): void {
    dayView.reload()
    view.reload()
  }

  /**
   * The account itself could not be read.
   *
   * Titled "Could not open this account", not "Not found": a transient 500 or a dropped connection
   * says nothing about whether the account exists, and the old wording asserted it did not — then
   * offered no way to find out, because there was no retry. Both ways out are here now, with the
   * one that keeps him where he is first.
   */
  if (account.error !== null) {
    return (
      <div className={styles.page}>
        <Toolbar title="Could not open this account" />
        <div className={styles.body}>
          <p className={styles.error} role="alert">
            {account.error}
          </p>
          <div className={styles.errorActions}>
            <Button variant="primary" onClick={account.reload}>
              Try again
            </Button>
            <Button variant="secondary" onClick={() => { navigate({ name: 'accounts' }) }}>
              Back to accounts
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <Toolbar title={<span dir="auto">{account.data?.name ?? '…'}</span>}>
        <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'accounts' }) }}>
          Accounts
        </Button>
      </Toolbar>

      <header className={styles.header}>
        <div className={styles.monthNav}>
          <Button variant="ghost" size="sm" aria-label="Previous month" onClick={() => { goToMonth(-1) }}>
            ←
          </Button>
          <h2 className={styles.month}>{monthLabel(month)}</h2>
          <Button variant="ghost" size="sm" aria-label="Next month" onClick={() => { goToMonth(1) }}>
            →
          </Button>
          <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'month', accountId, month: today.slice(0, 7), day: today }) }}>
            Today
          </Button>
        </div>

        {/*
          The balance is derived on every read — nothing here is a stored total (D-003).

          Two fixes live in these few lines. The placeholder is inside `.balanceValue` so the
          header does not change height when the figure arrives: it was a 15px `…` replaced by a
          24px number, and every month change grew the header by ~9px and shifted the tabs and the
          whole list under the cursor.

          And `…` no longer means two things. `view.data === null` is true both while loading and
          after a failure, so a failed month read printed a patient ellipsis forever. The most
          important derived number in the app must not look like it is still thinking when it has
          actually given up.
        */}
        <div className={styles.balance}>
          <span className={styles.balanceLabel}>Balance</span>
          <span className={styles.balanceValue}>
            {view.data !== null ? (
              <Money minor={view.data.balance_minor} currency={account.data?.currency ?? 'USD'} />
            ) : view.error !== null ? (
              <span className={styles.unavailable}>Unavailable</span>
            ) : (
              <span className={styles.muted}>…</span>
            )}
          </span>
        </div>
      </header>

      <DayTabs
        month={month}
        counts={counts}
        selected={day}
        today={today}
        // Before the counts land every day looks blank, which is indistinguishable from a month
        // he genuinely wrote nothing in.
        loading={view.loading && view.data === null}
        onSelect={(selected) => { navigate({ name: 'month', accountId, month, day: selected }) }}
      />

      <div className={styles.body}>
        {view.error !== null && (
          <p className={styles.error} role="alert">
            {view.error}{' '}
            <Button variant="ghost" size="sm" onClick={view.reload}>
              Try again
            </Button>
          </p>
        )}

        {day === null && !view.loading && (
          <p className={styles.muted}>
            {total === 0
              ? `Nothing logged in ${monthLabel(month)} yet. Pick a day to start.`
              : `${String(total)} cards this month. Pick a day.`}
          </p>
        )}

        {day !== null && dayView.error !== null && (
          <p className={styles.error} role="alert">
            {dayView.error}{' '}
            <Button variant="ghost" size="sm" onClick={dayView.reload}>
              Try again
            </Button>
          </p>
        )}

        {day !== null && dayView.loading && <p className={styles.muted}>Loading…</p>}

        {day !== null && dayView.data !== null && dayView.data.cards.length > 0 && (
          <CardList
            cards={dayView.data.cards}
            images={dayView.data.images}
            balances={dayView.data.balances}
            currency={account.data?.currency ?? 'USD'}
            instruments={instruments.data ?? NO_INSTRUMENTS}
            onEdit={(card) => { setComposing({ mode: 'edit', card }) }}
            onDelete={(card) => { setDeleting(card) }}
          />
        )}

        {/* An empty state says what to do next (UX rule 8) — and the four ways to do it are
            already on screen below, so it says it in one line rather than repeating them. */}
        {day !== null && dayView.data !== null && dayView.data.cards.length === 0 && (
          <p className={styles.muted}>Nothing logged on this day yet. Start with a card.</p>
        )}

        {/* The picker sits under the day, where the next card goes — one click to the right
            form, no "New card" button to pass through first. It is generated from the registry. */}
        {day !== null && (
          <NewCardBar
            ref={pickerRef}
            disabled={dayView.loading}
            onPick={(kind) => { setComposing({ mode: 'create', kind }) }}
          />
        )}
      </div>

      {composing !== null && day !== null && (
        <CardFormDialog
          target={composing}
          accountId={accountId}
          day={day}
          // The images the card being edited already has, from the day the list is showing. A
          // new card has none, and the dialog is opened from this same data, so there is nothing
          // to fetch.
          images={
            composing.mode === 'edit' ? (dayView.data?.images[composing.card.id] ?? []) : []
          }
          instruments={instruments.data ?? NO_INSTRUMENTS}
          // The balance a NEW card's risk percentage is measured against. An existing card uses
          // its own frozen `balance_at_plan_minor` instead (Part 3 §14), which the form picks.
          balanceMinor={view.data?.balance_minor ?? null}
          currency={account.data?.currency ?? 'USD'}
          onCancel={() => { setComposing(null) }}
          onSaved={() => {
            setComposing(null)
            reloadAfterWrite()
          }}
        />
      )}

      {deleting !== null && (
        <DeleteCardDialog
          card={deleting}
          onCancel={() => { setDeleting(null) }}
          onDeleted={() => {
            setDeleting(null)
            reloadAfterWrite()
          }}
        />
      )}
    </div>
  )
}
