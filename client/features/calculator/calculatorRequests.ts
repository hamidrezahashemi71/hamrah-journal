import { createContext, useContext, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

/**
 * **The sidebar's "Position size" press, carried to the page that owns the calculator** (UX-1 item 4, D-367).
 *
 * The calculator sizes against one account's balance and rules, so `MonthPage` owns it — the toolbar button and `C`
 * open it there. The sidebar is outside that page; each of its presses is a new count in this context, and a count the
 * page has not seen opens the calculator. A context rather than a prop through `App`, so the page that opens it reads
 * one hook instead of growing a prop and an effect (`shared/file-length.test.ts`).
 */
export const CalculatorRequests = createContext(0)

/** `useState(false)` for "is the calculator open", which also opens on a sidebar press. */
export function useCalculatorOpen(): [boolean, Dispatch<SetStateAction<boolean>>] {
  const requests = useContext(CalculatorRequests)
  const [open, setOpen] = useState(false)
  const seen = useRef(requests)
  useEffect(() => {
    if (requests === seen.current) return
    seen.current = requests
    setOpen(true)
  }, [requests])
  return [open, setOpen]
}
