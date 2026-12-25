import type { IconDrawing } from './frames.ts'
import { drawing as activity } from './drawings/activity.tsx'
import { drawing as archive } from './drawings/archive.tsx'
import { drawing as arrowToBar } from './drawings/arrowToBar.tsx'
import { drawing as back } from './drawings/back.tsx'
import { drawing as balloon16 } from './drawings/balloon16.tsx'
import { drawing as bang16 } from './drawings/bang16.tsx'
import { drawing as batteryLow } from './drawings/batteryLow.tsx'
import { drawing as bell } from './drawings/bell.tsx'
import { drawing as bell16 } from './drawings/bell16.tsx'
import { drawing as book16 } from './drawings/book16.tsx'
import { drawing as bookmark } from './drawings/bookmark.tsx'
import { drawing as box16 } from './drawings/box16.tsx'
import { drawing as calculator } from './drawings/calculator.tsx'
import { drawing as candles } from './drawings/candles.tsx'
import { drawing as chart } from './drawings/chart.tsx'
import { drawing as chaseUp } from './drawings/chaseUp.tsx'
import { drawing as chatBubble } from './drawings/chatBubble.tsx'
import { drawing as chevron } from './drawings/chevron.tsx'
import { drawing as circleAlert } from './drawings/circleAlert.tsx'
import { drawing as clock } from './drawings/clock.tsx'
import { drawing as compact } from './drawings/compact.tsx'
import { drawing as copy } from './drawings/copy.tsx'
import { drawing as copy16 } from './drawings/copy16.tsx'
import { drawing as dayGrid } from './drawings/dayGrid.tsx'
import { drawing as databaseBackup } from './drawings/databaseBackup.tsx'
import { drawing as del } from './drawings/delete.tsx'
import { drawing as delete16 } from './drawings/delete16.tsx'
import { drawing as detach } from './drawings/detach.tsx'
import { drawing as dislike } from './drawings/dislike.tsx'
import { drawing as edit } from './drawings/edit.tsx'
import { drawing as expand } from './drawings/expand.tsx'
import { drawing as faceFlat } from './drawings/faceFlat.tsx'
import { drawing as fastForward } from './drawings/fastForward.tsx'
import { drawing as filter } from './drawings/filter.tsx'
import { drawing as flag } from './drawings/flag.tsx'
import { drawing as flame } from './drawings/flame.tsx'
import { drawing as foldAll } from './drawings/foldAll.tsx'
import { drawing as gear } from './drawings/gear.tsx'
import { drawing as halfCircle } from './drawings/halfCircle.tsx'
import { drawing as hide } from './drawings/hide.tsx'
import { drawing as hideTwin } from './drawings/hideTwin.tsx'
import { drawing as hourglass } from './drawings/hourglass.tsx'
import { drawing as info16 } from './drawings/info16.tsx'
import { drawing as ledger16 } from './drawings/ledger16.tsx'
import { drawing as levelDown } from './drawings/levelDown.tsx'
import { drawing as like } from './drawings/like.tsx'
import { drawing as links16 } from './drawings/links16.tsx'
import { drawing as listLines } from './drawings/listLines.tsx'
import { drawing as monitor } from './drawings/monitor.tsx'
import { drawing as moved } from './drawings/moved.tsx'
import { drawing as moon } from './drawings/moon.tsx'
import { drawing as mousePointerClick } from './drawings/mousePointerClick.tsx'
import { drawing as newestFirst } from './drawings/newestFirst.tsx'
import { drawing as oldestFirst } from './drawings/oldestFirst.tsx'
import { drawing as paste16 } from './drawings/paste16.tsx'
import { drawing as pause } from './drawings/pause.tsx'
import { drawing as play } from './drawings/play.tsx'
import { drawing as play16 } from './drawings/play16.tsx'
import { drawing as questionCircle } from './drawings/questionCircle.tsx'
import { drawing as reload } from './drawings/reload.tsx'
import { drawing as rocket } from './drawings/rocket.tsx'
import { drawing as search } from './drawings/search.tsx'
import { drawing as shieldCheck } from './drawings/shieldCheck.tsx'
import { drawing as show } from './drawings/show.tsx'
import { drawing as showTwin } from './drawings/showTwin.tsx'
import { drawing as square } from './drawings/square.tsx'
import { drawing as stop } from './drawings/stop.tsx'
import { drawing as sun } from './drawings/sun.tsx'
import { drawing as sync } from './drawings/sync.tsx'
import { drawing as tack } from './drawings/tack.tsx'
import { drawing as target } from './drawings/target.tsx'
import { drawing as tick16 } from './drawings/tick16.tsx'
import { drawing as trend } from './drawings/trend.tsx'
import { drawing as unfoldAll } from './drawings/unfoldAll.tsx'
import { drawing as unplug } from './drawings/unplug.tsx'
import { drawing as volume2 } from './drawings/volume2.tsx'
import { drawing as volumeX } from './drawings/volumeX.tsx'
import { drawing as warning } from './drawings/warning.tsx'
import { drawing as zap } from './drawings/zap.tsx'

