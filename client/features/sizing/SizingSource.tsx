import type { ReactNode } from 'react'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatLots } from '../cards/risk/format.ts'
import { SIZING_WORDS } from './locale/index.ts'
import styles from './SizingPanel.module.css'

/**
 * **Which definition sized it** — one line, under the boxes: whose it is, the broker's server it was read from (or
 * that it was carried over from before definitions were per account, 0027), and the four figures the size depends on.
 */
export function SizingSource({ instrument, accountName, money }: { instrument: Instrument; accountName: string; money: (minor: number) => string }) {
  const { source } = useWords(SIZING_WORDS)
  const facts: { key: string; text: ReactNode }[] = [
    { key: 'account', text: source.account(accountName) },
    { key: 'server', text: instrument.spec_server === null ? source.carriedOver : <bdi dir="ltr">{instrument.spec_server}</bdi> },
    { key: 'contract', text: source.contract(money(instrument.value_per_unit_minor)) },
    { key: 'step', text: source.step(formatLots(instrument.lot_step)) },
    { key: 'min', text: source.min(formatLots(instrument.min_lot)) },
    ...(instrument.max_lot === null ? [] : [{ key: 'max', text: source.max(formatLots(instrument.max_lot)) }]),
  ]
  return (
    <p className={styles.note} data-sizing-source={instrument.symbol}>
      {facts.map((fact, index) => <span key={fact.key} data-sizing-source-fact={fact.key}>{index > 0 ? ' · ' : ''}{fact.text}</span>)}
    </p>
  )
}
