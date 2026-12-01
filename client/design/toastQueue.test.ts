import { describe, expect, it } from 'vitest'

import { DELETE_WINDOW_MS } from '../features/cards/deletion/deletionWindow.ts'
import {
  dismissToast,
  expireToasts,
  nextDeadline,
  NO_TOASTS,
  pauseToast,
  resumeToast,
  sayToast,
  TOAST_LIFETIME_MS,
  TOAST_MAX,
  UNDO_TOAST_MS,
  type ToastState,
} from './toastQueue.ts'

const start: ToastState<string> = NO_TOASTS

describe('the toast queue (UI_DESIGN_SYSTEM §3 Toast, D-818)', () => {
  it('a success leaves after its lifetime; an error stays until closed', () => {
    let state = sayToast(start, { key: 'a', tone: 'success', text: 'Saved.' }, 1000)
    state = sayToast(state, { key: 'b', tone: 'error', text: 'Not saved.' }, 1000)
    expect(expireToasts(state, 1000 + TOAST_LIFETIME_MS - 1).toasts.map((toast) => toast.key)).toEqual(['a', 'b'])
    const later = expireToasts(state, 1000 + TOAST_LIFETIME_MS)
    expect(later.toasts.map((toast) => toast.key)).toEqual(['b'])
    expect(expireToasts(later, 10_000_000).toasts.map((toast) => toast.key)).toEqual(['b'])
    expect(dismissToast(later, later.toasts[0]?.id ?? 0).toasts).toEqual([])
  })

  it('one that offers an undo stays its window — the deletion’s own fifteen seconds — and an error still stays', () => {
    expect(UNDO_TOAST_MS).toBe(DELETE_WINDOW_MS)
    let state = sayToast(start, { key: 'made', tone: 'success', text: 'Duplicated.', lifeMs: UNDO_TOAST_MS }, 1000)
    state = sayToast(state, { key: 'bad', tone: 'error', text: 'Not saved.', lifeMs: UNDO_TOAST_MS }, 1000)
    expect(expireToasts(state, 1000 + UNDO_TOAST_MS - 1).toasts.map((toast) => toast.key)).toEqual(['made', 'bad'])
    expect(expireToasts(state, 1000 + UNDO_TOAST_MS).toasts.map((toast) => toast.key)).toEqual(['bad'])
  })

  it('the same message twice within its life is one toast, refreshed', () => {
    let state = sayToast(start, { key: 'saved', tone: 'success', text: 'Saved.' }, 0)
    state = sayToast(state, { key: 'saved', tone: 'success', text: 'Saved again.' }, 3000)
    expect(state.toasts).toHaveLength(1)
    expect(state.toasts[0]?.text).toBe('Saved again.')
    expect(state.toasts[0]?.deadline).toBe(3000 + TOAST_LIFETIME_MS)
  })

  it('a message that turns into a failure becomes an error that stays', () => {
    let state = sayToast(start, { key: 'save', tone: 'success', text: 'Saved.' }, 0)
    state = sayToast(state, { key: 'save', tone: 'error', text: 'Not saved.' }, 10)
    expect(state.toasts).toHaveLength(1)
    expect(state.toasts[0]?.deadline).toBeNull()
  })

  it('at most three at once — the oldest leaves first, the newest is last (nearest the corner)', () => {
    let state = start
    for (const key of ['1', '2', '3', '4']) state = sayToast(state, { key, tone: 'error', text: key }, 0)
    expect(state.toasts).toHaveLength(TOAST_MAX)
    expect(state.toasts.map((toast) => toast.key)).toEqual(['2', '3', '4'])
  })

  it('a failure is not pushed out unread by successes: the oldest that is not an error leaves first', () => {
    let state = sayToast(start, { key: 'failed', tone: 'error', text: 'Not saved.' }, 0)
    for (const key of ['a', 'b', 'c']) state = sayToast(state, { key, tone: 'success', text: key }, 0)
    expect(state.toasts.map((toast) => toast.key)).toEqual(['failed', 'b', 'c'])
    state = sayToast(state, { key: 'd', tone: 'info', text: 'd' }, 0)
    expect(state.toasts.map((toast) => toast.key)).toEqual(['failed', 'c', 'd'])
  })

  it('the one just said is never the one that leaves — with three errors up, the oldest error does', () => {
    let state = start
    for (const key of ['e1', 'e2', 'e3']) state = sayToast(state, { key, tone: 'error', text: key }, 0)
    state = sayToast(state, { key: 'ok', tone: 'success', text: 'Saved.' }, 0)
    expect(state.toasts.map((toast) => toast.key)).toEqual(['e2', 'e3', 'ok'])
  })

  it('pointed at or focused, its clock stops; let go, it runs on from where it was', () => {
    let state = sayToast(start, { key: 'a', tone: 'info', text: 'x' }, 0)
    const id = state.toasts[0]?.id ?? 0
    state = pauseToast(state, id, 1000)
    expect(nextDeadline(state)).toBeNull()
    expect(expireToasts(state, 1_000_000).toasts).toHaveLength(1)
    state = resumeToast(state, id, 50_000)
    expect(nextDeadline(state)).toBe(50_000 + TOAST_LIFETIME_MS - 1000)
  })

  it('an error has no clock to pause', () => {
    let state = sayToast(start, { key: 'e', tone: 'error', text: 'x' }, 0)
    state = resumeToast(pauseToast(state, state.toasts[0]?.id ?? 0, 5), state.toasts[0]?.id ?? 0, 9)
    expect(state.toasts[0]?.deadline).toBeNull()
    expect(nextDeadline(state)).toBeNull()
  })
})
