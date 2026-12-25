import { useState } from 'react'

import { isPlayedClock, playedOffset } from '../../../../../app/clockKind.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { useResource } from '../../../../../app/useResource.ts'
import { readClockNotice } from '../../../../clock-notice/index.ts'
import { STOP_WORDS } from '../../trade/stops/locale/index.ts'
import { durationText } from '../../trade/stops/stopLines.ts'
import { FAST_PLAN_WORDS } from './locale/index.ts'
import { brokerNowOf, quickTimes } from './quickTimes.ts'
import { Tiles } from './Tiles.tsx'

/**
 * **The expiry in one press** (FAST-PLAN-1 slide 8, D-1230; his brief: "a time picker that is quick and easy") — under the box, half
 * an hour to four hours from now, each tile saying the broker's HH:MM it writes. The times are worked out once, as the slide
 * opens, so a tile never changes under his hand. No broker clock of today: no tiles, and the box is asked as always.
 */
export function QuickExpiry({ accountId, value, onChoose }: {
  readonly accountId: string
  /** The box's text: the tile that wrote it is drawn as chosen. */
  readonly value: string
  readonly onChoose: (clock: string) => void
}) {
  const fast = useWords(FAST_PLAN_WORDS)
  const { units } = useWords(STOP_WORDS)
  const [opened] = useState(() => new Date())
  const { data } = useResource((signal) => readClockNotice(accountId, signal), [accountId])
  const now = brokerNowOf(opened, data?.clock ?? null, { on: isPlayedClock(), offset: playedOffset() })
  const times = now === null ? [] : quickTimes(now)
  if (times.length === 0) return null
  return (
    <Tiles
      name="expiry" label={fast.fromNow} value={value.trim()} onChoose={onChoose}
      tiles={times.map(({ seconds, clock }) => ({ value: clock, label: durationText(seconds, units), note: clock }))}
    />
  )
}
