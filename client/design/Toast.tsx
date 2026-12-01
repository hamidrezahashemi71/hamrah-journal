import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { useWords } from '../app/locale/useWords.ts'
import { Button } from './Button.tsx'
import { COMMON_WORDS } from './locale/index.ts'
import { dismissToast, expireToasts, nextDeadline, NO_TOASTS, pauseToast, resumeToast, sayToast, type ToastItem, type ToastState, type ToastTone } from './toastQueue.ts'
import styles from './Toast.module.css'

/**
 * **The toast** (UX-6B, D-818; `UI_DESIGN_SYSTEM.md` §3) — the event channel of law 2: what a press just did, «ذخیره شد»
 * or «ذخیره نشد: …», said once in the bottom inline-end corner and gone. Never a state: what the press left behind (the
 * text still typed, the plan still open) is on the page already, so a toast never holds the only copy of anything.
 *
 * The rules live in `toastQueue.ts`; this file is the drawing and the clock.
 *
 * **Above a modal, not under it.** A modal `<dialog>` is in the top layer and makes the rest of the page inert, so a
 * toast drawn on the page would be hidden behind it, its × dead. Each open `Dialog` therefore lends the provider a host
 * element of its own (`useToastHost`); the stack is drawn into the newest one, else the page's body. No dependency:
 * Radix's toast portals to `document.body`, which is the very place a dialog covers (D-190's and D-813's reason).
 */
export interface ToastAction {
  readonly label: string
  readonly onPress: () => void
}

export interface ToastMessage {
  /** What the message is: the same key said again within its life is one toast, refreshed (§3). */
  readonly key: string
  readonly tone: ToastTone
  readonly text: ReactNode
  /** At most one, and never the only way to do it. */
  readonly action?: ToastAction
  /** How long it stays, when that is not every toast's: `UNDO_TOAST_MS` for one whose action is an undo. */
  readonly lifeMs?: number
}

type Shown = ToastItem<{ readonly text: ReactNode; readonly action: ToastAction | undefined }>
type Say = (message: ToastMessage) => void
type RegisterHost = (element: HTMLElement) => () => void

const ToastContext = createContext<Say>(() => undefined)
const ToastHostContext = createContext<RegisterHost | null>(null)

/** Say something that just happened. Outside a provider it is said nowhere — a page must never fail for want of one. */
export function useToast(): Say {
  return use(ToastContext)
}

/** For `Dialog`: lend the provider this element while the modal is open, so a toast raised over it is visible. */
export function useToastHost(): RegisterHost | null {
  return use(ToastHostContext)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ToastState<Shown['text']>>(NO_TOASTS)
  const [hosts, setHosts] = useState<readonly HTMLElement[]>([])

  const say = useCallback<Say>((message) => {
    setState((current) => sayToast(current, { key: message.key, tone: message.tone, text: { text: message.text, action: message.action }, lifeMs: message.lifeMs }, Date.now()))
  }, [])
  const register = useCallback<RegisterHost>((element) => {
    setHosts((current) => [...current, element])
    return () => { setHosts((current) => current.filter((one) => one !== element)) }
  }, [])

  // One timer, for the nearest deadline; every change of the stack sets it again.
  const deadline = nextDeadline(state)
  useEffect(() => {
    if (deadline === null) return
    const timer = window.setTimeout(() => { setState((current) => expireToasts(current, Date.now())) }, Math.max(0, deadline - Date.now()))
    return () => { window.clearTimeout(timer) }
  }, [deadline])

  const target = hosts.at(-1) ?? document.body
  return (
    <ToastContext value={say}>
      <ToastHostContext value={register}>
        {children}
        {state.toasts.length > 0 &&
          createPortal(
            <div className={styles.viewport} data-toasts>
              {state.toasts.map((toast) => (
                <ToastView
                  key={toast.id}
                  toast={toast}
                  onDismiss={() => { setState((current) => dismissToast(current, toast.id)) }}
                  onPause={() => { setState((current) => pauseToast(current, toast.id, Date.now())) }}
                  onResume={() => { setState((current) => resumeToast(current, toast.id, Date.now())) }}
                />
              ))}
            </div>,
            target,
          )}
      </ToastHostContext>
    </ToastContext>
  )
}

const GLYPH: Readonly<Record<ToastTone, string>> = { success: '✓', info: '•', error: '✖' }

function ToastView({ toast, onDismiss, onPause, onResume }: { toast: Shown; onDismiss: () => void; onPause: () => void; onResume: () => void }) {
  const words = useWords(COMMON_WORDS).toast
  const { text, action } = toast.text
  return (
    <div
      // Polite for what went through; an error interrupts. Neither ever takes the focus.
      role={toast.tone === 'error' ? 'alert' : 'status'}
      className={`${styles.toast} ${toast.tone === 'error' ? styles.error : ''}`}
      data-toast={toast.key}
      data-toast-tone={toast.tone}
      onMouseEnter={onPause}
      onMouseLeave={onResume}
      onFocus={onPause}
      onBlur={onResume}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // Its own: a toast's Esc never reaches the modal it is drawn in (Dialog reads a key already taken as not a close).
        event.preventDefault()
        event.stopPropagation()
        onDismiss()
      }}
    >
      <span className={styles.glyph} aria-hidden="true">{GLYPH[toast.tone]}</span>
      <span className={styles.text} dir="auto" data-toast-text>{text}</span>
      {action !== undefined && (
        <Button size="sm" variant="ghost" data-toast-action onClick={() => { action.onPress(); onDismiss() }}>
          {action.label}
        </Button>
      )}
      <button type="button" className={styles.close} aria-label={words.close} title={words.close} data-toast-close onClick={onDismiss}>
        ×
      </button>
    </div>
  )
}
