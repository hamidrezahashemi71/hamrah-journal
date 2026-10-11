import { useRef, useState } from 'react'

import { thresholdsOf } from '../../../shared/position-checks.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { Button, Toolbar } from '../../design/index.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { ScratchCalculator, useCalculatorOpen } from '../calculator/ScratchCalculator.tsx'
import { CardFormDialog, type CardFormTarget } from '../cards/CardFormDialog.tsx'
import { DayRead } from '../cards/DayRead.tsx'
import { CardDeletionLayer } from '../cards/deletion/CardDeletionLayer.tsx'
import { useCardDeletion } from '../cards/deletion/useCardDeletion.ts'
import { useCardFolds } from '../cards/fold/useCardFolds.ts'
import { recordTargetFor } from '../cards/record.ts'
import { useCardKeymap } from '../cards/useCardKeymap.ts'
import { SyncDay } from '../day-sync/SyncDay.tsx'
import { FillFromTerminal } from '../fill/FillFromTerminal.tsx'
import { dealFillTargetFor, fillTargetFor } from '../fill/target.ts'
import { OpenPlans } from '../open-plans/OpenPlans.tsx'
import { AccountUnavailable } from './AccountUnavailable.tsx'
import { DayPanel } from './DayPanel.tsx'
import { DayTabs } from './DayTabs.tsx'
import { MonthHeader } from './MonthHeader.tsx'
import { monthOf, shiftMonth } from './month.ts'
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

/** Hoisted so a fallback is not a new array — a fresh prop — on every render (`rerender-memo-with-default-value`). */
const EMPTY_CARDS: readonly Card[] = []
const NO_INSTRUMENTS: readonly Instrument[] = []

export function MonthPage({ accountId, month, day }: MonthPageProps) {
  const data = useMonthData(accountId, month, day)
  const { account, view, dayView, openPlans, instruments, reloadAfterWrite } = data
  const words = useWords(JOURNAL_WORDS)

  // The day's fold state, lifted out of `CardList` on day 17 §4 because `DayControls` sits above the list (D-209).
  const folds = useCardFolds()
  const [composing, setComposing] = useState<CardFormTarget | null>(null)
  const [calculating, setCalculating] = useCalculatorOpen()
  /**
   * **How many cards have been written since this page loaded** (21C). Nothing displays it; the fill
   * panel's deals read takes it as a dependency, so a deal he has just recorded says *already recorded*
   * without him pressing "Read again". See `FillFromTerminal`'s `writes`.
   */
  const [writes, setWrites] = useState(0)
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
    enabled: composing === null && deletion.deleting === null && !deletion.askingDay && !calculating,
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
    // What the day holds, for the views in the list and for the edit form alike (UX-2, D-382; 5L-B2).
    <DayRead day={dayView.data} planLinks={{ proposals: data.planProposals.data, openPlans: openPlans.data, onLinked: reloadAfterWrite }}>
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
        reconciliation={data.reconciliation} clockChanges={data.clockChanges}
        account={account.data}
        onSynced={() => { reloadAfterWrite(); setWrites((written) => written + 1) }}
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
        <DayPanel
          accountId={accountId}
          month={month}
          day={day}
          today={today}
          total={total}
          view={view}
          dayView={dayView}
          dayLimit={data.dayLimit}
          folds={folds}
          pickerRef={pickerRef}
          stickyOffset={stickyOffset}
          currency={currency}
          instruments={instrumentRows}
          recordable={recordable}
          deletion={deletion}
          onPick={(kind) => { setComposing({ mode: 'create', kind }) }}
          onEdit={(card) => { setComposing({ mode: 'edit', card }) }}
          onRecord={startRecording} onClosureChange={reloadAfterWrite}
          fill={
            account.data === null ? undefined : (
              <>
                <FillFromTerminal
                  account={account.data}
                  instruments={instrumentRows}
                  // The binding was just written, so the next read must see it rather than ask again.
                  onBound={account.reload}
                  // It opens a form; it does not write a card. He reads the numbers, then saves (D-024).
                  onFill={(filled) => { setComposing(fillTargetFor(filled)) }}
                  /**
                   * The day whose history to read, and the cards to match a deal's position against. The day
                   * a filled card is FILED under is still the tab he is on — this chooses which deals to
                   * offer, never where one lands (§5).
                   */
                  day={day ?? today}
                  cards={dayView.data?.cards ?? EMPTY_CARDS}
                  onDealFill={(filled, plans) => { setComposing(dealFillTargetFor(filled, plans)) }}
                  writes={writes}
                />
                {/* One press per day (23A-2): its preview, then one confirm. Off a day tab it has no day to act on. */}
                {day !== null && (
                  <SyncDay account={account.data} day={day} onSynced={() => { reloadAfterWrite(); setWrites((written) => written + 1) }} />
                )}
              </>
            )
          }
        />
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
          images={composing.mode === 'edit' ? (dayView.data?.images[composing.card.id] ?? []) : []}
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
            // The fill panel reads the terminal, which `reloadAfterWrite` has no business doing — so it
            // is told separately that a card now exists (21C).
            setWrites((written) => written + 1)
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
    </DayRead>
  )
}
