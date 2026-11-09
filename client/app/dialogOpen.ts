import { useSyncExternalStore } from 'react'

/**
 * **Whether a dialog of the journal is open** — every one is a native `<dialog>` (DS §3 Dialog), so the DOM answers for
 * them all, whoever opened it. It is MENTOR-1B's reading of **order entry** (D-921): every order he enters here is a
 * dialog — the #plan form, the #trade form, «ارسال», the calculator (`order-entry.test.ts` holds the four). MetaTrader's
 * own order window it cannot see. Read by the tips' presence and by the context questions' offer (SMB7-B, S5).
 */
export function isDialogOpen(root: Pick<Document, 'querySelector'>): boolean {
  return root.querySelector('dialog[open]') !== null
}

const subscribe = (onChange: () => void): (() => void) => {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
  return () => { observer.disconnect() }
}

/** The same, as a value that follows the page — false where there is no page (a static render). */
export function useDialogOpen(): boolean {
  return useSyncExternalStore(subscribe, () => isDialogOpen(document), () => false)
}
