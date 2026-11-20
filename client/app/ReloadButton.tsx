import { Icon } from '../design/icons/index.ts'
import { Button } from '../design/index.ts'

/**
 * **«بارگذاری دوباره»** (WRAP-1 item 5, owner's brief 2026-10-14) — beside the theme and the language, in every
 * toolbar: one press reads everything again, by reloading the page. After the server is rebuilt and restarted, this
 * is how the page picks up the new build without hunting for the browser's own button. A draft being written survives
 * it, as it survives any reload (UX rule 4, D-065).
 *
 * The pack's arrow turning back on itself (`design/icons`, ICON-1), stroked in `currentColor`.
 */
export function ReloadButton({ label }: { label: string }) {
  return (
    <Button size="sm" variant="ghost" aria-label={label} title={label} data-reload onClick={() => { window.location.reload() }}>
      <Icon name="reload" size="bar" />
    </Button>
  )
}
