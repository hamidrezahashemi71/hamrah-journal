import { Fragment, type ReactNode } from 'react'

import type { BulkReason, BulkRow, BulkWhy, PlayBulkPreview } from '../../../shared/schemas/play-bulk.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { localDay } from '../../../shared/time.ts'
import { ltr } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { Arrow } from '../../design/index.ts'
import { clockTime, useKindName } from '../cards/index.ts'
import { jalaliDayLabel } from '../journal/index.ts'
import { PLAN_DUPLICATE_WORDS } from '../plan-duplicate/index.ts'
import { PLAY_WORDS } from '../plays/index.ts'
import { codeList } from './codeList.ts'
import type en from './locale/en.ts'
import { PLAY_BULK_WORDS } from './locale/index.ts'
import styles from './PlayBulk.module.css'
import { playNode } from './playName.ts'
import { staying } from './rows.ts'

/**
 * **What the change would do, every card by its code** (SETUP-BULK-1, D-1190): the counts and what to know before the press, then
 * the lists — first what he did not paste and comes along, with what brought it; what stays, with its reason in words; what reads
 * the play already; and last what he pasted, each trade with its plan beneath it. A list is drawn when it has a row.
 */
export function PreviewList({ preview, target, setups }: { readonly preview: PlayBulkPreview; readonly target: string | null; readonly setups: readonly Setup[] }) {
  const words = useWords(PLAY_BULK_WORDS)
  const { missing, rows } = staying(preview.unchanged)
  const to = target === null ? null : playNode(setups, target)
  return (
    <div className={styles.preview} data-play-bulk="preview">
      <h3 className={styles.heading}>{words.preview}</h3>
      <Summary preview={preview} to={to} />
      {to !== null && preview.pulled.length > 0 && (
        <Section name="pulled" head={words.head.pulled(preview.pulled.length)}>
          <ul className={styles.rows}>{preview.pulled.map((row) => <Row key={row.card_id} row={row} setups={setups} to={to} note={<Why why={row.why} />} />)}</ul>
        </Section>
      )}
      {to !== null && <NoneOf heads={[[preview.unchanged.length, words.head.unchanged(0)], [preview.already.length, words.head.already(to, 0)]]} />}
      {preview.unchanged.length > 0 && (
        <Section name="unchanged" head={words.head.unchanged(preview.unchanged.length)}>
          <ul className={styles.rows}>
            {missing.length > 0 && <li className={styles.row}><p className={styles.facts}>{codeList(missing)}</p><Refused>{words.reason.NOT_FOUND}</Refused></li>}
            {rows.map(({ ref, reason, row }) => {
              const why = <Refused><Reason reason={reason} setups={setups} /></Refused>
              return row === null ? <li key={ref} className={styles.row}><p className={styles.facts}>{ltr(ref)}</p>{why}</li> : <Row key={ref} row={row} setups={setups} to={null} note={why} />
            })}
          </ul>
        </Section>
      )}
      {to !== null && preview.already.length > 0 && (
        <Section name="already" head={words.head.already(to, preview.already.length)}>
          <p className={styles.quiet}>{codeList(preview.already.map((row) => row.ref))}</p>
        </Section>
      )}
      {to !== null && preview.changing.length > 0 && (
        <Section name="changing" head={words.head.changing(preview.changing.flat().length)}>
          {preview.changing.map((group) => (
            <ul key={group[0]?.card_id} className={`${styles.rows} ${styles.group}`}>{group.map((row) => <Row key={row.card_id} row={row} setups={setups} to={to} note={null} />)}</ul>
          ))}
        </Section>
      )}
    </div>
  )
}

/** The lists with no row, each with its 0, on one quiet line: «nothing stays behind» is an answer too. */
function NoneOf({ heads }: { readonly heads: readonly (readonly [count: number, head: ReactNode])[] }) {
  const none = heads.filter(([count]) => count === 0)
  if (none.length === 0) return null
  return <p className={styles.quiet}>{none.map(([, head], index) => <Fragment key={index}>{index > 0 && ' · '}{head}</Fragment>)}</p>
}

