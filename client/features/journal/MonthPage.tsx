import { useRef, useState } from 'react'

import { thresholdsOf } from '../../../shared/position-checks.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { Button, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { ScratchCalculator } from '../calculator/ScratchCalculator.tsx'
import { CardFormDialog, type CardFormTarget } from '../cards/CardFormDialog.tsx'
import { CardList } from '../cards/CardList.tsx'
import { CardDeletionLayer } from '../cards/deletion/CardDeletionLayer.tsx'
import { DeletedCards } from '../cards/deletion/DeletedCards.tsx'
import { useCardDeletion } from '../cards/deletion/useCardDeletion.ts'
import { useCardFolds } from '../cards/fold/useCardFolds.ts'
import { recordTargetFor } from '../cards/record.ts'
import { useCardKeymap } from '../cards/useCardKeymap.ts'
import { OpenPlans } from '../open-plans/OpenPlans.tsx'
import { AccountUnavailable } from './AccountUnavailable.tsx'
import { DayCaption } from './DayCaption.tsx'
import { DayControls } from './DayControls.tsx'
import { DayLimitNote } from './DayLimitNote.tsx'
import { DayTally } from './DayTally.tsx'
import { DayTabs } from './DayTabs.tsx'
import { MonthHeader } from './MonthHeader.tsx'
import { monthLabel, monthOf, shiftMonth } from './month.ts'
import { useMonthData } from './useMonthData.ts'
import { useStickyOffset } from './useStickyOffset.ts'
import styles from './MonthPage.module.css'

/**
 * A month of the journal: the account and its derived balance, navigation between months, the plans
 * currently open, and a tab per day with that day's cards under it. What it reads, and when that goes
 * stale, is `useMonthData`.
 */
interface MonthPageProps {
  accountId: string
  month: string
  day: string | null
}

/** Hoisted so the fallback is not a new array on every render (`rerender-memo-with-default-value`). */
const NO_INSTRUMENTS: readonly Instrument[] = []

