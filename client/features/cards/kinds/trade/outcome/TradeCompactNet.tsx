import { useWords } from '../../../../../app/locale/useWords.ts'
import { Money } from '../../../../../design/index.ts'
import { Veiled } from '../../../../day-rules/index.ts'
import { OUTCOME_WORDS } from './locale/index.ts'

/**
 * **«خالص +0.38»** — a closed #trade's one figure in «فشرده» (UX-13 Q3 = B, ruled 2026-11-26; D-1151): its whole net,
 * signed and toned, as a #result's row carries its own — no currency, as the result's — under the word «خالص» so the
 * column is not read as a sum with the result beside it. «••••» while the day of its last close is veiled.
 */
export function TradeCompactNet({ net_minor: net, veiled }: { net_minor: number; veiled: boolean }) {
  const words = useWords(OUTCOME_WORDS)
  return (
    <span data-trade-net>
      {words.compactNet}{' '}
      <Veiled veiled={veiled}>
        {net === 0 ? <Money minor={0} /> : <Money minor={Math.abs(net)} tone={net > 0 ? 'profit' : 'loss'} signed />}
      </Veiled>
    </span>
  )
}
