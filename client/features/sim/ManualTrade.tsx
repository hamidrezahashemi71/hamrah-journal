import { useState } from 'react'

import { decimalProblem, formatScaled, parseDecimalToScaled } from '../../../shared/price.ts'
import type { SimClock } from '../../../shared/sim/clock.ts'
import type { SimTrade } from '../../../shared/sim/trade.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { tradeSim } from './simClock.ts'
import { SIM_WORDS } from './locale/index.ts'
import styles from './TransportBar.module.css'

/**
 * **«معاملهٔ دستی» — the simulator's one control of its own** (SIM-2b, D-748): a market Buy or Sell at the played
 * minute's quote, with a stop and a target if he gives them, so a trade «دستی» can be practised beside one «از پلن».
 * The journal places nothing: the replay opens the position, the live guard records it as it records his own hand
 * trades. Folded behind its button so the bar stays one dense row. Prices at the quote's own scale (C4).
 */
const LOTS_SCALE = 100

type Typed = { lots: string; sl: string; tp: string }
type Said = { state: 'opened'; side: SimTrade['side']; lots: string; price: string } | { state: 'refused'; why: string } | { state: 'bad'; what: string } | null

export function ManualTrade({ clock }: { readonly clock: SimClock }) {
  const words = useWords(SIM_WORDS).manual
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState<Typed>({ lots: '0.01', sl: '', tp: '' })
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<Said>(null)
  const scale = clock.quote?.price_scale ?? null

  if (!open) {
    return <Button size="sm" variant="ghost" data-sim-manual-open onClick={() => { setOpen(true) }}>{words.open}</Button>
  }

  const read = (text: string, at: number, what: string, empty: number | null): number | string => {
    if (text.trim() === '') return empty ?? what
    return decimalProblem(text.trim(), at) === null ? parseDecimalToScaled(text.trim(), at, what) : what
  }

  const send = (side: SimTrade['side']): void => {
    if (scale === null) return
    const typedLots = read(typed.lots, LOTS_SCALE, words.lots, null)
    const lots = typedLots === 0 ? words.lots : typedLots
    const sl = read(typed.sl, scale, words.sl, 0)
    const tp = read(typed.tp, scale, words.tp, 0)
    const bad = [lots, sl, tp].find((value): value is string => typeof value === 'string')
    if (bad !== undefined || typeof lots !== 'number' || typeof sl !== 'number' || typeof tp !== 'number') {
      setSaid({ state: 'bad', what: bad ?? words.lots })
      return
    }
    setBusy(true)
    tradeSim({ side, lots_hundredths: lots, sl_scaled: sl, tp_scaled: tp })
      .then((answer) => {
        if (answer === null) setSaid({ state: 'refused', why: words.replayDown })
        else if (answer.ok) setSaid({ state: 'opened', side, lots: formatScaled(lots, LOTS_SCALE), price: formatScaled(answer.price_scaled, scale) })
        else setSaid({ state: 'refused', why: answer.error })
      }, () => { setSaid({ state: 'refused', why: words.replayDown }) })
      .finally(() => { setBusy(false) })
  }

  const box = (key: keyof Typed, label: string) => (
    <input className={styles.box} dir="ltr" inputMode="decimal" aria-label={label} placeholder={label} value={typed[key]}
      data-sim-manual={key} onChange={(event) => { setTyped({ ...typed, [key]: event.target.value }) }} />
  )

  return (
    <span className={styles.manual} data-sim-manual-form>
      {box('lots', words.lots)}
      {box('sl', words.sl)}
      {box('tp', words.tp)}
      <Button size="sm" disabled={busy || scale === null} data-sim-manual-side="BUY" onClick={() => { send('BUY') }}>{words.buy}</Button>
      <Button size="sm" disabled={busy || scale === null} data-sim-manual-side="SELL" onClick={() => { send('SELL') }}>{words.sell}</Button>
      <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setSaid(null) }}>{words.close}</Button>
      {said === null ? null : (
        <span className={styles.said} role="status" data-sim-manual-said={said.state}>
          {said.state === 'opened' ? words.opened(said.side === 'BUY' ? words.buy : words.sell, said.lots, said.price)
            : said.state === 'bad' ? words.bad(said.what) : words.refused(said.why)}
        </span>
      )}
    </span>
  )
}