/** The counts, and the three things to know: how the trades will be read, that the play is younger, that it is off the list. */
function Summary({ preview, to }: { readonly preview: PlayBulkPreview; readonly to: ReactNode }) {
  const words = useWords(PLAY_BULK_WORDS)
  const { counts, after_close, older, off_list } = preview
  return (
    <>
      <p className={styles.summary} role="status" data-play-bulk="summary">
        {words.summary.codes(preview.read, preview.found)}
        {to !== null && <>{' · '}{words.summary.moves(counts.cards, to, counts.trades, counts.plans)}</>}
      </p>
      {after_close > 0 && <p className={styles.note} data-play-bulk="after-close">{words.afterClose(after_close)}</p>}
      {older !== null && <p className={styles.note} data-play-bulk="older">{words.olderThan(to, localDay(new Date(older.made_at)), older.cards)}</p>}
      {off_list && <p className={styles.caution} data-play-bulk="off-list"><span aria-hidden="true">⚠</span> {words.offList(to)}</p>}
    </>
  )
}

function Section({ name, head, children }: { readonly name: string; readonly head: ReactNode; readonly children: ReactNode }) {
  return <section className={styles.section} data-bulk-section={name}><h4 className={styles.sectionHead}>{head}</h4>{children}</section>
}

/** One card: its day in both calendars, its clock, what it is, its code, and the play it leaves for which. */
function Row({ row, setups, to, note }: { readonly row: BulkRow; readonly setups: readonly Setup[]; readonly to: ReactNode; readonly note: ReactNode }) {
  const kindName = useKindName()
  const plays = useWords(PLAY_WORDS)
  return (
    <li className={styles.row} data-bulk-row={row.ref}>
      <p className={styles.facts}>
        <bdi className="tabular" dir="ltr">{row.day}</bdi>
        <span>{jalaliDayLabel(row.day)}</span>
        <bdi className="tabular" dir="ltr">{clockTime(row.occurred_at)}</bdi>
        <bdi dir="auto">{kindName(row.kind)}</bdi>
        <bdi className={styles.ref} dir="ltr">{row.ref}</bdi>
        {row.direction !== null && <span>{plays.side[row.direction]}</span>}
        {row.symbol !== null && <bdi dir="ltr">{row.symbol}</bdi>}
        <span className={styles.move}>
          {row.from === null ? '—' : playNode(setups, row.from)}
          {to !== null && <> <Arrow towards="end" /> <strong className={styles.to}>{to}</strong></>}
        </span>
      </p>
      {note}
    </li>
  )
}

function Why({ why }: { readonly why: BulkWhy | null }) {
  const words = useWords(PLAY_BULK_WORDS).why
  if (why === null) return null
  return <p className={styles.note} data-bulk-why={why.by}>{whyText(words, why)}</p>
}

function whyText(words: Words<typeof en>['why'], why: BulkWhy): ReactNode {
  if (why.by === 'plan') return words.plan(why.ref)
  if (why.by === 'trade') return words.trade(why.ref)
  return why.follows ? words.legFollows(why.leg ?? 1, why.ref) : words.leg(why.leg ?? 1, why.ref)
}

/** A refusal: its mark and its words (law 1), never the colour alone. */
function Refused({ children }: { readonly children: ReactNode }) {
  return <p className={styles.refused}><span aria-hidden="true">✖</span> {children}</p>
}

function Reason({ reason, setups }: { readonly reason: BulkReason; readonly setups: readonly Setup[] }) {
  const words = useWords(PLAY_BULK_WORDS).reason
  const orders = useWords(PLAN_DUPLICATE_WORDS).why.orders
  const kindName = useKindName()
  const name = (text: string): ReactNode => <bdi dir="auto">{text}</bdi>
  switch (reason.code) {
    case 'OTHER_ACCOUNT': return words.OTHER_ACCOUNT(name(reason.account))
    case 'NO_PLAY': return words.NO_PLAY(name(kindName(reason.kind)))
    case 'BINNED_MEMBER': return words.BINNED_MEMBER(reason.ref)
    case 'GROUP': return words.GROUP(reason.ref)
    case 'ORDER': return orders
    case 'CHECKLIST': return words.CHECKLIST(reason.setup_id === null ? null : playNode(setups, reason.setup_id))
    default: return words[reason.code]
  }
}
