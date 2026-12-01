/**
 * **The toasts on screen, as data** (UX-6B, D-818) — the rules of `UI_DESIGN_SYSTEM.md` §3 Toast, kept out of React so
 * a test can hold them: success and info leave after `TOAST_LIFETIME_MS`, an error stays until closed; the clock
 * stops while the toast is pointed at or focused; at most `TOAST_MAX` at once, the oldest out first — the oldest that is
 * not an error, so a failure is never pushed out unread by successes; and the same message (`key`) twice within its
 * life is one toast, refreshed, never two.
 *
 * Time is an argument, never read here: the provider passes `Date.now()` with every action (rule 8).
 */
export type ToastTone = 'success' | 'info' | 'error'

export const TOAST_LIFETIME_MS = 4000
/** The life of a toast that offers an undo: the fifteen seconds every automatic creation has (P5) — the deletion's own window. */
export const UNDO_TOAST_MS = 15_000
export const TOAST_MAX = 3

export interface ToastItem<Text> {
  readonly id: number
  /** What the message is — the same key is the same message, whatever its words say this time. */
  readonly key: string
  readonly tone: ToastTone
  readonly text: Text
  /** When it leaves, in ms; null while paused, and always null for an error. */
  readonly deadline: number | null
  /** Paused: what was left of its life when the pointer or the focus arrived. */
  readonly remaining: number | null
}

export interface ToastState<Text> {
  readonly toasts: readonly ToastItem<Text>[]
  readonly next: number
}

export const NO_TOASTS: ToastState<never> = { toasts: [], next: 1 }

export interface ToastInput<Text> {
  readonly key: string
  readonly tone: ToastTone
  readonly text: Text
  /** Longer than every other's: one that offers an undo stays its window. An error has no life to set. */
  readonly lifeMs?: number | undefined
}

const lifeOf = ({ tone, lifeMs = TOAST_LIFETIME_MS }: Pick<ToastInput<unknown>, 'tone' | 'lifeMs'>, now: number): number | null => (tone === 'error' ? null : now + lifeMs)

/** A new message — or the same one again, which refreshes it in place (its words, its tone, a full life). */
export function sayToast<Text>(state: ToastState<Text>, input: ToastInput<Text>, now: number): ToastState<Text> {
  const same = state.toasts.find((toast) => toast.key === input.key)
  if (same !== undefined) {
    const refreshed: ToastItem<Text> = { ...same, tone: input.tone, text: input.text, deadline: lifeOf(input, now), remaining: null }
    return { ...state, toasts: state.toasts.map((toast) => (toast.id === same.id ? refreshed : toast)) }
  }
  const added: ToastItem<Text> = { id: state.next, key: input.key, tone: input.tone, text: input.text, deadline: lifeOf(input, now), remaining: null }
  // Newest last, so the stack's end — nearest the corner — is the latest; the oldest leave first, an error last.
  const toasts = [...state.toasts, added]
  while (toasts.length > TOAST_MAX) {
    // Never the one just said: it is the news. Among the rest, the oldest that is not an error; else the oldest.
    const out = toasts.slice(0, -1).findIndex((toast) => toast.tone !== 'error')
    toasts.splice(out === -1 ? 0 : out, 1)
  }
  return { toasts, next: state.next + 1 }
}

export function dismissToast<Text>(state: ToastState<Text>, id: number): ToastState<Text> {
  return { ...state, toasts: state.toasts.filter((toast) => toast.id !== id) }
}

/** Pointed at or focused: the clock stops with what was left. An error has no clock to stop. */
export function pauseToast<Text>(state: ToastState<Text>, id: number, now: number): ToastState<Text> {
  return {
    ...state,
    toasts: state.toasts.map((toast) =>
      toast.id === id && toast.deadline !== null ? { ...toast, deadline: null, remaining: Math.max(0, toast.deadline - now) } : toast,
    ),
  }
}

export function resumeToast<Text>(state: ToastState<Text>, id: number, now: number): ToastState<Text> {
  return {
    ...state,
    toasts: state.toasts.map((toast) =>
      toast.id === id && toast.remaining !== null ? { ...toast, deadline: now + toast.remaining, remaining: null } : toast,
    ),
  }
}

/** Every toast whose life has run out leaves. */
export function expireToasts<Text>(state: ToastState<Text>, now: number): ToastState<Text> {
  const kept = state.toasts.filter((toast) => toast.deadline === null || toast.deadline > now)
  return kept.length === state.toasts.length ? state : { ...state, toasts: kept }
}

/** When the provider must look again: the nearest deadline, or null when nothing is counting down. */
export function nextDeadline(state: ToastState<unknown>): number | null {
  const deadlines = state.toasts.flatMap((toast) => (toast.deadline === null ? [] : [toast.deadline]))
  return deadlines.length === 0 ? null : Math.min(...deadlines)
}
