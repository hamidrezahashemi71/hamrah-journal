import { describe, expect, it } from 'vitest'

import type { WaitTask } from '../../../shared/schemas/wait-task.ts'
import { minutesLeft, moved, readWaitOpen, topTask, WAIT_STORAGE_KEY, writeWaitOpen } from './list.ts'

/** The waiting list's pure rules (WAIT-1, D-785): the top task, the countdown, a drag's order, the box's fold. */
const task = (id: string, more: Partial<WaitTask> = {}): WaitTask => ({
  id, account_id: null, title: id, note: '', kind: 'STUDY', minutes: 15, status: 'TODO', order_index: 1,
  created_at: '2026-10-28T09:00:00+03:30', started_at: null, done_at: null, ...more,
})
const START = '2026-10-28T10:00:00+03:30'
const at = (minutes: number): number => Date.parse(START) + minutes * 60_000

describe('the top task', () => {
  it('is the one under way, else the first of the list, else none', () => {
    expect(topTask([task('a'), task('b', { status: 'DOING', started_at: START })])?.id).toBe('b')
    expect(topTask([task('a'), task('b')])?.id).toBe('a')
    expect(topTask([])).toBeNull()
  })
})

describe('the countdown', () => {
  const doing = task('a', { status: 'DOING', started_at: START, minutes: 15 })

  it('counts whole minutes left, rounded up, and stops at zero', () => {
    expect(minutesLeft(doing, at(0))).toBe(15)
    expect(minutesLeft(doing, at(14.5))).toBe(1)
    expect(minutesLeft(doing, at(15))).toBe(0)
    expect(minutesLeft(doing, at(40))).toBe(0)
  })

  it('never says more than its own minutes, whatever clock stands a little before the start', () => {
    expect(minutesLeft(doing, at(-0.5))).toBe(15)
    expect(minutesLeft(doing, at(-3))).toBe(15)
  })

  it('is no figure for a task not under way', () => {
    expect(minutesLeft(task('b'), at(0))).toBeNull()
  })
})

describe('a drag', () => {
  it('puts the task where its target stood, keeping the rest in order', () => {
    expect(moved(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd'])
    expect(moved(['a', 'b', 'c', 'd'], 'd', 'a')).toEqual(['d', 'a', 'b', 'c'])
  })

  it('changes nothing for an unknown id or a drop on itself', () => {
    expect(moved(['a', 'b'], 'x', 'a')).toEqual(['a', 'b'])
    expect(moved(['a', 'b'], 'a', 'a')).toEqual(['a', 'b'])
  })
})

describe('the box’s fold', () => {
  const store = (held: Record<string, string>) => ({
    getItem: (key: string) => held[key] ?? null,
    setItem: (key: string, value: string) => { held[key] = value },
  })

  it('starts folded, and remembers an open box', () => {
    const held: Record<string, string> = {}
    expect(readWaitOpen(() => store(held))).toBe(false)
    writeWaitOpen(() => store(held), true)
    expect(held[WAIT_STORAGE_KEY]).toBe('open')
    expect(readWaitOpen(() => store(held))).toBe(true)
  })

  it('is folded when the browser refuses its storage', () => {
    expect(readWaitOpen(() => { throw new Error('blocked') })).toBe(false)
  })
})