export function MonthPage({ accountId, month, day }: MonthPageProps) {
  const data = useMonthData(accountId, month, day)
  const { account, view, dayView, openPlans, instruments, reloadAfterWrite } = data
  const words = useWords(JOURNAL_WORDS)
  const common = useWords(COMMON_WORDS)

  // The day's fold state, lifted out of `CardList` on day 17 §4 because `DayControls` sits above the list (D-209).
  const folds = useCardFolds()
  const [composing, setComposing] = useState<CardFormTarget | null>(null)
  const [calculating, setCalculating] = useState(false)
  // The confirmation, and the strip that offers the card back until he moves on (14e, D-218).
  const deletion = useCardDeletion({ place: `${accountId}/${month}/${day ?? ''}`, busy: composing !== null || calculating, onWrite: reloadAfterWrite })

  const pickerRef = useRef<HTMLDivElement>(null)
  // The day's controls stick beneath the header, whose height wraps — so it is measured, never assumed (§4).
  const headerRef = useRef<HTMLElement>(null)
  const stickyOffset = useStickyOffset(headerRef)

  /**
   * The keyboard map (UX rule 2). The digits come from the registry, so a fifth kind is reachable
   * by `5` with no edit here or anywhere else — see `keymap.ts`.
   *
   * Off while any dialog is open, because the keys belong to it then. The digits and `N` also need a
   * day to write in; `C` does not, because the calculator writes nothing.
   */
  useCardKeymap({
    enabled: composing === null && deletion.deleting === null && !calculating,
    ...(day === null
      ? {}
      : {
          onPickKind: (kind) => { setComposing({ mode: 'create', kind }) },
          // `N` does not open anything — it moves focus to the picker, which is where the digits are
          // shown. The app has no "New card" step to open (the buttons *are* the picker), so a key
          // that invented one would add the keystroke the bar exists to remove.
          onFocusPicker: () => { pickerRef.current?.querySelector('button')?.focus() },
        }),
    onOpenCalculator: () => { setCalculating(true) },
  })

  // Derived during render, not copied into state by an effect (`rerender-derived-state-no-effect`).
  const counts = new Map((view.data?.days ?? []).map((entry) => [entry.day, entry.count]))
  const today = localDay()
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0)
  const currency = account.data?.currency ?? 'USD'
  const thresholds = thresholdsOf(account.data)
  const instrumentRows = instruments.data ?? NO_INSTRUMENTS

  /** Recordable now: the open plans — **none until the balance loads**, which the trade's risk % is measured on. */
  const canRecord = view.data !== null
  const recordable = new Set(canRecord ? (openPlans.data ?? []).map((plan) => plan.id) : [])

  function startRecording(source: Card): void {
    const target = recordTargetFor(source)
    if (target !== null) setComposing(target)
  }

  if (account.error !== null) return <AccountUnavailable message={account.error} onRetry={account.reload} />

  return (
    <div className={styles.page}>
      <Toolbar title={<span dir="auto">{account.data?.name ?? '…'}</span>}>
        <Button variant="ghost" size="sm" aria-keyshortcuts="c" onClick={() => { setCalculating(true) }}>
          {words.toolbar.positionSize}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'accounts' }) }}>
          {words.toolbar.accounts}
        </Button>
      </Toolbar>

      <MonthHeader
        ref={headerRef}
        month={month}
        view={view}
        currency={currency}
        onShiftMonth={(delta) => { navigate({ name: 'month', accountId, month: shiftMonth(month, delta), day: null }) }}
        onToday={() => { navigate({ name: 'month', accountId, month: monthOf(today), day: today }) }}
      />

      <OpenPlans
        plans={openPlans}
        instruments={instrumentRows}
        currency={currency}
        balanceMinor={view.data?.balance_minor ?? null}
        canRecord={canRecord}
        onRecord={startRecording}
        onOpenDay={(planDay) => { navigate({ name: 'month', accountId, month: monthOf(planDay), day: planDay }) }}
      />

      <DayTabs
        month={month}
        counts={counts}
        selected={day}
        today={today}
        // Before the counts land every day looks blank, which is indistinguishable from a month
        // he genuinely wrote nothing in.
        loading={view.loading && view.data === null}
        onSelect={(selected) => { navigate({ name: 'month', accountId, month, day: selected }) }}
      >
        {/* The selected day's tab panel (B1): `DayTabs` gives this element its role and its label. */}
        <div className={styles.body}>
          {day !== null && (
            <DayControls folds={folds} pickerRef={pickerRef} disabled={dayView.loading} stickyOffset={stickyOffset} onPick={(kind) => { setComposing({ mode: 'create', kind }) }} />
          )}
          {day !== null && <DayCaption day={day} />}
          {day !== null && <DayLimitNote check={data.dayLimit} day={day} today={today} />}
          {day !== null && dayView.data !== null && <DayTally cards={dayView.data.cards} />}
          {view.error !== null && (
            <p className={styles.error} role="alert">
              {view.error}{' '}
              <Button variant="ghost" size="sm" onClick={view.reload}>
                {common.tryAgain}
              </Button>
            </p>
          )}

          {day === null && !view.loading && (
            <p className={styles.muted}>
              {total === 0 ? words.page.emptyMonth(monthLabel(month)) : words.page.monthCount(total)}
            </p>
          )}

          {day !== null && dayView.error !== null && (
            <p className={styles.error} role="alert">
              {dayView.error}{' '}
              <Button variant="ghost" size="sm" onClick={dayView.reload}>
                {common.tryAgain}
              </Button>
            </p>
          )}

          {day !== null && dayView.loading && <p className={styles.muted}>{common.loading}</p>}

          {day !== null && dayView.data !== null && dayView.data.cards.length > 0 && (
            <CardList
              cards={dayView.data.cards}
              images={dayView.data.images}
              balances={dayView.data.balances}
              currency={currency}
              instruments={instrumentRows}
              recordable={recordable}
              folds={folds}
              onEdit={(card) => { setComposing({ mode: 'edit', card }) }}
              onDelete={deletion.ask}
              onRecord={startRecording}
            />
          )}

          {/* An empty state says what to do next (UX rule 8) — and the ways to do it are already on
              screen below, so it says it in one line rather than repeating them. */}
          {day !== null && dayView.data !== null && dayView.data.cards.length === 0 && (
            <p className={styles.muted}>{words.page.emptyDay}</p>
          )}
          {day !== null && (
            <DeletedCards key={day} accountId={accountId} day={day} version={deletion.version} currency={currency} instruments={instrumentRows} onRestored={deletion.restored} />
          )}

        </div>
      </DayTabs>

      {composing !== null && (
        <CardFormDialog
          target={composing}
          accountId={accountId}
          // A trade recorded from the open-plans strip with no day selected is filed under today —
          // it is being recorded as it fills. Every other target opens from a selected day.
          day={day ?? today}
          // The images the card being edited already has, from the day the list is showing. A
          // new card has none, and the dialog is opened from this same data, so there is nothing
          // to fetch.
          images={
            composing.mode === 'edit' ? (dayView.data?.images[composing.card.id] ?? []) : []
          }
          instruments={instrumentRows}
          // The balance a NEW card's risk percentage is measured against. An existing card uses
          // its own frozen `balance_at_plan_minor` instead (Part 3 §14), which the form picks.
          balanceMinor={view.data?.balance_minor ?? null}
          currency={currency}
          thresholds={thresholds}
          exposure={data.exposure}
          onCancel={() => { setComposing(null) }}
          onSaved={() => {
            setComposing(null)
            reloadAfterWrite()
            // Land where the new card went, so the trade he just recorded is on screen.
            if (day === null) navigate({ name: 'month', accountId, month: monthOf(today), day: today })
          }}
        />
      )}

      <CardDeletionLayer deletion={deletion} />

      {calculating && (
        <ScratchCalculator
          instruments={instrumentRows}
          balanceMinor={view.data?.balance_minor ?? null}
          currency={currency}
          thresholds={thresholds}
          onClose={() => { setCalculating(false) }}
        />
      )}
    </div>
  )
}
