import { useMemo, useRef, useState, type CSSProperties } from 'react'

import { thresholdsOf } from '../../../shared/position-checks.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { localDay } from '../../../shared/time.ts'
import { ChartLinesSlotContext } from '../../app/chartLinesSlot.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'
import { navigate } from '../../app/useRoute.ts'
import { ScratchCalculator, useCalculatorOpen } from '../calculator/ScratchCalculator.tsx'
import { CardFormDialog, CardFormRow, type CardFormTarget } from '../cards/CardFormDialog.tsx'
import { LapseHold } from '../plan-lapse/useLapseHold.ts'
import { CardFormSupplyContext, type CardFormSupply } from '../cards/CardFormSupply.ts'
import { DayRead } from '../cards/DayRead.tsx'
import { CardDeletionLayer } from '../cards/deletion/CardDeletionLayer.tsx'
import { useCardDeletion } from '../cards/deletion/useCardDeletion.ts'
import { useCardFolds } from '../cards/fold/useCardFolds.ts'
import { recordTargetFor } from '../cards/record.ts'
import { useCardKeymap } from '../cards/useCardKeymap.ts'
import { useDayColumns } from '../side-column/index.ts'
import { SyncDay } from '../day-sync/SyncDay.tsx'
import { chartLinesSlot } from '../plan-lines/index.ts'
import { AccountUnavailable } from './AccountUnavailable.tsx'
import { JournalToolbar } from './JournalToolbar.tsx'
import { DayPanel } from './DayPanel.tsx'
import { useNewsDays } from '../news-day/useNewsDays.ts'
import { AlertStrip } from '../live-guard/AlertStrip.tsx'
import { useDayStatusOpen } from '../day-status/dayStatusOpen.ts'
import { DayGuardScope } from '../live-guard/dayGuard.tsx'
import { DayTabs } from './DayTabs.tsx'
import { MonthHeader } from './MonthHeader.tsx'
import { monthOf, shiftMonth } from './month.ts'
import { stepDay } from './stepDay.ts'
import { useMonthData } from './useMonthData.ts'
import { usePlanFromCalculator } from './usePlanFromCalculator.ts'
import { useFastPlan } from './useFastPlan.ts'
import { usePickKind } from './usePickKind.ts'
import { useStickyStack } from './useStickyOffset.ts'
import { NoInstrumentScope } from '../terminal/checklist/NoInstrument.tsx'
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
const NO_INSTRUMENTS: readonly Instrument[] = []
const NO_CARDS: readonly Card[] = []