/**
 * **The pack's names** (ICON-1, D-1049) — one per file under `drawings/`, the file named as the icon (`registry.test.ts`
 * holds the two equal). A name says what is drawn, except the shelf's seventeen, which keep the names their buttons
 * already carry as `data-icon` (`edit`, `delete`, `filter` …). A new icon: its file, its line here, and the gallery
 * (`#/dev/icons`) shows it; UI_DESIGN_SYSTEM §3 «Icon» says how it is drawn.
 */
export const ICONS = {
  edit,
  delete: del,
  show,
  hide,
  copy,
  detach,
  like,
  dislike,
  filter,
  foldAll,
  unfoldAll,
  compact,
  sync,
  newestFirst,
  oldestFirst,
  back,
  rocket,
  chart,
  moon,
  sun,
  candles,
  ledger16,
  links16,
  balloon16,
  bell16,
  book16,
  box16,
  play16,
  arrowToBar,
  halfCircle,
  square,
  levelDown,
  flag,
  target,
  shieldCheck,
  fastForward,
  questionCircle,
  chaseUp,
  flame,
  batteryLow,
  faceFlat,
  expand,
  reload,
  chatBubble,
  bell,
  warning,
  listLines,
  clock,
  chevron,
  trend,
  hourglass,
  copy16,
  tick16,
  bang16,
  paste16,
  delete16,
  info16,
  showTwin,
  hideTwin,
  // The sidebar's tools, the archive and the reminders' «!» (UX-11 items 24–26, D-1069): paths copied from Lucide (ISC,
  // `LUCIDE_LICENSE` beside this file), drawn on the standard frame.
  monitor,
  calculator,
  databaseBackup,
  gear,
  archive,
  circleAlert,
  // «از پنجره» in a card form's image box (SHOT-1 part A, D-1083): Lucide again, unchanged.
  mousePointerClick,
  // A voice on and off — the `Speaker`'s two faces, every notice's and sound's switch (DESK-NOTIFY-1, D-1096): Lucide, unchanged.
  volume2,
  volumeX,
  // «سنجاق», beside ★ and at the day's top (DAY-PIN-1, D-1118): Lucide `pin`, unchanged, under the code's own word.
  tack,
  // «مکث» and the day's stop, side by side at the end of «وضعیت روز»'s strip (PAUSE-1, D-1122): Lucide `pause` and `play`,
  // unchanged; `stop`, a filled square, drawn here.
  pause,
  play,
  stop,
  // «بعد از امروز بماند» on a chart level of his (CHART-1, D-1133): Lucide `bookmark`, unchanged — never "pin", the plans panel's word.
  bookmark,
  // A #trade's live sign in its kind's chip (UX-13 item 3, D-1165): Lucide `activity` — open in MetaTrader now — and
  // `unplug` — its state cannot be told; both unchanged.
  activity,
  unplug,
  // «جست‌وجو», first in the top bar (SEARCH-1 D8, D-1177): Lucide `search`, unchanged.
  search,
  // A card he moved in its day's list, beside its time (FEED-MOVE-1, D-1184): Lucide `arrow-up-down`, unchanged, under the code's own word.
  moved,
  // «پلن سریع», beside its kind in the day's bar (FAST-PLAN-1, D-1213): Lucide `zap`, unchanged.
  zap,
  // «نقشهٔ عملکرد», at the month's row (HEATMAP-1, D-1233): drawn here.
  dayGrid,
} as const satisfies Readonly<Record<string, IconDrawing>>

export type IconName = keyof typeof ICONS

/** Every name, in the registry's order — the gallery's and the tests' list. */
export const ICON_NAMES = Object.keys(ICONS) as readonly IconName[]
