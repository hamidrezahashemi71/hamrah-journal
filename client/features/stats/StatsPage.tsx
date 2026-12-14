import { useState, type ReactNode } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { statsFailureOf } from '../../../shared/stats-failure.ts'
import { localDay } from '../../../shared/time.ts'
import { readLastAccount } from '../../app/landing.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Field, Skeleton, TextInput, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { listAccounts } from '../accounts/api.ts'
import { AccountRules, PageEye, PageMoneyScope } from '../day-rules/index.ts'
import { IdentityHeader } from '../routine/IdentityHeader.tsx'
import { ShadowSignalsSection } from '../signals/index.ts'
import { ExecutionBlock, EquityBlock, MissedBlock } from './Blocks.tsx'
import { BreakoutAnticipation, MoveCapture } from './BreakoutBlocks.tsx'
import { CellTable, MistakeTable, SmallSamples } from './CellTables.tsx'
import { readStats } from './api.ts'
import { KpiRow } from './KpiRow.tsx'
import { DailyBlock, OutcomeBlock, TradesTable } from './LayoutBlocks.tsx'
import type en from './locale/en.ts'
import { STATS_WORDS } from './locale/index.ts'
import { PlaysTable } from './PlaysTable.tsx'
import { ProcessBlock } from './ProcessBlock.tsx'
import { reportFor } from './reportFor.ts'
import { RollingBlock } from './RollingBlock.tsx'
import { STATS_SECTIONS, type StatsSectionId } from './sections.ts'
import { SkillTiles } from './SkillTiles.tsx'
import { StatsExports } from './StatsExports.tsx'
import { statsAccountOf } from './statsAccount.ts'
import { useStatsChoice } from './statsChoice.ts'
import { StatsMoneyScope } from './statsMoney.tsx'
import { useStatsUnit } from './unit.ts'
import { SpeedBlock, VersusBlock } from './VersusSpeed.tsx'
import styles from './Stats.module.css'

/**
 * **«آمار» — the statistics page** (STATS-1A, D-893; `#/stats?account=:id`). One account — the one the address names (an
 * address naming none of his open accounts is said, with no figures: D-1162), else the sidebar's — over a range of journal days, by default its whole life to today: two date boxes, no presets
 * (scope-warden's cut). Everything on it is the server's report of ANALYTICS-1's datasets (`readStats`); the page
 * draws and computes nothing. Re-read when the account or the range changes, and after any write (the bus, D-845).
 */
export function StatsPage({ accountId }: { readonly accountId: string | null }) {
  const accounts = useResource(listAccounts, [])
  const words = useWords(STATS_WORDS)
  // An address naming none of his open accounts is said, never answered with another's figures (`statsAccountOf`, D-1162).
  const account = statsAccountOf(accounts.data, accountId, readLastAccount(() => window.localStorage))
  const named = account === 'unknown' ? null : account
  return (
    <div className={styles.page}>
      <Toolbar title={named === null ? words.title : `${words.title} — ${named.name}`} />
      <div className={styles.body}>
        {accounts.error !== null ? <p className={styles.error} role="alert">{words.accountsError(accounts.error)}</p>
          : account === 'unknown' ? <UnknownAccount />
          : account === null ? <Skeleton variant="sync-rows" label={words.title} />
          : <AccountStats key={account.id} account={account} />}
      </div>
    </div>
  )
}

/** An address naming none of his open accounts (D-1162): one quiet line and the way back to them — no account's figures. */
export function UnknownAccount() {
  const words = useWords(STATS_WORDS)
  const common = useWords(COMMON_WORDS)
  return (
    <div className={styles.unknown} data-stats-unknown-account>
      <p className={styles.quiet}>{words.unknownAccount}</p>
      <Button variant="secondary" onClick={() => { window.location.hash = '#/accounts' }}>{common.backToAccounts}</Button>
    </div>
  )
}