export function MonthPage({ accountId, month, day }: MonthPageProps) {
  const data = useMonthData(accountId, month, day)
  const news = useNewsDays(accountId, month) // the month's news days, from the recorder's calendar (WRAP-2)
  const { account, view, dayView, openPlans, instruments } = data
  // The chart-lines module's two slots — the card's icon, the panel's switches — from this page's open plans (D-1067).
  const chartLines = useMemo(() => chartLinesSlot(openPlans.data, accountId), [openPlans.data, accountId])

  // The day's fold state, lifted out of `CardList` on day 17 §4 because `DayControls` sits above the list (D-209).
  const folds = useCardFolds()
  const [composing, setComposing] = useState<CardFormTarget | null>(null)
  const [calculating, setCalculating] = useCalculatorOpen()
  // "Create #plan from this calculation" (PLAN-1): the form opens over the calculator, which stays for a second scenario.
  const planFrom = usePlanFromCalculator({ accountId, day: day ?? localDay(), composing, compose: setComposing, folds })
  // The confirmation, and the strip that offers the card back until he moves on (14e, D-218).
  const deletion = useCardDeletion({ place: `${accountId}/${month}/${day ?? ''}`, busy: composing !== null || calculating, onWrite: announceDayChanged })

  const pickerRef = useRef<HTMLDivElement>(null)
  const columns = useDayColumns() // the day page's columns as he chose them: `N` brings a hidden day back (COL-HIDE-1)
  const pickKind = usePickKind(accountId, (kind) => { setComposing({ mode: 'create', kind }) }, pickerRef) // the bar's and the digit's one way (D-1124)
  // «پلن سریع»: the icon beside the kind and the key F (FAST-PLAN-1, D-1213) — ready when the balance is, as «ثبت معامله» is.
  const fast = useFastPlan({
    accountId, day, ready: view.data !== null && instruments.data !== null, cards: dayView.data?.cards ?? NO_CARDS, instruments: instruments.data ?? NO_INSTRUMENTS,
    composing, open: (kind, seed) => { setComposing({ mode: 'fast', kind, seed }) }, picker: pickerRef, unfold: (cardId) => { folds.setFolded(cardId, false) },
  })
  // The day's controls stick beneath the top bar and — while «وضعیت روز» is folded — the header, both measured (§4, D-809).
  const [statusOpen, setStatusOpen] = useDayStatusOpen()
  const { toolbarRef, headerRef, toolbar, stickyOffset } = useStickyStack(statusOpen)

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
          onPickKind: pickKind,
          // `N` does not open anything — it moves focus to the picker, which is where the digits are
          // shown. The app has no "New card" step to open (the buttons *are* the picker), so a key
          // that invented one would add the keystroke the bar exists to remove. The day hidden, it comes back first (D-1206).
          onFastPlan: fast.wayIn.onPress,
          onFocusPicker: () => { columns.revealDay(() => { pickerRef.current?.querySelector('button')?.focus() }) },
          // ← / → (WRAP-1 item 7): the same navigation a tab's click makes, across a month's end too.
          onStepDay: (step) => { stepDay(accountId, day, step) },
        }),
    onOpenCalculator: () => { setCalculating(true) },
  })

  // Derived during render, not copied into state by an effect (`rerender-derived-state-no-effect`).
  const written = new Map((view.data?.days ?? []).map((entry) => [entry.day, entry]))
  const today = localDay()
  const total = [...written.values()].reduce((sum, entry) => sum + entry.count, 0)
  const currency = account.data?.currency ?? 'USD'
  const thresholds = thresholdsOf(account.data)
  const instrumentRows = instruments.data ?? NO_INSTRUMENTS
  // What every card form here is handed besides its card — the card dialog's and the send dialog's «اصلاح» (D-767).
  // The balance a NEW card's risk % is measured on; an existing card uses its own frozen one (Part 3 §14).
  const supply: CardFormSupply = {
    accountId, instruments: instrumentRows, balanceMinor: view.data?.balance_minor ?? null, currency, thresholds,
    exposure: data.exposure, imagesOf: (cardId) => dayView.data?.images[cardId] ?? [], afterWrite: announceDayChanged,
  }

  /** Recordable now: the open plans — **none until the balance loads**, which the trade's risk % is measured on. */
  const canRecord = view.data !== null
  const openPlanIds = openPlans.data === null ? null : new Set(openPlans.data.map((plan) => plan.id)) // «پلن‌های فعال»'s, ungated (D-1070)
  const recordable = new Set(canRecord ? openPlanIds ?? [] : [])

  function startRecording(source: Card): void {
    const target = recordTargetFor(source)
    if (target !== null) setComposing(target)
  }

  if (account.error !== null) return <AccountUnavailable message={account.error} onRetry={account.reload} />

  return (
    // What the day holds, for the views in the list and for the edit form alike (UX-2, D-382; 5L-B2).
    <CardFormSupplyContext value={supply}><ChartLinesSlotContext value={chartLines}>
    <DayRead day={dayView.data} planLinks={{ proposals: data.planProposals.data, openPlans: openPlans.data, onLinked: announceDayChanged }} scenarios={{ members: data.scenarios.data, suggested: planFrom.suggested }}>
    {/*
      The day's one read of the guard (FIELD-1B, D-580), around the header too since UX-6A (D-809): its strip is inside
      «وضعیت روز», and the open #trade cards in the day panel read the same status.
    */}
    <DayGuardScope accountId={accountId} day={day} today={today} instruments={instrumentRows}>
    <NoInstrumentScope accountId={accountId} instruments={instruments.data}>{/* TERM-1 item 4: one root cause, one line */}
    <div className={styles.page}>
      {/*
        The top bar sticks on every page (WRAP-1 item 5); the month header under it only while «وضعیت روز» is folded
        (D-809). Each measured, so the day's controls sit directly under what sticks however either wraps.
      */}
      <div className={styles.top} ref={toolbarRef}>
      <JournalToolbar pin={{ accountName: account.data?.name ?? null, openPlans, instruments }} />
      </div>

      <div className={styles.headerStick} ref={headerRef} data-unstuck={statusOpen ? '' : undefined} style={{ '--toolbar-offset': `${String(toolbar)}px` } as CSSProperties}>
      <MonthHeader
        month={month} day={day ?? today} news={news[day ?? today]}
        view={view} reconciliation={data.reconciliation}
        account={account.data}
        onSynced={announceDayChanged}
        currency={currency}
        status={{ open: statusOpen, onOpenChange: setStatusOpen }}
        strip={day !== null && <AlertStrip accountId={accountId} day={day} today={today} currency={currency} />}
        onShiftMonth={(delta) => { navigate({ name: 'month', accountId, month: shiftMonth(month, delta), day: null }) }}
        onToday={() => { navigate({ name: 'month', accountId, month: monthOf(today), day: today }) }}
      />
      </div>

      <DayTabs
        month={month}
        days={written}
        selected={day}
        today={today}
        // Before the counts land every day looks blank, which is indistinguishable from a month
        // he genuinely wrote nothing in.
        loading={view.loading && view.data === null}
        onSelect={(selected) => { navigate({ name: 'month', accountId, month, day: selected }) }} news={news} accountId={accountId}
      >
        {/* The selected day's tab panel (B1): `DayTabs` gives this element its role and its label. */}
        <DayPanel
          accountId={accountId}
          news={day === null ? undefined : news[day]}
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
          recordable={recordable} openPlanIds={openPlanIds}
          deletion={deletion}
          onPick={pickKind} fast={fast.wayIn}
          onEdit={(card) => { setComposing({ mode: 'edit', card }) }} onUnder={(kind, parent) => { setComposing({ mode: 'under', kind, parent }) }}
          onRecord={startRecording} onClosureChange={announceDayChanged} onPlan={canRecord ? planFrom.start : undefined}
          onStepDay={day === null ? undefined : (step) => { stepDay(accountId, day, step) }}
          clockNotice={data.clockNotice} Row={CardFormRow}
          // One press per day (23A-2): its preview, then one confirm — and the one place MetaTrader is read from the
          // day (SYNC-1, D-442). Off a day tab it has no day to act on. A link made by its one-time question (D-244)
          // was just written, so the account is re-read rather than asked about again.
          sync={account.data === null || day === null ? undefined : (
            <SyncDay account={account.data} day={day} onSynced={announceDayChanged} onBound={account.reload} />
          )}
        />
      </DayTabs>

      {/* An open plan in its edit form is never closed under him (UX-11 item 14 (iv), D-1037) — the open plans are data, no kind named. */}
      {composing?.mode === 'edit' && recordable.has(composing.card.id) && <LapseHold cardId={composing.card.id} />}
      {composing !== null && (
        <CardFormDialog
          target={composing}
          // A trade recorded from the open-plans strip with no day selected is filed under today —
          // it is being recorded as it fills. Every other target opens from a selected day.
          day={day ?? today}
          onCancel={() => { fast.onClosed(); setComposing(null) }}
          onSaved={(cardId) => {
            planFrom.onSaved(cardId); fast.onSaved(cardId)
            setComposing(null)
            // Land where the new card went, so the trade he just recorded is on screen.
            if (day === null) navigate({ name: 'month', accountId, month: monthOf(today), day: today })
          }}
        />
      )}

      <CardDeletionLayer deletion={deletion} />

      {calculating && (
        <ScratchCalculator
          accountId={accountId}
          instruments={instrumentRows}
          balanceMinor={view.data?.balance_minor ?? null}
          currency={currency}
          thresholds={thresholds}
          // Needs the balance a new plan is sized against, as "Record the trade" does (`canRecord`).
          onPlan={canRecord ? planFrom.start : undefined}
          onClose={() => { planFrom.forget(); setCalculating(false) }}
        />
      )}
    </div>
    </NoInstrumentScope>
    </DayGuardScope>
    </DayRead>
    </ChartLinesSlotContext></CardFormSupplyContext>
  )
}
