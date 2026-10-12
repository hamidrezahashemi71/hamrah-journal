import { useState } from 'react'

import type { RowRefusal } from '../../../shared/day-sync/proposal.ts'
import { SymbolSchema } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { DefineInstrument } from '../terminal/DefineInstrument.tsx'
import { TERMINAL_WORDS } from '../terminal/locale/index.ts'
import styles from './SyncDay.module.css'

/**
 * **"Define XAUUSD for this account from MetaTrader"** (INSTR-1) — under the rows the sync refused because the
 * account does not define their symbol. A new account defines nothing (migration 0027), so its first deal is the
 * first moment the question can be asked with the answer on screen: the terminal that made the deal is the one that
 * describes the symbol. Asked like the linking question above it in this panel (`SyncBinding`, D-244) — once, by
 * name, never silently — and the sync continues by reading again.
 *
 * Once per symbol, however many of its deals were refused. A broker string the journal cannot hold as a symbol is
 * not offered: there would be nothing to write.
 */
export function SyncDefine({ refused, onDefined }: { refused: readonly RowRefusal[]; onDefined: (symbol: string) => void }) {
  const { define } = useWords(TERMINAL_WORDS)
  const [asking, setAsking] = useState<string | null>(null)
  const symbols = [...new Set(refused.flatMap(({ refusal }) => (refusal.reason === 'unknown-symbol' && SymbolSchema.safeParse(refusal.symbol).success ? [refusal.symbol] : [])))]
  if (symbols.length === 0) return null

  return (
    <div className={styles.bind} data-sync-definitions>
      {symbols.map((symbol) => asking === symbol ? (
        <DefineInstrument key={symbol} symbol={symbol} onDefined={() => { onDefined(symbol) }} onCancel={() => { setAsking(null) }} />
      ) : (
        <div key={symbol} className={styles.bindActions}>
          <Button variant="secondary" size="sm" data-sync-define={symbol} onClick={() => { setAsking(symbol) }}>{define.offer(symbol)}</Button>
        </div>
      ))}
    </div>
  )
}
