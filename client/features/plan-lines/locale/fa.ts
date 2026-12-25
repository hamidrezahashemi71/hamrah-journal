import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §118, APPROVED 2026-11-12 (D-963) — «نمایش روی چارت» is the owner's own label (his brief of 2026-11-10); Q1: the failure line keeps ★'s shape.
 * §142, APPROVED 2026-11-22 (UX-11 item 3, D-1067; his Q1 «بخشی», Q2 «چارت», as proposed): «بخشی», the panel's «چارت»
 * row and its three switches — the lines named as the panel's own figures above them name their prices
 * (`cards/risk/locale` `position`).
 */
const words: Words<typeof en> = {
  show: 'نمایش روی چارت',
  on: 'روشن', // §129, PROPOSED
  off: 'خاموش',
  partly: (drawn) => `بخشی: ${drawn}`, // §142 Q1, APPROVED
  nothingDrawn: 'روشن، ولی هیچ خطی از آن کشیده نمی‌شود', // §142, APPROVED
  error: 'نمایش روی چارت ذخیره نشد.',
  line: { entry: 'قیمت ورود', stop: 'حد ضرر', target: 'حد سود' },
  panel: {
    chart: 'چارت', // §142 Q2, APPROVED
    group: 'خط‌های روی چارت',
    lineOn: { entry: 'خط قیمت ورود روی چارت', stop: 'خط حد ضرر روی چارت', target: 'خط حد سود روی چارت' },
  },
  reason: {
    longLabel: (max) => `معنا بیش از ${max} نویسه است`, // §157 row 37, APPROVED 2026-12-03 (CHART-1)
    heading: 'سرخط — قیمتی ندارد', // §157 rows 5–9, APPROVED 2026-12-03 03:01
    noPrice: 'اول خط قیمتی نیست',
    finer: (symbol, decimals) => `ریزتر از ${decimals} رقم اعشار ${symbol}`,
    sameEdges: 'دو قیمت بازه یکی است',
    tooMany: (max) => `امروز برای این نماد بیش از ${max} سطح`,
  },
  tabs: { plans: 'پلن‌ها', levels: 'سطوح', indicator: 'اندیکاتور' }, // §157 row 1
  levels: {
    box: 'سطوح — بنویسید یا بچسبانید: یک قیمت یا یک بازه، سپس معنایش', // §157 rows 2–4 (row 4 in Claude's words, his word), 10–18
    keys: 'Enter روی چارت می‌گذارد · Shift+Enter خط تازه',
    unread: (n) => `${String(n)} خط خوانده نشد — همین‌جا درست کنید، بعد Enter`,
    saved: (n, symbol) => `${String(n)} سطح برای ${symbol} ذخیره شد`, // §182 row 12, PROPOSED 2026-12-25
    onChart: (n) => `روی چارت (${String(n)})`,
    drawn: (n, total, age) => `کشیده‌شده ${String(n)} از ${String(total)} · ${age} پیش`,
    removeAll: 'برداشتن همه',
    removeOne: (price) => `برداشتن ${price}`,
    removed: (n) => `${String(n)} سطح برداشته شد`,
    undo: 'واگرد',
    keep: 'بعد از امروز بماند',
    kept: 'ماندگار',
    empty: 'امروز سطحی نیست. سطح‌هایتان را اینجا بچسبانید — هر خط یک قیمت یا بازه و معنایش.',
    notSaved: 'سطوح ذخیره نشد — هنوز در کادر هست.',
    notRunning: (last) => `HamrahPrep روی چارت‌های این حساب دیده نمی‌شود (آخرین بار ${last}) — سطوح نگه داشته می‌شوند و وقتی اجرا شود کشیده می‌شوند.`,
    symbol: 'نماد', // §158 row 4, APPROVED by the owner 2026-12-03 as proposed
  },
  kind: { none: 'سطح', resistance: 'مقاومت', support: 'حمایت', zone: 'ناحیه', note: 'یادداشت' }, // §157 row 15
  ind: {
    charts: 'روی چارت‌ها', // §157 rows 19–23, 29, APPROVED 2026-12-03 03:01
    row: (symbol, timeframe, version, age) => `${symbol} ${timeframe} · ${version} · ${age} پیش`,
    silent: (age) => `${age} است جواب نمی‌دهد`,
    stopped: (at) => `برداشته شد ${at}`,
    notSeen: 'HamrahPrep 1.03 هنوز روی چارت‌های این حساب اجرا نشده — کلیدهایش وقتی اجرا شود اینجا می‌آیند.',
    fromInput: 'طبق ورودی اندیکاتور',
    reset: 'برگشت به ورودی‌های اندیکاتور',
    shows: 'روی چارت',
    colours: 'رنگ‌ها',
    notSaved: 'تنظیم ذخیره نشد — همان‌طور که بود ماند.',
  },
  item: {
    day_hl: 'سقف و کف امروز (زنده)', // §157 rows 24–27 (row 26 in Claude's words, his word)
    plans: 'خطوط پلن‌ها',
    levels: 'سطوح من',
    corner: 'برچسب گوشه',
    level_text: 'متن سطح روی چارت',
    level_text_typed: 'همان‌طور که نوشتم',
    level_text_price: 'فقط قیمت',
    alert_near: 'هشدار نزدیک سطح پرپ',
    alert_atr5_h: 'فاصله × ATR(14, M5)',
  },
}

export default words
