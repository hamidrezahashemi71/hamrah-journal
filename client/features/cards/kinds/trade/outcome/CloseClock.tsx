import { useLocalTip } from '../../../../local-clock/useLocalTip.ts'
import { clockTime } from '../../../time.ts'

/** A close's broker time, with the same instant on his clock as its tooltip (WRAP-3-LIVE item 2, D-763). */
export function CloseClock({ text, at }: { text: string; at: string }) {
  const tip = useLocalTip(clockTime(at))
  return <bdi dir="ltr" title={tip} data-local-tip={tip}>{text}</bdi>
}
