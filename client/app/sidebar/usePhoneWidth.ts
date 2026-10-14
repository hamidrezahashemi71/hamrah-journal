import { useEffect, useState } from 'react'

/**
 * **Phone width** — below 40rem (640px), where the sidebar is a drawer over the page rather than a column beside it
 * (WRAP-1 item 6, owner's brief 2026-10-14). Kept in step with `Sidebar.module.css`'s media query, which lays it out:
 * this only decides how it opens and closes there.
 */
export const PHONE_WIDTH_QUERY = '(max-width: 40rem)'

export function usePhoneWidth(): boolean {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_WIDTH_QUERY).matches)

  useEffect(() => {
    const query = window.matchMedia(PHONE_WIDTH_QUERY)
    const follow = (event: MediaQueryListEvent): void => { setPhone(event.matches) }
    query.addEventListener('change', follow)
    return () => { query.removeEventListener('change', follow) }
  }, [])

  return phone
}