function AccountStats({ account }: { account: Account }) {
  const words = useWords(STATS_WORDS)
  const [from, setFrom] = useState(account.opened_on)
  const [to, setTo] = useState(localDay())
  const [money, setMoney] = useStatsChoice()
  const valid = from !== '' && to !== '' && from <= to
  const report = useResource((signal) => (valid ? readStats(account.id, from, to, signal) : Promise.resolve(null)), [account.id, from, to], { refetch: 'on-day-change' })
  const drawn = reportFor(report.data, { accountId: account.id, from, to })
  // Its figures read the veil of THIS account's rules (D-1144), held for the page's life — keyed by the account — so a
  // range's re-read of the report reads no rules again. The page's own eye hides every block's money (D-1156) — never the
  // exports': they are not the page.
  return (
    <AccountRules accountId={account.id}>
      <IdentityHeader accountId={account.id} />{/* his identity and the one-setup challenge (SMB7-C, R4) */}
      <PageMoneyScope money={money}>
        <div className={styles.range} data-stats-range>
          <Field label={words.from}>{({ id }) => <TextInput id={id} type="date" dir="ltr" value={from} max={to} onChange={(event) => { setFrom(event.target.value) }} />}</Field>
          <Field label={words.to}>{({ id }) => <TextInput id={id} type="date" dir="ltr" value={to} min={from} onChange={(event) => { setTo(event.target.value) }} />}</Field>
          <span className={styles.rangeEye}><PageEye accountId={account.id} onMoney={setMoney} /></span>
        </div>
        {report.error !== null && <p className={styles.error} role="alert" data-stats-failure={statsFailureOf(report.error) ?? undefined}>{loadErrorText(words, report.error)}</p>}
        {drawn !== null ? <StatsBody report={drawn} /> : report.error === null && <Skeleton variant="sync-rows" label={words.title} />}
        {valid && <ShadowSignalsSection accountId={account.id} from={from} to={to} />}{/* the `signals` module's, through its door (D-1076) */}
      </PageMoneyScope>
      {valid && <StatsExports accountId={account.id} from={from} to={to} />}
    </AccountRules>
  )
}

/**
 * **A failed read, said in his language** (UX-8 B3, D-981): a name the server gave (`shared/stats-failure.ts`) — the app's
 * bare «internal error» read as UNKNOWN — becomes its sentence; any other text (a 409's refusal, a network failure
 * already phrased by `useResource`) is shown as it came.
 */
export function loadErrorText(words: Pick<Words<typeof en>, 'loadError' | 'failure'>, error: string): string {
  const failure = statsFailureOf(error)
  return words.loadError(failure === null ? error : words.failure[failure])
}

/**
 * **The report, in the page's one order** (`sections.ts`) — part 1's blocks and, since STATS-1B, the six it held places for.
 * Its figures read the veil of the rules around it — on the page, the report's own account's (`AccountStats`, D-1144):
 * every block's money by the one answer of `StatsMoneyScope` (STATS-HIDE-1, D-1150), the trades row by row — and, around
 * it, the page's own hide, held by its eye beside the period (STATS-EYE-1, D-1156).
 */
export function StatsBody({ report }: { report: StatsReport }) {
  return <StatsMoneyScope accountId={report.account_id}><StatsSections report={report} /></StatsMoneyScope>
}

/** The sections themselves, under the money the scope around them says — what the render tests draw (`stats-fixture.ts`). */
export function StatsSections({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const [unit, setUnit] = useStatsUnit()
  if (report.execution.trades_n === 0) return <p className={styles.quiet} data-stats-empty>{words.empty}</p>
  const draw: Record<StatsSectionId, () => ReactNode> = {
    kpi: () => <KpiRow report={report} />,
    execution: () => <ExecutionBlock report={report} />,
    outcomes: () => <OutcomeBlock report={report} />,
    rolling: () => <RollingBlock report={report} unit={unit} onUnit={setUnit} />,
    plays: () => <PlaysTable report={report} />,
    'jeff-2x2': () => <ProcessBlock report={report} />,
    'skill-scores': () => <SkillTiles report={report} />,
    equity: () => <EquityBlock report={report} />,
    daily: () => <DailyBlock report={report} unit={unit} onUnit={setUnit} />,
    works: () => <CellTable id="works" title={words.works} cells={report.works} currency={report.currency} />,
    'breakout-anticipation': () => <BreakoutAnticipation report={report} />,
    'move-capture': () => <MoveCapture report={report} />,
    costs: () => (
      <>
        <CellTable id="costs" title={words.costs} cells={report.costs} currency={report.currency} />
        <MistakeTable rows={report.mistakes} currency={report.currency} />
      </>
    ),
    small: () => <SmallSamples cells={report.small} />,
    missed: () => <MissedBlock report={report} />,
    trades: () => <TradesTable report={report} />,
    'mechanical-vs-me': () => <VersusBlock report={report} />,
    speed: () => <SpeedBlock report={report} />,
  }
  return (
    <div className={styles.report} data-stats-mode={report.mode} data-stats-actor={report.actor}>
      {(report.mode === 'SIM' || report.actor === 'MECHANICAL') && (
        <p className={styles.badge}>{report.actor === 'MECHANICAL' ? words.mode.MECHANICAL : words.mode.SIM}</p>
      )}
      {STATS_SECTIONS.map((section) => <div key={section}>{draw[section]()}</div>)}
    </div>
  )
}
