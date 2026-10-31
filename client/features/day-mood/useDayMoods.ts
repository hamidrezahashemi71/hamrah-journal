import { useEffect } from 'react'

import { useResource, type Resource } from '../../app/useResource.ts'
import type { DayMoodsView } from '../../../shared/schemas/day-mood.ts'
import { MOOD_CHANGED, readDayMoods } from './api.ts'

/** **A day's moods, read again whenever he sets one** — the chip and the header's history both show them. */
export function useDayMoods(accountId: string, day: string): Resource<DayMoodsView> {
  const moods = useResource<DayMoodsView>((signal) => readDayMoods(accountId, day, signal), [accountId, day], { refetch: 'on-day-change' })
  const { reload } = moods
  useEffect(() => {
    window.addEventListener(MOOD_CHANGED, reload)
    return () => { window.removeEventListener(MOOD_CHANGED, reload) }
  }, [reload])
  return moods
}
