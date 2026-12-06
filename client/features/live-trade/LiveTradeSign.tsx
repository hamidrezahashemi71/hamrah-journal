import { attributeText } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { Tooltip } from '../../design/index.ts'
import { clockTimeSeconds, useSettlingCards } from '../cards/index.ts'
import { todaysStatus, useDayGuard } from '../live-guard/index.ts'
import { useMtRead } from '../mt-read/index.ts'
import { liveSignOf, type LiveSign, type LiveSignInput } from './liveSign.ts'
import { LIVE_TRADE_WORDS } from './locale/index.ts'
import styles from './LiveTradeSign.module.css'

/**
 * **Is this #trade's position open in MetaTrader now?** (UX-13 item 3, his Q1 = A; D-1165) — today's OWN guard read
 * (`todaysStatus`, D-1161) and the page's ONE freshness of it (`MtReadScope`'s one timer): no read, poll or timer of its own.
 * Its View draws the sign (`LiveTradeSign`) and the breathing ground from the one answer. Here, beside «قیمت لحظه‌ای», not in
 * the live guard: a card never names the guard's folder (`two-risk-measures.test.ts`) — it reads an open trade's live lines
 * through this feature's door, and the sign reads no risk figure.
 */
export function useLiveSign(trade: LiveSignInput['trade'] & { readonly id: string }): LiveSign {
  const status = todaysStatus(useDayGuard())
  const read = useMtRead()?.read ?? null
  const settling = useSettlingCards(trade.id)
  return liveSignOf({ trade, settling, status, read })
}

/**
 * **The sign, in the kind's chip** (UX-13 item 3; UI_DESIGN_SYSTEM §4 «A live trade's sign»): Lucide `activity` in the
 * secondary ink while the position is open in MetaTrader; `unplug` in the warning ink, still, while that cannot be told;
 * nothing for a trade the journal does not hold open. No green, no red. Its words are its name (an attribute, its time
 * still isolated) and its tooltip — the read's time in «آخرین خواندن از متاتریدر»'s own format — on hover; it is no Tab
 * stop (the read is the box's to say).
 */
export function LiveTradeSign({ sign }: { readonly sign: LiveSign }) {
  const words = useWords(LIVE_TRADE_WORDS).sign
  const read = useMtRead()?.read ?? null
  if (sign === 'none') return null
  const time = read?.shows === 'read' ? clockTimeSeconds(read.at) : null
  const text = sign === 'live' && time !== null ? words.open(time) : read?.shows === 'silent' ? words.silent : words.unknown(time)
  return (
    <Tooltip text={text}>
      <span className={styles.sign} data-live-sign={sign}>
        <Icon name={sign === 'live' ? 'activity' : 'unplug'} size="feed" label={attributeText(text)} />
      </span>
    </Tooltip>
  )
}
