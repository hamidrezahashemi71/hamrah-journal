import { Button } from '../design/index.ts'

/**
 * **«بارگذاری دوباره»** (WRAP-1 item 5, owner's brief 2026-10-14) — beside the theme and the language, in every
 * toolbar: one press reads everything again, by reloading the page. After the server is rebuilt and restarted, this
 * is how the page picks up the new build without hunting for the browser's own button. A draft being written survives
 * it, as it survives any reload (UX rule 4, D-065).
 *
 * An arrow drawn here, stroked in `currentColor`, for `ThemeIcon`'s reason: no icon dependency.
 */
export function ReloadButton({ label }: { label: string }) {
  return (
    <Button size="sm" variant="ghost" aria-label={label} title={label} data-reload onClick={() => { window.location.reload() }}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 12a8 8 0 1 1-2.34-5.66" />
        <path d="M20 4v5h-5" />
      </svg>
    </Button>
  )
}
