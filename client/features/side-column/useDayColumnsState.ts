import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import { columnsPlan, toggled, type ColumnSizes, type DayColumn } from './columns.ts'
import { columnsKeyOf, readHidden, writeHidden } from './columnsMemory.ts'
import { NO_DAY_COLUMNS, type DayColumns } from './dayColumnsContext.ts'
import { pxOf } from './fits.ts'

interface Measured {
  /** The room beside the navigation rail: the window less the rail. */
  readonly width: number
  readonly rail: number
  readonly sizes: ColumnSizes
}

function measured(): Measured | null {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const token = (name: string): number | null => pxOf(style.getPropertyValue(name))
  const [day, room, strip] = [token('--column-max'), token('--feed-room'), token('--column-strip')]
  if (day === null || room === null || strip === null) return null
  const rail = Math.round(document.querySelector('[data-rail]')?.getBoundingClientRect().width ?? 0)
  return { width: root.clientWidth - rail, rail, sizes: { day, room, strip } }
}

const same = (a: Measured | null, b: Measured | null): boolean =>
  a === b || (a !== null && b !== null && a.width === b.width && a.rail === b.rail && a.sizes.day === b.sizes.day && a.sizes.room === b.sizes.room && a.sizes.strip === b.sizes.strip)

/** Focus `wanted` once it is drawn — a column's control is drawn only after its column has measured its room. */
function focusSoon(wanted: string, fallback: string): () => void {
  let frame = 0
  let tries = 0
  const attempt = (): void => {
    const element = document.querySelector<HTMLElement>(wanted) ?? (tries >= 20 ? document.querySelector<HTMLElement>(fallback) : null)
    if (element !== null) return void element.focus()
    tries += 1
    if (tries <= 20) frame = requestAnimationFrame(attempt)
  }
  attempt()
  return () => { cancelAnimationFrame(frame) }
}

export interface DayColumnsState {
  readonly value: DayColumns
  /** The day column's own attributes where his choice applies: how it is arranged, and the room around it. */
  readonly column: { readonly 'data-day-columns'?: 'spread' | 'day-hidden'; readonly style?: CSSProperties }
  /** Where the strips stand: the rail's width, and the room before the day. */
  readonly edges: { readonly rail: number; readonly start: number }
}

/**
 * **The columns he hid, held for the app's one column** (COL-HIDE-1, D-1206): read once from this window's storage, written
 * on every press; the room beside the rail measured as the window and the rail change (the rail frame by frame through its
 * slide, as the side columns measure theirs); the plan worked out by `columnsPlan`. `active` is the day page — every other
 * page is today's, and nothing is measured for it.
 */
export function useDayColumnsState({ active, sim, phone }: { active: boolean; sim: boolean; phone: boolean }): DayColumnsState {
  const key = columnsKeyOf(sim)
  const [hidden, setHidden] = useState(() => readHidden(key, () => window.localStorage))
  const [room, setRoom] = useState<Measured | null>(null)
  const focusNext = useRef<{ wanted: string; fallback: string } | null>(null)

  useLayoutEffect(() => {
    if (!active) return
    const measure = (): void => {
      const now = measured()
      setRoom((was) => (same(was, now) ? was : now))
    }
    measure()
    const observer = new ResizeObserver(measure)
    const rail = document.querySelector('[data-rail]')
    if (rail !== null) observer.observe(rail)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [active])

  useEffect(() => {
    const target = focusNext.current
    if (target === null) return
    focusNext.current = null
    return focusSoon(target.wanted, target.fallback)
  }, [hidden])

  const choose = useCallback((column: DayColumn, focus: { wanted: string; fallback: string } | null): ReadonlySet<DayColumn> | null => {
    const next = toggled(hidden, column)
    if (next === hidden) return null
    writeHidden(key, () => window.localStorage, next)
    focusNext.current = focus
    setHidden(next)
    return next
  }, [hidden, key])

  const plan = useMemo(() => (active && room !== null ? columnsPlan(hidden, room.width, phone, room.sizes) : NO_DAY_COLUMNS.plan), [active, room, hidden, phone])
  const value = useMemo((): DayColumns => ({
    plan,
    hide: (column) => { if (!hidden.has(column)) choose(column, { wanted: `[data-column-strip="${column}"]`, fallback: '[data-column-strip]' }) },
    show: (column) => { if (hidden.has(column)) choose(column, { wanted: `[data-column-head="${column}"]`, fallback: '[data-column-head]' }) },
    revealDay: (then) => {
      if (!hidden.has('day') || !plan.applied) return void then()
      choose('day', null)
      requestAnimationFrame(then)
    },
  }), [plan, hidden, choose])

  const around = plan.around
  const rail = room?.rail ?? 0
  return {
    value,
    column: around === null ? {} : {
      'data-day-columns': plan.allows.day ? 'spread' : 'day-hidden',
      style: { '--day-before': `${String(around.start)}px`, '--day-after': `${String(around.end)}px`, '--day-rail': `${String(rail)}px` } as CSSProperties,
    },
    edges: { rail, start: around?.start ?? 0 },
  }
}
