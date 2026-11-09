import type { ReactNode } from 'react'

/** «وضعیت روز» (UX-6A item 1, D-809) — `FARSI_COPY_REVIEW.md` §94. */
const en = {
  title: 'Day status',
  contextUnset: 'Structure —',
  tomorrow: { yes: 'Tomorrow: yes', at_risk: 'Tomorrow: at risk', no: 'Tomorrow: no', unknown: 'Tomorrow: ?', none: 'Tomorrow: —' },
  news: {
    ahead: (minutes: number): ReactNode => `News in ${String(minutes)} min`,
    window: 'News: in the window',
    none: 'No news',
    unknown: 'News: ?',
  },
}

export default en
