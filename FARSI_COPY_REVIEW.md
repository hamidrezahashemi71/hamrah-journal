# متن فارسی برنامه — تأییدشده

**Every word the app shows, in English and in Farsi, one screen at a time. Approved by the owner on
2026-09-15** (decision D-162). Session 12b-2 puts this into the code exactly as written here.

- **Figures are placeholders.** `2.00`, `4402.00` and `14:30` show where a number sits. Digits stay Latin
  everywhere, as in MetaTrader.
- **A new string written after this date** is added here for the owner's ruling before it gets a Farsi text.

## Rulings

| # | Question | Ruling |
|---|---|---|
| R1 | Tone | Polite: `کنید` |
| R2 | Gregorian month names | **Latin**: `15 Sep`, `September 2026`. Jalali, when it comes (12c), is written in Persian words with Latin digits, so the pair reads `15 Sep · 24 شهریور` and the two calendars are told apart at a glance, with no label (D-161) |
| R3 | Direction | `خرید` / `فروش` |
| R4 | Account type | **Latin**: `Demo` / `Live` / `Prop` |
| R5 | After a size | `لات` |
| R6 | Paste | `پیست` |
| R7 | The app's name in the browser tab | `همراه` (the name only) |
| R8 | The note box on #analysis and #result, "Entry" in English | `متن` |
| R9 | "Keep it" on the delete dialogs | `نگه‌داشتن` |
| R10 | Deleting an account that has cards and no images — a case this list did not have (12b-3 planning) | `این کار 12 کارت را حذف می‌کند؛ تصویری ندارد.` — the shape of the card correction; English unchanged |

## Stays English, on purpose

- **Hashtags**: `#analysis` `#plan` `#trade` `#result` `#note`.
- **Symbols and codes**: `XAUUSD`, currency codes such as `USD`, `R:R`, `HH:MM`, and the keys `Ctrl`, `V`,
  `N`, `C`. **`AI`**, on the author badge and in the author select, by the owner's ruling of 2026-10-12 (§50).
- **Gregorian month names and account types**: by R2 and R4.
- **Anything the owner typed**: card notes, account and broker names.
- **Refusals written by the server**: an image that is too large, a damaged backup, a stop on the wrong side
  of the entry, and similar (D-159).

---

## 1. Month page

| key | where | English | Farsi | note |
|---|---|---|---|---|
| `journal.toolbar.positionSize` | toolbar button | Position size | محاسبهٔ حجم | opens the calculator |
| `journal.toolbar.accounts` | toolbar button | Accounts | حساب‌ها | |
| `journal.header.previousMonth` | ← button, read aloud | Previous month | ماه قبل | |
| `journal.header.nextMonth` | → button, read aloud | Next month | ماه بعد | |
| `journal.header.today` | header button | Today | امروز | |
| `journal.header.balance` | header | Balance | موجودی | |
| `journal.header.unavailable` | header, when the balance fails | Unavailable | در دسترس نیست | |
| `journal.month.label` | header | September 2026 | September 2026 | R2 — same in both |
| `journal.day.short` | card row, open plans | 10 Sep | 10 Sep | R2 — same in both |
| `journal.month.jalali` | header, after the month (13a) | September 2026 · شهریور–مهر 1405 | September 2026 · شهریور–مهر 1405 | R2 — same in both; across Nowruz both years: `اسفند 1404–فروردین 1405` |
| `journal.day.caption` | above the selected day's cards (13a) | 2 Sep · 11 شهریور | 2 Sep · 11 شهریور | R2 — same in both |
| Jalali month names | inside the two rows above (13a) | — | فروردین · اردیبهشت · خرداد · تیر · مرداد · شهریور · مهر · آبان · آذر · دی · بهمن · اسفند | listed in 13a's plan and approved with it; data in `jalali.ts`, not locale words (D-162) |
| `journal.days.label` | day strip, read aloud | Days | روزها | |
| `journal.days.tab` | each day, read aloud | 9 Sep, 1 card · 9 Sep, 3 cards | 9 Sep، 1 کارت · 9 Sep، 3 کارت | no plural after a number |
| `journal.page.emptyMonth` | no day selected, empty month | Nothing logged in September 2026 yet. Pick a day to start. | در September 2026 هنوز چیزی ثبت نشده. برای شروع یک روز را انتخاب کنید. | |
| `journal.page.monthCount` | no day selected | 12 cards this month. Pick a day. | 12 کارت در این ماه. یک روز را انتخاب کنید. | |
| `journal.page.emptyDay` | empty day | Nothing logged on this day yet. Start with a card. | برای این روز هنوز چیزی ثبت نشده. با یک کارت شروع کنید. | |
| `common.loading` | many places | Loading… | در حال بارگذاری… | |
| `common.tryAgain` | beside any failure | Try again | دوباره امتحان کنید | |
| `journal.unavailable.title` | account failed to open | Could not open this account | این حساب باز نشد | |
| `common.backToAccounts` | same screen, and "Not found" | Back to accounts | بازگشت به حساب‌ها | |
| `app.notFound.title` | wrong address | Not found | پیدا نشد | |
| `app.notFound.body` | wrong address | That address does not point anywhere in this journal. | این نشانی به جایی در این ژورنال نمی‌رسد. | |
| `app.title` | browser tab | hamrah journal | همراه | R7 |

## 2. New card picker and card rows

| key | where | English | Farsi | note |
|---|---|---|---|---|
| `cards.picker.new` | before the hashtags | New | جدید | |
| `cards.picker.shortcut` | each hashtag button, read aloud | #plan, shortcut 2 | #plan، میانبر 2 | |
| `cards.actions.edit` | card row | Edit | ویرایش | |
| `cards.actions.delete` | card row | Delete | حذف | |

### Kind names — used inside the sentences below

| key | English | Farsi |
|---|---|---|
| `kinds.analysis.label` | Analysis | تحلیل |
| `kinds.plan.label` | Plan | پلن |
| `kinds.trade.label` | Trade | معامله |
| `kinds.result.label` | Result | نتیجه |
| `kinds.note.label` | Note | یادداشت |

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `kinds.newTitle` | form title, new card | New plan | پلن جدید |
| `kinds.editTitle` | form title, editing | Edit plan | ویرایش پلن |
| `kinds.recordTitle` | form title, a trade from a plan | Record the trade | ثبت معامله |
| `kinds.add` | form save button, new card | Add Plan | افزودن پلن |
| `kinds.record` | button on a plan row and in open plans | Record the trade | ثبت معامله |
| `kinds.deleteTitle` | delete dialog title | Delete this plan? | این پلن حذف شود؟ |

## 3. Card form — every kind

| key | where | English | Farsi | note |
|---|---|---|---|---|
| `cards.form.cancel` | form | Cancel | انصراف | |
| `cards.form.saving` | save button while saving | Saving… | در حال ذخیره… | |
| `cards.form.saveChanges` | save button, editing | Save changes | ذخیرهٔ تغییرات | |
| `cards.form.saveError` | form, save failed | Could not save the card. | کارت ذخیره نشد. | |
| `cards.when.day` | label | Day | روز | |
| `cards.when.dayHint` | under Day | Which tab it is filed under. | زیر کدام روز ثبت شود. | |
| `cards.when.happenedOn` | label, editing only | Happened on | زمان وقوع | an instant, not a date — the day/occurred_at distinction of ARCHITECTURE.md §6 |
| `cards.when.happenedOnHint` | under it | When it actually happened. This is what orders it and moves the balance. | زمانی که واقعاً اتفاق افتاد. ترتیب کارت‌ها و تغییر موجودی بر همین اساس است. | |
| `cards.when.time` | label | Time | ساعت | |
| `cards.when.timeHint` | under Time | 24-hour, e.g. 14:30 | 24 ساعته، مثلاً 14:30 | |
| `cards.when.timeError` | under Time | Enter a time as HH:MM. | ساعت را به شکل HH:MM وارد کنید. | |
| `cards.when.timeErrorGot` | under Time | Enter a time as HH:MM — got "7:5". | ساعت را به شکل HH:MM وارد کنید — «7:5» وارد شده. | |
| `cards.fields.entry` | body label, #analysis and #result | Entry | متن | R8 |
| `cards.fields.note` | body label, #note | Note | یادداشت | |
| `cards.fields.notes` | body label, #plan and #trade | Notes | توضیحات | |
| `cards.fields.timeframe` | label | Timeframe | تایم‌فریم | |
| `cards.fields.moneyHint` | under Profit, Loss, Account size | Up to two decimals, e.g. 125.50 | حداکثر دو رقم اعشار، مثلاً 125.50 | |

### Drafts

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `cards.draft.offered` | top of the form | You have an unsaved draft from 14:30, written before this card changed somewhere else. Showing the saved card. | یک پیش‌نویس ذخیره‌نشده از ساعت 14:30 دارید که پیش از تغییر این کارت در جای دیگر نوشته شده. کارت ذخیره‌شده نمایش داده می‌شود. |
| `cards.draft.useMine` | button | Use my draft | استفاده از پیش‌نویس |
| `cards.draft.discard` | button | Discard it | حذف پیش‌نویس |
| `cards.draft.restored` | top of the form | Restored what you had unsaved at 14:30. | آنچه ساعت 14:30 ذخیره نشده بود برگردانده شد. |
| `cards.draft.dismiss` | button | Dismiss | بستن |
| `cards.draft.lostOne` | top of the form | One screenshot was not saved with this draft — paste it again. | یک اسکرین‌شات همراه این پیش‌نویس ذخیره نشد — دوباره پیستش کنید. |
| `cards.draft.lostMany` | top of the form | 3 screenshots were not saved with this draft — paste them again. | 3 اسکرین‌شات همراه این پیش‌نویس ذخیره نشد — دوباره پیستشان کنید. |

## 4. #plan and #trade — position, risk, and the warnings

### The warnings

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `risk.advice.rrUnder` | #plan, beside R:R | Under your 2.00 minimum. Target 4402.00 reaches it. | کمتر از حداقل R:R شما (2.00). حد سود 4402.00 به آن می‌رسد. |
| `risk.advice.rrUnder` (no target) | #plan, beside R:R | Under your 2.00 minimum. | کمتر از حداقل R:R شما (2.00). |
| `risk.advice.riskOver` | #plan, beside Risk | Over your 1.00% limit. 1.00 lot keeps within it. | بیشتر از سقف ریسک شما (1.00%). با 1.00 لات در محدوده می‌مانید. |
| `risk.advice.riskOver` (no size fits) | #plan, beside Risk | Over your 1.00% limit. No lot size keeps within it at this stop. | بیشتر از سقف ریسک شما (1.00%). با این حد ضرر هیچ حجمی در محدوده نمی‌ماند. |
| `risk.mark.rrUnder` | #trade, beside R:R | under 2.00 min | زیر حداقل 2.00 |
| `risk.mark.riskOver` | #trade, beside Risk | over 1.00% max | بالای سقف 1.00% |
| `risk.refusal.noStop` | read-out | The stop is at the entry, so there is no risk to size against. | حد ضرر روی قیمت ورود است، پس ریسکی برای محاسبهٔ حجم وجود ندارد. |
| `risk.refusal.belowMinLot` | read-out | Even the smallest lot risks more than that, so this trade cannot be taken at this risk. | حتی کمترین حجم هم بیش از این ریسک دارد، پس این معامله با این ریسک ممکن نیست. |

### Boxes and labels

| key | where | English | Farsi | note |
|---|---|---|---|---|
| `risk.position.legend` | group title | Position | پوزیشن | |
| `risk.position.entry` | label | Entry | قیمت ورود | |
| `risk.position.stop` | label | Stop | حد ضرر | |
| `risk.position.target` | label | Target | حد سود | |
| `risk.symbol` | label | Symbol | نماد | |
| `risk.direction` | label | Direction | جهت | |
| `risk.direction.long` | option, and card row | Long | خرید | R3 |
| `risk.direction.short` | option, and card row | Short | فروش | R3 |
| `risk.pct` | label | Risk % | ریسک % | |
| `risk.amount` | label | Risk amount | مبلغ ریسک | |
| `risk.volume` | label | Volume (lots) | حجم (لات) | R5 |
| `risk.volume.default` | label, where no other is given | Volume | حجم | |
| `risk.plan.legend` | #plan group title | Risk and size | ریسک و حجم | |
| `risk.trade.legend` | #trade group title | Size and risk | حجم و ریسک | |
| `risk.hint.ofBalance` | under Risk %, #plan | Of the balance | از موجودی | |
| `risk.hint.inMoney` | under Risk amount | Or say it in money | یا به مبلغ بنویسید | |
| `risk.hint.computed` | under Volume, #plan | Computed | محاسبه‌شده | |
| `risk.hint.sent` | under Volume, #trade | What was sent | حجمی که ارسال شد | |
| `risk.readout.risk` | read-out and card row | Risk | ریسک | |
| `risk.readout.size` | read-out and card row | Size | حجم | |
| `risk.readout.lots` | read-out value | 0.08 lot | 0.08 لات | R5 |
| `risk.noInstruments` | form | No instruments are set up, so a position cannot be priced. The rest of the card still saves. | هیچ نمادی تعریف نشده، پس پوزیشن قیمت‌گذاری نمی‌شود. بقیهٔ کارت ذخیره می‌شود. | |
| `risk.noBalance` | form | The account balance has not loaded, so a risk percentage and a size cannot be worked out yet. Everything else on this card still saves. | موجودی حساب هنوز بارگذاری نشده، پس درصد ریسک و حجم هنوز محاسبه نمی‌شود. بقیهٔ این کارت ذخیره می‌شود. | |
| `risk.blankRisk` | under Risk %, on save | Enter the risk as a percentage — an empty box would be saved as 0%. | ریسک را به درصد وارد کنید — خانهٔ خالی 0% ذخیره می‌شود. | |
| `risk.summary.side` | card row | XAUUSD Short | XAUUSD فروش | R3 |

### A box that will not read, on save

| key | where | English today (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `refuse.price.precision` | under Entry, Stop, Target | this instrument is quoted to 2 decimal places: 4408.253 | قیمت این نماد 2 رقم اعشار دارد: 4408.253 |
| `refuse.price.notNumber` | same | not a price: 44o8 | قیمت معتبر نیست: 44o8 |
| `refuse.volume.precision` | under Volume | a volume here has 2 decimal places: 0.083 | حجم اینجا 2 رقم اعشار دارد: 0.083 |
| `refuse.volume.notNumber` | under Volume | not a volume: abc | حجم معتبر نیست: abc |
| `refuse.percentage.precision` | under Risk % | a percentage here has 2 decimal places: 1.005 | درصد اینجا 2 رقم اعشار دارد: 1.005 |
| `refuse.percentage.notNumber` | under Risk % | not a percentage: abc | درصد معتبر نیست: abc |
| `refuse.tooLarge` | any number box | price is too large to hold exactly: 99999999999999 | این عدد برای ثبت دقیق بیش از حد بزرگ است: 99999999999999 |

## 5. #result

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `result.profit` | label | Profit | سود |
| `result.loss` | label | Loss | ضرر |
| `refuse.money.precision` | under Profit or Loss | money has at most two decimal places: 12.505 | مبلغ حداکثر دو رقم اعشار دارد: 12.505 |
| `refuse.money.notNumber` | under Profit or Loss | Not a money value: abc | این مبلغ معتبر نیست: abc |

## 6. Screenshots and the viewer

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `images.drop.hint` | top of the image area | Paste a screenshot with Ctrl+V, or drop one here. | اسکرین‌شات را با Ctrl+V پیست کنید، یا اینجا رها کنید. |
| `images.drop.add` | button | Add image | افزودن تصویر |
| `images.strip.adding` | while a pasted image is prepared | Adding… | در حال افزودن… |
| `images.strip.position` | read aloud | 1 of 3 | 1 از 3 |
| `images.strip.alt` | thumbnail, read aloud | Screenshot 1 of 3 | اسکرین‌شات 1 از 3 |
| `images.strip.earlier` | ← button, read aloud | Move screenshot 1 of 3 earlier | انتقال اسکرین‌شات 1 از 3 به قبل |
| `images.strip.later` | → button, read aloud | Move screenshot 1 of 3 later | انتقال اسکرین‌شات 1 از 3 به بعد |
| `images.strip.remove` | × button, read aloud | Remove screenshot 1 of 3 | حذف اسکرین‌شات 1 از 3 |
| `images.card.open` | thumbnail on a card, read aloud | Open screenshot 1 of 2 | باز کردن اسکرین‌شات 1 از 2 |
| `images.viewer.title` | viewer | Screenshot 1 of 3 | اسکرین‌شات 1 از 3 |
| `images.viewer.previous` | viewer button | Previous | قبلی |
| `images.viewer.next` | viewer button | Next | بعدی |
| `images.viewer.close` | viewer button | Close | بستن |
| `images.notice.notAnImage` | after a paste | That was not an image, so nothing was added. Screenshots only — PNG, JPEG, WebP or GIF. | این تصویر نبود، پس چیزی اضافه نشد. فقط اسکرین‌شات — PNG، JPEG، WebP یا GIF. |
| `images.notice.stillSaving` | after a paste during a save | The card is saving, so that screenshot was not added. Add it again once it has saved. | کارت در حال ذخیره است، پس آن اسکرین‌شات اضافه نشد. بعد از ذخیره دوباره اضافه‌اش کنید. |
| `images.notice.stillAdding` | on save | A screenshot is still being added. | یک اسکرین‌شات هنوز در حال افزودن است. |
| `images.error.attach` | on save | Could not attach that image. | آن تصویر پیوست نشد. |

## 7. Calculator (key C)

| key | where | English | Farsi | note |
|---|---|---|---|---|
| `calculator.title` | dialog title | Position size | محاسبهٔ حجم | same as the toolbar button |
| `calculator.close` | button | Close | بستن | |
| `calculator.note` | top | Nothing here is saved. Closing clears it. | چیزی اینجا ذخیره نمی‌شود. با بستن پاک می‌شود. | |
| `calculator.accountSize` | label | Account size | اندازهٔ حساب | |
| `calculator.hint.ofAccount` | under Risk % | Of the account | از حساب | |
| `calculator.accountSizeError` | under Account size | Enter the account size as an amount above zero, e.g. 10000.00. | اندازهٔ حساب را به مبلغی بیشتر از صفر وارد کنید، مثلاً 10000.00. | |

The other boxes and hints are the ones in section 4.

## 8. Open plans

| key | where | English | Farsi |
|---|---|---|---|
| `openPlans.heading` | strip title | Open plans | پلن‌های باز |
| `openPlans.empty` | empty strip | Nothing open. A plan stays here until a trade is recorded from it. | پلن بازی نیست. هر پلن تا وقتی معامله‌ای از آن ثبت نشود اینجا می‌ماند. |

## 9. Delete dialogs

| key | where | English (on a sample) | Farsi (on a sample) | note |
|---|---|---|---|---|
| `delete.keep` | button | Keep it | نگه‌داشتن | R9 |
| `delete.deleting` | button while deleting | Deleting… | در حال حذف… | |
| `delete.counting` | while counting | Counting what this would remove… | در حال شمارش آنچه حذف می‌شود… | |
| `delete.cannotUndo` | warning | This cannot be undone. | این کار برگشت‌پذیر نیست. | |
| `delete.countError` | if counting fails | Could not count what this would remove: ‹error› | شمارش آنچه حذف می‌شود ممکن نشد: ‹خطا› | |
| `delete.card.button` | button | Delete card | حذف کارت | |
| `delete.card.body` | body | This deletes the card and 2 images, including the image files on disk. | این کار کارت و 2 تصویر را، همراه با فایل تصویرها روی دیسک، حذف می‌کند. | |
| `delete.card.body` (no images) | body | **This deletes the card. It has no images.** | این کار کارت را حذف می‌کند؛ تصویری ندارد. | **English changed to match the Farsi** (owner's correction, D-162). Today it reads "This deletes the card and no images, including the image files on disk." |
| `delete.card.error` | on failure | Could not delete the card. | کارت حذف نشد. | |
| `delete.account.title` | title | Delete ‹name›? | ‹name› حذف شود؟ | |
| `delete.account.button` | button | Delete account | حذف حساب | |
| `delete.account.body` | body | This deletes 12 cards and 4 images, including the image files on disk. | این کار 12 کارت و 4 تصویر را، همراه با فایل تصویرها روی دیسک، حذف می‌کند. | |
| `delete.account.body` (cards, no images) | body | This deletes 12 cards and no images, including the image files on disk. | این کار 12 کارت را حذف می‌کند؛ تصویری ندارد. | R10 |
| `delete.account.body` (empty) | body | This deletes no cards and no images, including the image files on disk. | این حساب کارت یا تصویری ندارد؛ فقط خود حساب حذف می‌شود. | |
| `delete.account.error` | on failure | Could not delete the account. | حساب حذف نشد. | |

## 10. Accounts

| key | where | English (on a sample) | Farsi (on a sample) | note |
|---|---|---|---|---|
| `accounts.title` | page title | Accounts | حساب‌ها | |
| `accounts.new` | toolbar button, panel title | New account | حساب جدید | |
| `accounts.empty.title` | no accounts | Start with an account | با یک حساب شروع کنید | |
| `accounts.empty.body` | no accounts | A trading account holds the days you log against it. You can add more later. | هر حساب معاملاتی روزهایی را که برایش ثبت می‌کنید در خود دارد. بعداً می‌توانید حساب‌های دیگری هم اضافه کنید. | |
| `accounts.empty.create` | button | Create an account | ساختن حساب | |
| `accounts.editTitle` | panel title | Edit ‹name› | ویرایش ‹name› | |
| `accounts.row.meta` | account row | DEMO · FTMO · opened 2026-09-01 | DEMO · FTMO · افتتاح 2026-09-01 | R4 — the type stays Latin |
| `accounts.row.starting` | under the balance | starting | اولیه | |
| `accounts.row.edit` | button | Edit | ویرایش | |
| `accounts.row.delete` | button | Delete | حذف | |
| `accounts.language` | toolbar, **new** — the language switch | Language: فارسی / English | زبان: فارسی / English | D-158 |
| `accounts.form.name` | label | Name | نام | |
| `accounts.form.type` | label | Type | نوع | |
| `accounts.form.types` | options | Demo · Live · Prop | Demo · Live · Prop | R4 — same in both |
| `accounts.form.broker` | label | Broker | بروکر | |
| `accounts.form.currency` | label | Currency | ارز | |
| `accounts.form.openedOn` | label | Opened on | تاریخ افتتاح | |
| `accounts.form.startingBalance` | label | Starting balance | موجودی اولیه | |
| `accounts.form.balanceHint` | under it | Two decimal places, e.g. 10000.00 | دو رقم اعشار، مثلاً 10000.00 | |
| `accounts.form.balanceError` | under it | Enter an amount like 10000.00 — at most two decimal places. | مبلغی مثل 10000.00 وارد کنید — حداکثر دو رقم اعشار. | |
| `accounts.form.maxRisk` | label | Max risk per trade (%) | حداکثر ریسک هر معامله (%) | |
| `accounts.form.maxRiskHint` | under it | A plan above this is flagged. Empty for no warning. | پلنی که بالاتر از این باشد هشدار می‌گیرد. خالی یعنی بدون هشدار. | |
| `accounts.form.maxRiskError` | under it | Enter a percentage from 0.01 to 100.00, like 1.00 — or leave it empty for no warning. | درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 1.00 — یا برای بدون هشدار خالی بگذارید. | |
| `accounts.form.minRr` | label | Minimum R:R | حداقل R:R | |
| `accounts.form.minRrHint` | under it | A plan below this is flagged. Empty for no warning. | پلنی که پایین‌تر از این باشد هشدار می‌گیرد. خالی یعنی بدون هشدار. | |
| `accounts.form.minRrError` | under it | Enter an R:R above zero, like 2.00 — or leave it empty for no warning. | R:R بیشتر از صفر وارد کنید، مثلاً 2.00 — یا برای بدون هشدار خالی بگذارید. | |
| `accounts.form.create` | button | Create account | ساختن حساب | |
| `accounts.form.saveChanges` | button | Save changes | ذخیرهٔ تغییرات | |
| `accounts.form.saving` | button while saving | Saving… | در حال ذخیره… | |
| `accounts.form.cancel` | button | Cancel | انصراف | |
| `accounts.form.saveError` | on failure | Could not save the account. | حساب ذخیره نشد. | |

## 11. Backup and restore (below the accounts)

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `backup.title` | panel title | Backup | پشتیبان |
| `backup.now` | button | Back up now | پشتیبان‌گیری |
| `backup.saving` | button while saving | Backing up… | در حال پشتیبان‌گیری… |
| `backup.restore` | button — since 14d, one on each list row | Restore | بازگردانی |
| `backup.checking` | status | Checking for a backup… | در حال بررسی پشتیبان… |
| `backup.none` | status | No backup yet. | هنوز پشتیبانی گرفته نشده. |
| `backup.last` | status | Last backup 12 Sep at 14:30 — 2 accounts, 40 cards, 12 screenshots. | آخرین پشتیبان: 12 Sep ساعت 14:30 — 2 حساب، 40 کارت، 12 اسکرین‌شات. |
| `backup.counts` (zero) | inside the lines above and below | no accounts, 1 card, no screenshots | هیچ حسابی، 1 کارت، هیچ اسکرین‌شاتی |
| `backup.note` | under the list — **changed 14d**: the count moved into `backup.daily` | Backups are kept in data/backups. That protects you from a mistake in the app, not from losing the drive — for that, copy the whole data folder somewhere else. | پشتیبان‌ها در data/backups نگهداری می‌شوند. این از شما در برابر اشتباه در برنامه محافظت می‌کند، نه در برابر از دست رفتن دیسک — برای آن، کل پوشهٔ data را جای دیگری کپی کنید. |
| `backup.daily` | under the status (14d) | Automatic backup with the first change of each day — last 16 Sep at 17:52. The 7 most recent are kept. | پشتیبان خودکار با اولین تغییرِ هر روز — آخرین: 16 Sep ساعت 17:52. 7 نسخهٔ آخر می‌مانند. |
| `backup.dailyNone` | same place, before the first one (14d) | Automatic backup with the first change of each day — none yet. The 7 most recent are kept. | پشتیبان خودکار با اولین تغییرِ هر روز — هنوز گرفته نشده. 7 نسخهٔ آخر می‌مانند. |
| `backup.dailyFailed` | only when one failed; the server's English reason follows (14d) | The automatic backup on 16 Sep at 17:52 did not complete. Your entries are saved; press Back up now to try again. | پشتیبان خودکارِ 16 Sep ساعت 17:52 کامل نشد. نوشته‌های شما ذخیره شده‌اند؛ برای تلاش دوباره «پشتیبان‌گیری» را بزنید. |
| `backup.list` | the list, read aloud (14d) | Backups to restore from | پشتیبان‌های قابل بازگردانی |
| `backup.automatic` | a list row (14d) | Automatic | خودکار |
| `backup.manual` | a list row (14d) | Manual | دستی |
| `backup.damaged` | a list row that cannot be read (14d) | Cannot be read | قابل خواندن نیست |
| `backup.saved` | after a backup | Saved 2 accounts, 40 cards and 12 screenshots. | 2 حساب، 40 کارت و 12 اسکرین‌شات ذخیره شد. |
| `backup.writeError` | on failure | Could not write the backup. | پشتیبان نوشته نشد. |
| `backup.checkError` | on failure | Could not check for a backup: ‹error› | بررسی پشتیبان ممکن نشد: ‹خطا› |
| `restore.title` | dialog title | Restore the backup from 12 Sep at 14:30? | پشتیبان 12 Sep ساعت 14:30 بازگردانی شود؟ |
| `restore.replaces` | body | This replaces everything in the journal. | این کار **همه‌چیزِ** ژورنال را جایگزین می‌کند. |
| `restore.deletedNow` | left column | Deleted now | الان حذف می‌شود |
| `restore.putBack` | right column | Put back | برمی‌گردد |
| `restore.note` | under the columns | A copy of the journal as it is now is saved first, in data/backups/_pre-restore. | پیش از آن، یک نسخه از ژورنالِ فعلی در data/backups/_pre-restore ذخیره می‌شود. |
| `restore.confirm` | button | Replace the journal | جایگزینی ژورنال |
| `restore.restoring` | button while restoring | Restoring… | در حال بازگردانی… |
| `restore.cancel` | button | Cancel | انصراف |
| `restore.error` | on failure | Could not restore the backup. | پشتیبان بازگردانی نشد. |

## 12. Errors the app writes itself

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `errors.somethingWrong` | any screen, when nothing better is known | Something went wrong. | مشکلی پیش آمد. |
| `errors.requestFailed` | any screen | Request failed (400) | درخواست ناموفق بود (400) |

## 13. Preferences — the toolbar pair (13b)

Added after the 2026-09-15 approval, so ruled on before the code was written, as the note at the top of this
file requires. The theme control is **two-way**: with nothing chosen it follows the operating system, and the
first press is a choice that sticks.

**`accounts.language` moved here** — the language switch left the Accounts page for the toolbar, where it sits
beside the theme on every screen (phase 4 spec §5). The Farsi is unchanged; only its key moved, to
`common.preferences.language`.

| key | where | English (on a sample) | Farsi (on a sample) | note |
|---|---|---|---|---|
| `preferences.language` | toolbar, the group's name | Language | زبان | moved from `accounts.language` |
| `preferences.theme` | toolbar, the group's name | Theme | ظاهر | new |
| `preferences.light` | toolbar button | Light | روشن | new |
| `preferences.dark` | toolbar button | Dark | تیره | new |

The two group names are read aloud but not printed: two captions beside four small buttons is a labelled row,
where the spec asks for a compact control in a 600px toolbar. The language names stay `فارسی` / `English`,
each in its own script (R4's reasoning, D-170).

## 14. The account's first week — break-even, open risk, the daily limit (14)

Proposed as one list during 14 and **approved by the owner on 2026-09-16, before commit**. `سربه‌سر` was chosen over
the alternative `نرخ برد لازم`. Figures are Latin (§2), every sentence uses `کنید` (R1), and each figure is isolated
inside its Farsi sentence (D-163).

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `risk.readout.breakEven` | plan form, calculator, saved plan — beside R:R | Break-even | سربه‌سر |
| `risk.readout.beforeCosts` | the same figure's hint, form and calculator only | win rate, before costs | درصد برد لازم، بدون احتساب هزینه‌ها |
| `openPlans.risk.label` | under the open-plans heading | At risk in open plans | ریسک پلن‌های باز |
| `openPlans.risk.boundary` | under that figure | Plans with a stop and a size. Trades not yet closed are not counted. | فقط پلن‌هایی که حد ضرر و حجم دارند. معامله‌هایی که هنوز بسته نشده‌اند حساب نمی‌شوند. |
| `openPlans.risk.withThisPlan` | plan form, under the read-out | With your 2 open plans, this takes you to 2.80%. | با 2 پلن باز شما، این پلن ریسک کل را به 2.80% می‌رساند. |
| `journal.dayLimit.under` | today's tab, and a new plan written today | Down 1.20% today. Your daily limit is 3.00%. | امروز 1.20% ضرر کرده‌اید. سقف ضرر روزانهٔ شما 3.00% است. |
| `journal.dayLimit.reached` | the same, at or past the limit | Down 3.20% today — at or past your 3.00% daily limit. Your rule says stop for today. | امروز 3.20% ضرر کرده‌اید — به سقف ضرر روزانهٔ شما (3.00%) رسیده‌اید. طبق قاعدهٔ خودتان، امروز دیگر معامله نکنید. |
| `journal.dayLimit.past` | a past day's tab, only past the limit | down 4.00% · over 3.00% daily max | ضرر 4.00% · بیش از سقف روزانهٔ 3.00% |
| `accounts.form.dailyLoss` | account form | Max loss per day (%) | حداکثر ضرر روزانه (%) |
| `accounts.form.dailyLossHint` | account form | Of the day's starting balance. Today's loss is flagged against it. Empty for no warning. | از موجودی ابتدای روز. ضرر امروز با این مقایسه می‌شود. خالی یعنی بدون هشدار. |
| `accounts.form.dailyLossError` | account form | Enter a percentage from 0.01 to 100.00, like 3.00 — or leave it empty for no warning. | درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 3.00 — یا برای بدون هشدار خالی بگذارید. |

## 15. Copying a plan into MetaTrader (14b)

Proposed with the 14b plan and **approved by the owner on 2026-09-16, before any code**. The four names are read
aloud, not printed — each icon is drawn over its figure's label — and each carries that label's own words. `کپی`
follows §11's use.

| key | where | English | Farsi |
|---|---|---|---|
| `risk.copy.volume` | saved plan, the size's icon | Copy size | کپی حجم |
| `risk.copy.entry` | saved plan, the entry's icon | Copy entry | کپی قیمت ورود |
| `risk.copy.stop` | saved plan, the stop's icon | Copy stop | کپی حد ضرر |
| `risk.copy.target` | saved plan, the target's icon | Copy target | کپی حد سود |
| `risk.copy.done` | under the icon, a moment | Copied | کپی شد |
| `risk.copy.failed` | under the icon, when the copy fails | Not copied — the clipboard still holds what was there before. | کپی نشد — کلیپ‌بورد هنوز محتوای قبلی را دارد. |

## 16. Folding a card, and Now on the time box (14c)

Proposed with the 14c work and **approved by the owner on 2026-09-16, before commit**. The two chevron names are read
aloud, not printed — the chevron is a glyph — and each says what a press will do. `اکنون` sits beside the time box and
sets it to the clock.

| key | where | English | Farsi |
|---|---|---|---|
| `cards.fold.fold` | a card's chevron, read aloud, while unfolded | Fold card | جمع کردن کارت |
| `cards.fold.unfold` | the same, while folded | Unfold card | باز کردن کارت |
| `cards.fold.foldAll` | above the day's cards | Fold all | جمع کردن همه |
| `cards.fold.unfoldAll` | above the day's cards | Unfold all | باز کردن همه |
| `cards.fold.startFolded` | above the day's cards, a checkbox | Start folded | کارت‌ها بسته باز شوند |
| `cards.when.now` | beside the time box, on a card dated today | Now | اکنون |

## 17. Taking a deleted card back (14e)

Proposed with the 14e work (D-218) and **approved by the owner on 2026-09-17, before commit**, as written. Vocabulary from §11 (`بازگردانی`) and R1. A hashtag, a time and a count are
isolated, so each sentence runs right to left around them.

| key | where | English | Farsi |
|---|---|---|---|
| `deletion.strip.deleted` | the strip at the bottom, just after a delete | Deleted #plan at 14:30. | #plan ساعت 14:30 حذف شد. |
| `deletion.strip.restore` | the strip's button | Restore | بازگردانی |
| `deletion.strip.restoring` | the same, while restoring | Restoring… | در حال بازگردانی… |
| `deletion.strip.dismiss` | the strip's ×, read aloud | Dismiss | بستن |
| `deletion.strip.error` | on failure | Could not restore the card. | کارت بازگردانی نشد. |
| `deletion.day.count` | under a day's cards, only on a day that has deleted ones | 2 deleted cards | 2 کارت حذف‌شده |
| `deletion.day.list` | that section, read aloud | Deleted cards on this day | کارت‌های حذف‌شدهٔ این روز |
| `deletion.day.marker` | a tag on each deleted card | Deleted | حذف‌شده |
| `deletion.day.restore` | each deleted card's button | Restore | بازگردانی |
| `cards.delete.restorable` | delete dialog, **replaces "This cannot be undone." on the card dialog only** — the account dialog keeps it | You can restore it from this day afterwards. | بعداً می‌توانید آن را از همین روز بازگردانی کنید. |
| `cards.delete.restorable` (with images) | the same | You can restore it, with its images, from this day afterwards. | بعداً می‌توانید آن را همراه با تصویرهایش از همین روز بازگردانی کنید. |
| `cards.delete.body` | delete dialog — **changed**: the files are no longer removed, so "including the image files on disk" is gone | This deletes the card and 2 images. | این کار کارت و 2 تصویر را حذف می‌کند. |

The copy icons now also appear on a saved `#trade` (D-217), with §12's approved `risk.copy.*` labels — no new text.

## 18. A rule kept, a rule not checked, the day's tally, the result's net figure (14f)

Proposed with the 14f work (D-220–D-223) and **approved by the owner on 2026-09-17, before commit**, as written. Vocabulary from §4
(`سقف ریسک`, `حداقل R:R`, `حد سود`) and §5, R1, Latin figures, each figure isolated (D-163).

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `risk.within.risk` | #plan and calculator, beside Risk | 0.50% of your 1.00% ceiling. | 0.50% از سقف ریسک شما (1.00%). |
| `risk.within.rrAt` | #plan and calculator, beside R:R, exactly on the floor | 2.00, at your 2.00 floor. | 2.00، برابر حداقل R:R شما (2.00). |
| `risk.within.rrAbove` | the same, above the floor | 3.00, above your 2.00 floor. | 3.00، بالاتر از حداقل R:R شما (2.00). |
| `risk.withinMark.risk` | #trade, beside Risk | within 1.00% max | در سقف 1.00% |
| `risk.withinMark.rr` | #trade, beside R:R | at or above 2.00 min | حداقل 2.00 رعایت شده |
| `risk.unchecked.noCeiling` | #plan, #trade, calculator — account has no risk ceiling | No risk ceiling set on this account. | برای این حساب سقف ریسک تعیین نشده است. |
| `risk.unchecked.noFloor` | the same — account has no R:R floor | No R:R floor set on this account. | برای این حساب حداقل R:R تعیین نشده است. |
| `risk.unchecked.noTarget` | the same — a stop but no target | No target, so no R:R to check. | حد سود ندارد، پس R:R بررسی نمی‌شود. |
| `journal.tally` | under a day whose trades and results differ | 2 trades · 1 result | 2 معامله · 1 نتیجه |
| `cards.result.netHint` | #result form, once under Profit and Loss | The net figure — in MetaTrader, Profit + Commission + Fee + Swap from the same History row. | رقم خالص — در متاتریدر، Profit + Commission + Fee + Swap از همان ردیف History. |

The MetaTrader column names (`Profit`, `Commission`, `Fee`, `Swap`, `History`) stay English: they are what the
terminal prints.

## 19. Deleting a card permanently, and the data folder's size (14g)

Proposed with the 14g work (D-224–D-226) and **approved by the owner on 2026-09-17, before commit**, as written. Vocabulary from §11 (`پشتیبان`, `ژورنال`, `نسخه`), §17 (`بازگردانی`, `حذف‌شده`, `تصویر`) and R1, R9.
Hashtags, figures, dates and the folder name are isolated and stay Latin (D-163). `2`, `3`, `7` and `15 Sep ساعت 08:00` are samples.

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `deletion.permanent.open` | a deleted card's row, beside Restore | Delete permanently… | حذف برای همیشه… |
| `deletion.permanent.title` | the dialog's title | Delete this plan permanently? | این پلن برای همیشه حذف شود؟ |
| `deletion.permanent.images` (none) | dialog | This removes the card from the journal. It has no images. | این کار کارت را از ژورنال حذف می‌کند؛ تصویری ندارد. |
| `deletion.permanent.images` | dialog | This removes the card and its 2 images from the journal, including the image files on disk. | این کار کارت و 2 تصویرش را از ژورنال حذف می‌کند، همراه با فایل‌های تصویر روی دیسک. |
| `deletion.permanent.linked` (one) | dialog, a plan with a trade recorded from it | 1 #trade was recorded from this #plan. Its link to it will be lost, and cannot be put back. | 1 #trade از این #plan ثبت شده است. پیوندش با آن از بین می‌رود و دیگر برنمی‌گردد. |
| `deletion.permanent.linked` (several) | the same | 2 #trade were recorded from this #plan. Their link to it will be lost, and cannot be put back. | 2 #trade از این #plan ثبت شده‌اند. پیوندشان با آن از بین می‌رود و دیگر برنمی‌گردد. |
| `deletion.permanent.linkedDeleted` | dialog, only when a deleted trade points at the plan | 1 deleted #trade points at it as well, and would be restored without the link. | 1 #trade حذف‌شده هم به آن پیوند دارد و اگر بازگردانی شود، بدون این پیوند برمی‌گردد. |
| `deletion.permanent.balance` | dialog, only for a `#result` | The balance does not change: it stopped counting this card when you deleted it. | موجودی تغییر نمی‌کند: از وقتی این کارت را حذف کردید، دیگر در آن حساب نمی‌شود. |
| `deletion.permanent.takenAt` | inside the next line — as `backup.takenAt` | 15 Sep at 08:00 | 15 Sep ساعت 08:00 |
| `deletion.permanent.backupsHold` | dialog, when a kept backup holds the card | It leaves the journal now. 3 of the 7 kept backups still hold it, with its images — the oldest from 15 Sep at 08:00 — until newer backups replace them. | کارت همین حالا از ژورنال حذف می‌شود. 3 از 7 پشتیبانِ نگهداری‌شده هنوز آن را همراه با تصویرهایش دارند — قدیمی‌ترینشان از 15 Sep ساعت 08:00 — تا وقتی پشتیبان‌های تازه‌تر جایشان را بگیرند. |
| `deletion.permanent.backupsNone` | dialog, when no kept backup holds it | No kept backup holds it. Once it is removed, nothing can bring it back. | هیچ پشتیبانی آن را ندارد. پس از حذف، دیگر راهی برای برگرداندنش نیست. |
| `deletion.permanent.confirm` | dialog's confirm button | Delete permanently | حذف برای همیشه |
| `deletion.permanent.error` | on failure | Could not delete the card permanently. | کارت برای همیشه حذف نشد. |
| `backup.storage` | backup panel, under the note | The data folder holds 42.1 MB; 3 deleted cards are kept. | پوشهٔ data حدود 42.1 MB است؛ 3 کارت حذف‌شده نگهداری می‌شوند. |
| `backup.storage` (none) | the same | The data folder holds 42.1 MB; no deleted cards are kept. | پوشهٔ data حدود 42.1 MB است؛ هیچ کارت حذف‌شده‌ای نگهداری نمی‌شود. |

The "Keep it" button, "Deleting…" and "Counting what will be deleted…" reuse R9 and §11's approved text.

## 20. The MetaTrader page, and the `App.tsx` remainder (day 16)

Proposed with the day-16 plan and **approved by the owner with that plan on 2026-09-17**. Only the `terminal.*` rows below are new.

**The `App.tsx` remainder is not new copy, and the plan was wrong to propose it.** `app.notFound.title`, `app.notFound.body`, `app.title` (R7) and `common.backToAccounts` were approved in §1 above, before day 16. The plan offered different Farsi for two of them («… اشاره نمی‌کند» and «ژورنال همراه») without reading this file first. **The §1 text is what the code uses**; the plan's two variants are withdrawn. The column words (Symbol, Direction, Volume, Entry, Stop, Target) and Long/Short are §4's, read from the position form's locale. The terminal's order-type names (`BUY_LIMIT`, …), tickets (`ORDER:375371967`), broker names, the server and the account number stay Latin and are isolated (D-163), as §18 keeps MetaTrader's own words.

| key | where | English (on a sample) | Farsi (on a sample) |
|---|---|---|---|
| `terminal.title` | the page's toolbar | MetaTrader | متاتریدر |
| `terminal.note` | under the toolbar | Read from the terminal. Nothing here is written to the journal. | از ترمینال خوانده شده است. هیچ‌چیز از اینجا در ژورنال ثبت نمی‌شود. |
| `terminal.refresh` | toolbar button | Read again | خواندن دوباره |
| `terminal.reading` | while reading | Reading the terminal… | در حال خواندن ترمینال… |
| `terminal.absent.connector` | no connector | MetaTrader isn't reachable: the connector is not running. The journal works the same without it. | متاتریدر در دسترس نیست: رابط اجرا نشده است. ژورنال بدون آن هم همان‌طور کار می‌کند. |
| `terminal.absent.terminal` | no terminal | MetaTrader isn't reachable: the terminal is closed or not logged in. | متاتریدر در دسترس نیست: ترمینال بسته است یا وارد حساب نشده است. |
| `terminal.unreadable` | a malformed answer | The connector answered in a form this app cannot read, so nothing is shown. | رابط به شکلی پاسخ داد که این برنامه نمی‌تواند بخواند؛ برای همین چیزی نمایش داده نمی‌شود. |
| `terminal.account` | above the tables | Terminal account 12345678 · Alpari · Alpari-MT5-Demo · USD | حساب ترمینال 12345678 · Alpari · Alpari-MT5-Demo · USD |
| `terminal.mode` | badge beside it | Demo / Contest / Real | دمو / مسابقه / واقعی |
| `terminal.orders.title` / `.empty` — ***changed*, §56 question 3 (2026-10-13, D-540)** | first table | Pending orders / No pending orders in the terminal. | سفارش‌های معلق / سفارش معلقی در ترمینال نیست. — approved before: «سفارش‌های در انتظار / سفارش در انتظاری در ترمینال نیست.» |
| `terminal.positions.title` / `.empty` | second table | Open positions / No open positions in the terminal. | پوزیشن‌های باز / پوزیشن بازی در ترمینال نیست. |
| `terminal.ticket` | column | Ticket | تیکت |

## 21. The delete window and the selection (day 17) — **PROPOSED, awaiting the owner's ruling**

**Not approved.** These strings were written after §1–§20's review, so under the standing rule they go on this list
rather than being treated as settled. They are in `fa.ts` because the app must render in Farsi today, and each is
marked there as proposed, pointing here. **Correct anything below and the code follows.** Vocabulary reused from §17
and §19: `بازگردانی`, `حذف برای همیشه`, `کارت‌های حذف‌شده`. Figures and hashtags stay Latin and isolated.

| key | where | English (on a sample) | Farsi (proposed) |
|---|---|---|---|
| `strip.oneDeleted` | the countdown strip, one card | Deleted #plan at 13:32 — gone for good in 12s. | #plan ساعت 13:32 حذف شد — تا 12 ثانیهٔ دیگر برای همیشه حذف می‌شود. |
| `strip.manyDeleted` | the same, several | 3 cards deleted — gone for good in 12s. | 3 کارت حذف شد — تا 12 ثانیهٔ دیگر برای همیشه حذف می‌شوند. |
| `strip.undo` | the strip's primary button | Undo | بازگردانی |
| `strip.notDeleted` | the window ended and it could not be destroyed | That card could not be deleted for good. It is still in the deleted cards for its day. | این کارت برای همیشه حذف نشد؛ هنوز در کارت‌های حذف‌شدهٔ همان روز هست. |
| `day.selectedCount` | above the deleted rows | 2 selected | 2 انتخاب‌شده |
| `day.deleteSelected` | the selection's one control | Delete selected permanently… | حذف انتخاب‌شده‌ها برای همیشه… |
| `permanent.manyTitle` | the dialog, for a selection | Delete 2 cards permanently? | 2 کارت برای همیشه حذف شوند؟ |
| `permanent.manyImages` | the same | This removes 2 cards and their 5 images from the journal, including the image files on disk. | این کار 2 کارت و 5 تصویرشان را از ژورنال حذف می‌کند، همراه با فایل‌های تصویر روی دیسک. |
| `permanent.manyImages` (none) | the same, no images | This removes 2 cards from the journal. They have no images. | این کار 2 کارت را از ژورنال حذف می‌کند؛ تصویری ندارند. |
| `permanent.manyLinked` | the same, when links are cut | 1 card recorded from one of these loses the link, and it cannot be put back. | 1 کارت که از این‌ها ثبت شده‌اند پیوندشان را از دست می‌دهند و دیگر برنمی‌گردد. |
| `permanent.manyBackupsHold` | the same | They leave the journal now. 3 of the 7 kept backups still hold them, with their images — the oldest from 15 Sep at 08:00 — until newer backups replace them. | کارت‌ها همین حالا از ژورنال حذف می‌شوند. 3 از 7 پشتیبانِ نگهداری‌شده هنوز آن‌ها را همراه با تصویرهایشان دارند — قدیمی‌ترینشان از 15 Sep ساعت 08:00 — تا وقتی پشتیبان‌های تازه‌تر جایشان را بگیرند. |
| `permanent.manyBackupsNone` | the same, no backup holds them | No kept backup holds them. Once they are removed, nothing can bring them back. | هیچ پشتیبانی آن‌ها را ندارد. پس از حذف، دیگر راهی برای برگرداندنشان نیست. |

**Removed on day 17 §5:** `cards.fold.startFolded` ("Start folded" / «باز شدن تاشده»), with the preference itself.
**One English-language note for the review:** `manyLinked` reads awkwardly at a count of 1 ("1 card … one of these");
if you would rather it always spoke in the plural, say so and both languages change together.

## 22. Filling a plan from MetaTrader (day 18) — **REMOVED with the fill panel (SYNC-1, D-442); what moved is §47** — was PROPOSED, never ruled

**Not approved.** These strings were written after §1–§20's review, so under the standing rule they go on this
list rather than being treated as settled. They are in `client/features/fill/locale/fa.ts` because the app must
render in Farsi today, and that file is marked as proposed and points here. **Correct anything below and the code
follows.** §21's twelve (day 17) are still unapproved as well.

Vocabulary reused from §20's terminal page rather than reinvented: `متاتریدر`, `ترمینال`, `حساب`, `تیکت`.
Account numbers, symbols and price scales stay Latin and isolated (D-163) — a broker's symbol read backwards is a
different symbol.

**The rule every refusal here obeys**, and the thing to judge them against: *a refusal names which two values
disagree, and what he can do about it.* A refusal he cannot act on is a dead end with a polite tone.

| key | where | English (on a sample) | Farsi (proposed) |
|---|---|---|---|
| `open` | the day's control bar | Fill from MetaTrader | پر کردن از متاتریدر |
| `title` | the panel's heading | Fill a plan from MetaTrader | پر کردن پلن از متاتریدر |
| `note` | once, above the rows | The numbers come from the terminal. The timeframe, your reasoning and the time are yours to write. | عددها از ترمینال می‌آیند. تایم‌فریم، دلیل شما و زمان را خودتان می‌نویسید. |
| `fill` | one per order or position | Fill a plan | پر کردن پلن |
| `empty` | nothing to fill from | Nothing in the terminal to fill from: no pending orders and no open positions. | چیزی برای پر کردن در ترمینال نیست: نه سفارش در انتظاری هست و نه پوزیشن بازی. |
| `reading` | while it reads | Reading the terminal… | در حال خواندن ترمینال… |
| `refresh` | the panel's own control | Read again | خواندن دوباره |
| `close` | the panel's dismiss | Close | بستن |
| `accountMismatch` | **the refusal that blocks** (D-244) | This journal account is account 53080421. The terminal is logged in to 12345678, so nothing here can be filled into it. Open the account and change its MetaTrader account number if you have moved broker. | این حساب ژورنال، حساب 53080421 است. ترمینال با حساب 12345678 وارد شده است، پس هیچ‌چیز از اینجا در آن ثبت نمی‌شود. اگر بروکرتان را عوض کرده‌اید، حساب را باز کنید و شمارهٔ حساب متاتریدرش را تغییر دهید. |
| `bind.question` | asked once, never silently | Link "Prop challenge" to Alpari account 53080421? Plans filled from the terminal will be checked against it. | «Prop challenge» به حساب 53080421 در Alpari وصل شود؟ پلن‌هایی که از ترمینال پر می‌شوند با همین حساب سنجیده می‌شوند. |
| `bind.confirm` | its primary control | Link this account | وصل کردن این حساب |
| `bind.cancel` | its secondary | Not now | فعلاً نه |
| `bind.failed` | the link did not save | That account could not be linked, so nothing was filled. | این حساب وصل نشد، پس چیزی پر نشد. |
| `unknownSymbol` | the broker's string has no instrument | XAUUSD.m is not an instrument in this journal, so its prices cannot be read. Nothing was filled. | XAUUSD.m در این ژورنال نمادی نیست، پس قیمت‌هایش خوانده نمی‌شود. چیزی پر نشد. |
| `scaleMismatch` | the two systems scale it differently | The terminal prices XAUUSD to a scale of 1000 and this journal uses 100. Filling it would put every price out by that factor, so nothing was filled. | ترمینال قیمت XAUUSD را با مقیاس 1000 می‌دهد و این ژورنال از 100 استفاده می‌کند. پر کردنش همهٔ قیمت‌ها را به همان اندازه غلط می‌کند، پس چیزی پر نشد. |

**Added after `data-integrity-reviewer`, day 18** — one journal account per MetaTrader login (D-244,
migration 0009). Same rule as the rest: name which two things collide, and what he can do.

| key | where | English (on a sample) | Farsi (proposed) |
|---|---|---|---|
| `accounts.form.mt5Account` | the account form | MetaTrader account | حساب متاتریدر |
| `accounts.form.mt5AccountHint` | beneath it | Optional. The login this account trades on — the fill asks once if it is empty. | اختیاری. شماره‌ای که این حساب با آن معامله می‌کند — اگر خالی باشد، هنگام پر کردن یک‌بار پرسیده می‌شود. |
| `accounts.form.mt5AccountError` | when it is not digits | Enter the account number as digits, e.g. 53080421, or leave it empty. | شمارهٔ حساب را با رقم وارد کنید، مثلاً 53080421، یا خالی بگذارید. |
| **the binding refusal** | **server sentence, English only today** | MetaTrader account 53080421 is already linked to "Prop challenge"; clear it there first | *(not translated — see below)* |

**A gap I am naming rather than papering over.** The binding refusal is thrown by the repository and
reaches the screen as the server's own string, so it is **English even under Farsi** — exactly like
`CardLinkRefused` and `CardTicketTaken`, which have the same shape and the same gap. That is pre-existing
and this session did not widen it in kind, only in count. Fixing it properly means refusals carrying a
code the client translates, which is its own piece of work and is not day 18's. Your call whether it is
worth scheduling.

**Three questions for the review, where I am least sure:**

1. **`پلن`** for `#plan` in running Farsi text — §7 settled the hashtag itself stays Latin `#plan`, but these
   sentences need the word in prose. `پلن` is the transliteration; `برنامه` is the Persian word and may read as
   "schedule" rather than the trading sense. Your call.
2. ~~**`ابزار`** for "instrument" in `unknownSymbol`. It is the standard term, but in a sentence about gold it
   can read as "tool". The alternative is to name it `نماد` (symbol) and lose the distinction the journal draws
   between a broker's symbol and the journal's instrument row — which is the whole point of that refusal.~~
   **SETTLED 2026-10-06: `نماد`** (D-267). Ruled with §23, which had independently picked `نماد` for the same
   word, so both screens now say it the same way. The distinction the refusal draws is carried by the *sentence*
   — "X is not a نماد **in this journal**" — rather than by a separate noun.
3. **`accountMismatch` is long**, deliberately: it carries both numbers *and* the way out, which is the rule
   above. If you would rather it were two sentences on two lines, say so and both languages change together.

## 23. The instrument specification (day 19) — **APPROVED by the owner, 2026-10-06**

**Approved with five corrections, all applied below and in `client/features/terminal/locale/fa.ts`** (D-267):

1. **`نماد`, not `ابزار`, for "instrument"** — and **§22 is settled the same way**, which answers the question
   §22 left open. `client/features/fill/locale/fa.ts`'s `unknownSymbol` now reads `نمادی نیست`.
2. `value_per_unit_minor`'s row label is **`ارزش هر واحد حرکت قیمت، هر لات`** — "the value of each unit of
   price *movement*, per lot", which says the thing the old phrasing only implied.
3. `contractSizeDisagrees` opens **`عددهای متاتریدر با هم نمی‌خوانند:`** — *MetaTrader's numbers do not agree
   with each other* — rather than the more informal "MetaTrader does not read with itself". The rest stands.
4. `checkedAgainst` is **`بررسی‌شده روی حساب`** (*checked **on** that account*), not `با` (*with*).
5. **`spec.columns.field` was mistranslated as `مقدار`** ("value" / "amount"), which named the wrong thing
   entirely in a column that lists field *names*. It is **`مورد`**.

§21 (day 17) and the remainder of §22 (day 18) are still unapproved.

Vocabulary reused from §20's terminal page and §22's fill rather than reinvented: `متاتریدر`, `ترمینال`,
`حساب`, `رابط`. Symbols, account numbers and every figure stay Latin and isolated (D-163).

**What this screen is for, which is the thing to judge the words against.** `value_per_unit_minor` is the
multiplier that turns every price distance in the journal into money, and those figures are **derived, never
stored** (D-003). So changing it would not change what the journal records from now on — it would
**retroactively change the money at risk shown on cards he wrote months ago**. Every sentence here exists to
make that visible *before* anything is pressed. If a sentence does not help him decide, it is the wrong
sentence.

| key | where | English | Farsi (proposed) |
|---|---|---|---|
| `spec.title` | the section's heading | Instrument specification | مشخصات نماد |
| `spec.note` | once, beneath it | What your broker says, beside what the journal uses. Nothing here changes until you confirm it. | آنچه بروکر می‌گوید، کنار آنچه ژورنال استفاده می‌کند. تا وقتی تأیید نکنید چیزی عوض نمی‌شود. |
| `spec.columns.field` | table header | Field | مورد |
| `spec.columns.broker` | table header | MetaTrader | متاتریدر |
| `spec.columns.journal` | table header | The journal | ژورنال |
| `spec.fields.price_scale` | row label | Price decimals | رقم اعشار قیمت |
| `spec.fields.value_per_unit_minor` | row label | Value of one price unit, per lot | ارزش هر واحد حرکت قیمت، هر لات |
| `spec.fields.lot_step` | row label | Lot step | گام لات |
| `spec.fields.min_lot` | row label | Smallest lot | کوچک‌ترین لات |
| `spec.source.SEEDED` | beside the heading | Typed in | دستی وارد شده |
| `spec.source.MANUAL` | beside the heading | Corrected by hand | دستی اصلاح شده |
| `spec.source.MT5` | beside the heading | From MetaTrader | از متاتریدر |
| `spec.checkedAgainst` | **new, day 19** — beside `MT5` | checked against account 53196379 | بررسی‌شده روی حساب 53196379 |
| `spec.confirm` | the one control, only when every figure matches | Confirm from MetaTrader | تأیید از متاتریدر |
| `spec.confirmed` | after it is pressed | Confirmed from MetaTrader. No figure changed. | از متاتریدر تأیید شد. هیچ عددی تغییر نکرد. |
| `spec.agrees` | above that control | Every figure matches. Confirming records where they came from and changes nothing. | همهٔ عددها یکی است. تأیید فقط ثبت می‌کند که از کجا آمده‌اند و چیزی را عوض نمی‌کند. |
| `spec.wouldChange` | **the sentence that stands between him and a rewrite of his own history** | Changing this changes the risk shown on 10 existing cards. | تغییر این مقدار، ریسکِ نمایش‌دادهٔ 10 کارت موجود را تغییر می‌دهد. |
| `spec.blocked` | beneath it | Nothing can be written from this screen today. What to do about a difference is a decision on its own. | امروز از این صفحه چیزی نوشته نمی‌شود. تصمیم دربارهٔ این اختلاف، خودش یک تصمیم جداست. |

**The four refusals.** Same rule as §22's: *a refusal names which two values disagree, and what he can do
about it.* The third one is the one that actually fires on his terminal today (D-259).

| key | English (on a sample) | Farsi (proposed) |
|---|---|---|
| `spec.refusal.unknownInstrument` | The terminal trades XAUUSD.m, which the journal does not have. Add it deliberately — a near-match would be a different contract. | ترمینال روی XAUUSD.m معامله می‌کند که در ژورنال نیست. آن را آگاهانه اضافه کنید — نمادِ شبیه، قرارداد دیگری است. |
| `spec.refusal.profitCurrency` | Profits on this symbol are paid in EUR but the account is in USD, so its value moves with the exchange rate. There is no fixed number to store. | سود این نماد به EUR پرداخت می‌شود ولی حساب به USD است؛ پس ارزشش با نرخ ارز تغییر می‌کند. عدد ثابتی برای ذخیره وجود ندارد. |
| `spec.refusal.asymmetricTickValue` | This symbol is worth more in one direction than the other, so there is no single value to store. | ارزش این نماد در یک جهت بیشتر از جهت دیگر است؛ پس عدد یکتایی برای ذخیره وجود ندارد. |
| `spec.refusal.contractSizeDisagrees` | MetaTrader contradicts itself: its tick value works out to 1000 while its contract size works out to 10000. The journal will not guess which is right. | عددهای متاتریدر با هم نمی‌خوانند: از روی ارزش تیک 1000 درمی‌آید و از روی اندازهٔ قرارداد 10000. ژورنال حدس نمی‌زند کدام درست است. |

**The four states of the reading**, which are `TerminalReadingSchema`'s three plus one that is new and
load-bearing (D-241, D-259).

| key | English | Farsi (proposed) |
|---|---|---|
| `spec.absent.connector` | The specification cannot be read: the connector is not running. | مشخصات خوانده نمی‌شود: رابط اجرا نشده است. |
| `spec.absent.terminal` | The specification cannot be read: the terminal is closed or not logged in. | مشخصات خوانده نمی‌شود: ترمینال بسته است یا وارد حساب نشده است. |
| `spec.unreadable` | The connector answered in a form this app cannot read. | رابط به شکلی پاسخ داد که این برنامه نمی‌تواند بخواند. |
| `spec.refused` | **new** — MetaTrader's figures for this symbol cannot be converted exactly, so none of them is used. | عددهای متاتریدر برای این نماد دقیق تبدیل نمی‌شوند؛ پس هیچ‌کدامشان استفاده نمی‌شود. |

**Four questions for the review — all four answered on 2026-10-06, kept with their answers** so a later
reader sees what was decided and not merely what the strings ended up as:

1. **`مشخصات نماد` for "instrument specification".** §22's question 2 is unresolved — whether an instrument is
   `ابزار` or `نماد` — and this heading quietly picks `نماد`. If you settle §22 the other way, this heading and
   `spec.refusal.unknownInstrument` change together. I would rather you decided once than have the two screens
   disagree.

   **ANSWERED: `نماد`, and §22 settled the same way.** The heading stands.
2. **`ارزش یک واحد قیمت برای هر لات`** is a mouthful for `value_per_unit_minor`, and it is the single most
   important row on the screen. It is long because the short forms all say "pip", which this journal
   deliberately never says — Alpari calls a gold pip 0.01 and much of the industry says 0.10 (migration 0002).
   If you know a shorter phrasing that keeps "per one price unit, per one lot", it is worth the change.

   **ANSWERED: `ارزش هر واحد حرکت قیمت، هر لات`** — naming price *movement* rather than a price unit, which is
   what the figure actually multiplies. Not shorter, and clearer, which was the right trade.
3. **`متاتریدر با خودش نمی‌خواند`** for "MetaTrader contradicts itself". It is idiomatic and slightly informal.
   The flatter alternative is `متاتریدر دو عدد ناسازگار می‌دهد` ("MetaTrader gives two inconsistent numbers").
   **This is the sentence he will actually see**, because it fires on his real broker, so it is worth getting
   right rather than approving in passing.

   **ANSWERED: neither — `عددهای متاتریدر با هم نمی‌خوانند:`**, *MetaTrader's numbers do not agree with each
   other*. It puts the disagreement on the numbers rather than personifying the terminal, and keeps the two
   figures as the subject of the sentence they introduce.
4. **`بررسی‌شده با حساب` for `checkedAgainst`.** It is terse because it sits in a heading beside the source
   label. If it reads as "verified by the account" rather than "checked against that account's terminal", say
   so — the distinction matters, since the whole reason the login is recorded is that the row is global and the
   confirmation is not.

   **ANSWERED: `بررسی‌شده روی حساب`** — *checked **on** that account*, not `با` (*with*), which read as the account
   having done the checking.

**A fifth correction he found that I had not asked about:** `spec.columns.field` was `مقدار`, which means
*value* or *amount* — the wrong noun entirely for a column listing field **names**, and the one column on the
screen whose own label could make the two numbered columns beside it unreadable. It is `مورد`.

---

## 24. Confirming an instrument from a real fill (day 20) — **APPROVED by the owner, 2026-10-06**

**Why this screen exists, which is the thing to judge the words against.** §23's one control asks MetaTrader
to confirm its own specification, and **on this broker it can never succeed**: Alpari's tick value derives
1000 where its contract size derives 10000, so the journal refuses it and will go on refusing it (D-259).
A specification can contradict itself. A payment cannot. So this is the only way the row can ever record
that its figures were checked — and a real fill has now checked them: position `385735537`, 0.01 lot,
4146.74 → 4152.00, **$5.26**, which is exactly what `10000` predicts.

Nothing here changes a figure. Every sentence is about *the money he was actually paid*.

### First: one correction to §23, which this day made necessary

| key | approved in §23 | now | why |
|---|---|---|---|
| `spec.source.MANUAL` | `دستی اصلاح شده` (*corrected by hand*) | `با معاملهٔ واقعی تأیید شد` (*confirmed by a real fill*) | migration 0011 holds `MANUAL` **if and only if** a fill is stored on the row, and nothing in the app writes the label any other way. "Corrected by hand" now names a state that cannot exist — and nothing can correct a figure by hand either, since no function has a parameter for one |

**This is a change to a string he has already approved**, so it is listed on its own rather than buried in
the table below. **Approved 2026-10-06.**

### The section's own words

Vocabulary reused rather than reinvented: `نماد` for instrument (D-267's ruling — never `ابزار`),
`متاتریدر`, `ترمینال`, `حساب`, `لات`, and `تیکت` only where it means a ticket. Tickets, account
numbers and every figure stay Latin and isolated (D-163).

| key | where | English | Farsi (proposed) |
|---|---|---|---|
| `spec.fill.title` | the section's heading | Confirm from a real fill | تأیید از یک معاملهٔ واقعی |
| `spec.fill.note` | once, beneath it | A closed trade proves what one price unit is worth. Type one in and the journal checks its own figure against what you were paid — nothing is changed either way. | یک معاملهٔ بسته‌شده نشان می‌دهد هر واحد حرکت قیمت چقدر می‌ارزد. یکی را وارد کنید تا ژورنال عدد خودش را با آنچه به شما پرداخت شده بسنجد — در هر صورت چیزی عوض نمی‌شود. |
| `spec.fill.ticket` | field label | Position ticket | تیکت پوزیشن |
| `spec.fill.volume` | field label | Lots | لات |
| `spec.fill.open` | field label | Opened at | قیمت باز شدن |
| `spec.fill.close` | field label | Closed at | قیمت بسته شدن |
| `spec.fill.profit` | field label | Profit | سود/زیان — **corrected, Q1** |
| `spec.fill.profitHint` | **the trap, as a hint** | The trade's own profit, not the change in your balance — commission is not part of this. | سودِ خودِ معامله، نه تغییر موجودی حساب — کمیسیون جزو این عدد نیست. |
| `spec.fill.confirm` | the control | Confirm from this fill | تأیید با این معامله |
| `spec.fill.confirmed` | after it is pressed | Confirmed by a real fill. No figure changed. | با یک معاملهٔ واقعی تأیید شد. هیچ عددی تغییر نکرد. |
| `spec.fill.storedBy` | beside it, the evidence | proved by position 385735537 on account 53196379 | تأییدشده با پوزیشن 385735537 روی حساب 53196379 — **corrected, Q2** |
| `spec.fill.stored` | and the fill itself | 0.01 lots, 4146.74 → 4152.00, paid 5.26 | 0.01 لات، 4146.74 ← 4152.00، پرداختی 5.26 |
| `spec.fill.needsTerminal` | when no terminal answered | Open MetaTrader and log in to the account the fill happened on, then read again. | متاتریدر را باز کنید و وارد همان حسابی شوید که معامله در آن انجام شده، بعد دوباره بخوانید. |

**The refusals.** Same rule as §22's and §23's: *a refusal names which two values disagree, and what he can
do about it.* The first one is the one that matters — it is how he would find out that a figure is wrong.

| key | English (on a sample) | Farsi (proposed) |
|---|---|---|
| `spec.fill.disagrees` | This fill does not match the journal's figure: it works out to 5.26 and you entered 0.53. Nothing was changed. | این معامله با عدد ژورنال نمی‌خواند: از روی آن 5.26 درمی‌آید و شما 0.53 وارد کردید. چیزی تغییر نکرد. |
| `spec.fill.flat` | This fill opened and closed at the same price, so there is nothing to work out. | این معامله در همان قیمتی بسته شده که باز شده؛ پس چیزی برای حساب کردن نیست. |
| `spec.fill.wrongAccount` | MetaTrader is logged in to account 12345678, and this fill says 53196379. Log in to that account first. | متاتریدر وارد حساب 12345678 است و این معامله می‌گوید 53196379. اول وارد آن حساب شوید. |
| `spec.fill.notNumber` | This is not a number | این یک عدد نیست |
| `spec.fill.tooPrecise` | This is quoted to 2 decimal places | این مقدار با 2 رقم اعشار ثبت می‌شود |
| `spec.fill.notATicket` | A ticket is the number MetaTrader shows, with no spaces | تیکت همان عددی است که متاتریدر نشان می‌دهد، بدون فاصله |
| `spec.fill.notMoney` | A profit is an amount like 5.26, and cannot be zero | سود عددی مثل 5.26 است و نمی‌تواند صفر باشد |

### The three questions, with his answers — kept here rather than deleted (D-267's rule)

1. **`سود` for "profit" on a box that also takes a loss.** A losing fill proves the multiplier just as well,
   and is typed with a minus. Is `سود` right for a box where `-5.26` is a correct answer?
   **→ Ruled: use `سود/زیان`.** Applied.
2. **`ابثات‌شده` for "proved by".** Too formal for a journal he reads every day?
   **→ Ruled: it is a typo — `اثبات‌شده` is the spelling — and the word to use is `تأییدشده با پوزیشن …`,
   for consistency with the screen's other strings.** Applied. Worth recording that the letters of
   `اثبات` were transposed and nothing in the repo could have caught it: a Farsi string is correct spelling
   or it is not, and only he reads it.
3. **`تیکت پوزیشن`, where §20 already uses `تیکت` alone.** Worth the extra word?
   **→ Ruled: keep `تیکت پوزیشن`.** Unchanged.

### The two neighbours of the profit field — ruled, and now following it

`spec.fill.profitHint` and `spec.fill.notMoney` said `سود` on its own while the field above them had become
`سود/زیان`. **Ruled 2026-10-06: both follow the field.** Applied — the hint now reads
`سود/زیانِ خودِ معامله، نه تغییر موجودی حساب …` and the refusal
`سود/زیان عددی مثل 5.26 است و نمی‌تواند صفر باشد`.

### Two NEW strings — **PROPOSED, awaiting his ruling** (from the same day's second ruling)

Evidence is now never replaced: a second fill is refused, and so is a MetaTrader confirmation while a fill
stands (D-272). Both controls had to gain a sentence, and a refusal he cannot read is a dead end
(§22's rule), so neither prints the server's English.

| key | where | English | Farsi (proposed) |
|---|---|---|---|
| `spec.fill.alreadyProved` | the fill control, on a second press | Position 385735537 already proves this instrument. Evidence is never replaced, so nothing was changed. | پوزیشن 385735537 این نماد را اثبات کرده است. سند جایگزین نمی‌شود؛ پس چیزی تغییر نکرد. |
| `spec.refusedByFill` | the **MetaTrader** control, refused by a stored fill | Position 385735537 already proves this instrument, and a fill is stronger evidence than a specification. Nothing was changed. | پوزیشن 385735537 این نماد را اثبات کرده است، و معاملهٔ واقعی سندِ قوی‌تری از مشخصات است. چیزی تغییر نکرد. |

**One question on these.** `سند` is the word chosen for "evidence" — a document or a proof, which is what a
stored fill is. `مدرک` is the commoner word. Which do you want? The rest of the screen does not use either
yet, so this fixes the vocabulary for whatever reads evidence later.

### The arrow in `spec.fill.stored`, checked by looking (his instruction, 2026-10-06)

**It reads the right way, and no fix was needed.** `4146.74 ← 4152.00` was rendered in the real app in Farsi
and right-to-left, photographed, and measured:

* **Geometry:** the opening price's `<bdi>` sits at x=497 and the closing price's at x=422 — so the RTL
  paragraph puts **open on the right and close on the left**, which is what the arrow has to agree with.
* **The glyph:** `←` renders pointing **left**, from open towards close. Correct.
* **And it is stable, not a Chromium accident:** U+2190 has `Bidi_Mirrored = 0` — arrows are *not* mirrored by
  the bidi algorithm, unlike `<` or `(`, which are. So the glyph points left in any engine, while the ordering
  that makes that correct comes from the paragraph direction. The English `→` is correct for the same reason
  in reverse.

The one thing worth knowing: it is the *pair's order* doing the work, so if a future edit ever isolated the
two prices together as one left-to-right run, the arrow would have to become `→` in the same edit.

---

## 25. Recording a trade from a deal (day 21B) — **REMOVED with the fill panel (SYNC-1, D-442); what moved is §47** — was APPROVED by the owner, 2026-10-07

Nine strings, in `client/features/fill/locale/`, added beside §22's plan fill rather than in a file of
their own — same panel, same vocabulary. **Approved with three corrections**, applied to the table below
and marked `(ruled 2026-10-07)`; the heading `معامله‌های انجام‌شده` was ruled **kept**. §22 and §21 are
still awaiting a ruling; §23's and §24's approvals settled those two.

Vocabulary reused rather than reinvented: `نماد` for instrument (ruled 2026-10-06, D-267), and `تیکت`,
`ترمینال`, `متاتریدر` from §20 and §22. `#trade` stays Latin wherever the tag itself is shown, as `#plan`
does. Every figure — tickets, symbols, counts, minor units — stays Latin inside `ltr` (D-163): a ticket
read backwards is a different ticket.

| key | where | English | Farsi |
|---|---|---|---|
| `deals.title` | section heading in the fill panel | Trades executed | معامله‌های انجام‌شده |
| `deals.fill` | the control on a deal's row | Record this trade | ثبت این معامله |
| `deals.empty` | when the day has no executed deals | No executed trades in the terminal for this day. | برای این روز معاملهٔ انجام‌شده‌ای در ترمینال نیست. |
| `deals.omitted` | one line under the rows | *N* deposit and withdrawal rows are not shown; they are not trades. | *N* ردیف واریز و برداشت نشان داده نشده؛ این‌ها معامله نیستند. **(ruled 2026-10-07)** |
| `deals.notAnOpening` | refusal, per row | This is the closing side of a *SYMBOL* position, not the entry. A result card will be filled from it later; the entry row for this same position is above or below it in this list. | این سمت بستن یک پوزیشن *SYMBOL* است، نه ورود آن. بعداً کارت نتیجه از آن پر می‌شود؛ ردیف ورودِ همین پوزیشن، بالاتر یا پایین‌تر در همین فهرست است. **(ruled 2026-10-07)** |
| `deals.feeCharged` | refusal, per row | The broker charged a fee on this deal (*0.25 USD*) and this journal has nowhere to record it, so nothing was filled. Record this trade by hand. | بروکر روی این معامله کارمزدی گرفته (*0.25 USD*) و این ژورنال جایی برای ثبتش ندارد، پس چیزی پر نشد. این معامله را دستی ثبت کنید. **(ruled 2026-10-07: in money, not `به یکای خرد`)** |
| `deals.alreadyRecorded` | refusal, per row | *TICKET* is already on a #trade in this account, so it cannot be recorded twice. | *TICKET* همین حالا روی یک #trade در این حساب هست، پس دوباره ثبت نمی‌شود. |
| `deals.clockUnmeasurable` | one line above the rows | The broker's clock could not be measured just now, so these trades will open with your own time rather than the broker's. The broker's own stamp is shown on each row and is saved with the card. | ساعت بروکر همین حالا اندازه‌گیری نشد، پس این معامله‌ها با زمان خودتان باز می‌شوند، نه زمان بروکر. مهر زمانی خود بروکر روی هر ردیف نشان داده شده و با کارت ذخیره می‌شود. |

Two refusals are reused from §22 unchanged, because they are the same refusals: `unknownSymbol` (which is
what refuses **US30**) and `scaleMismatch`.

### The three questions, answered on 2026-10-07

1. **`معامله‌های انجام‌شده` for "Trades executed" — KEPT.** `اجراشده` was offered as the alternative and
   declined. The word still does the job the question asked of it: it separates *this has happened* from
   *this is waiting*, in a panel that shows both.

2. **`ردیف موجودی` for a balance entry — REPLACED by `ردیف واریز و برداشت`.** The owner named them
   directly, which was the second option in the question, and the English followed: "deposit and withdrawal
   rows", not "balance entries" with the plain words in a bracket after it. The semicolon replaces the colon
   in both languages.

3. **The three refusals that must not read as faults — two corrections, and neither was about blame.**
   `deals.notAnOpening`'s last clause did not say above or below *what*, in a list ordered by time where
   the two halves of one position can be hours apart; it now names the position. And `deals.feeCharged`
   stated the figure `به یکای خرد` — he reads his History tab in dollars, so a journal that answers in
   hundredths is asking him to do the conversion. The figure is now money, with the account's currency, and
   its sign stays the broker's.

### One thing that is not a question

`#trade` is left Latin inside a Farsi sentence (`روی یک #trade در این حساب`), exactly as `#plan` is in §22.
It is the hashtag the card is named by on screen, so translating it would name something that does not
appear anywhere.

---

## 25a. The panel's own heading, and what it promises (day 21C) — **REMOVED with the fill panel (SYNC-1, D-442)** — was: heading APPROVED 2026-10-07; the note still PROPOSED

Two strings the panel already had, both of which 21C made **untrue** rather than merely dated. They are kept
out of §25's table above, which is approved as a table of nine, because these two are 21C's own — the
heading was ruled on the same day, and the note still awaits him.

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the panel's heading, and its region's accessible name | From MetaTrader | از متاتریدر |
| `note` | one line under the heading | The numbers come from the terminal. The timeframe and your reasoning are yours to write. | عددها از ترمینال می‌آیند. تایم‌فریم و دلیل شما را خودتان می‌نویسید. |

**Why each changed, and what it was.**

1. `title` was `پر کردن پلن از متاتریدر` — *"fill a plan from MetaTrader"*. The panel has filled trades as
   well as plans since 21B, so the heading named one of its two halves. Neutral rather than longer: `از
   متاتریدر` sits above both, and the control that opens it already says `پر کردن از متاتریدر`, which does
   not change. **RULED 2026-10-07: `از متاتریدر` stands.** The alternative offered was `پلن و معامله از
   متاتریدر`, which names both halves and was declined — the two sub-headings below already say those words,
   and the heading does not need to repeat the verb the button beside it carries.

2. `note` ended `و زمان را خودتان می‌نویسید` — *"and the time are yours to write"*. That was true of a `#plan`,
   which the terminal has no instant for, and it is **false of a `#trade` recorded from a deal**: its time is
   the broker's own stamp converted to his offset (§25's `clockUnmeasurable` is the case where it is not).
   A sentence that is right about half a panel is worse than a shorter one, so the clause came out rather
   than being split in two. **The question:** should the note instead say where a trade's time comes from, or
   is the row's own stamp — shown on every row — enough?

---

## 26. A backup press that found nothing to save (day 21C) — **PROPOSED, awaiting the owner's ruling**

One string, in `client/features/backup/locale/`, beside §11's backup panel. The button used to write a new
folder on every press even when nothing had changed; it now skips, and this is what it says instead.

| key | where | English | Farsi |
|---|---|---|---|
| `unchanged` | under the Back up now button, where `saved` is said | Nothing has changed since the backup taken *12 Sep at 14:30* — no new copy was needed. | از پشتیبانِ *12 Sep ساعت 14:30* چیزی تغییر نکرده — نسخهٔ تازه‌ای لازم نبود. |

It is said in the same quiet line as `saved`, in the same style, and **not** as a warning: nothing went
wrong, and the thing he pressed the button to find out — that his journal is backed up — is true. The time
is named so the answer is a fact about his journal rather than a refusal, and it reuses §11's `takenAt`.

**The question:** does `چیزی تغییر نکرده` read as *there was nothing to save* rather than as *the button did
not work*? That is the one way this sentence could fail.

## 27. Two instruments, and no symbol picked yet (day 22) — **APPROVED by the owner, 2026-10-08**

One string, in `client/features/cards/risk/locale/`, beside §4's position boxes. With US30 beside XAUUSD the
journal no longer picks an instrument for him (D-273, D-305), so until he picks one the three price boxes are
disabled — a price has no format until its symbol says how many decimals it has — and this line, said once
under them, is why. It was proposed and approved in the same session, before any code used it.

| key | where | English | Farsi |
|---|---|---|---|
| `position.pickSymbolFirst` | under Entry / Stop / Target, while Symbol is empty and there is more than one instrument | Pick a symbol first — the price format depends on it. | اول نماد را انتخاب کنید — قالب قیمت به آن بستگی دارد. |

## 28. The broker's figures on a trade (day 23A) — **APPROVED by the owner, 2026-10-08**

Four strings, in `client/features/cards/broker-facts/locale/`. A `#trade` recorded from a deal has carried
the broker's commission, swap and own clock since 21B; nothing showed them until now. They appear in two
places: one quiet line on the card under the position (commission and swap), the broker's clock under the
card's own time, and a read-out in the form when a deal filled it. Shown only when the broker supplied
them; a hand-written trade shows none of the four.

| key | where | English | Farsi |
|---|---|---|---|
| `commission` | card line and form read-out, before *-0.07 USD* | Commission | کمیسیون |
| `swap` | card line and form read-out, before *0.00 USD* | Swap | سواپ |
| `brokerTime` | form read-out, before *2026-10-06 11:35:33* | Broker time | زمان بروکر |
| `brokerClock` | under the card's own time, before *11:35:33* | broker | ساعت بروکر |

`بروکر` and `کمیسیون` are words already approved (§23, §25's `profitHint`). **The questions:**

1. Is `سواپ` the word you use, or do you say `سوآپ` or `بهره`? MetaTrader's Persian build is the reference.
2. Under the time, `بروکر 11:35:33` is two words. Does it read as *the broker's clock said 11:35:33*, or
   does it want `ساعت بروکر`? Space is tight there: it sits under `12:05` in the card's narrow time column.

**Answered on 2026-10-08:** (1) `سواپ` — approved as written. (2) `ساعت بروکر` — the stamp reads
`ساعت بروکر 11:35:33`. English is unchanged (`broker 11:35:33`).

## 29. Syncing a day with MetaTrader (day 23A-2) — **APPROVED by the owner, 2026-10-08**

`client/features/day-sync/locale/`. The control in the day's bar, beside "Fill from MetaTrader", and the preview
it opens. A row's own refusals (unknown symbol, scale, fee) reuse the fill's sentences (§22, §25).

| key | where | English | Farsi |
|---|---|---|---|
| `open` | the day's bar | Sync this day | همگام‌سازی این روز |
| `title` | the panel's heading | Sync this day with MetaTrader | همگام‌سازی این روز با متاتریدر |
| `close` / `refresh` / `reading` | panel | Close / Read again / Reading the terminal… | بستن / خواندن دوباره / در حال خواندن ترمینال… |
| `note` | under the heading | Nothing is written until you confirm. Notes, timeframe and screenshots stay yours to add. | تا تأیید نکنید چیزی نوشته نمی‌شود. یادداشت، تایم‌فریم و تصویرها را خودتان اضافه می‌کنید. |
| `write(n)` | the confirm | Write 3 cards | نوشتن 3 کارت |
| `writing` | while writing | Writing… | در حال نوشتن… |
| `nothingToWrite` | no rows | Nothing new on this day: the journal already holds everything MetaTrader shows. | در این روز چیز تازه‌ای نیست: ژورنال همهٔ آنچه متاتریدر نشان می‌دهد را دارد. |
| `written(n)` | after the confirm | 2 cards written. | 2 کارت نوشته شد. |
| `fromPlan` | a trade row with its plan | from its plan | از پلن خودش |
| `twin(time)` | under a row a typed card may already be | *Replaced in 23B-1 by §30's `twin(hashtag, time)`, which names the row's own kind.* | — |
| `synced(n)` | below the rows | Already in the journal: 2. | از قبل در ژورنال: 2. |
| `notYet(o, c)` | below the rows | Not synced yet: 3 cancelled or expired orders, 2 closing deals. | هنوز همگام نشده: 3 سفارش لغوشده یا منقضی، 2 معاملهٔ خروج. |
| `noEntry` — ***changed*, §56 question 3 (2026-10-13, D-540)** | a stop-limit order | … names no entry price (a stop-limit's is not read), so no plan is written for it. | … قیمت ورود ندارد (قیمت سفارش معلق استاپ‌لیمیت خوانده نمی‌شود)، پس پلنی برایش نوشته نمی‌شود. — approved before: «(قیمت سفارش استاپ‌لیمیت خوانده نمی‌شود)» |
| `orderUnreadable` | an order whose symbol the terminal cannot describe | …: the terminal cannot describe GBPJPY, so it is not priced. | …: ترمینال نماد GBPJPY را توصیف نمی‌کند، پس قیمت‌گذاری نمی‌شود. |
| `orderUnconvertible` | an order that will not convert exactly | … could not be read exactly: … | … دقیق خوانده نشد: … |
| `clockRefused` | the whole sync refused | The broker's clock could not be measured, so which day each deal belongs to is unknown and nothing is synced. Read again when the market is open; a single deal can still be filled from the panel beside this one. | ساعت بروکر سنجیده نشد، پس معلوم نیست هر معامله مال کدام روز است و چیزی همگام نمی‌شود. وقتی بازار باز است دوباره بخوانید؛ یک معامله را هنوز می‌توان از پنل کناری پر کرد. |
| `bindingRefused` | the whole sync refused | This journal account is not bound to the terminal's login. Bind it from "Fill from MetaTrader" first. | این حساب ژورنال به حساب ترمینال وصل نیست. اول از «پر کردن از متاتریدر» وصلش کنید. |
| `changed` | a 409 | MetaTrader or the journal changed since this preview. Here is the new one — check it and confirm again. | متاتریدر یا ژورنال از این پیش‌نمایش به بعد تغییر کرده است. این نسخهٔ تازه است — بررسی کنید و دوباره تأیید کنید. |

**The questions:**
1. `همگام‌سازی` for "sync" — or do you say `سینک`?
2. `معاملهٔ بسته‌شدن` for a closing deal reads stiffly. Is `معاملهٔ خروج` better?

**Answered on 2026-10-08:** (1) `همگام‌سازی` — approved as written. (2) A closing deal is `معاملهٔ خروج`, and an
opening deal is `معاملهٔ ورود` — both now the glossary's. `notYet` changed accordingly; nothing else in §29 named
either.

## 30. Linking a card you typed, and a card you deleted (day 23B-1) — **APPROVED by the owner, 2026-10-08**

`client/features/day-sync/locale/`. A sync row beside a card you typed now offers three choices, and a row whose card
you deleted says so. Tickets in these sentences are the bare number (`342040841`), as you asked; the hashtag beside
it says what the number is. `ساعت بروکر` beside each row's time is §28's approved word, reused.

| key | where | English | Farsi |
|---|---|---|---|
| `twin(hashtag, time)` | under a row a typed card may already be | A #trade you wrote at 15:22 may already be this — so it is not ticked. | یک #trade که ساعت 15:22 نوشته‌اید شاید همین باشد — برای همین تیک نخورده. |
| `choice.skip` | first choice, chosen by default | Skip | فعلاً نه |
| `choice.write` | second choice | Write a new card | یک کارت تازه بنویس |
| `choice.link(hashtag, time)` | third choice | Link to your #trade at 15:22 | وصل به #trade ساعت 15:22 خودتان |
| `fills(columns)` | under a row with a typed card | Linking fills only what is empty on it: ticket, commission, swap, broker time. | وصل کردن فقط جاهای خالی آن را پر می‌کند: تیکت، کمیسیون، سواپ، ساعت بروکر. |
| `keeps(columns)` | when your card already holds a different value | What you typed stays: commission -1.00 USD. | آنچه خودتان نوشته‌اید می‌ماند: کمیسیون -1.00 USD. |
| `column.*` | the names in the two lines above | ticket / the plan it came from / commission / swap / broker time | تیکت / پلنی که از آن آمده / کمیسیون / سواپ / ساعت بروکر |
| `planTwin(hashtag, time)` | a checkbox under a deal no ticket links to a plan | Taken from your #plan of 15:21 | از #plan ساعت 15:21 خودتان گرفته شده |
| `deleted(hashtag, when)` | under a row whose card you deleted | You deleted the #trade that held this, on 2026-10-07 09:00 — so it is not ticked. Tick it to write it again, or restore the deleted card instead. | این روی یک #trade بود که در 2026-10-07 09:00 پاکش کردید — برای همین تیک نخورده. برای نوشتن دوباره تیکش بزنید، یا کارت پاک‌شده را برگردانید. |
| `confirm(w, l)` | the confirm, when some rows are links | Write 2 cards · link 1 | نوشتن 2 کارت · وصل کردن 1 |
| `writtenAndLinked(w, l)` | after that confirm | 2 written, 1 linked. | 2 کارت نوشته شد، 1 کارت وصل شد. |

**The questions:**
1. `وصل کردن` for "link" — or `پیوند دادن`?
2. `رد کن` for "skip" reads curt. `فعلاً نه`?
3. `تیکت` for the ticket number — the word MetaTrader's Persian build uses?

**Answered on 2026-10-08 (day 23B-1b):** (1) `وصل کردن` — approved as written. (2) Skip is `فعلاً نه`, the word the
fill panel already uses for its own cancel (`fill/locale/fa.ts`); `choice.skip` changed accordingly. (3) `تیکت` —
kept as written.

## 31. A `#result` from its closing deal, in the sync (day 23B-1d) — **APPROVED by the owner, 2026-10-08**, every row (the delete-dialog sentences re-ruled word for word, and `tradeNotInJournal` and `manySettled` approved as proposed, on 2026-10-08 — see the end of this section)

`client/features/day-sync/locale/`. The sync will propose one `#result` per closing deal — a partial close is two rows,
one per deal. Only what the row says is here; the card itself shows nothing new (`scope-warden`, 23B-1b). Reused, not
re-asked: `کمیسیون`, `سواپ`, `ساعت بروکر` (§28), `معاملهٔ خروج` / `معاملهٔ ورود` (§29), and §30's `twin` and `deleted`,
which already name the row's own kind.

| key | where | English | Farsi |
|---|---|---|---|
| `net(amount)` | a `#result` row, its amount — profit + commission + swap of that one deal | net -4.13 USD | نتیجهٔ خالص -4.13 USD |
| `fromTrade` | a `#result` row ticked with the `#trade` row above it | from its trade | مربوط به همین معامله |
| `fromTypedTrade(hashtag, time)` | a `#result` row whose trade is a card already in the journal | from your #trade at 14:01 | از #trade ساعت 14:01 خودتان |
| `noTrade` | a `#result` row whose opening deal is in neither the journal nor this read | Its opening deal is not in the journal or in this read, so it is written without its #trade. | معاملهٔ ورودش نه در ژورنال است نه در این خواندن، پس بدون #trade خودش نوشته می‌شود. |
| `notClosing(ticket)` — **PROPOSED, reworded 23B-1c** | a reversal (`INOUT`) — the only deal that is neither an opening nor a closing one | *(hypothetical ticket)* 390000001 is a reversal (INOUT), which the journal does not record as a #result. | 390000001 یک معاملهٔ برگشتی (INOUT) است و ژورنال برایش #result نمی‌نویسد. |
| `notYet(o)` | below the rows — closing deals are no longer "not synced" | Not synced yet: 3 cancelled or expired orders. | هنوز همگام نشده: 3 سفارش لغوشده یا منقضی. |

**The questions:**
1. `خالص` for a deal's net — or `سود/زیان خالص`?
2. `از معاملهٔ خودش` parallels §29's `از پلن خودش` — does it read naturally for a result?

**Answered on 2026-10-08 (day 23B-1c):** (1) `نتیجهٔ خالص`. (2) `مربوط به همین معامله`. The rest approved as written.

**`notClosing` corrected (23B-1c), and awaiting a new ruling.** Its example cited **342040905**, which spike 21D's CSV
measured as a *closing* deal: `OUT`, reason 0, position 385781746, closed by hand at broker 13:36:15, eleven seconds after
`342040841` opened it. The classifier (`sideOfDeal`) reads it as closing, and `shared/schemas/deal.test.ts` holds that with
his real deal. The only deal that is neither side is `INOUT`, a **reversal**, which closes one position and opens another.
"is not a closing deal" would be untrue for it, so the sentence now names it. A hedging account, which his is, never
produces one, so no real ticket of his can be the example; `390000001` is hypothetical. **Approved wording was the old
sentence; this one is proposed.**

**Two more rows, PROPOSED (23B-1c) — the permanent-delete dialog once a `#result` settles a `#trade`.** 0014 added that
link. Today every sentence in that dialog says "recorded from", which is false for a result, so the count of results
settling a trade is not shown yet. Nothing writes the link before 23B-1d, which must ship these sentences with its first
write (CLAUDE.md rule 6: a delete states the true child counts).

| key | where | English | Farsi |
|---|---|---|---|
| `settledBy(count, hashtag, from)` | deleting a `#trade` for good that live results settle | 2 #result settle this #trade. Their link to it will be lost, and cannot be put back. | 2 #result این #trade را تسویه می‌کنند. پیوندشان با آن از بین می‌رود و دیگر برنمی‌گردد. |
| `settledByDeleted(count, hashtag)` | the same, for deleted results | 1 deleted #result settles it as well, and would be restored without the link. | 1 #result حذف‌شده هم آن را تسویه می‌کند و اگر بازگردانی شود، بدون این پیوند برمی‌گردد. |

**The question:** 3. `تسویه می‌کند` for "settles" — or another word for a result closing its trade?

**Ruled on 2026-10-08 (day 23B-1d):** `notClosing` — approved as proposed. The two delete-dialog sentences — approved
**with the owner's change**: «کارت‌های نتیجهٔ همین معامله» in place of «تسویه می‌کند» ("this trade has 2 result cards;
they stay, only the link goes"). As shipped — **please check the wording the change produced**:

| key | English | Farsi |
|---|---|---|
| `settledBy(count, hashtag, from)` | This #trade has 2 #result cards. They stay; only their link to it is lost, and cannot be put back. | این #trade 2 کارت نتیجهٔ همین معامله دارد. کارت‌ها می‌مانند؛ فقط پیوندشان با آن از بین می‌رود و دیگر برنمی‌گردد. |
| `settledByDeleted(count)` | 1 deleted result card belongs to it as well, and would be restored without the link. | 1 کارت نتیجهٔ همین معامله هم حذف‌شده است و اگر بازگردانی شود، بدون این پیوند برمی‌گردد. |

**Two new rows, PROPOSED (23B-1d)** — each needed so a sentence stays true:

| key | where | English | Farsi |
|---|---|---|---|
| `tradeNotInJournal(hashtag, day)` | a `#result` row whose opening deal *was* read — on another day — but no `#trade` holds it; `noTrade` ("not in this read") would be false there | Its opening deal, on 2026-10-05, is in no #trade yet, so it is written without one. Sync that day first to link them. | معاملهٔ ورودش، در 2026-10-05، هنوز در هیچ #trade نیست، پس بدون آن نوشته می‌شود. برای پیوندشان، اول آن روز را همگام کنید. |
| `manySettled(count)` | deleting a **selection** for good, where no one hashtag is true of every card | 2 result cards of these stay; only their link is lost, and cannot be put back. | 2 کارت نتیجهٔ این معامله‌ها می‌مانند؛ فقط پیوندشان از بین می‌رود و دیگر برنمی‌گردد. |

**Ruled on 2026-10-08 (day 23B-2).** `tradeNotInJournal` and `manySettled` — **approved as proposed**. The two
delete-dialog sentences — **re-ruled word for word**, and shipped exactly so; the English now follows them:

| key | English | Farsi |
|---|---|---|
| `settledBy(count, hashtag, from)` | This #trade has 2 result cards. The cards stay; only their link to this trade is lost, and does not come back. | این #trade، 2 کارت نتیجه دارد. کارت‌ها می‌مانند؛ فقط پیوندشان با این معامله از بین می‌رود و برنمی‌گردد. |
| `settledByDeleted(count)` | 1 deleted result card also belongs to this trade; if restored, it comes back without this link. | 1 کارت نتیجهٔ حذف‌شده هم مال همین معامله است؛ اگر بازگردانی شود، بدون این پیوند برمی‌گردد. |

**Two things to check.**
- **`settledBy` with one card** is derived from the plural: «این #trade، 1 کارت نتیجه دارد. کارت می‌ماند؛ فقط پیوندش با
  این معامله از بین می‌رود و برنمی‌گردد.» You saw only the plural written out.
- **`tradeNotInJournal`** says «پس بدون آن نوشته می‌شود» ("so it is written without one"). Since 23B-2 that row starts
  **unticked**, on your ruling, so the sentence now says what ticking it would do. It still reads true and was kept
  as approved. Say if you want it to say "so it is not ticked" instead.

**Ruled on 2026-10-08 (day 23B-3).**
- **`settledBy` with one card — approved as written:** «این #trade، 1 کارت نتیجه دارد. کارت می‌ماند؛ فقط پیوندش با این
  معامله از بین می‌رود و برنمی‌گردد.» The code already produced exactly this; only its note changed.
- **`tradeNotInJournal` — re-worded by the owner** for the row as it now starts (unticked), shipped exactly so:

| key | English | Farsi |
|---|---|---|
| `tradeNotInJournal(hashtag, day)` | Its opening deal, on 2026-10-05, is in no #trade yet, so it is not ticked. If you tick it, it is written without a #trade; better to sync that day first. | معاملهٔ ورودش، در 2026-10-05، هنوز در هیچ #trade نیست، پس تیک نخورده. اگر تیکش بزنید بدون #trade نوشته می‌شود؛ بهتر است اول آن روز را همگام کنید. |

## 32. The accounts list: the balance now (day 23B-1d) — **no new copy**

Each account row shows its current balance first and the starting balance under it. The current figure is labelled with
the month header's approved `balance` («موجودی») and the second line keeps `row.starting` («اولیه»). Nothing
here needs a ruling; it is recorded so the reuse is visible.

## 33. The reconciliation badge and "sync what's missing" (day 23B-2) — **APPROVED by the owner, 2026-10-08** (23B-3)

`client/features/reconcile/locale/` and two rows in `client/features/day-sync/locale/`. Shipped marked PROPOSED, as
23B-1d did. Reused, not re-asked: `متاتریدر`, `ژورنال`, `ترمینال` (§20, §22), `همگام‌سازی`, `معاملهٔ ورود` (§29),
`ساعت بروکر` (§28), `تیک` (§30). **New words:** «تطبیق» for *reconcile*, «اختلاف» for *the difference*, «واریز» and
«برداشت» for *deposit* and *withdrawal*, «کارمزد» for a broker's *fee*.

Amounts arrive with their sign and currency (`-185.39 USD`, `+5.19 USD`). Tickets, days and times stay Latin and
isolated.

| key | where | English | Farsi |
|---|---|---|---|
| `reconciled` | beside the balance, when the journal equals MetaTrader to the cent | ✅ Matches MetaTrader | ✅ با متاتریدر یکی است |
| `differs(difference)` | beside the balance, otherwise — MetaTrader's balance less the journal's | ⚠ Off from MetaTrader by -185.39 USD | ⚠ اختلاف با متاتریدر: -185.39 USD |
| `cannot` | when MetaTrader cannot be read, followed by why | Cannot reconcile | تطبیق ممکن نیست |
| `unavailable.connector` | why | the connector is not running | رابط متاتریدر اجرا نیست |
| `unavailable.terminal` | why | MetaTrader is not running | متاتریدر باز نیست |
| `unavailable.unreadable` | why | MetaTrader's answer could not be read | پاسخ متاتریدر خوانده نشد |
| `unavailable.mismatched(login)` | why — the terminal is on another account | the terminal is on login 61000001, not this account's | ترمینال روی حساب 61000001 است، نه حساب این ژورنال |
| `syncMissing` | the action beside ⚠ | Sync what's missing | همگام‌سازی آنچه جا مانده |
| `title` | the dialog it opens | Reconcile with MetaTrader | تطبیق با متاتریدر |
| `figures(journal, mt5)` | the dialog's first line | Journal 10,000.00 USD · MetaTrader 9,814.61 USD | ژورنال 10,000.00 USD · متاتریدر 9,814.61 USD |
| `causesTitle` | heading of the causes | Why they differ | چرا فرق دارند |
| `unsynced(hashtag, ticket, day, amount)` | a deal the journal has no card for | #result 342001982 of 2026-10-06 is not in the journal yet (+5.19 USD). | #result 342001982 روز 2026-10-06 هنوز در ژورنال نیست (+5.19 USD). |
| `heldBack.twin` | after it — a card he typed may be it | A card you typed may already be it, so it is not ticked — your card is kept. | کارتی که خودتان نوشته‌اید شاید همین باشد، پس تیک نخورده — کارت شما می‌ماند. |
| `heldBack.deleted` | after it — he deleted its card | You deleted the card that held it, so it is not ticked. | کارتی را که این را داشت حذف کرده‌اید، پس تیک نخورده. |
| `heldBack.openingUnrecorded(hashtag)` | after it — its opening deal is in no `#trade` | Its opening deal is in no #trade, so it is not ticked. | معاملهٔ ورودش در هیچ #trade نیست، پس تیک نخورده. |
| `heldBack.tradeRowSkipped(hashtag)` | after it — its `#trade` row is unticked | It travels with its #trade row, which is not ticked. | همراه ردیف #trade خودش است که تیک نخورده. |
| `refused(ticket, amount, why)` | a deal the journal refuses by name | 342001982 (+5.09 USD) is not recorded by the journal: it carries a fee the journal has no column for. | 342001982 (+5.09 USD) را ژورنال ثبت نمی‌کند: کارمزدی دارد که ژورنال ستونی برایش ندارد. |
| `refusedWhy.unknownSymbol` | why | its symbol is not in the journal | نمادش در ژورنال نیست |
| `refusedWhy.reversal` | why | it is a reversal (INOUT) | یک معاملهٔ برگشتی (INOUT) است |
| `deposit(amount, time, ticket)` | a deposit after the first trade, or one the initial balance does not hold | A deposit of +500.00 USD at broker 2026-10-06 16:31:40 (400000001) is not in the journal — it cannot record deposits and withdrawals yet. | واریز +500.00 USD در ساعت بروکر 2026-10-06 16:31:40 (400000001) در ژورنال نیست — ژورنال هنوز واریز و برداشت را ثبت نمی‌کند. |
| `withdrawal(amount, time, ticket)` | the same, a withdrawal | A withdrawal of -500.00 USD at broker … | برداشت -500.00 USD در ساعت بروکر … |
| `resultDiffers(hashtag, ticket, recorded, deal)` | a `#result` whose money is not its deal's | Your #result for 342001982 says +5.26 USD; the deal says +5.19 USD. Your value is kept. | #result شما برای 342001982 می‌گوید +5.26 USD؛ معامله می‌گوید +5.19 USD. مقدار شما می‌ماند. |
| `unexplained(amount)` | under the causes, when they do not add up | Not explained by any of these: +0.01 USD. | توضیح داده نشده با هیچ‌کدام: +0.01 USD. |
| `allExplained` | under the causes, when they do | These explain the whole difference. | این‌ها همهٔ اختلاف را توضیح می‌دهند. |
| `causesUnknown.history` | the history could not be read | MetaTrader's history could not be read, so the causes are unknown. | تاریخچهٔ متاتریدر خوانده نشد، پس دلیل‌ها معلوم نیست. |
| `causesUnknown.clock` | the broker's clock was not measured | The broker's clock could not be measured, so the deals cannot be placed on their days. | ساعت بروکر سنجیده نشد، پس معامله‌ها را نمی‌شود روی روزشان گذاشت. |
| `missingTitle` (day-sync) | the all-days panel's heading | Sync what's missing | همگام‌سازی آنچه جا مانده |
| `beforeOpened(hashtag, day)` (day-sync) | a close whose opening deal is before the account opened in the journal | Its opening deal, on 2026-10-05, is before this account opened in the journal, so it is written without its #trade. | معاملهٔ ورودش، در 2026-10-05، پیش از باز شدن این حساب در ژورنال است، پس بدون #trade خودش نوشته می‌شود. |
| `missingNothing` (day-sync) | the panel, when nothing is missing | Nothing is missing: the journal holds every deal MetaTrader shows since this account opened. | چیزی جا نمانده: ژورنال همهٔ معامله‌هایی را که متاتریدر از باز شدن این حساب نشان می‌دهد دارد. |

**The questions:**
1. «تطبیق» for *reconcile* — or «مقایسه» / «هم‌خوانی»?
2. «یکی است» for *matches* — or «برابر است»?
3. «کارمزد» for a broker's *fee*, beside the approved «کمیسیون» for commission?

**Answered on 2026-10-08 (day 23B-3):** (1) «تطبیق». (2) «یکی است». (3) «کارمزد» for a broker's fee, distinct from
«کمیسیون». Every row approved as proposed. One row still says what is true *today* and will change when it stops being
true: `deposit` / `withdrawal` end «ژورنال هنوز واریز و برداشت را ثبت نمی‌کند» — deposits become syncable rows with the
`#balance` kind in 23B-4, and that session brings the new sentence here as PROPOSED.

## 35. The broker clock by date, and the `#balance` kind (day 23B-4) — **RULED by the owner, 2026-10-08 (applied in 23B-5)**

> **His rulings.** Q1: «واریز یا برداشت» **approved**. Q2: «اختلاف ساعت» **approved**. Q3: «جای‌گذاری می‌شود» **replaced** —
> the clock notice is now his own sentence, verbatim: «ساعت متاتریدر از +03:00 به +02:00 تغییر کرد (بروکر 2026-10-26). هر
> معامله با ساعتِ همان تاریخ، در روز درستش ثبت می‌شود؛ کارت‌های قبلی زمانشان را نگه می‌دارند.» `clockAssumed` was
> re-checked for the same word: it never held «جای‌گذاری», so it stands as approved. Opening deposits that do not add up
> start unticked — approved. Rows below not named in a ruling stay as proposed.

(§34 is held for 23B-5's closures, as the queue names it.) Shipped marked PROPOSED, as 23B-1d and 23B-2 did. Files:
`client/features/cards/kinds/balance/locale/`, `client/features/clock-notice/locale/`, and rows in
`client/features/day-sync/locale/` and `client/features/reconcile/locale/`. Reused, not re-asked: «واریز» and «برداشت»
(§33), «موجودی» (balance, the month header), «اولیه» (initial, `#/accounts`), «ساعت بروکر» (§28), «تیک» (§30),
«متاتریدر». Offsets, amounts, tickets and days stay Latin and isolated (`+03:00`, `+500.00 USD`).

| key | where | English | Farsi |
|---|---|---|---|
| `label` (kind) | the kind's name — the delete dialog, the deleted list | Deposit or withdrawal | واریز یا برداشت |
| `deposit` (kind) | the line under a `#balance` card with a positive amount | Deposit | واریز |
| `withdrawal` (kind) | the same, a negative amount | Withdrawal | برداشت |
| `clockAssumed` (day-sync) | under a sync row placed with an offset measured on another date | The broker's clock was not measured for this date, so its time uses the offset measured on another date — check it. | ساعت بروکر برای این تاریخ سنجیده نشده، پس زمانش با اختلاف ساعتِ تاریخ دیگری حساب شده — بررسی‌اش کنید. |
| `openingSum(sum, initial)` (day-sync) | under an opening deposit among ones that do not add up to the initial balance | Before your first trade, deposits and withdrawals add up to 10,000.01 USD, not the initial balance of 10,000.00 USD, so it is not ticked. Tick it only if the initial balance does not already hold it. | پیش از نخستین معامله، واریز و برداشت‌ها روی هم 10,000.01 USD می‌شوند، نه موجودی اولیهٔ 10,000.00 USD، پس تیک نخورده. فقط اگر موجودی اولیه آن را از قبل ندارد تیکش بزنید. |
| `heldBack.openingSum` (reconcile) | after an unsynced `#balance` cause held back for that reason | It is before your first trade, and those deposits and withdrawals do not add up to the initial balance, so it is not ticked — the initial balance may already hold it. | پیش از نخستین معاملهٔ شماست و این واریز و برداشت‌ها با موجودی اولیه جور درنمی‌آیند، پس تیک نخورده — شاید موجودی اولیه آن را از قبل داشته باشد. |
| `deposit(amount, time, ticket)` (reconcile) — **re-worded** | a deposit no card holds and no sync could offer (the clock or the login refused it) | A deposit of +500.00 USD at broker 2026-10-06 16:31:40 (400000001) is not in the journal yet. | واریز +500.00 USD در ساعت بروکر 2026-10-06 16:31:40 (400000001) هنوز در ژورنال نیست. |
| `withdrawal(amount, time, ticket)` (reconcile) — **re-worded** | the same, a withdrawal | A withdrawal of -500.00 USD at broker … is not in the journal yet. | برداشت -500.00 USD در ساعت بروکر … هنوز در ژورنال نیست. |
| `moved(from, to, day)` (clock notice) | one line under the balance, once, after the broker's offset changed | MetaTrader's clock moved from +03:00 to +02:00 (broker 2026-10-26). Each deal is placed by the clock of its own date; cards already written keep their time. | ساعت متاتریدر از +03:00 به +02:00 تغییر کرد (بروکر 2026-10-26). هر معامله با ساعتِ تاریخ خودش جای‌گذاری می‌شود؛ کارت‌هایی که قبلاً نوشته شده‌اند زمانشان را نگه می‌دارند. |
| `dismiss` (clock notice) | its button | Got it | متوجه شدم |

A `#balance` row in a sync preview reuses everything already approved: the hashtag, the ticket, his time and the
broker's, and the signed amount (`+500.00 USD`), with no new word.

**The questions:**
1. «واریز یا برداشت» for the kind's name — or «تراز» / «تراکنش حساب»?
2. «اختلاف ساعت» for the broker's *offset* (in `clockAssumed`) — or «منطقهٔ زمانی»?
3. «جای‌گذاری می‌شود» for a deal being *placed* on its date — or «ثبت می‌شود»?

## 34. Closures, withdrawn plans, and the fill panel's clock (day 23B-5) — **APPROVED by the owner, 2026-10-09** (applied in UX-1)

Shipped marked PROPOSED, as 23B-1d through 23B-4 did. «اختلاف ساعت» reused as approved in §35. Tickets, offsets and
times stay Latin and isolated.

| key | where | English | Farsi |
|---|---|---|---|
| `deals.clockAssumed` (fill) | under a row of the fill panel placed with an offset measured on another date | The broker's clock was not measured for this date, so this trade opens with the offset measured on another date — check its time. | ساعت بروکر برای این تاریخ سنجیده نشده، پس این معامله با اختلاف ساعتِ تاریخ دیگری باز می‌شود — زمانش را بررسی کنید. |
| `ended.*` (day-sync, plan-closure) | how an order ended | cancelled / expired / rejected | لغو شد / منقضی شد / رد شد |
| `endedOrder(state, time)` (day-sync) — ***changed*, §56 question 3 (2026-10-13, D-540)** | under a `#plan` row for an order already ended, unticked | This order was cancelled at broker 16:33:56, so it is not ticked. If you tick it, the plan is written already closed. | این سفارش معلق در ساعت بروکر 16:33:56 لغو شد، پس تیک نخورده. اگر تیکش بزنید، پلن از همان اول بسته نوشته می‌شود. — approved before: «این سفارش در ساعت بروکر …» |
| `closeAll(n)` (day-sync) — ***changed*, §56 question 3 (2026-10-13, D-540)** | the one tick for the plans the broker's order state closes | Close the 2 plans MetaTrader ended | بستن 2 پلنی که سفارش معلقشان در متاتریدر تمام شد — approved before: «… که سفارششان در متاتریدر تمام شد» |
| `closureLine(...)` (day-sync) — ***changed*, §56 question 3 (2026-10-13, D-540)** | one closure in the preview | #plan 15:48 — order 385836186 cancelled at broker 16:33:56 | #plan 15:48 — سفارش معلق 385836186 در ساعت بروکر 16:33:56 لغو شد — approved before: «— سفارش 385836186 …» |
| `closeOnly(n)` / `closed(n)` (day-sync) | the confirm when only closures are chosen / after it | Close 2 plans / 2 plans closed. | بستن 2 پلن / 2 پلن بسته شد. |
| `withdraw` (plan-closure) | the button on an open plan holding no order | I withdrew this plan | این پلن را کنار گذاشتم |
| `withdrawn(time)` + `reopen` (plan-closure) | the line on a withdrawn plan, and its undo | Withdrawn at 17:02. · Reopen | ساعت 17:02 کنار گذاشته شد. · باز کردن دوباره |
| `byBroker(ticket, state, time)` (plan-closure) — **re-worded by his ruling**; ***changed*, §56 question 3 (2026-10-13, D-540)** | the line on a plan the broker's order state closed | Closed by MetaTrader: order 385836186 cancelled at broker 16:33:56. | cancelled: با لغو سفارش معلق 385836186 در متاتریدر بسته شد (ساعت بروکر 16:33:56). · expired: با منقضی شدن سفارش معلق 385836186 بسته شد (ساعت بروکر …). · rejected: با رد شدن سفارش معلق 385836186 بسته شد (ساعت بروکر …). — his own wording of 2026-10-09 said «سفارش» alone; «معلق» added by his answer in session B's plan dialog |
| `note`, `amount`, `ticket`, `locked` (`#balance` form) | the edit form of a deposit — his text only | Note · Amount · Ticket · Amount, ticket and time are MetaTrader's and stay as it wrote them. | یادداشت · مبلغ · تیکت · مبلغ، تیکت و زمان از متاتریدر است و همان‌طور که نوشته مانده. |
| `title`, `cards`, `sum`, `twice`, `save`, `back` (opening-balance warning) | before a changed initial balance is saved, when `#balance` cards precede the first trade (D-357 (1)) | Before you change the initial balance · These #balance cards are before your first trade: · Together they are 500.00 USD; the new initial balance is 500.00 USD. · They add up to the new initial balance exactly — so that money would count twice … · Save anyway · Back to the form | پیش از تغییر موجودی اولیه · این کارت‌های #balance پیش از نخستین معاملهٔ شما هستند: · روی هم 500.00 USD می‌شوند؛ موجودی اولیهٔ تازه 500.00 USD است. · دقیقاً با موجودی اولیهٔ تازه برابرند — پس این پول دو بار شمرده می‌شود … · با این حال ذخیره کن · بازگشت به فرم |

**The questions:** (1) «کنار گذاشتم» for *withdrew* a plan — or «لغو کردم»? (2) «بست» for the broker *closing* a plan.

> **His rulings (2026-10-09).** Q1: «کنار گذاشتم» **approved** — «لغو کردم» would collide with MetaTrader's own *cancel*.
> Q2: a bare «بست» **rejected** — a plan the broker closed must say *why*: «با لغو سفارش در متاتریدر بسته شد» /
> «با منقضی شدن سفارش بسته شد» / «با رد شدن سفارش بسته شد». `byBroker` now takes the raw order state so each language
> builds its own cause; the ticket and the broker's time stay Latin and isolated. Every other row is approved as proposed.


## 36. Delete all, archive, the sidebar (UX-1) — **APPROVED by the owner, 2026-10-09** (applied in 23C-1)

Shipped marked PROPOSED, as every section after the review has been. Reused, not re-asked: «حذف», «بازگردانی» (the undo
strip, §17), «برای همیشه حذف» (§21), «تصویر», «حساب‌ها», «ویرایش», «متاتریدر», «محاسبهٔ حجم» (the calculator's approved
title, §7), «پشتیبان» (the backup panel's title). The sidebar's items are each page's own approved title, so only four
words in it are new. Counts and dates stay Latin and isolated.

| key | where | English | Farsi |
|---|---|---|---|
| `wholeDay.open` / `openLabel(n)` (deletion) | the small bin button in the day's bar, and its name | Delete all · Delete all 3 cards of this day… | حذف همه · حذف همهٔ 3 کارت این روز… |
| `wholeDay.title(day)` | the confirmation's title | Delete every card of 2026-10-09? | همهٔ کارت‌های 2026-10-09 حذف شود؟ |
| `wholeDay.body(cards, images)` | its count | This deletes 3 cards and 2 images. / … They have no images. | 3 کارت و 2 تصویر حذف می‌شود. / 3 کارت حذف می‌شود. تصویری ندارند. |
| `wholeDay.linked(n)` | when cards on other days are linked to these | 1 card on another day is linked to these — a trade recorded from a plan, or a result of a trade. It stays, but loses that link once these are deleted for good. | 1 کارت در روزهای دیگر به این‌ها وصل است — معامله‌ای که از یک پلن ثبت شده، یا نتیجهٔ یک معامله. می‌مانند، ولی وقتی این‌ها برای همیشه حذف شوند آن پیوند را از دست می‌دهند. |
| `wholeDay.scope` | always | No card of another day or another account is deleted. | هیچ کارتی از روزهای دیگر یا حساب‌های دیگر حذف نمی‌شود. |
| `wholeDay.window(s)` | the warning | You can undo it for 15 seconds; after that they are deleted for good, with their images. | تا 15 ثانیه می‌توانید بازگردانی کنید؛ بعد از آن با تصویرهایشان برای همیشه حذف می‌شوند. |
| `wholeDay.confirm(n)` / `changed` / `error` | the button; a day that changed since the dialog opened; a failure | Delete 3 cards · The day changed since this opened, so nothing was deleted. The numbers above are the day as it is now. · Could not delete the cards. | حذف 3 کارت · روز از وقتی این پنجره باز شد تغییر کرد، پس چیزی حذف نشد. عددهای بالا وضع کنونی روز است. · کارت‌ها حذف نشدند. |
| `row.archive` / `row.archiveError` (accounts) | the row's button; its failure | Archive · Could not archive the account. | بایگانی · حساب بایگانی نشد. |
| `archived.title` / `link(n)` | the page, and the link under the list | Archived accounts · Archived accounts (1) | حساب‌های بایگانی‌شده · حساب‌های بایگانی‌شده (1) |
| `archived.empty` | its empty state | No archived accounts. Archive one from Accounts to keep it out of the way without deleting anything. | حساب بایگانی‌شده‌ای نیست. از صفحهٔ حساب‌ها یکی را بایگانی کنید تا بی آن‌که چیزی حذف شود از جلوی چشم برود. |
| `archived.note` | above the list | An archived account keeps its cards, images and backups. It is only off the list and the switcher. | حساب بایگانی‌شده کارت‌ها، تصویرها و پشتیبان‌هایش را نگه می‌دارد؛ فقط از فهرست و انتخاب حساب کنار می‌رود. |
| `archived.on(day)` / `open` / `restore` / `restoreError` | the row's line and buttons | archived 2026-10-09 · Open · Back to accounts · Could not put the account back. | بایگانی 2026-10-09 · باز کردن · بازگرداندن به حساب‌ها · حساب به فهرست برنگشت. |
| `nav.label` / `account` / `journal` (app) | the sidebar's name, the switcher's label, its first item | Journal navigation · Account · Journal | منوی ژورنال · حساب · ژورنال |
| `nav.calculatorNeedsAccount` | the calculator item's hint off a journal | Open an account's journal to size a position against its balance. | برای محاسبهٔ حجم با موجودی یک حساب، اول ژورنال آن حساب را باز کنید. |

The bin's name says "delete all"; restoring an account to the list is «بازگرداندن به حساب‌ها», kept apart from a backup's
«بازیابی/بازگردانی» so the two never read as one action.

**The questions:**
1. «بایگانی» for *archive* — or «کنار گذاشتن» (which §34 now uses for a withdrawn plan)?
2. «بازگرداندن به حساب‌ها» for *unarchive* — or «خروج از بایگانی»?
3. «پیمایش ژورنال» for the sidebar's accessible name (screen readers only) — or «منوی ژورنال»?

**The owner's rulings (2026-10-09, day 23C-1):**
1. «بایگانی» — approved.
2. «بازگرداندن به حساب‌ها» — approved.
3. «منوی ژورنال» — the sidebar's screen-reader name, replacing «پیمایش ژورنال» (`client/app/locale/fa.ts`).

Every other row of this section is approved as proposed.


## 37. A trade's stops, and the sync's stop rows (day 23C-2) — **APPROVED by the owner, 2026-10-10** (applied in 5L-A)

Shipped marked PROPOSED, as every section after the review has been. Reused, not re-asked: «حد ضرر» and «حد سود» (the
brief's glossary), «متاتریدر», «ترمینال» (§22), «معامله», «ژورنال», and §35's `clockAssumed` sentence for a log stop
placed by an assumed clock. Prices and durations stay Latin and isolated.

| key | where | English | Farsi |
|---|---|---|---|
| `whenSet` (`kinds/trade/stops`) | the card's first stop line: the stop risk and R:R are computed from | Stop when set | حد ضرر اولیه |
| `source.ORDER` / `RECORDER` / `TERMINAL_LOG` — **re-worded by his ruling** | beside it: who saw it set | with the opening order · from the recorder · from this terminal's log | همراه سفارش ورود · از ثبت‌کننده · از لاگ همین ترمینال |
| `withoutStop(d)` + `units` | how long the trade ran without it, derived | 1 min 40 s without a stop | 1 دقیقه 40 ثانیه بدون حد ضرر |
| `startup` — **re-worded by his ruling** | the open position's stop when the recorder started — never "when set" | Seen at startup | دیده‌شده هنگام روشن شدن ثبت‌کننده |
| `atClose` / `atCloseNote` | the closing deal's stop, never used for risk | Stop at close · may differ from the stop when set | حد ضرر هنگام بستن · ممکن است با حد ضرر اولیه فرق داشته باشد |
| `stop` / `target` | the pair's labels on those two lines | SL · TP | حد ضرر · حد سود |
| `stopAll(n)` (day-sync) | the stop group's one tick in the preview | Write the stops MetaTrader saw onto 2 trades already in the journal — empty fields only | نوشتن حد ضررهایی که متاتریدر دید روی 2 معاملهٔ موجود در ژورنال — فقط خانه‌های خالی |
| `stopsOnly(n)` / `stopped(n)` | the button when only stops are ticked; the message after | Write the stops of 2 trades · Stops written on 2 trades. | نوشتن حد ضرر 2 معامله · حد ضرر 2 معامله نوشته شد. |
| `stopKept(v)` | under a row whose card holds a stop he typed | Yours is kept: SL 4140.00. | مقدار خودتان نگه داشته شد: حد ضرر 4140.00. |
| `stopDropped` | a first stop on the winning side of the entry | Its first stop was on the winning side of the entry, so it is not written as the stop. | نخستین حد ضررش در سمت سودِ ورود بود، پس به‌عنوان حد ضرر نوشته نمی‌شود. |

The refusal on editing a recorded stop is the server's own sentence, in English, like every other repository refusal.

**The questions:**
1. «حد ضرر اولیه» for *stop when set* — or «حد ضرر هنگام گذاشتن»? "Initial" is shorter; "when set" is the spec's word.
2. «رکوردر» for the EA — or «ثبت‌کننده»?
3. «دیده‌شده هنگام شروع رکوردر» for *seen at startup* — or a shorter «هنگام شروع رکوردر»?

**The owner's rulings (2026-10-10, 5L-A):**
1. «حد ضرر اولیه» — approved.
2. «ثبت‌کننده», not «رکوردر» — everywhere the EA is named (`kinds/trade/stops/locale/fa.ts`).
3. «دیده‌شده هنگام روشن شدن ثبت‌کننده» — his own wording, replacing «دیده‌شده هنگام شروع رکوردر».

Every other row of this section is approved as proposed.


## 38. A weekend read: the clock placed by a stored measurement (D-380) — **APPROVED by the owner, 2026-10-10** (applied in 5L-A)

Shipped marked PROPOSED. Reused: «ساعت بروکر», «اختلاف ساعت» (§35), «بازار», «ردیف». Dates and offsets stay Latin and isolated.

| key | where | English | Farsi |
|---|---|---|---|
| `clockFrom(day, offset)` (day-sync) | one line above the preview's rows | The market is closed, so the broker's clock could not be measured now. Every row uses the offset measured on 2026-10-09 (+03:00) and is marked clock assumed — check the times. | بازار بسته است، پس ساعت بروکر الان سنجیده نشد. همهٔ ردیف‌ها با اختلاف ساعتی که 2026-10-09 سنجیده شد (+03:00) جای‌گذاری شده‌اند و «ساعت فرضی» خورده‌اند — زمان‌ها را بررسی کنید. |
| `clockAssumedFrom(day)` | under each row then | Clock assumed: placed by the offset measured on 2026-10-09 — check its time. | ساعت فرضی: با اختلاف ساعتِ سنجیده‌شده در 2026-10-09 — زمانش را بررسی کنید. |
| `deals.clockFrom(day, offset)` (fill) | the fill panel's line | The market is closed, so the broker's clock could not be measured now. These trades open with the offset measured on 2026-10-09 (+03:00), each marked clock assumed — check the times. | بازار بسته است، پس ساعت بروکر الان سنجیده نشد. این معامله‌ها با اختلاف ساعتی که 2026-10-09 سنجیده شد (+03:00) باز می‌شوند و هر کدام «ساعت فرضی» خورده‌اند — زمان‌ها را بررسی کنید. |

**The question:** «ساعت فرضی» as the short label for *clock assumed*. §35's approved sentence says it in full and has no
short form; the row note needs one.

**The owner's ruling (2026-10-10, 5L-A):** «ساعت فرضی» — approved. Every row of this section is approved as proposed.

A stop row that carries no time is no longer marked «ساعت فرضی» (his ruling of the same day, D-384): the note is
printed only under a row whose time an offset placed.


## 39. A trade's outcome line (UX-2, D-382) — **APPROVED by the owner, 2026-10-10** (applied in 5L-A)

Shipped marked PROPOSED. Reused, not re-asked: «ساعت بروکر» (§28), «نتیجهٔ خالص» (§31), and — themselves still proposed in
§37 — «حد ضرر هنگام بستن» and «حد ضرر اولیه». Times, money and the R multiple (`+0.50R`) stay Latin and isolated; `R` and
`—` are not translated.

| key | where | English | Farsi |
|---|---|---|---|
| `title` (`kinds/trade/outcome`) — **re-worded by his ruling** | the line's label, on the card and in the edit form | Outcome | جمع‌بندی معامله |
| `open` | a trade no `#result` is linked to | open, or not synced yet | باز است، یا هنوز همگام نشده |
| `closed` | before the close's broker stamp(s) | Closed, broker time 12:17:03 12:40:10 | بسته شد، ساعت بروکر 12:17:03 12:40:10 |
| `noBrokerTime` | in place of a stamp, for a linked result that carries none | no broker time | بدون ساعت بروکر |
| `net` — **re-worded by his ruling** | the whole trade's net: its closes and its own entry commission and swap | Net +4.71 USD | خالص کل معامله +4.71 USD |
| `rNote` | beside `R —`, when the trade has no stop when set | no stop when set | بدون حد ضرر اولیه |
| `atClose` | the stop at close, repeated on this line | Stop at close 4391.00 | حد ضرر هنگام بستن 4391.00 |

**The questions:**
1. «نتیجهٔ معامله» for the line's label — or «سرانجام معامله» / «پایان معامله»? «نتیجه» is also the `#result` kind's word.
2. «باز است، یا هنوز همگام نشده» — the line cannot tell an open trade from one whose close is not synced; is «همگام» the
   word you want for *synced* here?
3. «نتیجهٔ خالص» (§31) is reused for a figure that also holds the entry commission and swap. Same word, or «خالص کل معامله»?

**The owner's rulings (2026-10-10, 5L-A):**
1. «جمع‌بندی معامله» — not «نتیجهٔ معامله», which collides with the `#result` kind's word.
2. «همگام» — approved.
3. «خالص کل معامله» for the whole trade's net. «نتیجهٔ خالص» (§31) stays what a single `#result` says.

Every other row of this section is approved as proposed.


## 40. The live guard's alerts and its status line (5L-A, D-391) — **APPROVED by the owner, 2026-10-10** (applied in 5L-A-2)

Shipped marked PROPOSED in 5L-A; ruled in 5L-A-2's plan dialog, and the table below carries his words. Reused, not re-asked: «حد ضرر», «سقف ضرر روزانه»
(§14), «ریسک هر معامله», «متاتریدر», «رابط» (§22), «ساعت بروکر», «خرید» / «فروش» (R3), «لات» (R5), «معامله», «حساب»,
«ژورنال», and the duration units of §37. Symbols, money, times and rule ids (`R1` … `R8`) stay Latin and isolated.
The words are in `client/features/live-guard/locale/fa.ts`; the examples below use the figures the tests fire.

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the strip's accessible name (screen readers only) | Live guard | نگهبان ریسک |
| `rule.R1` | the day's loss against the daily limit | Daily loss at 50% of your limit: 100.50 USD of 201.00 USD. | ضرر امروز به 50% سقف ضرر روزانهٔ شما رسید: 100.50 USD از 201.00 USD. |
| `rule.R2` | a position opened after the limit | XAUUSD 0.10 lot was opened after the daily limit was reached. | XAUUSD با حجم 0.10 لات بعد از پر شدن سقف ضرر روزانه باز شد. |
| `rule.R3` | an open position with no stop | XAUUSD has had no stop for 2 min. | XAUUSD 2 دقیقه است که حد ضرر ندارد. |
| `rule.R4` | risk over the per-trade risk | Risk open on XAUUSD long is 190.50 USD — over your 100.00 USD per trade. | ریسک باز روی XAUUSD (خرید) 190.50 USD است — بیشتر از 100.00 USD ریسک هر معاملهٔ شما. |
| `legs(n)` / `halved` | after R4, when they apply | 2 positions together. · The limit is halved while the account is in drawdown. | 2 معاملهٔ باز با هم. · تا وقتی حساب در دراودان است، این سقف نصف می‌شود. |
| `rule.R5` | a position soon after a loss | XAUUSD was opened 14 min 59 s after a loss of 40.35 USD — inside your 15 min window. | XAUUSD 14 دقیقه 59 ثانیه بعد از ضرر 40.35 USD باز شد — داخل بازهٔ 15 دقیقه‌ای شما. |
| `rule.R6` | more trades than his maximum | Trade 4 today — your maximum is 3. | معاملهٔ 4 امروز — سقف شما 3 معامله است. |
| `rule.R7` | a position outside his hours | XAUUSD was opened at 08:50, outside your hours 09:00–21:00. | XAUUSD ساعت 08:50 باز شد، بیرون از ساعت‌های مجاز شما (09:00–21:00). |
| `rule.R8` | drawdown from the closed-balance peak | Equity is 309.00 USD below the account's closed-balance peak of 10,300.00 USD. Per-trade risk is halved. | اکوئیتی 309.00 USD پایین‌تر از اوج موجودی حساب (10,300.00 USD) است. ریسک هر معامله نصف می‌شود. |
| `rule.other` | a rule the screen has no sentence for | Rule R9 fired. | قانون R9 فعال شد. |
| `guard.starting` | the status line, before the first read | Live guard is starting… | نگهبان ریسک در حال شروع است… |
| `guard.watching(at)` | the status line on a quiet day | Live guard is watching MetaTrader — last checked 12:30. | نگهبان ریسک متاتریدر را زیر نظر دارد — آخرین بررسی 12:30. |
| `guard.otherAccount` | MetaTrader is on another journal account | Live guard is watching another account: MetaTrader is logged in to it. | نگهبان ریسک حساب دیگری را زیر نظر دارد: متاتریدر به آن وارد شده است. |
| `guard.connector` | no connector | Live guard is not running: the MetaTrader connector is not answering. | نگهبان ریسک کار نمی‌کند: رابط متاتریدر پاسخ نمی‌دهد. |
| `guard.terminal` | no terminal | Live guard is waiting: MetaTrader is not running. | نگهبان ریسک منتظر است: متاتریدر اجرا نیست. |
| `guard.route` | a connector older than the journal | Live guard is not running: the MetaTrader connector is older than the journal. Restart the connector. | نگهبان ریسک کار نمی‌کند: رابط متاتریدر از ژورنال قدیمی‌تر است. رابط را دوباره اجرا کنید. |
| `guard.unreadable` | an answer of another shape | Live guard could not read MetaTrader's answer, so nothing is being judged. | نگهبان ریسک پاسخ متاتریدر را نتوانست بخواند، پس چیزی بررسی نمی‌شود. |
| `guard.unbound(login)` | a login no account is linked to | Live guard is idle: MetaTrader is on account 96938, which no journal account is linked to. | نگهبان ریسک بیکار است: متاتریدر روی حساب 96938 است که به هیچ حسابی در ژورنال وصل نیست. |
| `guard.clock` | the broker's clock never measured | Live guard is waiting: the broker's clock has not been measured for this account yet. | نگهبان ریسک منتظر است: ساعت بروکر هنوز برای این حساب سنجیده نشده است. |
| `guard.unavailable(rules)` | rules a fact was missing for | Not judged right now, because MetaTrader's deals could not be read: R1, R2. | الان بررسی نمی‌شود، چون معامله‌های متاتریدر خوانده نشد: R1, R2. |
| `guard.unpriced(symbols)` | an open symbol with no instrument | Risk is not computed for US500: the journal has no instrument for it. | ریسک US500 حساب نمی‌شود: ژورنال ابزاری برای آن ندارد. |

**The owner's answers (2026-10-10):**
1. *Live guard* is «نگهبان ریسک» — not «نگهبان زنده», which shipped.
2. *Equity* is «اکوئیتی» — not «دارایی حساب».
3. *The closed-balance peak* is «اوج موجودی حساب» — not «بالاترین موجودیِ بسته‌شدهٔ حساب».
4. *Drawdown* is «دراودان» — not «افت».
5. An open *position* stays «معاملهٔ باز».
6. The *revenge window* stays «بازه».

## 41. The guard's thresholds form, an alert that did not reach the phone, and the two phone lines (5L-A-2, D-398, D-401) — **APPROVED by the owner, 2026-10-10** (applied in 5L-B1)

Shipped marked PROPOSED, as every section after the review has been. Reused, as he ruled them in §40: «نگهبان ریسک», «دراودان»,
«بازه», «اوج موجودی حساب», «معاملهٔ باز»; and from earlier sections «حد ضرر», «سقف ضرر روزانه», «ریسک هر معامله», «متاتریدر»,
«ثبت‌کننده» for the recorder EA (§37), and the form phrases of §14 («وارد کنید»، «مثلاً»، «خالی بگذارید»). Numerals stay Latin.
The words are in `client/features/live-guard/locale/fa.ts` (`settings`, `push`, and `guard.noRecorder` / `guard.recorderSilent`).
**The push on the phone and the Windows notification are English by his ruling (D-393) and are not in this section.**

| key | where | English | Farsi |
|---|---|---|---|
| `settings.title` | the form's heading, under the account form | Live guard | نگهبان ریسک |
| `settings.intro` — **re-worded by his ruling** | under the heading | What the live guard warns you about on this account. An empty box switches that rule off. The daily loss limit and the risk per trade are the account's own, above. | چیزهایی که نگهبان ریسک در این حساب درباره‌شان هشدار می‌دهد. خانهٔ خالی یعنی آن قانون غیرفعال است. سقف ضرر روزانه و ریسک هر معامله همان‌هایی‌اند که بالا برای خود حساب گذاشته‌اید. |
| `settings.noStop` / hint | R3's box | No stop after (seconds) · An open position that has had no stop for this long. | بدون حد ضرر بعد از (ثانیه) · معاملهٔ بازی که این مدت حد ضرر نداشته باشد. |
| `settings.noStopError` | under the box | Enter whole seconds from 1 to 3600, like 60 — or leave it empty to switch the rule off. | ثانیه را عدد صحیح بین 1 و 3600 وارد کنید، مثلاً 60 — یا برای غیرفعال کردن قانون خالی بگذارید. |
| `settings.revenge` / hint | R5's box | Revenge window (minutes) · A new position this soon after a losing close. | بازهٔ بعد از ضرر (دقیقه) · معاملهٔ تازه‌ای که به این زودی بعد از بستن با ضرر باز شود. |
| `settings.revengeError` | under the box | Enter whole minutes from 1 to 1440, like 15 — or leave it empty to switch the rule off. | دقیقه را عدد صحیح بین 1 و 1440 وارد کنید، مثلاً 15 — یا برای غیرفعال کردن قانون خالی بگذارید. |
| `settings.drawdown` / hint | R8's box | Drawdown limit (%) · Below the account's closed-balance peak. While it holds, the risk per trade is halved. | سقف دراودان (%) · پایین‌تر از اوج موجودی حساب. تا وقتی برقرار است، ریسک هر معامله نصف می‌شود. |
| `settings.drawdownError` | under the box | Enter a percentage from 0.01 to 100.00, like 3.00 — or leave it empty to switch the rule off. | درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 3.00 — یا برای غیرفعال کردن قانون خالی بگذارید. |
| `settings.maxTrades` / hint | R6's box | Max trades per day · Off until you set it. | حداکثر معامله در روز · تا وقتی آن را نگذاشته‌اید غیرفعال است. |
| `settings.maxTradesError` | under the box | Enter a whole number from 1 to 1000, like 3 — or leave it empty to switch the rule off. | عدد صحیحی بین 1 و 1000 وارد کنید، مثلاً 3 — یا برای غیرفعال کردن قانون خالی بگذارید. |
| `settings.hoursFrom` / `hoursTo` / hint | R7's two boxes | Allowed hours — from · Allowed hours — to · On your own clock, like 09:00. Off until you set both. | ساعت‌های مجاز — از · ساعت‌های مجاز — تا · به ساعت خودتان، مثلاً 09:00. تا وقتی هر دو را نگذاشته‌اید غیرفعال است. |
| `settings.hoursError` | under either box | Enter a time like 09:00. | ساعت را مثل 09:00 وارد کنید. |
| `settings.hoursPairError` | under the boxes, for the pair | Set both a start and a different end for the allowed hours, or leave both empty. | برای ساعت‌های مجاز هم شروع و هم پایانِ متفاوت بگذارید، یا هر دو را خالی بگذارید. |
| `settings.save` / `saving` / `saved` | the form's button and its answer | Save thresholds · Saving… · Saved. | ذخیرهٔ آستانه‌ها · در حال ذخیره… · ذخیره شد. |
| `settings.saveError` / `loadError` | a failed save, a failed read | Could not save the thresholds. · Could not read the thresholds. | آستانه‌ها ذخیره نشد. · آستانه‌ها خوانده نشد. |
| `push.expired` | after an alert's sentence | Not sent to your phone: the recorder did not pick it up in time. | به تلفن شما فرستاده نشد: ثبت‌کننده به‌موقع آن را برنداشت. |
| `push.silent` | after an alert's sentence | Not sent to your phone: the recorder was not answering. | به تلفن شما فرستاده نشد: ثبت‌کننده پاسخ نمی‌داد. |
| `push.refused(code)` | after an alert's sentence | Not sent to your phone: MetaTrader refused it (4517). | به تلفن شما فرستاده نشد: متاتریدر آن را نپذیرفت (4517). |
| `guard.noRecorder` — **re-worded by his ruling** | a second status line, an account with no recorder | No phone alerts on this account: no recorder runs in its MetaTrader. Alerts show here and as a Windows notification. | این حساب نوتیفیکیشن ندارد: ثبت‌کننده در متاتریدرِ آن اجرا نمی‌شود. هشدارها اینجا و به‌صورت نوتیفیکیشن ویندوز نشان داده می‌شوند. |
| `guard.recorderSilent` — **re-worded by his ruling** | a second status line, the recorder stopped | Phone alerts are not going out: the recorder in MetaTrader has stopped answering. | نوتیفیکیشن فرستاده نمی‌شود: ثبت‌کننده در متاتریدر پاسخ نمی‌دهد. |

**The questions:**
1. «آستانه‌ها» for *thresholds* on the button («ذخیرهٔ آستانه‌ها») — or «ذخیرهٔ تنظیمات» / «ذخیرهٔ قانون‌ها»?
2. «بازهٔ بعد از ضرر» for the *revenge window*'s label — you kept «بازه» in §40; is «بعد از ضرر» how you would name it, or «بازهٔ انتقام»?
3. «هشدار تلفنی» for a *phone alert* (a push) — or «نوتیفیکیشن» / «اعلان موبایل»?
4. «اعلان ویندوز» for the *Windows notification* — is «اعلان» your word?
5. «خاموش» for a rule that is *off* («آن قانون خاموش است») — or «غیرفعال»?

**The owner's rulings (2026-10-10, 5L-B1's plan dialog):**
1. «ذخیرهٔ آستانه‌ها» — approved as proposed.
2. «بازهٔ بعد از ضرر» — approved as proposed.
3. A phone alert is «نوتیفیکیشن» — not «هشدار تلفنی».
4. The Windows notification is «نوتیفیکیشن ویندوز» — not «اعلان ویندوز».
5. A rule that is off is «غیرفعال» — not «خاموش»; every "switch the rule off" sentence of the form follows it
   («برای غیرفعال کردن قانون خالی بگذارید»).

Every other row of this section is approved as proposed. One thing for his eye: with rulings 3 and 4 together the
no-recorder line reads «این حساب نوتیفیکیشن ندارد … به‌صورت نوتیفیکیشن ویندوز نشان داده می‌شوند» — the first is the phone's.
If that reads as a contradiction, «نوتیفیکیشن تلفن» for the first is the smallest change.


## 42. The daily risk budget, the profit lock and their alerts (5L-B1, D-403 … D-409) — **APPROVED by the owner, 2026-10-11** (applied in 5L-B2)

Shipped marked PROPOSED, as every section after the review has been — **around five words he ruled in the plan dialog
(2026-10-10), which are not re-asked**: «سقف ریسک روزانه» for the *daily risk budget* (B), «ریسک مصرف‌شده» for the *risk
used* (WC), «باقی‌مانده» for what is *left* (R), «حفظ سود» for the *profit lock*, and «پایان روز بروکر» for the broker's
*rollover*. Reused: «حد ضرر», «معاملهٔ باز», «ریسک هر معامله», «دراودان», «رابط», «ثبت‌کننده», «غیرفعال» (§41). Money, prices,
durations and rule ids stay Latin and isolated. The words are in `client/features/live-guard/locale/fa.ts`.
**The push on the phone and the Windows notification are English by his ruling (D-393) and are not in this section.**

| key | where | English | Farsi |
|---|---|---|---|
| `rule.R9` | the risk used over the budget | Risk used today is 2,000.01 USD — over your daily risk budget of 2,000.00 USD. | ریسک مصرف‌شدهٔ امروز 2,000.01 USD است — بیشتر از سقف ریسک روزانهٔ شما (2,000.00 USD). |
| `rule.R13` | the profit lock begins | Profit lock: the day is up 2,000.00 USD. No new entries — move your stops to keep at least 1,000.00 USD today. | حفظ سود: امروز 2,000.00 USD سود دارید. معاملهٔ تازه باز نکنید — حد ضررها را طوری جابه‌جا کنید که امروز دست‌کم 1,000.00 USD بماند. |
| `rule.R13a` | the stops do not keep the level yet | Profit lock: your stops do not keep 1,000.00 USD yet. | حفظ سود: حد ضررهای شما هنوز 1,000.00 USD را نگه نمی‌دارند. |
| `rule.R13b` | a position opened after the lock | XAUUSD 0.10 lot was opened after the profit lock. | XAUUSD با حجم 0.10 لات بعد از فعال شدن حفظ سود باز شد. |
| `rule.R14` | positions open before the day ends | Open positions: 2 — the broker's day ends in 15 min. | 2 معاملهٔ باز — 15 دقیقه تا پایان روز بروکر مانده است. |
| `rule.R15` | the day's numbers | Today: daily risk budget 2,000.00 USD. | امروز: سقف ریسک روزانه 2,000.00 USD. |
| `perTrade(x)` / `lockAt(t, l)` | after R15, each when the day has it | Risk per trade 1,000.00 USD. · Profit lock at +2,000.00 USD, keeping 1,000.00 USD. | ریسک هر معامله 1,000.00 USD. · حفظ سود از +2,000.00 USD، با نگه داشتن 1,000.00 USD. |
| `rule.R16` | a stop moved away from price | XAUUSD: the stop was moved away from price, 4140.00 to 4135.00. | XAUUSD: حد ضرر از قیمت دورتر شد، از 4140.00 به 4135.00. |
| `guard.budget(b, u, l)` | the budget line on today's page | Daily risk budget 2,000.00 USD · used 496.00 USD · left 1,504.00 USD. | سقف ریسک روزانه 2,000.00 USD · ریسک مصرف‌شده 496.00 USD · باقی‌مانده 1,504.00 USD. |
| `guard.budgetUnknown(b, why)` | the same line when the risk used is not known | Daily risk budget 2,000.00 USD · risk used is unknown: … | سقف ریسک روزانه 2,000.00 USD · ریسک مصرف‌شده نامشخص است: … |
| `guard.unknown.*` | the three reasons | an open position has no stop. · the journal has no instrument for an open symbol. · the opening deal of an open position was not read. | یک معاملهٔ باز حد ضرر ندارد. · ژورنال برای یک نمادِ باز ابزاری ندارد. · معاملهٔ ورودِ یک معاملهٔ باز خوانده نشد. |
| `guard.budgetHalved` | after the budget, on a day that began in drawdown | Halved today: the day began in drawdown. | امروز نصف شده: روز در دراودان شروع شد. |
| `guard.lockWaiting(t)` | the lock, before it begins | Profit lock at +2,000.00 USD. | حفظ سود از +2,000.00 USD. |
| `guard.lockActive(s, l)` | the lock, once begun | Profit lock is on: no new entries. Your stops keep 900.00 USD of 1,000.00 USD. | حفظ سود فعال است: معاملهٔ تازه باز نکنید. حد ضررهای شما 900.00 USD از 1,000.00 USD را نگه می‌دارند. |
| `guard.lockActiveUnknown(l)` | the same, when what the stops keep is not known | Profit lock is on: no new entries. Your stops must keep 1,000.00 USD. | حفظ سود فعال است: معاملهٔ تازه باز نکنید. حد ضررها باید 1,000.00 USD را نگه دارند. |
| `guard.connectorOnly(rules)` | an account with no recorder | From the connector only: R16 is not available on this account, which has no recorder. | فقط از رابط: R16 در این حساب در دسترس نیست، چون ثبت‌کننده ندارد. |
| `settings.budget` / hint | R9's box | Daily risk budget (%) · Of the balance at the start of the broker's day: today's realized loss plus the risk open to your stops. | سقف ریسک روزانه (%) · از موجودیِ شروع روز بروکر: ضرر بسته‌شدهٔ امروز به‌اضافهٔ ریسک باز تا حد ضررها. |
| `settings.budgetError` | under the box | Enter a percentage from 0.01 to 100.00, like 2.00 — or leave it empty to switch the rule off. | درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 2.00 — یا برای غیرفعال کردن قانون خالی بگذارید. |
| `settings.lockTrigger` / hint / error | R13's first box | Profit lock at (%) · When the day is up this much: no new entries. · Enter a percentage from 0.01 to 100.00, like 2.00 — or leave both lock boxes empty. | حفظ سود از (%) · وقتی سود روز به این اندازه برسد: معاملهٔ تازه باز نکنید. · درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 2.00 — یا هر دو خانهٔ حفظ سود را خالی بگذارید. |
| `settings.lockLevel` / hint / error | R13's second box | Profit lock keeps (%) · What your stops must then keep. Not above the box before it. · Enter a percentage from 0.01 up to "Profit lock at", like 1.00 — fill both lock boxes, or leave both empty. | حفظ سود نگه می‌دارد (%) · مقداری که حد ضررها باید از آن به بعد نگه دارند. بیشتر از خانهٔ قبلی نباشد. · درصدی بین 0.01 و عددِ «حفظ سود از» وارد کنید، مثلاً 1.00 — هر دو خانهٔ حفظ سود را پر کنید، یا هر دو را خالی بگذارید. |
| `settings.rollover` / hint / error | R14's box | Broker's day ends at · Broker server time, like 23:55 or 00:00. Off until you have measured it. · Enter a time like 23:55. | پایان روز بروکر · به ساعت سرور بروکر، مثلاً 23:55 یا 00:00. تا وقتی آن را نسنجیده‌اید غیرفعال است. · ساعت را مثل 23:55 وارد کنید. |

**The questions:**
1. «ریسک مصرف‌شده نامشخص است» for *the risk used is unknown* — or «معلوم نیست» / «قابل محاسبه نیست»?
2. «معاملهٔ تازه باز نکنید» for *no new entries* — an instruction; or the plain statement «ورود تازه ممنوع»?
3. «حفظ سود فعال است» for *the profit lock is on* — and «بعد از فعال شدن حفظ سود» in R13b: is «فعال» the word, as the opposite of §41's «غیرفعال»?
4. «حد ضرر از قیمت دورتر شد» for *the stop was moved away from price* (R16) — or «حد ضرر بازتر شد» / «حد ضرر عقب رفت»?
5. «فقط از رابط» for *from the connector only* — clear enough, or «بدون ثبت‌کننده»?

**The owner's rulings (2026-10-11, 5L-B2's plan dialog):**
1. «ریسک مصرف‌شده نامشخص است» — approved as proposed.
2. «معاملهٔ تازه باز نکنید» — approved as proposed: an instruction, not «ورود تازه ممنوع».
3. «فعال» — approved: «حفظ سود فعال است», «بعد از فعال شدن حفظ سود».
4. «حد ضرر از قیمت دورتر شد» — approved as proposed.
5. An account with no recorder reads «بدون ثبت‌کننده» — not «فقط از رابط» — and its reason clause is dropped as
   redundant: «بدون ثبت‌کننده: R16 در این حساب در دسترس نیست.» The English line is unchanged.

Every other row of this section is approved as proposed.

**§41's follow-up, ruled in the same dialog and applied here:** the phone's notification is «نوتیفیکیشن تلفن» wherever it
stands beside the Windows one. `guard.noRecorder` now reads «این حساب نوتیفیکیشن تلفن ندارد: ثبت‌کننده در متاتریدرِ آن اجرا
نمی‌شود. هشدارها اینجا و به‌صورت نوتیفیکیشن ویندوز نشان داده می‌شوند.» and `guard.recorderSilent` «نوتیفیکیشن تلفن فرستاده
نمی‌شود: ثبت‌کننده در متاتریدر پاسخ نمی‌دهد.» The three `push.*` rows already said «به تلفن شما» and are unchanged.


## 43. Pyramids: the three alerts, the sizing panel, the trade's leg and the max-adds box (5L-B2, D-411 … D-420) — **APPROVED by the owner, 2026-10-11** (applied in 5L-B) — the sizing panel's four «لِگ» rows (`leg`, `earlier-leg`, `pyramid-unknown`, `allowed-unknown`) *changed, §69*: «پله», his ruling of 2026-10-18 — **and every other «لِگ» row below *changed, §69 Q1*: «پله» everywhere** (R10, R11, the max-adds hint, the trade's pyramid select, leg box and line, the day sync's add row; and the review's «از پلهٔ 1», §48, and Settings' own-exit hint, §54) — FIELD-1C applied it, 2026-10-18

Shipped marked PROPOSED, as every section after the review has been — **around four words he ruled in the plan dialog
(2026-10-11), which are not re-asked**: «پیرامید» for a *pyramid*, «لِگ» for a *leg*, «افزایش حجم» for an *add*, and
«حجم ورود بعدی» for the sizing panel's heading. Reused: «سربه‌سر» for break-even (§14), «حد ضرر», «قیمت ورود», «حد سود»,
«نماد» (§4), «سقف ریسک روزانه», «ریسک مصرف‌شده», «باقی‌مانده», «حفظ سود», «معاملهٔ تازه باز نکنید» (§42), «ساعت بروکر» (§40),
«متاتریدر», «ژورنال», «غیرفعال» (§41). Money, prices, lots, ratios and rule ids stay Latin and isolated.
**The push on the phone and the Windows notification are English by his ruling (D-393) and are not in this section.**

The words are in four places: `client/features/live-guard/locale/fa.ts` (the alerts and the box),
`client/features/sizing/locale/fa.ts` (the panel), `client/features/cards/kinds/trade/pyramid/locale/fa.ts` (the card
and its form) and `client/features/day-sync/locale/fa.ts` (the sync's preview).

| key | where | English | Farsi |
|---|---|---|---|
| `rule.R10` | an add onto a leg still at risk | XAUUSD: leg 2 was added while an earlier leg is not at break-even. | XAUUSD: لِگ 2 باز شد در حالی که لِگ قبلی هنوز سربه‌سر نشده است. |
| `rule.R11` | a leg over its formula | XAUUSD: leg 2 risks 512.00 USD — over the 500.00 USD the formula allows. | XAUUSD: ریسک لِگ 2 512.00 USD است — بیشتر از 500.00 USD که فرمول اجازه می‌دهد. |
| `rule.R12` | more adds than the maximum | XAUUSD: add 3 — your maximum is 2. | XAUUSD: افزایش حجم 3 — حداکثر شما 2 است. |
| `settings.maxAdds` / hint | R12's box | Max adds per pyramid · 2 is three legs. An empty box switches the rule off. | حداکثر افزایش حجم در هر پیرامید · 2 یعنی سه لِگ. خانهٔ خالی یعنی این قانون غیرفعال است. |
| `settings.maxAddsError` | under the box | Enter a whole number from 0 to 10, like 2 — or leave it empty to switch the rule off. | عدد صحیحی بین 0 و 10 وارد کنید، مثلاً 2 — یا برای غیرفعال کردن قانون خالی بگذارید. |
| sizing `title` | the fold's heading — **his word** | Size of the next entry | حجم ورود بعدی |
| sizing `note` | under the heading | A calculator: it places no order and saves nothing. | فقط یک ماشین‌حساب است: هیچ سفارشی نمی‌گذارد و چیزی ذخیره نمی‌کند. |
| sizing `fixedPlan` | the tick box — **gone in session 6: the panel's setup select replaces it (§48)** | This setup has its own exit plan (SP2L) | این ستاپ برنامهٔ خروج خودش را دارد (SP2L) |
| sizing `leg` · `allowed` · `lots` | the answer line | Leg 2 · Allowed risk 500.00 USD · 0.62 lot — risks 496.00 USD | لِگ 2 · ریسک مجاز 500.00 USD · 0.62 لات — ریسک 496.00 USD |
| sizing `q` · `rr` | the answer line | q 0.50 · R:R 2.50 | q 0.50 · R:R 2.50 (Latin, as they are) |
| sizing `rrBelow` | a first leg under his minimum | Below your minimum of 2.00. | کمتر از حداقلِ شما (2.00). |
| sizing `rrBelowFixedPlan` | the same, with the box ticked | Below your minimum of 2.00 — this setup has its own exit plan. | کمتر از حداقلِ شما (2.00) — این ستاپ برنامهٔ خروج خودش را دارد. |
| sizing `blocked.no-budget` | why no entry | No daily risk budget is set on this account, so there is nothing to size from. | برای این حساب سقف ریسک روزانه گذاشته نشده، پس چیزی برای محاسبهٔ حجم نیست. |
| sizing `blocked.risk-unknown` | | The risk used today is unknown, so what is left is too. | ریسک مصرف‌شدهٔ امروز نامشخص است، پس باقی‌مانده هم نامشخص است. |
| sizing `blocked.budget-exhausted` | | No entry: the daily risk budget is used up. | معاملهٔ تازه باز نکنید: سقف ریسک روزانه پر شده است. |
| sizing `blocked.earlier-leg` | | No add: an earlier leg of this pyramid is not at break-even yet. | افزایش حجم نکنید: یک لِگ قبلیِ این پیرامید هنوز سربه‌سر نشده است. |
| sizing `maxAdds(n)` | | No add: this pyramid already has its 2 adds. | افزایش حجم نکنید: این پیرامید هر 2 افزایش حجمِ خود را دارد. |
| sizing `blocked.profit-lock` | | No new entries: the profit lock is on. | معاملهٔ تازه باز نکنید: حفظ سود فعال است. |
| sizing `blocked.pyramid-unknown` | | The deals that were read do not say which pyramid the open position on this side is a leg of. | از معامله‌های خوانده‌شده معلوم نیست معاملهٔ بازِ این سمت لِگِ کدام پیرامید است. |
| sizing `blocked.allowed-unknown` | | An earlier leg of this pyramid was not recorded, so the next leg’s risk is not known. | یک لِگ قبلیِ این پیرامید ثبت نشده، پس ریسک لِگ بعدی معلوم نیست. |
| sizing `waiting` | nothing typed yet | Type the entry and the stop to size it. | برای محاسبهٔ حجم، قیمت ورود و حد ضرر را وارد کنید. |
| sizing `noInstrument` | a symbol with no instrument | The journal has no instrument for this symbol, so nothing is sized. | ژورنال برای این نماد ابزاری ندارد، پس حجمی محاسبه نمی‌شود. |
| sizing `stopSide` | a stop on the wrong side | The stop must be on the losing side of the entry. | حد ضرر باید در سمت ضررِ قیمت ورود باشد. |
| sizing `tooSmall` | below the minimum volume | Not possible at this stop distance: the size is below the minimum volume. | با این فاصلهٔ حد ضرر ممکن نیست: حجم از حداقل حجم کمتر می‌شود. |
| sizing `unreadable` | under a price box | Enter a price like 4150.00. | قیمت را مثل 4150.00 وارد کنید. |
| sizing `notRead` | today's deals not read | Today’s deals were not read, so nothing can be sized right now. | معامله‌های امروز خوانده نشد، پس الان حجمی محاسبه نمی‌شود. |
| sizing `securing` / `securingStop` | while the lock holds | Stops that would secure the profit lock: · XAUUSD 386788801 → 4188.44 | حد ضررهایی که حفظ سود را تأمین می‌کنند: · XAUUSD 386788801 ← 4188.44 |
| sizing `securingUnknown` | the same, not known | The stop that would secure the profit lock is not known: what the stops secure now is not. | حد ضرری که حفظ سود را تأمین کند معلوم نیست: آنچه حد ضررها الان نگه می‌دارند نامشخص است. |
| pyramid `pyramid` / hint | the trade form's select | Pyramid · Which pyramid this trade is a leg of. The sync proposes it from MetaTrader; correct it here. | پیرامید · این معامله لِگِ کدام پیرامید است. همگام‌سازی آن را از متاتریدر پیشنهاد می‌دهد؛ اینجا می‌توانید درستش کنید. |
| pyramid `own` | the select's options | This trade begins it | این معامله شروع آن است |
| pyramid `other(t)` | | The pyramid of the trade at 12:05 | پیرامیدِ معاملهٔ ساعت 12:05 |
| pyramid `kept(n)` | a pyramid begun on another day | Pyramid 342040905 | پیرامید 342040905 |
| pyramid `leg` / hint / error | the leg box | Leg · 1 is the first leg, 2 the first add. · Enter a whole leg number from 1 to 99, like 2. | لِگ · 1 یعنی لِگ اول، 2 یعنی اولین افزایش حجم. · شمارهٔ لِگ را عدد صحیح بین 1 و 99 وارد کنید، مثلاً 2. |
| pyramid `line(n)` | on an add's card | Pyramid · leg 2 | پیرامید · لِگ 2 |
| day-sync `add(n, t)` | the preview's tick on an add row | Leg 2 of the pyramid that began at 12:00:00, broker clock | لِگ 2 از پیرامیدی که 12:00:00 به ساعت بروکر شروع شد |

**The questions:**
1. «ستاپ» for a *setup* («این ستاپ برنامهٔ خروج خودش را دارد») — the loanword, or «الگو» / «روش»?
2. «ریسک مجاز» for the *allowed risk* of a leg — or «ریسک قابل‌قبول» / «سقف ریسک این لِگ»?
3. «افزایش حجم نکنید» for *no add* — an instruction, as «معاملهٔ تازه باز نکنید» is; or the plain «افزایش حجم مجاز نیست»?
4. «حد ضررهایی که حفظ سود را تأمین می‌کنند» for *the stops that would secure the profit lock* — is «تأمین می‌کنند» the verb,
   or «نگه می‌دارند» as in the lock's own line?
5. «این معامله شروع آن است» for *this trade begins it* (the first leg of its own pyramid) — or «لِگ اولِ پیرامید خودش»?
6. «که فرمول اجازه می‌دهد» in R11 for *the formula allows* — or «که طبق فرمول مجاز است»?

**The owner's rulings (2026-10-11, 5L-B's plan dialog):**
1. «ستاپ» — approved as proposed: the loanword.
2. «ریسک مجاز» — approved as proposed.
3. «افزایش حجم نکنید» — approved as proposed: an instruction, as «معاملهٔ تازه باز نکنید» is.
4. The stops «نگه می‌دارند» the profit lock — not «تأمین می‌کنند»: sizing `securing` now reads «حد ضررهایی که حفظ سود را
   نگه می‌دارند:» and `securingUnknown` «حد ضرری که حفظ سود را نگه دارد معلوم نیست: آنچه حد ضررها الان نگه می‌دارند نامشخص است.»
5. «این معامله شروع آن است» — approved as proposed.
6. R11 reads «که طبق فرمول مجاز است» — not «که فرمول اجازه می‌دهد»: «XAUUSD: ریسک لِگ 2 512.00 USD است — بیشتر از 500.00 USD
   که طبق فرمول مجاز است.»

Every other row of this section is approved as proposed.

**Changed in 5L-B, by his ruling on the sizing (D-421), not by a copy ruling:** the sizing panel's example line now reads
`0.61 lot — risks 488.00 USD` for leg 2 — the lots reserve both commissions — and R11's figure is the leg's risk with what
closing it will cost. The words are unchanged.

## 44. Automatic recording: the reminder, the day's line, a deal that was not recorded, the switch (5L-B, D-421 … D-427) — **APPROVED by the owner, 2026-10-11** (5L-B-fix's dialog)

Shipped marked PROPOSED in 5L-B and ruled in the next session's dialog, the same day — **around two words he had ruled in
5L-B's own plan dialog**: «دلیل» for the *reason* he writes for a trade, and «ثبت خودکار معامله‌ها» for the
switch. Reused: «معامله», «متاتریدر» (§22), «همگام‌سازی این روز» (§29), «کمیسیون», «نماد», «حجم» (§4), «هشدار» (§40),
«پایان روز» (§42). Hashtags, money, times, position numbers and rule ids stay Latin and isolated.
**The push on the phone and the Windows notification are English by his ruling (D-393) and are not in this section.**

The words are in three places: `client/features/live-guard/locale/fa.ts` (the three alerts and the switch),
`client/features/sizing/locale/fa.ts` (the panel's one new line) and `client/features/day-sync/locale/fa.ts` (a row whose
card he destroyed).

| key | where | English | Farsi |
|---|---|---|---|
| `rule.R17` | a position fully closed, its #trade with no reason — **replaced in session 6 by §48's list form** | Write the reason for XAUUSD 11:30. | دلیل معاملهٔ XAUUSD ساعت 11:30 را بنویسید. |
| `rule.R18` | the broker day that ended, on that day's tab | The day ended: net +13.60 USD · alerts 2 · trades without a reason 1. | پایان روز: خالص روز +13.60 USD · هشدارها 2 · معامله‌های بدون دلیل 1. |
| `rule.R19` | a deal the guard could not record | XAUUSD 900000001 was not recorded automatically — open “Sync this day” to see why. | XAUUSD 900000001 خودکار ثبت نشد — برای دیدن دلیل، «همگام‌سازی این روز» را باز کنید. |
| `settings.autoRecord` | the tick under the thresholds — **his words** | Record trades from MetaTrader automatically | ثبت خودکار معامله‌ها از متاتریدر |
| `settings.autoRecordHint` | beside the tick | A #trade when a position opens and a #result at each exit. The reason stays yours to write. | با باز شدن هر معامله یک #trade و با هر خروج یک #result. نوشتن دلیل با خود شماست. |
| sizing `costUnknown` | under the lots, for a symbol never traded | The commission on this symbol is not known yet, so these lots leave no room for it. | کمیسیون این نماد هنوز معلوم نیست، پس کمیسیون در این حجم حساب نشده است. |
| day-sync `destroyed` | a preview row whose card he deleted permanently | You deleted the #trade that held this, on 2026-10-12 12:16, and then deleted it permanently — so it is not ticked. Tick it to write it again. | این روی یک #trade بود که در 2026-10-12 12:16 پاکش کردید و بعد برای همیشه حذف شد — برای همین تیک نخورده. برای نوشتن دوباره تیکش بزنید. |

**The table above is as he ruled it. The questions, and his answers (2026-10-11):**
1. → **«خالص روز»**, not «نتیجهٔ خالص».
2. → **«برای دیدن دلیل»**: one word, «دلیل», for the reason he writes and for why a deal was not recorded.
3. → «نوشتن دلیل با خود شماست», as proposed.
4. → **«کمیسیون در این حجم حساب نشده است»**, not «جایی برای آن گذاشته نشده است».
5. → «برای همیشه حذف شد», as proposed.

As they were asked:
1. «نتیجهٔ خالص» for the day's *net result* — or «سود و ضرر خالص» / «خالص روز»?
2. «خودکار ثبت نشد» for *was not recorded automatically* — and «علت» for *why* beside «دلیل», which is now the word for the
   reason he writes: is keeping the two apart right, or should it read «برای دیدن دلیل»?
3. «نوشتن دلیل با خود شماست» for *the reason stays yours to write* — or «دلیل را خودتان بنویسید»?
4. «جایی برای آن گذاشته نشده است» for *these lots leave no room for it* (the commission) — or «کمیسیون در این حجم حساب نشده است»?
5. «برای همیشه حذف شد» for *deleted it permanently* — the delete dialog's own word for it (§19), or another?

## 45. A recorded trade's plan, named afterwards; a look that failed (5L-B-fix, D-429 … D-433) — **APPROVED by the owner, 2026-10-11**

Asked and answered in the session's dialog, before any of it was built: «وصل» for *link* (over «پیوند», and over reusing
the day sync's «از … گرفته شده» as a button), «دیگر عوض نمی‌شود» (over «قابل تغییر نیست»), and «ثبت خودکار انجام نشد» (over
«ثبت خودکار به خطا خورد»). Reused: «پلنی که از آن آمده» (§29, the day sync's name for the column), «همگام‌سازی این روز» (§29).
Hashtags and times stay Latin and isolated. **The push on the phone is English by his ruling (D-393).**

The words are in `client/features/plan-link/locale/fa.ts` and, for the alert, `client/features/live-guard/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `propose` | the one-click button on a recorded #trade that exactly one open plan of his fits | Link to your #plan of 15:21 | وصل کردن به #plan ساعت 15:21 خودتان |
| `label` | the trade's form, over the select of his open plans | The plan it came from | پلنی که از آن آمده |
| `link` | the button beside that select | Link | وصل کن |
| `hint` | under the select | Once linked, this cannot be changed. | بعد از انتخاب، دیگر عوض نمی‌شود. |
| `linked` | the trade's form, once the card names a plan | From your #plan of 15:21 | از #plan ساعت 15:21 خودتان |
| `rule.R19failed` | R19 for a look that itself failed — it names no position | Automatic recording did not run — open “Sync this day”. | ثبت خودکار انجام نشد — «همگام‌سازی این روز» را باز کنید. |

## 46. Archive asks first, the sidebar's toggle, a number box's two buttons, the theme button (UX-3, D-435 … D-441) — **PROPOSED**, the archive dialog as he chose it (2026-10-11)

Asked and answered in the session's dialog, before it was built: the archive confirmation as «… بایگانی شود؟» with
«بایگانی کن» on its button (over «بایگانی «name»؟» / «بایگانی»). **Not asked, so PROPOSED and his to correct:** the
sidebar's toggle and the two step buttons — all four are names read by a screen reader and shown on hover, never text
on the page. Reused: «حساب‌های بایگانی‌شده» (§36), «انصراف» for the dialog's other button, «حساب بایگانی نشد.» (§36) for a
failed archive. Gone with what they named: `archived.link` («حساب‌های بایگانی‌شده (n)», §36 — the link under the accounts
list) and the thresholds form's `settings.saved` («ذخیره شد.», §41 — the panel now closes instead).

The words are in `client/features/accounts/locale/fa.ts` (`archive`), `client/app/locale/fa.ts` (`nav.hide`, `nav.show`)
and `client/design/locale/fa.ts` (`step`).

| key | where | English | Farsi |
|---|---|---|---|
| `archive.title(name)` | the confirmation's title — **his choice** | Archive «name»? | «name» بایگانی شود؟ |
| `archive.body` | under it — **his choice** | It moves to Archived accounts with all its cards and images. You can put it back any time. | با همهٔ کارت‌ها و تصویرهایش به «حساب‌های بایگانی‌شده» می‌رود. هر وقت بخواهید برمی‌گردد. |
| `archive.button` | the confirming button — **his choice** | Archive | بایگانی کن |
| `nav.hide` | the toggle's name while the sidebar is shown | Hide sidebar | پنهان کردن نوار کناری |
| `nav.show` | the toggle's name while it is put away | Show sidebar | نمایش نوار کناری |
| `step.increase` | the upper button beside a number box | Increase | افزایش |
| `step.decrease` | the lower one | Decrease | کاهش |
| `preferences.toLight` | the theme button's name and tooltip while the app is dark (the moon) | Switch to light theme | تغییر به ظاهر روشن |
| `preferences.toDark` | the same while it is light (the sun) | Switch to dark theme | تغییر به ظاهر تیره |

**Part 2 of the session (D-441).** The theme is now one icon button, named for what a press does; «ظاهر», «روشن» and
«تیره» are his approved words (13b), so only «تغییر به …» is new. Gone with the two buttons they labelled:
`preferences.theme` («ظاهر» as a group's name), `preferences.light`, `preferences.dark`. The language select shows
`FA` / `EN` closed and «فارسی» / «English» open — codes and names, the same in both languages, so not locale words.

Questions for his ruling:
1. «نوار کناری» for *sidebar* — or «منو», which the navigation's own label already uses («منوی ژورنال», §36)?
2. «افزایش» / «کاهش» for the two step buttons — or «بیشتر» / «کمتر»? («افزایش حجم» is already the word for a pyramid's
   *add*, §43; these are never shown beside it.)
3. «تغییر به ظاهر روشن» / «تغییر به ظاهر تیره» for *Switch to light / dark theme* — or «ظاهر روشن» / «ظاهر تیره» alone?

## 47. The sync asks the linking question; the fill panel is gone (SYNC-1, D-442, D-444 …) — **three sentences APPROVED in the dialog (2026-10-11), its three questions RULED the same day (applied in session 6), five rows still PROPOSED**

"Fill from MetaTrader" is removed (D-442), so **every string of §22, §25 and §25a is gone with the panel** except the
ones listed here, which moved into the sync panel's own locale. Asked and answered in the session's dialog, before any
of it was built: the linking question's second sentence, the clock refusal (the shorter of two), and that the four row
refusals the sync borrowed from the fill are reworded from «چیزی پر نشد» to the sync. **Not asked, so PROPOSED and his
to correct:** the exact words of those four, the mismatch sentence, the failed link, «وصل شد.», the second clock
sentence and the account form's hint. Reused: «وصل» (§45), «فعلاً نه» (§30), «همگام» (§29), «نماد» (D-267), «ساعت بروکر» (§28).

The words are in `client/features/day-sync/locale/fa.ts` and, for the hint, `client/features/accounts/locale/fa.ts`.
`bindingRefused` (§29, «اول از «پر کردن از متاتریدر» وصلش کنید») is deleted: the question stands where it stood.

| key | where | English | Farsi |
|---|---|---|---|
| `bind.question` | the sync panel, for an account linked to no login — **second sentence his choice** | Link "Alpari_Demo_2" to Alpari account 53196379? This login’s deals will then be synced and recorded into this journal account. | «Alpari_Demo_2» به حساب 53196379 در Alpari وصل شود؟ از آن پس معامله‌های همین حساب متاتریدر در این حساب ژورنال همگام و ثبت می‌شوند. |
| `bind.confirm` | its confirming button (§22's, never ruled) | Link this account | وصل کردن این حساب |
| `bind.cancel` | its other button (§30's word) | Not now | فعلاً نه |
| `bind.failed` | the link could not be saved, and the server said nothing more | That account could not be linked, so nothing is synced. | این حساب وصل نشد، پس چیزی همگام نمی‌شود. |
| `bind.done(login)` | the panel's status line, once linked — **his words** | Linked to account 96938. | به حساب 96938 وصل شد. |
| `accountMismatch` | the sync panel, when the terminal is on another login | This journal account is account 53080421. The terminal is logged in to 53196379, so nothing from it is synced into this account. Open the account and change its MetaTrader account number if you have moved broker. | این حساب ژورنال، حساب 53080421 است. ترمینال با حساب 53196379 وارد شده است، پس هیچ‌چیز از آن در این حساب همگام نمی‌شود. اگر بروکرتان را عوض کرده‌اید، حساب را باز کنید و شمارهٔ حساب متاتریدرش را تغییر دهید. |
| `clockRefused` | no clock measured now and none stored, because the price is not moving — **his choice** | The broker’s clock is read from a moving price and the market is closed, so nothing is synced. It resolves once the market is open — read again then. | ساعت بروکر از روی قیمتِ در حال حرکت خوانده می‌شود و بازار بسته است، پس چیزی همگام نمی‌شود. با باز شدن بازار حل می‌شود — آن‌وقت دوباره بخوانید. |
| `clockUnreliable` | the same refusal when the market is *not* the reason (the quotes disagree, or imply an impossible offset) | The broker’s clock could not be read reliably (…), so nothing is synced. Read again. | ساعت بروکر درست خوانده نشد (…)، پس چیزی همگام نمی‌شود. دوباره بخوانید. |
| `unknownSymbol` | a row's refusal (was §22's) | EURUSD is not an instrument in this journal, so its prices cannot be read and it is not synced. | EURUSD در این ژورنال نمادی نیست، پس قیمت‌هایش خوانده نمی‌شود و همگام نمی‌شود. |
| `scaleMismatch` | a row's refusal (was §22's) | The terminal prices US30 to a scale of 10 and this journal uses 100. Syncing it would put every price out by that factor, so it is not synced. | ترمینال قیمت US30 را با مقیاس 10 می‌دهد و این ژورنال از 100 استفاده می‌کند. همگام‌کردنش همهٔ قیمت‌ها را به همان اندازه غلط می‌کند، پس همگام نمی‌شود. |
| `feeCharged` | a row's refusal (was §25's) | The broker charged a fee on this deal (1.20 USD) and this journal has nowhere to record it, so it is not synced. Record this trade by hand. | بروکر روی این معامله کارمزدی گرفته (1.20 USD) و این ژورنال جایی برای ثبتش ندارد، پس همگام نمی‌شود. این معامله را دستی ثبت کنید. |
| `alreadyRecorded` | a row's refusal (§25's, word for word) | 341997839 is already on a #trade in this account, so it cannot be recorded twice. | 341997839 همین حالا روی یک #trade در این حساب هست، پس دوباره ثبت نمی‌شود. |
| `form.mt5AccountHint` | under the account form's login box | Optional. The login this account trades on — the sync asks once if it is empty. | اختیاری. شماره‌ای که این حساب با آن معامله می‌کند — اگر خالی باشد، هنگام همگام‌سازی یک‌بار پرسیده می‌شود. |

**The three questions are answered (session 6's brief, 2026-10-11), and the table above is as he ruled it:**
1. → «همگام نمی‌شود», as proposed.
2. → **«درست خوانده نشد»**, not «قابل‌اعتماد خوانده نشد».
3. → **with the login: «به حساب 96938 وصل شد.»** — `bind.done` now takes the login; its English is "Linked to account 96938."

Still PROPOSED, never asked: `bind.confirm`, `bind.failed`, `accountMismatch`, `alreadyRecorded`, `form.mt5AccountHint`.

As they were asked:
1. «همگام نمی‌شود» at the end of the three reworded row refusals — or «نوشته نمی‌شود», since a row of the sync is *written*?
2. «قابل‌اعتماد خوانده نشد» for *could not be read reliably* — or «درست خوانده نشد»?
3. «وصل شد.» alone after a link — or with the login, «به حساب 53196379 وصل شد.»?

## 48. A trade's setup, its checklist, plan adherence and mistakes (session 6, D-449 …) — **its seven questions RULED by the owner, 2026-10-11 (applied in session 6); the rows never asked about still PROPOSED**

Asked and answered in the session's dialog: «بدون ستاپ (به تشخیص خودم)», checklist lines that read for a long and a short
alike, and R17 as one list in every case — so §44's «دلیل معاملهٔ … را بنویسید.» is replaced. **Not asked, so PROPOSED
and his to correct:** every other row. Reused: «ستاپ» (§43, the sizing panel), «پلن», «دلیل» (§44), «حد ضرر»,
«ساعت‌های مجاز» (§41), «افزایش حجم» and «لِگ» (§43), «بله» / «نه» (his checklist's own words). The eight checklist lines
are short forms of `SP2L_CHECKLIST_v1.md` items 1–8, written so they read for a long and a short alike. Setup names
(`SP2L v1.0`), rule ids, `M15`, `EGAP`, `FVG`, `Follow-through`, symbols and times stay Latin and isolated.
**The push on the phone is English by his ruling (D-393).** The sizing panel's tick «این ستاپ برنامهٔ خروج خودش را دارد
(SP2L)» (§43, `fixedPlan`) is gone: the panel's setup select replaces it.

The words are in `client/features/cards/kinds/trade/review/locale/fa.ts`, and for the alert and the panel in
`client/features/live-guard/locale/fa.ts` and `client/features/sizing/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `setup.label` | the trade's form, over the select; the sizing panel's select too | Setup | ستاپ |
| `setup.blank` | the select's empty choice — not tagged yet | Not tagged | انتخاب نشده |
| `setup.none` | the choice that says there was no setup — **his choice** | No setup (discretionary) | بدون ستاپ (به تشخیص خودم) |
| `setup.inherited` | beside a leg's setup that is leg 1's, not its own | from leg 1 | از لِگ 1 |
| `checklist.title` | over the eight lines, when the setup has a checklist | Entry checklist | چک‌لیست ورود |
| `answer.YES` | a checklist line's and the plan question's answer | Yes | بله |
| `answer.NO` | the same | No | نه |
| `answer.PARTLY` | the plan question only | Partly | تا حدی |
| `answer.blank` | no answer given — never read as "no" | Not answered | پاسخ داده نشده |
| `item.1` | SP2L v1.0, item 1 | M15 trend is with the trade | روند M15 هم‌جهت است |
| `item.2` | item 2 | Not an EGAP | EGAP نیست |
| `item.3` | item 3 | Inside the time window (09:30–12:00 New York) | داخل پنجرهٔ زمانی (09:30 تا 12:00 نیویورک) |
| `item.4` | item 4 | A base before the spike | بیس وجود دارد |
| `item.5` | item 5 | Spike of 3 candles or fewer | اسپایک حداکثر 3 کندل |
| `item.6` | item 6 | Breakout candle closed outside the base | کندل بریک‌اوت بیرون از بیس بسته شد |
| `item.7` | item 7 | Follow-through body fully outside the base | بدنهٔ کندل Follow-through کاملاً بیرون از بیس است |
| `item.8` | item 8 | FVG is there | FVG وجود دارد |
| `adherence.label` | the plan question | Did I follow my plan? | طبق پلنم عمل کردم؟ |
| `mistakes.label` | over the multi-select | Mistakes | اشتباه‌ها |
| `mistake.ENTERED_EARLY` | a mistake tag | Entered early | ورود زودهنگام |
| `mistake.CHASED` | | Chased / entered late | دنبال قیمت دویدن / ورود دیرهنگام — *replaced by §113 (Q1, 2026-11-04): «ورود با تعقیب قیمت»* |
| `mistake.NO_STOP` | | No stop, or stop set late | بدون حد ضرر، یا حد ضرر دیرهنگام |
| `mistake.MOVED_STOP` | | Moved stop away | دور کردن حد ضرر |
| `mistake.EXITED_EARLY` | | Exited early (fear) | خروج زودهنگام (ترس) — *replaced by §113 (Q1, 2026-11-04): «خروج زودهنگام», the «(ترس)» gone* |
| `mistake.IGNORED_EXIT_PLAN` | | Ignored exit plan | نادیده گرفتن برنامهٔ خروج |
| `mistake.OVERSIZED` | | Oversized | حجم بیش از حد |
| `mistake.REVENGE` | **his words** | Revenge / overtrading | معاملهٔ انتقامی / بیش‌معامله‌گری |
| `mistake.OUTSIDE_HOURS` | | Outside my hours | بیرون از ساعت‌های مجاز |
| `mistake.IGNORED_NEWS` | | Ignored news | نادیده گرفتن خبر |
| `mistake.ADDED_TO_LOSER` | | Added to a loser | افزایش حجم روی معاملهٔ بازنده |
| `propose(tag, rule)` | the one-click button on a #trade whose position a guard rule alerted on | Tag “Moved stop away” (R16) | برچسب خطا «دور کردن حد ضرر» (R16) — *changed by §71 Q1* |
| `proposeError` | beside that button, when the save failed | The tag was not saved. | برچسب خطا ذخیره نشد. — *changed by §71 Q1* |
| `line.setup(name)` | the small line on a #trade in the day view | Setup SP2L v1.0 | ستاپ SP2L v1.0 |
| `line.setupInherited(name, from)` | the same, on a leg that takes its first leg's setup — with `setup.inherited` | Setup SP2L v1.0 (from leg 1) | ستاپ SP2L v1.0 (از لِگ 1) |
| `line.noSetup` | the same, not tagged | Setup — | ستاپ — |
| `line.adherence(answer)` | the same line, with the answer's own word | Plan: partly | پلن: تا حدی |
| `line.noAdherence` | the same, not answered | Plan — | پلن — |
| `line.mistakes(count)` | the same line, when there is at least one | Mistakes 2 | اشتباه‌ها 2 |
| live-guard `rule.R17` | a position fully closed, with what is still missing on its #trade — replaces §44's sentence, **the list form his choice** | XAUUSD 11:30 — still to do: reason, setup, plan answer. | معاملهٔ XAUUSD ساعت 11:30 — هنوز مانده: دلیل، ستاپ، طبق پلن؟. |
| live-guard `missing.reason` | a part of that list | reason | دلیل |
| live-guard `missing.setup` | | setup | ستاپ |
| live-guard `missing.adherence` | **his words** | plan answer | طبق پلن؟ |

The sizing panel's select uses `setup.label` and the setups' own names, with «—» for none chosen: no new word. On the
`#trade` form, the R:R mark «زیر حداقل 2.00» (§4) is unchanged in words for a setup with its own exit plan — only its
tone is the quiet one.

**Answered in the dialog (2026-10-11):**
1. → «بدون ستاپ (به تشخیص خودم)», as proposed.
2. → direction-neutral, as proposed.
3. → one list form always.

**Answered afterwards, the same day:**
4. → «تا حدی», as proposed.
5. → **«معاملهٔ انتقامی / بیش‌معامله‌گری»**, not «معاملهٔ زیادی».
6. → «انتخاب نشده» and «پاسخ داده نشده», as proposed.
7. → **«طبق پلن؟»**, not «پاسخ پلن».

As those four were asked:
4. «تا حدی» for *partly* — or «نسبتاً» / «نه کاملاً»?
5. «معاملهٔ انتقامی / معاملهٔ زیادی» for *revenge / overtrading* — or «اورترید»?
6. «انتخاب نشده» (setup) and «پاسخ داده نشده» (an answer) for the two blanks — or one word for both, e.g. «خالی»?
7. «پاسخ پلن» in R17's list for *plan answer* — or «پایبندی به پلن»?

As the first three were asked:
1. «بدون ستاپ (به تشخیص خودم)» for *No setup (discretionary)* — or «بدون ستاپ (اختیاری)» / «بدون ستاپ»?
2. The checklist lines are written direction-neutral («بیرون از بیس») where his checklist says «بالای سقف بیس» for a long —
   keep neutral, or his long wording word for word?
3. R17 as one list — «هنوز مانده: دلیل، ستاپ، پاسخ پلن» — for every case, or keep §44's «دلیل معاملهٔ … را بنویسید.» when only
   the reason is missing?

## 49. A result's exit price and its slippage (EXIT-PRICE part 1, D-458 … D-462) — **APPROVED by the owner, 2026-10-12** (UX-4's brief); «اسلیپیج» as he chose it the same day

Asked in the session's dialog and answered: the word for *slippage* is **«اسلیپیج»**, not «لغزش»; and the figure reads
as a price difference with the level named. **Not asked, so PROPOSED and his to correct:** «قیمت خروج», and the two
compounds built from his word. Reused, not re-asked: «حد ضرر» and «حد سود» (§37, the stop lines' `SL` / `TP` in words).
Prices and the signed difference stay Latin and isolated; the minus is a real `−`, as on the R multiple, and a fill
exactly at the level prints `0.00` with no sign. Negative is worse for him — a sign, not a word, so nothing is translated.

The same three words serve both places: the `#result` card's own line, and each close in the `#trade`'s outcome line
(§39), whose approved `closed` label is unchanged — `بسته شد، ساعت بروکر 12:17:03 · 4400.00 12:40:10 · 4390.75 · اسلیپیج حد ضرر −0.25`.

The words are in `client/features/cards/broker-facts/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `exitPrice` | the result's line under its commission and swap; the result form's read-out | Exit price 4390.75 | قیمت خروج 4390.75 |
| `stopSlippage` — **«اسلیپیج» is his choice** | beside the exit price, when MetaTrader says the exit was the stop | stop slippage −0.25 | اسلیپیج حد ضرر −0.25 |
| `targetSlippage` — **«اسلیپیج» is his choice** | the same, when the exit was the target | target slippage +0.10 | اسلیپیج حد سود +0.10 |

**The three questions are answered (UX-4's brief, 2026-10-12), and the table above is as he ruled it — no row changed:**
1. → «قیمت خروج», as proposed.
2. → «اسلیپیج حد ضرر» / «اسلیپیج حد سود», as proposed.
3. → one wording in both places, as now.

As they were asked:
1. «قیمت خروج» for *exit price* — or «قیمت بسته شدن», which sits closer to §39's «بسته شد»?
2. «اسلیپیج حد ضرر» / «اسلیپیج حد سود» — or the level second, «اسلیپیج از حد ضرر»?
3. On the card the two read as labels over figures; in the outcome line they run in a sentence after the time. One
   wording for both, as now — or a shorter one in the outcome line (e.g. «اسلیپیج −0.25», the level unnamed there)?

## 50. Copying a card, and who wrote it (UX-4, D-467 … D-472) — **its four questions RULED by the owner, 2026-10-12 (applied in UX-4); the rows never asked about still PROPOSED**

Asked and answered in the session's dialog: the word for *paste* is **«جای‌گذاری»**, not «چسباندن»; the badge is the
Latin **`AI`** in both languages (added to "Stays English, on purpose" above, and to `parity.ts`'s `SAME_IN_BOTH`); the
line on a pasted card reads «کپی از <حساب> · <تاریخ>»; and the field is «نویسنده» with «خودم» for *me*.
**Not asked, so PROPOSED and his to correct:** every other row. An account's name is his own word and is isolated in
its own direction; the day is a Gregorian date in Latin digits, isolated left to right; the AI's name is whatever he
typed. The refusals the server writes for a paste — a kind that cannot be copied, an account no longer in the journal,
an image missing from disk — stay English (D-159).

The words are in `client/features/cards/copy/locale/fa.ts` and `client/features/cards/author/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| copy `copy` | the icon button on an `#analysis` or a `#note`, by name | Copy card | کپی کارت |
| copy `copied` | the same button, while its card is the one waiting to be pasted | Copied — paste it on any day of any account | کپی شد — در هر روزِ هر حسابی جای‌گذاری کنید |
| copy `paste` — **«جای‌گذاری» is his choice** | the control in the day's bar, shown while a card is waiting | Paste card | جای‌گذاری کارت |
| copy `pasteTitle(firstLine)` | its tooltip: which card, by its first line | Paste card — “Gold holding the Asia low.” | جای‌گذاری کارت — «Gold holding the Asia low.» |
| copy `pasting` | on the control while the paste is being written | Pasting… | در حال جای‌گذاری… |
| copy `gone` | under the bar: the copied card was deleted before the paste | The copied card is no longer there, so nothing was pasted. | کارتِ کپی‌شده دیگر وجود ندارد، پس چیزی جای‌گذاری نشد. |
| copy `error` | under the bar: the paste failed and the server said nothing more | Could not paste the card. | کارت جای‌گذاری نشد. |
| copy `from(account, day)` — **his choice** | the quiet line under a pasted card's text | Copied from FTMO 100k · 2026-10-12 | کپی از FTMO 100k · 2026-10-12 |
| author `field` — **his choice** | over the select in the `#analysis` and `#note` forms | Written by | نویسنده |
| author `me` — **his choice** | the select's first choice, the default | Me | خودم |
| author `ai` — **his choice** | the select's other choice, and the badge on the card (`AI`, or `AI · Claude`) | AI | AI |
| author `label` | over the box that appears beside the select once it says AI | AI name | نام AI |
| author `labelHint` | under that box | Optional — for example Claude. | اختیاری — مثلاً Claude. |

**Answered in the dialog (2026-10-12):**
1. → **«جای‌گذاری کارت»**, not «چسباندن کارت».
2. → the Latin `AI`, as proposed.
3. → «کپی از <حساب> · <تاریخ>», as proposed.
4. → «نویسنده»: «خودم» / `AI`, as proposed.

Still PROPOSED, never asked: copy `copied`, `pasteTitle`, `pasting`, `gone`, `error`; author `label`, `labelHint`.

As they were asked:
1. «چسباندن کارت» for *Paste card* — or «جای‌گذاری کارت», the more formal software term?
2. The badge: the Latin `AI` (`AI · Claude` with a name) — or «هوش مصنوعی», spelled out?
3. «کپی از <حساب> · <تاریخ>» on a pasted card — or «رونوشت از <حساب> · <تاریخ>»?
4. The field: «نویسنده» with «خودم» / `AI` — or «منبع» with «خودم» / `AI`, or «نویسنده» with «من» / `AI`?

## 51. A trade's MFE, MAE and exit efficiency (EXIT-PRICE part 2, D-474 … D-476) — **its three questions RULED by the owner, 2026-10-12 (applied in this session); «بازدهی خروج» is his own wording, from the session's brief**

One Farsi word, and it is his: the brief wrote the line as «MFE +1.8R · MAE −0.6R · بازدهی خروج 45٪». **Asked in the
session's dialog and answered:** the decimals of R, the percent sign, and what a trade with no stop when set shows.
**Not asked, so PROPOSED and his to correct:** the English `exit efficiency`, and that `MFE` and `MAE` are written in
Latin in both languages — as the brief wrote them — and so are symbols like `R`, not words (they are constants in
`OutcomeLine.tsx`, not in a locale file).

Rendered, in the `#trade`'s outcome line after the R: `MFE +1.80R` `MAE −0.60R` `بازدهی خروج 45%`; on a trade with no
stop when set, `MFE +8.48` `MAE −2.82` `بازدهی خروج 45%`. Figures stay Latin and are isolated left to right; the minus
is a real `−`; a move of exactly nothing is unsigned (`0.00R`); a trade that never went his way shows no efficiency at
all, and a trade that holds no reading shows none of the three. Hovering MFE or MAE says the bars they were read from
(`M1`), which is a code.

The word is in `client/features/cards/kinds/trade/outcome/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `exitEfficiency` — **«بازدهی خروج» is his wording** | a closed `#trade`'s outcome line, after MFE and MAE | exit efficiency 45% | بازدهی خروج 45% |

**Answered in the dialog (2026-10-12):**
1. → two decimals, **`MFE +1.80R`** — as the R beside it, not the brief's `+1.8R`.
2. → the Latin **`%`**, «بازدهی خروج 45%» — as every other percentage in the app, not «٪».
3. → **the price moves**, «MFE +8.48 · MAE −2.82», on a trade with no stop when set.

Still PROPOSED, never asked: the English `exit efficiency`; `MFE` / `MAE` Latin in both languages.

As they were asked:
1. MFE and MAE to how many decimals of R — two, `MFE +1.80R`, like the trade's own R on the same line, or one, `+1.8R`, as the brief wrote it?
2. The exit efficiency in the Farsi interface — «بازدهی خروج 45%» with the Latin sign every other percentage uses, or «بازدهی خروج 45٪»?
3. A trade with no stop when set has no R — show the price moves («MFE +8.48 · MAE −2.82»), a dash like R's «—», or hide both?

## 52. A symbol is defined per account, from its own terminal (INSTR-1, migration 0027) — **its four questions RULED by the owner, 2026-10-12 (applied in UX-5); every row reworded to his word, and the rows never asked about still PROPOSED**

A definition — what a symbol's prices and money mean — now belongs to **one journal account**, is read from that
account's own terminal and is written once: FeneFX quotes XAUUSD to three decimals where Alpari quotes two, and a card
stores no scale. A new account defines nothing until a symbol is defined for it. **Nothing here was asked in a dialog,
so every row is PROPOSED and his to correct** — and the seven rows marked *changed* or *replaces* take the place of a
sentence that stood before (five in sections he approved: §4, §40, §42, §43; two in §47), because that sentence said
the *journal* has (or lacks) an instrument, which is no longer what is true: the *account* defines it, or does not.
The text that stood is under each table.

The one new word, **as he ruled it: «مشخصات نماد»** for a definition and **«ثبت مشخصات»** for defining a symbol —
§23's heading for what the broker says, taken over for what the account keeps of it. «تعریف» / «تعریف کردن», as first
proposed, is used nowhere. Every row below is rewritten with that word; the four he answered are his own sentences, and
the others follow them and are his to correct. Reused from approved
sections: «نماد» (D-267, never «ابزار»), «متاتریدر», «ترمینال», «حساب», «ژورنال», «ارزش تیک», «اندازهٔ قرارداد»,
«با هم نمی‌خوانند», «ارزش هر واحد حرکت قیمت، هر لات», «گام لات», «کوچک‌ترین لات» (§23), «پوزیشن», «لات» (§24),
«مقیاس», «همگام نمی‌شود» (§47), «فعلاً نه» (§30), «حجم ورود بعدی» (§43), «همگام‌سازی این روز» (§29), «خواندن دوباره»
(§20). Symbols, servers, logins, tickets and every figure stay Latin and are isolated left to right; an account's name is
his own word and is isolated in its own direction. The refusals the server writes for a symbol it cannot hold stay
English (D-159).

The words are in `client/features/terminal/locale/fa.ts` (`define`), `client/features/sizing/locale/fa.ts`,
`client/features/live-guard/locale/fa.ts`, `client/features/day-sync/locale/fa.ts` and
`client/features/cards/risk/locale/fa.ts`.

### The question — asked in the day sync, and on the MetaTrader page

| key | where | English | Farsi |
|---|---|---|---|
| define `offer(symbol)` | the day sync: the button under the rows refused because the account does not define their symbol | Define XAUUSD for this account from MetaTrader | ثبت مشخصات XAUUSD برای این حساب از متاتریدر |
| define `reading` | in place of the figures, while the terminal is being read | Reading the symbol from MetaTrader… | در حال خواندن نماد از متاتریدر… |
| define `question(symbol, account)` | over the figures that would be stored | Define XAUUSD for “FeneFX 100k” with these figures? A definition is written once and is not changed afterwards. | مشخصات XAUUSD با این عددها برای «FeneFX 100k» ثبت شود؟ مشخصات یک بار نوشته می‌شود و بعد از آن تغییر نمی‌کند. |
| define `scale(decimals, scale)` | the figure beside «رقم اعشار قیمت» (§23's label) | 3 (scale 1000) | 3 (مقیاس 1000) |
| define `agree` | after the value of one price unit, when the terminal's two figures are the same | tick value and contract size agree | ارزش تیک و اندازهٔ قرارداد یکی است |
| define `fromTick` | a row's label, only when the two figures differ | From the tick value | از روی ارزش تیک |
| define `fromContract` | the row under it | From the contract size | از روی اندازهٔ قرارداد |
| define `provedByTick(ticket, value)` | under the figures, when a closed trade chose the tick value | Position 385735537 paid exactly what the tick value predicts, so 10.00 USD is stored. | پوزیشن 385735537 دقیقاً همان را پرداخت که ارزش تیک پیش‌بینی می‌کند، پس 10.00 USD ذخیره می‌شود. |
| define `provedByContract(ticket, value)` | the same, when it chose the contract size | Position 385735537 paid exactly what the contract size predicts, so 100.00 USD is stored. | پوزیشن 385735537 دقیقاً همان را پرداخت که اندازهٔ قرارداد پیش‌بینی می‌کند، پس 100.00 USD ذخیره می‌شود. |
| define `maxLot` | a row's label, after «گام لات» and «کوچک‌ترین لات» | Largest lot | بزرگ‌ترین لات |
| define `broker` | the last row's label | Broker | بروکر |
| define `brokerAccount(server, login)` | that row's figure | FeneFX-Server · account 96938 | FeneFX-Server · حساب 96938 |
| define `confirm` | the confirming button | Define this symbol | ثبت مشخصات این نماد |
| define `cancel` | the other button (§30's word) | Not now | فعلاً نه |
| define `done(symbol)` | the panel's status line once written | XAUUSD is now defined for this account. | مشخصات XAUUSD برای این حساب ثبت شد. |
| define `failed` | the write failed and the server said nothing more | The definition could not be written. | مشخصات ثبت نشد. |
| define `standing(symbol, account)` | the account already defines the symbol | “FeneFX 100k” already defines XAUUSD, and a definition is not replaced. Nothing was changed. | «FeneFX 100k» قبلاً مشخصات XAUUSD را ثبت کرده است و مشخصات جایگزین نمی‌شود. چیزی تغییر نکرد. |
| define `unlinked(login)` | the terminal answered from a login no journal account is linked to | MetaTrader is on account 96938, which no journal account is linked to, so there is no account to define this symbol for. | متاتریدر روی حساب 96938 است که به هیچ حسابی در ژورنال وصل نیست، پس حسابی نیست که مشخصات این نماد برایش ثبت شود. |
| define `refusal.volumeBounds(min, max)` | a refusal: the terminal's largest lot is below its smallest | MetaTrader gives a largest lot of 0.01 below its smallest of 0.10, so nothing is stored. | متاتریدر بزرگ‌ترین لات را 0.01 می‌گوید که از کوچک‌ترین لات (0.10) کمتر است، پس چیزی ذخیره نمی‌شود. |
| define `refusal.needsClosedDeal(fromTick, fromContract)` | a refusal: the two figures differ and no closed trade settles it | MetaTrader contradicts itself: its tick value works out to 10.00 USD and its contract size to 100.00 USD. Only a closed trade of this symbol on this account shows which is right — close one, then read again. Nothing is stored. | عددهای متاتریدر با هم نمی‌خوانند: از روی ارزش تیک 10.00 USD درمی‌آید و از روی اندازهٔ قرارداد 100.00 USD. فقط یک معاملهٔ بسته‌شدهٔ همین نماد در همین حساب نشان می‌دهد کدام درست است — یکی را ببندید و دوباره بخوانید. چیزی ذخیره نمی‌شود. |
| define `refusal.dealsProveNothing(fromTick, fromContract, deals)` | a refusal: closed trades were read and do not settle it | MetaTrader’s tick value works out to 10.00 USD and its contract size to 100.00 USD, and the 3 closed trades that were read do not show which is right. Nothing is stored. | از روی ارزش تیکِ متاتریدر 10.00 USD درمی‌آید و از روی اندازهٔ قراردادش 100.00 USD، و 3 معاملهٔ بسته‌شده‌ای که خوانده شد نشان نمی‌دهد کدام درست است. چیزی ذخیره نمی‌شود. |

The other two refusals — profit paid in another currency, a tick worth more one way than the other — are §23's approved
`spec.refusal.profitCurrency` and `spec.refusal.asymmetricTickValue`, word for word; and a terminal that did not answer
is §23's `spec.absent`, `spec.unreadable` and `spec.refused`.

### The MetaTrader page

| key | where | English | Farsi |
|---|---|---|---|
| define `title` | the heading of the page's new section, shown while the terminal answers | Symbol definitions | ثبت مشخصات — **the control his answer to question 3 names**, so the heading is that word |
| define `account(name)` | under it: whose definitions the page lists | Definitions of “FeneFX 100k”, the journal account this terminal is logged in to. | مشخصات نمادهای «FeneFX 100k»، حسابِ ژورنالی که این ترمینال وارد آن است. |
| define `noAccount` | in its place, when the terminal's login is linked to no journal account | This terminal’s login is linked to no journal account, so there are no definitions to show. Link it from that account’s day sync, then read again. | حسابِ این ترمینال به هیچ حسابی در ژورنال وصل نیست، پس مشخصاتی برای نمایش نیست. آن را از «همگام‌سازی این روز» همان حساب وصل کنید و دوباره بخوانید. |
| define `none` | when the account defines no symbol yet | This account defines no symbol yet. Define one here before the first trade: the sizing panel and the card form need it. | این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده است. پیش از اولین معامله مشخصات یکی را همین‌جا ثبت کنید: «حجم ورود بعدی» و فرم کارت به آن نیاز دارند. |
| define `symbol` | over the box a symbol is typed into (held in capitals, left to right) | Symbol | نماد |
| define `read` | the button beside it | Read from MetaTrader | خواندن از متاتریدر |
| define `notASymbol` | under the box, when what was typed cannot be a symbol | A symbol is 3 to 12 capital letters and digits, as MetaTrader shows it. | نماد 3 تا 12 حرف بزرگ و رقم است، همان‌طور که متاتریدر نشان می‌دهد. |

### The sizing panel

| key | where | English | Farsi |
|---|---|---|---|
| sizing `source.account(name)` | the one line under the boxes: which definition sized it — its first fact | Definition of “FeneFX 100k” | مشخصاتِ «FeneFX 100k» |
| sizing `source.carriedOver` | its second fact, in place of the broker's server, for a definition that was the journal's before 0027 | carried over from before definitions were per account | مشخصات قدیمی ژورنال — **his answer to question 2** |
| sizing `source.contract(value)` | its third | contract 100.00 USD per price unit, per lot | اندازهٔ قرارداد 100.00 USD برای هر واحد حرکت قیمت، هر لات |
| sizing `source.step(lots)` | its fourth | step 0.01 | گام لات 0.01 |
| sizing `source.min(lots)` | its fifth | min 0.01 | کوچک‌ترین لات 0.01 |
| sizing `source.max(lots)` | its sixth, only when the definition holds the broker's largest order | max 50.00 | بزرگ‌ترین لات 50.00 |
| sizing `aboveMax(lots, max)` | a plain line under the size — said, never a refusal | 1.00 lot is above the 0.50 lot this broker takes in one order. | 1.00 لات از بزرگ‌ترین حجمی که این بروکر در یک سفارش می‌پذیرد (0.50 لات) بیشتر است. |
| sizing `noInstruments` | in place of the boxes, on an account that defines no symbol | This account defines no symbol yet, so nothing can be sized. Define one on the MetaTrader page. | این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده، پس حجمی محاسبه نمی‌شود. در صفحهٔ متاتریدر، از «ثبت مشخصات»، مشخصات این نماد را ثبت کنید. — **the next step is his answer to question 3** |
| sizing `unreadable(example)` — ***changed*, §43** | under a price box that does not read; the example now follows the symbol's own decimals | Enter a price like 4150.000. | قیمت را مثل 4150.000 وارد کنید. |
| sizing `noInstrument` — ***changed*, §43** | under the boxes, when the chosen symbol has no definition | This account does not define this symbol, so nothing is sized. | این حساب مشخصات این نماد را ثبت نکرده، پس حجمی محاسبه نمی‌شود. |

Approved before (§43): `unreadable` «قیمت را مثل 4150.00 وارد کنید.» — the same sentence, its example fixed at two
decimals; `noInstrument` «ژورنال برای این نماد ابزاری ندارد، پس حجمی محاسبه نمی‌شود.»

### The guard's strip

| key | where | English | Farsi |
|---|---|---|---|
| guard `notDefined(symbols)` — ***replaces* §40's `unpriced`** | the guard's line, for open symbols this account does not define | Risk is not computed for BTCUSD: this account does not define it. Define it from MetaTrader, on the MetaTrader page. | ریسک BTCUSD حساب نمی‌شود: این حساب مشخصات آن را ثبت نکرده است. در صفحهٔ متاتریدر، از «ثبت مشخصات»، مشخصات این نماد را ثبت کنید. — **the next step is his answer to question 3** |
| guard `scaleDiffers(symbols)` — ***changed*, §57** | the same line, for open symbols this account defines at another scale than its terminal quotes | Risk is not computed for XAUUSD: this account’s definition and the terminal quote it at different scales. The guard’s other rules still run. | ریسک XAUUSD حساب نمی‌شود: مقیاس قیمت در مشخصات این حساب با مقیاس ترمینال یکی نیست. بقیهٔ قاعده‌های نگهبان کار می‌کنند. — **the first half is his answer to question 4; the second is §57's C, his ruling of 2026-10-13** |
| guard `unknown.unpriced` — ***changed*, §42** | the budget line's reason, after «ریسک مصرف‌شده نامشخص است:» | this account has no usable definition of an open symbol. | این حساب برای یک نمادِ باز مشخصاتِ قابل‌استفاده‌ای ندارد. |

Approved before: §40 `unpriced` «ریسک XAUUSD حساب نمی‌شود: ژورنال ابزاری برای آن ندارد.» (deleted — the two rows
above say which of its two causes it is); §42 `unknown.unpriced` «ژورنال برای یک نمادِ باز ابزاری ندارد.»; `scaleDiffers`,
as ruled here on 2026-10-12 and replaced by §57: «… یکی نیست؛ پس مشخصات این نماد باید برای این حساب دوباره ثبت شود.»

### The day sync's refusals, and the card form

| key | where | English | Farsi |
|---|---|---|---|
| sync `unknownSymbol` — ***changed*, §47** | a row's refusal; the button to define the symbol now sits under these rows | This account does not define XAUUSD, so its prices cannot be read and it is not synced. | این حساب مشخصات XAUUSD را ثبت نکرده، پس قیمت‌هایش خوانده نمی‌شود و همگام نمی‌شود. |
| sync `scaleMismatch` — ***changed*, §47** | a row's refusal — now also a `#result` row's | The terminal prices XAUUSD to a scale of 1000 and this account’s definition uses 100. Syncing it would put every price out by that factor, so it is not synced. | ترمینال قیمت XAUUSD را با مقیاس 1000 می‌دهد و مشخصاتِ این حساب از 100 استفاده می‌کند. همگام‌کردنش همهٔ قیمت‌ها را به همان اندازه غلط می‌کند، پس همگام نمی‌شود. |
| risk `fields.noInstruments` — ***changed*, §4** | a `#plan` or `#trade` form, and the calculator, on an account that defines no symbol | This account defines no symbol yet, so a position cannot be priced. Define one on the MetaTrader page. The rest of the card still saves. | این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده، پس پوزیشن قیمت‌گذاری نمی‌شود. در صفحهٔ متاتریدر، از «ثبت مشخصات»، مشخصات این نماد را ثبت کنید. بقیهٔ کارت ذخیره می‌شود. — **the next step is his answer to question 3** |

As §47 has them (their ending «همگام نمی‌شود» is his ruling of 2026-10-11, and is kept): `unknownSymbol` «EURUSD در
این ژورنال نمادی نیست، پس قیمت‌هایش خوانده نمی‌شود و همگام نمی‌شود.»; `scaleMismatch` «… و این ژورنال از 100 استفاده
می‌کند. …». As §4 has it: `risk.noInstruments` «هیچ نمادی تعریف نشده، پس پوزیشن قیمت‌گذاری نمی‌شود. بقیهٔ کارت ذخیره
می‌شود.»

**Answered in the dialog (2026-10-12, session UX-5) — all four changed from what was proposed:**
1. → **«مشخصات نماد» / «ثبت مشخصات»**, not «تعریف» / «تعریف کردن».
2. → **«مشخصات قدیمی ژورنال»** — the shorter form, worded to match answer 1.
3. → **«در صفحهٔ متاتریدر، از «ثبت مشخصات»، مشخصات این نماد را ثبت کنید»** — the page and the control, worded to match
   answer 1. Used word for word in all three states, including the two where the account defines no symbol at all yet
   and "this symbol" («این نماد») has no symbol before it: his sentence is kept whole rather than adjusted.
4. → **«مقیاس قیمت در مشخصات این حساب با مقیاس ترمینال یکی نیست؛ پس مشخصات این نماد باید برای این حساب دوباره ثبت شود.»**
   — the reason and the next step. **Noted, not acted on:** the app writes a definition once and has no way to write it
   again (D-481 …), so the step this sentence names is not one the MetaTrader page offers today. The sentence is his;
   whether a definition may be replaced is a separate question, and is his to ask.

Still PROPOSED, never asked — each rewritten with «مشخصات» / «ثبت» and otherwise as it stood: define `offer`,
`question`, `confirm`, `done`, `failed`, `standing`, `unlinked`, `title` (now «ثبت مشخصات», the control answer 3 names),
`account`, `noAccount`, `none`; sizing `source.account`, `noInstrument`; guard `unknown.unpriced`; sync `unknownSymbol`,
`scaleMismatch`; and the first clause of sizing `noInstruments`, guard `notDefined` and risk `fields.noInstruments`.
Unchanged: define `reading`, `scale`, `agree`, `fromTick`, `fromContract`, `provedByTick`, `provedByContract`, `maxLot`,
`broker`, `brokerAccount`, `cancel`, `symbol`, `read`, `notASymbol` and the three refusals; sizing `source.contract`,
`step`, `min`, `max`, `aboveMax`, `unreadable`.

As they were asked:
1. «تعریف» / «تعریف کردن» for a symbol's *definition* and *defining* it («تعریف این نماد», «تعریف نمادها») — or
   «مشخصات نماد», §23's heading for what the broker says, with «ثبت مشخصات» for the act?
2. The sizing panel's source line: «مانده از پیش از تعریفِ جداگانه برای هر حساب» for a definition carried over from
   before 0027 — or shorter, «تعریفِ قدیمیِ ژورنال»?
3. «در صفحهٔ متاتریدر یکی تعریف کنید» as the next step in the three empty states — or naming the control,
   «در صفحهٔ متاتریدر، از «تعریف نمادها»، یکی تعریف کنید»?
4. The guard's second sentence: «مقیاس قیمت در تعریفِ این حساب با مقیاس ترمینال یکی نیست» — or with the consequence
   spelled out, «… پس این نماد باید برای این حساب دوباره بررسی شود»? (A definition is never rewritten, so there is no
   button to offer; the sentence only says why the risk is missing.)

## 53. A partial close, and a target touched but not filled (UX-5, migration 0028) — **its two questions RULED by the owner, 2026-10-12 (applied in UX-5); the third row is his own sentence**

Two things on cards that were already there. A `#result` whose deal closed only **part** of its trade now says which
part — `1.65 از 3.30 لات` — on its own line and after its time in the trade's «جمع‌بندی معامله» (§39); a close of the whole
trade says nothing. And a **sell** whose lowest Bid reached its take-profit, with no target fill among its closes, says
so in one quiet line at the end of «جمع‌بندی معامله».

Nothing else in UX-5's small items has words: the sync panel that closes by itself says nothing as it goes
(`scope-warden` cut the line that would have announced it), and the recorder's heartbeat changes when §40's
`connectorOnly` line is shown, not what it says.

Reused from approved sections: nothing new but the two rows below. Both figures stay Latin and are isolated left to
right; `Bid` is Latin, as he wrote it.

The words are in `client/features/cards/broker-facts/locale/fa.ts` and
`client/features/cards/kinds/trade/outcome/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| broker-facts `closedPart` | the label on a `#result`'s exit line, before «قیمت خروج» (§49) | Closed | حجم بسته‌شده |
| broker-facts `partOf(closed, whole)` | its figure there; and alone, after a close's time, in the trade's outcome line | 1.65 of 3.30 | 1.65 از 3.30 لات |
| outcome `targetTouched` — **his own sentence, from the session's brief** | the last, quiet part of a sell's «جمع‌بندی معامله» | Target touched on Bid but not filled (spread) | حد سود روی Bid لمس شد ولی پر نشد (اسپرد) |

**Answered in the dialog (2026-10-12) — both changed from what was proposed, and the table above is as he ruled it:**
1. → **«حجم بسته‌شده»**, not «بسته‌شده».
2. → **«1.65 از 3.30 لات»**, with the unit. (The English stays `1.65 of 3.30`, as the brief wrote it.)

As they were asked:
1. «بسته‌شده» as the label before the part on a `#result` («بسته‌شده 1.65 از 3.30») — or «حجم بسته‌شده», naming what the
   figures are?
2. «1.65 از 3.30» with no unit, as the brief wrote it — or «1.65 از 3.30 لات»?

## 54. The Settings page — setups and AI sources (SET-1, migration 0029) — **its four questions RULED by the owner, 2026-10-12 (applied in SET-1); the rows never asked about still PROPOSED**

A new page, `#/settings`, with two lists he keeps himself: the setups a `#trade` may name, and the AIs an `#analysis` or a
`#note` may name. **«تنظیمات» is his own word, from the session's brief.** Everything else here is proposed and his to
correct.

**What is no longer a word of the app at all.** A setup's name, each line of its checklist and a source's name are now
*his* text — typed on this page, stored once, shown as typed in either language. So §48's eight `item.1` … `item.8`
rows (SP2L v1.0's checklist, approved 2026-10-11) left the locale: by his ruling in this session's plan dialog the row
holds **the approved Farsi**, and the English interface shows those same eight lines. The Farsi interface reads exactly
as it did. §50's `labelHint` («اختیاری — مثلاً Claude.») is gone with the box it sat under: the name is picked from a
list.

Reused from approved sections: «ستاپ» (§43), «چک‌لیست ورود» (§48), «کارت», «حذف» (§9), «لِگ» (§43), «برنامهٔ خروج» (§43's
«این ستاپ برنامهٔ خروج خودش را دارد»), «ذخیره», «نام AI» (§50, itself still PROPOSED). `#analysis`, `#note`, `R:R` and
every count stay Latin and isolated left to right; a setup's or a source's own name runs in its own direction.

The words are in `client/features/settings/locale/fa.ts` and `client/features/cards/author/locale/fa.ts`.

### The page, and the setups list

| key | where | English | Farsi |
|---|---|---|---|
| `title` — **his word** | the page's heading, and its item in the sidebar | Settings | تنظیمات |
| setups `title` | the first section's heading | Setups | ستاپ‌ها |
| setups `intro` | under it | A setup is one version of how you take a trade: its entry checklist, and whether it has its own exit plan. A version a card already names is never changed — a change to it is saved as a new version. | هر ستاپ یک ورژن از روش ورود شماست: چک‌لیست ورودش، و اینکه برنامهٔ خروج خودش را دارد یا نه. ورژنی که کارتی آن را نام برده هرگز عوض نمی‌شود — تغییرِ آن به‌صورت ورژن تازه ذخیره می‌شود. |
| setups `loadError` | in place of the list | The setups could not be read. | ستاپ‌ها خوانده نشد. |
| setups `add` | the section's button | New setup | ستاپ تازه |
| setups `edit` | a row's button | Edit | ویرایش |
| setups `retire` | a row's other button | Retire | کنار گذاشتن |
| setups `builtIn` | beside «بدون ستاپ (به تشخیص خودم)» (§48), the app's own row | built in | پیش‌فرض برنامه |
| setups `retired` | beside a version he no longer trades | retired | کنارگذاشته |
| setups `ownExit` | beside a version that fixes its own exits | own exit plan | برنامهٔ خروج خودش |
| setups `items(count)` | how long its checklist is | 8 checklist items | 8 مورد در چک‌لیست |
| setups `noItems` | the same, for none | no checklist | بدون چک‌لیست |

### The setup's form

| key | where | English | Farsi |
|---|---|---|---|
| form `newTitle` | the dialog's heading for a new setup | New setup | ستاپ تازه |
| form `editTitle(name)` | the same, for one that exists | Edit SP2L v1.0 | ویرایش SP2L v1.0 |
| form `name` | a box's label | Name | نام |
| form `nameError` | under it | 1 to 24 characters. | 1 تا 24 نویسه. |
| form `version` | a box's label | Version | ورژن |
| form `versionHint` | under it | For example 1.0 | مثلاً 1.0 |
| form `versionError` | in its place | 1 to 12 characters. | 1 تا 12 نویسه. |
| form `description` | a box's label | Description | توضیح |
| form `descriptionHint` | under it | Optional. | اختیاری. |
| form `descriptionError` | in its place | At most 280 characters. | حداکثر 280 نویسه. |
| form `ownExit` | the one tick | It has its own exit plan | برنامهٔ خروج خودش را دارد |
| form `ownExitHint` | beside it | A first leg under the account’s minimum R:R is then shown as information, not as a warning. | در این صورت لِگ اولی که زیر حداقل R:R حساب باشد فقط به‌عنوان اطلاع نشان داده می‌شود، نه هشدار. |
| form `checklist` | the group's heading (§48's word) | Entry checklist | چک‌لیست ورود |
| form `checklistHint` | under it | One line each, worded so it reads for a long and a short alike. Each is answered yes or no on the trade. | هر خط یک مورد؛ طوری بنویسید که هم برای خرید خوانده شود هم برای فروش. روی معامله به هر کدام بله یا نه جواب می‌دهید. |
| form `checklistError` | under the lines | A line is at most 120 characters. | هر خط حداکثر 120 نویسه است. |
| form `item(place)` | a line's accessible name | Item 3 | مورد 3 |
| form `addItem` | the button under the lines | Add a line | افزودن خط |
| form `moveUp` / `moveDown` / `remove` | a line's three buttons (↑ ↓ ×), as their names | Move up / Move down / Remove | بالا بردن / پایین بردن / برداشتن |
| form `save` | the dialog's button | Save | ذخیره |
| form `saveNewVersion` | the same button, once the change makes a new version | Save as a new version | ذخیره به‌صورت ورژن تازه |
| form `saving` | while it is sent | Saving… | در حال ذخیره… |
| form `saveError` | the save failed and the server said nothing more | The setup was not saved. | ستاپ ذخیره نشد. |
| form `newVersion(title, cards)` | over the form of a version a card names, once its checklist or its exit plan is changed | 3 card(s) name SP2L v1.0, so it stays as it is. Your change is saved as a new version: give it its own version label. | 3 کارت SP2L v1.0 را نام برده‌اند، پس همان‌طور که هست می‌ماند. تغییر شما به‌صورت ورژن تازه ذخیره می‌شود: برای آن ورژنِ خودش را بنویسید. |
| form `needsNewLabel` | under the version box, when that change still holds the old label | Give the new version a label of its own, and keep the name. | برای ورژن تازه، ورژنِ جدا بنویسید و نام را نگه دارید. |
| form `renamesInUse` | under the name box, when only the name or the label of a version in use was changed | A card names this version, so its name and its version label cannot be changed. Its description can. | کارتی این ورژن را نام برده، پس نام و ورژنش عوض نمی‌شود. توضیحش را می‌توان عوض کرد. |

### Retiring a version

| key | where | English | Farsi |
|---|---|---|---|
| retire `title(name)` | the confirmation's heading | Retire SP2L v1.0? | SP2L v1.0 کنار گذاشته شود؟ |
| retire `body(cards)` | its one sentence, with the true count | It leaves the setup lists and stays on the 3 card(s) that name it. A retired version is not brought back: to trade it again, save a new version. | از فهرست ستاپ‌ها بیرون می‌رود و روی 3 کارتی که آن را نام برده‌اند می‌ماند. ورژنِ کنارگذاشته برنمی‌گردد: برای معامله با آن، ورژن تازه ذخیره کنید. |
| retire `confirm` | its button | Retire | کنار گذاشتن |
| retire `retiring` | while it is sent | Retiring… | در حال کنار گذاشتن… |
| retire `error` | it failed | The setup was not retired. | ستاپ کنار گذاشته نشد. |

### The AI sources list

| key | where | English | Farsi |
|---|---|---|---|
| sources `title` | the second section's heading | AI sources | نام‌های AI |
| sources `intro()` | under it | The AIs an #analysis or a #note may name as its writer. Renaming one renames it on every card that names it. | AIهایی که یک #analysis یا #note می‌تواند به‌عنوان نویسنده نام ببرد. تغییر نام هر کدام، آن را روی همهٔ کارت‌هایی که نامش را برده‌اند عوض می‌کند. |
| sources `loadError` | in place of the list | The AI sources could not be read. | نام‌های AI خوانده نشد. |
| sources `none` | when there is none | No source yet. Add one below, or from a card’s form. | هنوز نامی نیست. همین پایین، یا از فرم یک کارت، یکی اضافه کنید. |
| sources `newName` | the label of the box that adds one | New AI name | نام AI تازه |
| sources `add` | its button | Add | افزودن |
| sources `rename` / `save` | a row's button, and the one that ends the rename | Rename / Save | تغییر نام / ذخیره |
| sources `hide` / `show` | a row's toggle | Hide / Show | پنهان کردن / نمایش |
| sources `hidden` | beside a hidden source | hidden | پنهان |
| sources `delete` | a row's last button — disabled while a card names the source | Delete | حذف |
| sources `inUse(cards)` | beside that disabled button | Named on 3 card(s): it can be hidden, not deleted. | روی 3 کارت نام برده شده: می‌توان پنهانش کرد، نه حذف. |
| sources `error` | beside the row, a change failed and the server said nothing more | The change was not saved. | تغییر ذخیره نشد. |
| sources `deleteTitle(name)` | the confirmation's heading | Delete Gemini? | Gemini حذف شود؟ |
| sources `deleteBody` | its sentence — only ever shown for a source no card names | No card names it, so nothing else changes. | هیچ کارتی آن را نام نبرده، پس چیز دیگری عوض نمی‌شود. |
| sources `deleteConfirm` | its button | Delete source | حذف نام |

### On the `#analysis` and `#note` form (replaces §50's name box)

| key | where | English | Farsi |
|---|---|---|---|
| author `label` — unchanged from §50, still PROPOSED | over the second select, beside «نویسنده» once it says AI | AI name | نام AI |
| author `unnamed` | that select's first choice: an AI wrote it, which one is not said | Not named | بدون نام |
| author `addNew` | its last choice, which opens the box below | Add new… | افزودن نام تازه… |
| author `newName` | over that box | New AI name | نام AI تازه |
| author `add` | its button | Add | افزودن |
| author `addError` | under the box, the name was not added and the server said nothing more | The name was not added. | نام اضافه نشد. |

The refusals the server writes stay English (D-159) and are shown as they are: a name already taken ("There is already
a source named Claude …"), a setup's name and version already there, a card naming a setup or a source that is not in
the list.

**Answered in the dialog (2026-10-12) — three changed, and every row above that used the old word is rewritten with his:**
1. → **«نام‌های AI»**, not «منابع AI». (So `loadError`, `none` and `deleteConfirm` say «نام» too.)
2. → **«کنار گذاشتن» / «کنارگذاشته»**, not «بازنشسته کردن» / «بازنشسته».
3. → **«ورژن»**, for a setup's version and for its label alike — no «نسخه», no «شمارهٔ نسخه».
4. → «پیش‌فرض برنامه», as proposed.

Still PROPOSED, never asked: every other row — setups `title`, `intro`, `loadError`, `add`, `edit`, `ownExit`, `items`,
`noItems`; all of `form` but the word for a version; retire `body` and its three status lines; sources `intro`,
`newName`, `add`, `rename`, `save`, `hide`, `show`, `hidden`, `delete`, `inUse`, `error`, `deleteTitle`, `deleteBody`;
author `unnamed`, `addNew`, `newName`, `add`, `addError`.

As they were asked:
1. «منابع AI» for *AI sources* (the section's heading) — or «نام‌های AI», following «نام AI» on the form?
2. «بازنشسته کردن» / «بازنشسته» for *retire* / *retired* — or «کنار گذاشتن» / «کنارگذاشته»?
3. «نسخه» for a setup's *version*, with «شمارهٔ نسخه» for its *version label* («برای آن شمارهٔ نسخهٔ خودش را بنویسید») — or
   «ورژن», the loanword?
4. «پیش‌فرض برنامه» for *built in*, beside «بدون ستاپ (به تشخیص خودم)» — or «ثابت»?

## 55. A deal the connector refused, in the sync panel (2026-10-13, D-518) — **APPROVED by the owner, 2026-10-13 (PLAN-1's brief: "«پوزیشن» is approved as the word")**

| key | where | English | Farsi |
|---|---|---|---|
| `dealUnconvertible` | the panel's refused list: a deal whose value would not convert, and so nothing of its position is among the rows | Deal … could not be read exactly, so nothing of its position is offered: … | معاملهٔ … دقیق خوانده نشد، پس از پوزیشن آن چیزی پیشنهاد نمی‌شود: … |

The sentence after the colon is the connector's own and stays English (D-159), as for an order.

**Answered in PLAN-1's brief (2026-10-13):** → **«پوزیشن»**. The row stands as written.

As it was asked: «پوزیشن» here, as on the risk form and the terminal page — or another word?

## 56. A plan from the calculator, and either/or scenarios (PLAN-1, migration 0030, D-519 …) — **APPROVED by the owner, 2026-10-13: every row, with his seven answers below (applied in REVIEW-1, session 1); two rows changed by them and one sentence added**

He sizes a position in «محاسبهٔ حجم» and turns it into a `#plan` with one button; the plan form then opens with the
calculation in its boxes, and nothing is saved until he saves it. A plan may name the setup he means to take it with,
his own name for the scenario, the plan it is an **either/or alternative** to, and the `#analysis` it was drawn from.
On the card the alternatives name each other; when one of them is filled and the other is still open, the other says
it was not taken and reminds him to delete its pending order in MetaTrader — the journal never does. The open-plans
total counts a group once, at its largest, until one is filled. And a pending order that is exactly a plan he already
wrote is linked to that plan by the day sync instead of being written beside it.

Reused from approved sections: «پلن» and «تحلیل» (the kind names), «محاسبهٔ حجم» (§7), «نماد», «ورود», «حد ضرر», «حجم»
(§4), «ستاپ» and every word of the setup select (§48 — the plan's form shows the trade's own select, unchanged),
«متاتریدر» (§20), «ریسک» (§14), and «وصل» for a link (§30). `#plan`, a scenario's own name, times and figures stay as
they are and are isolated left to right; a scenario's name is his own words in whichever language he typed it.

The words are in `client/features/calculator/locale/fa.ts`, `client/features/scenarios/locale/fa.ts`,
`client/features/open-plans/locale/fa.ts`, `client/features/day-sync/locale/fa.ts` and
`client/features/live-guard/locale/fa.ts`, and question 6's sentence in `client/features/cards/deletion/locale/fa.ts`. The phone's line for R20 is English, as every push
is (D-159). **A run of repeated alerts has no words**: it reads `22:21–22:25 · R13a ×5` and the alert's own sentence.

### In «محاسبهٔ حجم»

| key | where | English | Farsi |
|---|---|---|---|
| calculator `toPlan` | the button in the calculator's footer, beside «بستن» | Create #plan from this calculation | ساخت پلن از این محاسبه |
| calculator `toPlanNeeds` | one quiet line while the button is disabled | Enter the symbol, entry, stop and size first. | اول نماد، ورود، حد ضرر و حجم را وارد کنید. |
| calculator `planSaved` | the same line, after a plan was saved from the calculator, which stays open | Plan saved. You can compute another scenario. | پلن ذخیره شد. می‌توانید سناریوی دیگری حساب کنید. |

§7's note «چیزی اینجا ذخیره نمی‌شود. با بستن پاک می‌شود.» is unchanged and still true: the calculator writes nothing; the
plan form does, when he saves.

**MetaTrader's own quote, under the prices** — one quiet line, only while the quote is at most ten seconds old; no
connector, a closed market, another account's terminal: no line at all. `Bid` and `Ask` stay Latin, as §53's «روی Bid».

| key | where | English | Farsi |
|---|---|---|---|
| calculator `quote(bid, ask, age)` | the line's first sentence | MetaTrader: Bid 4150.125 · Ask 4150.371 (2 s ago). | متاتریدر: Bid 4150.125 · Ask 4150.371 (2 ثانیه پیش). |
| calculator `quoteAbove(difference, side)` | its second, when his entry is above the side that fills it — the Ask for a buy, the Bid for a sell | Your entry is 0.875 above Bid. | ورود شما 0.875 بالاتر از Bid است. |
| calculator `quoteBelow(difference, side)` | the same, below | Your entry is 0.371 below Ask. | ورود شما 0.371 پایین‌تر از Ask است. |
| calculator `quoteEqual(side)` | the same, at it | Your entry is at Ask. | ورود شما برابر Ask است. |

### On a `#plan`'s form

| key | where | English | Farsi |
|---|---|---|---|
| scenario `legend` | the group's heading, under the risk group | Scenario | سناریو |
| scenario `label` | the box for his own name of the alternative ("Sell high") | Scenario name | نام سناریو |
| scenario `alternativeTo` | the select of the plan this one is an either/or with | Either/or with | جایگزینِ پلن |
| scenario `analysis` | the select of the `#analysis` it was drawn from | From analysis | از تحلیل |
| scenario `none` — **his answer to question 4** | the blank choice of both selects | None | هیچ‌کدام |
| scenario `analysisKept` — **never asked** | the choice shown for an analysis the plan already names that is on another day, so saving never drops it | The analysis already linked | تحلیلی که قبلاً وصل شده |

### On a `#plan`'s card

| key | where | English | Farsi |
|---|---|---|---|
| scenario `siblings(names)` | a quiet line under the position: the other plans of its group, each by his name for it, or `#plan 14:20` | Either/or with: … | جایگزین‌ها: … |
| scenario `notTaken` — ***changed*, question 2** | on a plan still open whose alternative was filled | Not taken — the other scenario was filled. | گرفته نشد — سناریوی دیگر پر شد. |
| scenario `deleteOrderReminder` — ***changed*, question 3** | after it, on the same line | If its pending order is still in MetaTrader, delete it there. The journal never touches orders. | اگر سفارش معلق آن هنوز در متاتریدر هست، همان‌جا حذفش کنید. این برنامه به سفارش‌ها دست نمی‌زند. |
| scenario `drawnFrom(time)` — **his answer to question 5** | a quiet line: the analysis it was drawn from, when that card is on the day shown | From the analysis of 14:20 | از تحلیل ساعت 14:20 |
| scenario `drawnFromAnother` — **never asked** | the same line when that analysis is on another day | From an analysis of another day | از تحلیل یک روز دیگر |

The plan's setup is shown with §48's own `line.setup` — «ستاپ SP2L v1.0» — exactly as on a `#trade`.

### In «پلن‌های باز» and in the sync panel

| key | where | English | Farsi |
|---|---|---|---|
| open plans `groupedOnce` | a second quiet line under «ریسک پلن‌های باز», only when a group was counted once | Either/or plans are counted once, at the largest. | پلن‌های جایگزین یک بار و با بزرگ‌ترین ریسک حساب می‌شوند. |
| guard `rule.R20(symbols)` | the live guard's strip and his phone: two either/or plans each with an open position (level 2) | Two alternatives of one scenario are open at once (XAUUSD): possible hedge or double risk. | دو سناریوی جایگزین هم‌زمان باز هستند (XAUUSD): احتمال هج یا ریسک دوبرابر. |
| sync `matchesPlan(time)` | on a pending order's row that is exactly a plan he wrote, in place of §29's `twin` sentence; the row's own choice is then «وصل به …» (§30), chosen by default | Same as the plan you wrote at 22:10: it will be linked, not written again. | با پلنی که ساعت 22:10 نوشتید یکی است: به همان وصل می‌شود و دوباره نوشته نمی‌شود. |

### Destroying an `#analysis` that plans were drawn from

| key | where | English | Farsi |
|---|---|---|---|
| deletion `permanent.drawn(count, hashtag, from)` — **new, his answer to question 6** | the permanent-delete dialog of an `#analysis`, in place of §19's `linked` («… ثبت شده‌اند»), which stays for a `#trade` recorded from a `#plan` | 2 #plan were drawn from this #analysis. Their link to it will be lost, and cannot be put back. | 2 #plan از این #analysis ساخته شده‌اند. پیوندشان با آن از بین می‌رود و دیگر برنمی‌گردد. |

For one plan the sentence follows §19's own singular: «1 #plan از این #analysis ساخته شده است. پیوندش با آن از بین می‌رود و
دیگر برنمی‌گردد.» — not asked at the time; **the singular APPROVED by the owner, 2026-10-13** (his ruling on session 1). The day's «حذف همه» still counts
such a plan in its «… کارت در روزهای دیگر به این‌ها وصل است» line, whose two examples (a trade from a plan, a result of a
trade) do not name it; that line is §36's and was not part of his answer.

**Answered in REVIEW-1's brief (2026-10-13):**
1. → **«جایگزین»**, not «یا این یا آن». The rows stand.
2. → **«پر شد»** wherever a plan's order filled — «گرفته نشد — سناریوی دیگر پر شد.» — consistent with §53's «پر نشد».
3. → **«سفارش معلق»** for a pending order. Applied to `deleteOrderReminder`, the one row asked about — and then,
   **by his ruling on session 1 (2026-10-13, D-540), everywhere a pending order is meant.** His ruling named §29, §30,
   §44 and §47; §30, §44 and §47 hold no «سفارش» at all. The sentences that do are in §20 (the terminal page's table),
   §29 (`noEntry`) and §34 (`endedOrder`, `closeAll`, `closureLine`, and `byBroker`'s three causes, his own wording of
   2026-10-09) — put to him in session 2's plan dialog, and his answer was **all of them**. Each row is marked
   "*changed*, §56 question 3" where it stands, with what was approved before. **Not changed**, because no pending
   order is meant: the sizing panel's «هیچ سفارشی نمی‌گذارد» (§43) and «در یک سفارش می‌پذیرد» (§52), the stop's
   «همراه سفارش ورود» (§37), and this section's own «این برنامه به سفارش‌ها دست نمی‌زند».
4. → **«هیچ‌کدام»**.
5. → **«از تحلیل ساعت 14:20»**, keeping «ساعت».
6. → **a sentence of its own**: «2 #plan از این #analysis ساخته شده‌اند. پیوندشان با آن از بین می‌رود و دیگر برنمی‌گردد.»
7. → **«(2 ثانیه پیش)»** and **«هج»**.

`analysisKept` and `drawnFromAnother` were never asked about by number; they are approved with "all rows".

As they were asked:
1. Either/or alternatives: «جایگزین» («جایگزینِ پلن», «جایگزین‌ها: …», «پلن‌های جایگزین») — or «یا این یا آن»?
2. A plan whose order filled: «اجرا شد» («سناریوی دیگر اجرا شد») — or «پر شد»?
3. A pending order: «سفارش» alone, as written — or «سفارش معلق»?
4. Never asked, PROPOSED: «هیچ‌کدام» for the blank choice of the two selects — or «—» alone?
5. Never asked, PROPOSED: «از تحلیل ساعت 14:20» on the card — or without «ساعت»?
6. «ثبت شده‌اند» for plans *drawn from* an analysis, in the reused delete sentence above — or a sentence of its own?
7. The quote's age: «(2 ثانیه پیش)» — or «(2 ثانیه قبل)»? And «هج» for a hedge in R20 — or «پوشش»?

## 57. §52's fourth sentence, reworded so it no longer names a step the app cannot take (PLAN-1, D-534) — **RULED by the owner, 2026-10-13: C (applied in REVIEW-1, session 1, to `guard.scaleDiffers` and its English twin; §52's row marked *changed, §57*)**

§52's fourth answer ends «… پس مشخصات این نماد باید برای این حساب دوباره ثبت شود.» — "so this symbol's specification must
be registered again for this account". The app writes a definition once and has no way to write it again (D-481, D-483),
and §52 itself noted that the step this sentence names "is not one the MetaTrader page offers today". PLAN-1's brief
asked for that step to be built; in the session's dialog he parked it ("Item 8 is out … reword §52 Q4 so it no longer
tells me to register the specification again — propose the Farsi, I approve it in the next session").

So the sentence is the thing that changes. Three proposals — each keeps §52's first half, his own, untouched, and
replaces only the consequence. C is in the code; A and B are kept here as they were proposed.

| | English | Farsi |
|---|---|---|
| as §52 has it today | Risk is not computed for XAUUSD: this account's specification and the terminal quote it at different scales; so this symbol's specification must be registered again for this account. | ریسک XAUUSD حساب نمی‌شود: مقیاس قیمت در مشخصات این حساب با مقیاس ترمینال یکی نیست؛ پس مشخصات این نماد باید برای این حساب دوباره ثبت شود. |
| **A — says why, and that there is no step (proposed)** | Risk is not computed for XAUUSD: this account's specification and the terminal quote it at different scales. A specification is registered once, and this app cannot register it again yet. | ریسک XAUUSD حساب نمی‌شود: مقیاس قیمت در مشخصات این حساب با مقیاس ترمینال یکی نیست. مشخصات یک بار ثبت می‌شود و این برنامه هنوز راهی برای ثبت دوباره ندارد. |
| B — says why, and stops | Risk is not computed for XAUUSD: this account's specification and the terminal quote it at different scales. | ریسک XAUUSD حساب نمی‌شود: مقیاس قیمت در مشخصات این حساب با مقیاس ترمینال یکی نیست. |
| **C — says why, and what still works (his ruling)** | Risk is not computed for XAUUSD: this account's specification and the terminal quote it at different scales. The guard's other rules still run. | ریسک XAUUSD حساب نمی‌شود: مقیاس قیمت در مشخصات این حساب با مقیاس ترمینال یکی نیست. بقیهٔ قاعده‌های نگهبان کار می‌کنند. |

**Answered in REVIEW-1's brief (2026-10-13):** → **C**, word for word: «ریسک XAUUSD حساب نمی‌شود: مقیاس قیمت در مشخصات این
حساب با مقیاس ترمینال یکی نیست. بقیهٔ قاعده‌های نگهبان کار می‌کنند.»

As it was asked:
1. A, B or C — or his own sentence?
2. Whichever he chooses is applied to `guard.scaleDiffers` in the session that follows his ruling, and §52's row is then
   marked *changed, §57*. Until then the app says what §52 says.

## 58. The calculator's entry, started from MetaTrader's quote (REVIEW-1 session 1, D-537) — **APPROVED by the owner, 2026-10-13: both rows** (his ruling on REVIEW-1 session 1; the first was his own wording)

In «محاسبهٔ حجم», an empty entry box is filled once from the terminal's quote — Ask for a buy, Bid for a sell — and
two small buttons under the prices put the current Bid or Ask in on his press. The buttons show `Bid` and `Ask`,
MetaTrader's own names, Latin in both languages as §53 and §56 have them; only their accessible name is a sentence.
The words are in `client/features/calculator/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| calculator `entryFromMetaTrader` — **his own wording** | a quiet mark under the prices, only while the entry box still holds what the quote put there; gone at his first keystroke | From MetaTrader | از متاتریدر |
| calculator `entryFrom(side)` — **approved as proposed** | the accessible name of each of the two buttons (what a screen reader says; the button itself shows `Bid` or `Ask`) | Put Ask in Entry | گذاشتن Ask در ورود |

**Answered (2026-10-13):** approved as written — «گذاشتن Ask در ورود».

As it was asked:
1. The buttons' name for a screen reader: «گذاشتن Ask در ورود» — or «Ask را در ورود بگذار»?

**What the fill gives, by his ruling the same day (D-540):** the entry and nothing else. A quote-filled entry — the
fill or either button — produces no stop, no target and no size; they wait for the stop he types. No sentence changed.

## 59. The day's #review, «یک کار برای فردا», and the AI export (DAY-REVIEW-1 session 2, migration 0031, D-541, D-542) — **APPROVED by the owner, 2026-10-14** (his rulings in WRAP-1; one row *changed*, question 6)

After a day's cards, a block in the card's own shell: before a review exists, the button «مرور روز» or one line saying
why it is not offered; then a form — the day's computed facts, three one-line answers, a 1–5 rating; then the saved
`#review`. Under it, «خروجی برای AI». The words are in `client/features/day-review/locale/fa.ts`, and one sentence in
`client/features/accounts/locale/fa.ts`.

**His own words, from the brief of 2026-10-13, used as written:** «مرور روز», «بهترین کار امروز», «بزرگ‌ترین اشتباه»,
«یک کار برای فردا», «تغییر بعد از مرور», «اندازه‌گیری نشده», «خروجی برای AI». **Reused as already approved:** «پر شد»,
«پر نشد», «گرفته نشد» (§53, §56), «ستاپ», «چک‌لیست», «پلن», «اشتباه‌ها», «بله / تا حدی / نه», «پاسخ داده نشده» (§48),
«همگام» (§29), and the live guard's own «حفظ سود», «سقف ریسک روزانه», «ریسک مصرف‌شده» and «ساعت بروکر … سنجیده نشده». `#review`, rule ids, `R`, `n=`, `AI`, setup names, dates and every figure
stay Latin. The mistake tags and the three plan answers are §48's own strings, read from that catalog — not repeated here.

### Before a review exists

| key | where | English | Farsi |
|---|---|---|---|
| `offer` — **his words** | the button, on a closed and reconciled day | Review the day | مرور روز |
| `refused.day-not-ended` — **approved as proposed** | instead of the button, on today's tab | The review opens when the broker's day has ended. | مرور روز بعد از تمام شدن روز بروکر باز می‌شود. |
| `refused.clock-unknown` — **approved as proposed** | an account the journal has never measured the broker's clock for | No review yet: the broker's clock has not been measured for this account. Sync a day with MetaTrader first. | هنوز مروری نیست: ساعت بروکر هنوز برای این حساب سنجیده نشده است. اول یک روز را با متاتریدر همگام کنید. |
| `refused.not-reconciled(x)` — **approved as proposed** | journal ≠ MetaTrader | No review yet: the journal and MetaTrader differ by 12.40 USD. Reconcile first. | هنوز مروری نیست: ژورنال و متاتریدر 12.40 USD اختلاف دارند. اول تطبیق دهید. |
| `refused.cannot-reconcile` — **approved as proposed** | no terminal, or one on another account | No review yet: MetaTrader cannot be read now, so the day cannot be reconciled. | هنوز مروری نیست: الان نمی‌شود متاتریدر را خواند، پس تطبیق ممکن نیست. |

### The form, and the saved review

| key | where | English | Farsi |
|---|---|---|---|
| `form.legend` — **his words** | the form's title | Review of the day | مرور روز |
| `form.best` / `.mistake` / `.tomorrow` — **his words** | the three boxes, and the same three labels on the saved review | Best thing today / Biggest mistake / One thing for tomorrow | بهترین کار امروز / بزرگ‌ترین اشتباه / یک کار برای فردا |
| `form.discipline` — **approved as proposed** | the rating's label | Discipline, 1 to 5 | انضباط، از 1 تا 5 |
| `form.noRating` — **approved as proposed** | the rating's blank choice | No rating | بدون نمره |
| `form.left(n)` — **approved as proposed** | under each box, counting down from 120 | 37 left | 37 مانده |
| `form.save` / `.saveAnswers` / `.edit` — **approved as proposed** | the buttons | Save review / Save answers / Edit answers | ذخیرهٔ مرور / ذخیرهٔ پاسخ‌ها / ویرایش پاسخ‌ها |
| `form.previous(day, text)` — **approved as proposed** | in the form, read-only: what the review before set — "did I do it?" | Set on 2026-10-11 for the next day: … | در مرور 2026-10-11 برای روز بعد گذاشته بودید: … |
| `failed` — **approved as proposed** | a save that did not go through; the text stays | The review was not saved. Your answers are still here. | مرور ذخیره نشد. پاسخ‌هایتان همین‌جاست. |
| `saved.rating(n)` — **approved as proposed** | beside `#review` | Discipline 4/5 | انضباط 4/5 |
| `saved.changed` — **his words** | a card of the day was edited after the snapshot | Changed after review | تغییر بعد از مرور |
| `saved.again` — **approved as proposed** | the one press beside it | Take the snapshot again | ثبت دوبارهٔ مرور |
| `saved.snapshots(n)` — **approved as proposed** | once there is more than one | 2 snapshots kept | 2 نسخه نگه داشته شده |
| `saved.facts` — **approved as proposed** | the line that opens the frozen facts | The day's facts | واقعیت‌های روز |
| `carryOver.line(day, text)` — **approved as proposed** | above a later day, once | One thing for today, from the review of 2026-10-12: … | یک کار برای امروز، از مرور 2026-10-12: … |
| `carryOver.dismiss` — **approved as proposed** | its button | Got it | دیدم |

### The computed facts (the same rows in the form and on the saved review)

| key | English | Farsi |
|---|---|---|
| `facts.notMeasured` — *changed*, §59 question 6 | not measured | ثبت نشده |
| `facts.trades` · `tradesLine(n, closed)` | Trades · 3 · closed 2 | معامله‌ها · 3 · بسته‌شده 2 |
| `facts.net` · `sumR(r, n)` · `noR` | Net · Sum +1.00 R (n=2) · No R: no trade has a stop when set | خالص · جمع +1.00 R (n=2) · بدون R: هیچ معامله‌ای حد ضرر اولیه ندارد |
| `facts.setupNamed` | Setup named | ستاپ نام برده شده |
| `facts.checklist` · `complete` · `incomplete` · `unanswered` | Checklist · complete · not complete · not answered | چک‌لیست · کامل · ناقص · پاسخ داده نشده |
| `facts.followedPlan` | Followed the plan | طبق پلن |
| `facts.mistakes` · `noMistakes` | Mistakes · none tagged | اشتباه‌ها · برچسب خطایی نخورده — *changed by §71 Q1* |
| `facts.withoutReason` | Without a reason | بدون دلیل |
| `facts.profitLock` · `lockReached(…)` | Profit lock · reached at … · peak … · last … | حفظ سود · در … فعال شد · اوج … · آخر … |
| `facts.alerts` · `noAlerts` | Alerts · none logged | هشدارها · ثبت نشده |
| `facts.budget` · `budgetUsed` · `openRisk` | Daily budget · Most of it used · Most open risk | سقف ریسک روزانه · بیشترین ریسک مصرف‌شده · بیشترین ریسک باز |
| `facts.plans` · `plansLine(…)` | Plans · written 4 · filled 2 · not taken 1 · not filled 1 · open 0 | پلن‌ها · نوشته 4 · پر شد 2 · گرفته نشد 1 · پر نشد 1 · باز 0 |
| `facts.accuracy` · `source.own` / `.ai` / `.none` | Analysis accuracy · My own analysis / AI / No analysis | دقت تحلیل · تحلیل خودم / AI / بدون تحلیل |
| `facts.accuracyLine(…)` | plans 2 · filled 1 · target 1 · stop 0 · undecided 0 | پلن 2 · پر شد 1 · تارگت 1 · استاپ 0 · نامشخص 0 |
| `facts.time` · `timeLine(in, out)` · `noHours` | Entries · inside allowed hours 2 · outside 1 · no allowed hours set | ورودها · داخل ساعت مجاز 2 · بیرون 1 · ساعت مجازی تنظیم نشده |

### «خروجی برای AI», and the account's delete

| key | where | English | Farsi |
|---|---|---|---|
| `export.button` — **his words** | under the review: the day shown, in one press | Export for AI | خروجی برای AI |
| `export.range` / `.from` / `.to` / `.run` — **approved as proposed** | opens two date boxes | A range… / From / To / Export the range | چند روز… / از / تا / خروجی این بازه |
| `export.done(n, m, folder)` — **approved as proposed** | the answer, one line | Exported: 1 day written (FeneFX\2026-10-12), 0 with no cards. | خروجی گرفته شد: 1 روز نوشته شد (FeneFX\2026-10-12)، 0 روز کارتی نداشت. |
| `export.failed(why)` — **approved as proposed** | a folder that could not be written | The export was not written. … | خروجی نوشته نشد. … |
| accounts `delete.reviews(n)` — **approved as proposed** | the delete confirmation, only when the account has reviews | It also deletes 3 daily reviews. | این کار 3 مرور روز را هم حذف می‌کند. |

**Answered in WRAP-1 (2026-10-14):**
1. → **«انضباط»**. The rows stand.
2. → **«ثبت دوبارهٔ مرور»**. The row stands.
3. → **«واقعیت‌های روز»**. The row stands.
4. → yes, «پر نشد» and «گرفته نشد» are clear side by side. The row stands.
5. → **«دقت تحلیل»** and **«نامشخص»** approved. The rows stand.
6. → one word for both: **«ثبت نشده»**. `facts.notMeasured` changed from «اندازه‌گیری نشده»; `facts.noAlerts` stands.
7. → **«دیدم»**. The row stands.
8. → English headings and column names in `day.md` and `trades.csv` stay; his own text verbatim. Nothing changed.

As they were asked:
1. The rating's name: «انضباط» — or «نظم»، «پایبندی»?
2. The button beside «تغییر بعد از مرور»: «ثبت دوبارهٔ مرور» — or «به‌روزرسانی مرور»? (It keeps the old snapshot and adds a new one.)
3. «واقعیت‌های روز» for the computed facts — or «آمار روز»، «داده‌های روز»?
4. A plan closed without filling reads «پر نشد» (§53) beside «گرفته نشد» for "not taken": are the two clear side by side in one row?
5. «دقت تحلیل» for the analysis-accuracy rows, and «نامشخص» for a filled plan that ended at neither its target nor its stop (closed by hand, mixed, still open, or not read).
6. A day's alerts with none logged read «ثبت نشده», the other unlogged figures «اندازه‌گیری نشده». One word for both?
7. «دیدم» to close «یک کار برای امروز» — or «باشه»?
8. `day.md` and `trades.csv` are written with English headings and column names, your own text verbatim. Is that right for the file you hand to Claude, or do you want Farsi headings?

## 60. «باز کردن پوشه», the plan's order strip, and the skipped chart picture (WRAP-1 and 5L-C, D-544, D-545, D-548) — **APPROVED by the owner, 2026-10-14** (his rulings in 5L-D's brief: Q1 «سفارش برای متاتریدر»; Q2 clear, approved; Q3 «تصویر» and «ورود / خروج» approved)

Three new places. After «خروجی برای AI» writes a day, a button opens its folder. Under a `#plan` whose order is still to be
placed, a strip lists the order in MetaTrader's own order, and each piece copies itself. When the recorder could not take a
chart picture at a fill, a line on the day view says so (R21). The words are in
`client/features/day-review/locale/fa.ts`, `client/features/cards/kinds/plan/strip/locale/fa.ts` and
`client/features/live-guard/locale/fa.ts`.

The order types (`Buy Limit`, `Sell Stop`, …), `SL`, `TP`, `Ctrl+C`, `M1`/`M5`, rule ids, symbols and every figure stay
Latin in both languages — MetaTrader's own names, as `Bid` and `Ask` are (§58).

| key | where | English | Farsi |
|---|---|---|---|
| day-review `export.open` — **his own wording** | the button after a written export | Open folder | باز کردن پوشه |
| day-review `export.openFailed(why)` — **PROPOSED** | the folder could not be opened | The folder was not opened: … | پوشه باز نشد: … |
| strip `legend` — **PROPOSED** | the strip's name for a screen reader | Order for MetaTrader | سفارش برای متاتریدر |
| strip `copyPiece(value)` — **PROPOSED** | each piece's name for a screen reader | Copy 4170.385 | کپی 4170.385 |
| strip `copyAll` — **his own wording** | the button that copies the whole line | Copy all | کپی همه |
| strip `copied` — **approved in §15** | after a copy, 1.5 s | Copied | کپی شد |
| strip `failed` — **PROPOSED** | the clipboard refused; the text is selected instead | Not copied — the text is selected: press Ctrl+C. | کپی نشد — متن انتخاب شده است: Ctrl+C را بزنید. |
| live-guard `rule.R21noChart(frame, symbol, side)` — **PROPOSED** | the day view, level 1: no chart of that timeframe was open at the fill | No M5 picture of XAUUSD at the entry: no M5 chart of it was open in MetaTrader. | تصویر M5 از XAUUSD در ورود گرفته نشد: چارت M5 این نماد در متاتریدر باز نبود. |
| live-guard `rule.R21failed(frame, symbol, side, error)` — **PROPOSED** | the same line, when MetaTrader refused the picture or its move | No M1 picture of XAUUSD at the exit: MetaTrader error 4001. | تصویر M1 از XAUUSD در خروج گرفته نشد: خطای متاتریدر 4001. |
| live-guard `shotSide.entry` / `.exit` — **PROPOSED** | which fill, inside R21's sentence | entry / exit | ورود / خروج |

**The questions:**
1. «سفارش برای متاتریدر» for the strip's name — or «سفارش متاتریدر»?
2. The refused copy: «کپی نشد — متن انتخاب شده است: Ctrl+C را بزنید.» — is the instruction clear?
3. R21: «تصویر … گرفته نشد» for a missing chart picture, and «ورود» / «خروج» for the fill it was for — or «عکس» for «تصویر»?

**His answers (2026-10-14):** 1. «سفارش برای متاتریدر». 2. Clear — approved as written. 3. «تصویر», and «ورود» / «خروج»,
approved. Every PROPOSED row above is approved as it stands; nothing in the app changes.

## 61. News alerts, price alerts, Telegram, the reload button and the delete count (5L-D, WRAP-1 items 5–7, migration 0032, D-549…D-557) — **APPROVED by the owner, 2026-10-14** (his rulings in HEADER-1's brief: Q1 his own time first, the broker's in brackets, as proposed; Q2 «بازهٔ خبر»; Q3 the short form, the Bid/Ask rule in a tooltip; Q4 «فعال‌سازی دوباره»; Q5 the level names approved)

Five new places. The live guard's strip says a high-impact release ahead (R22), its window (R23) and a price alert
reached (R24), with «نادیده» on a release's row; it says when the news or the price alerts cannot see. «هشدار قیمت» is a
dialog and a list on today's tab, and a button on a `#plan` or `#analysis`. Telegram is a section of the Settings page.
The top bar gains «بارگذاری دوباره», and an account's delete says how many price alerts go with it. The words are in
`client/features/live-guard/locale/fa.ts`, `client/features/price-alerts/locale/fa.ts`,
`client/features/settings/telegram/locale/fa.ts`, `client/design/locale/fa.ts` and `client/features/accounts/locale/fa.ts`.

Currencies, event names (MetaTrader's own, in English), symbols, `Bid` / `Ask`, `BotFather`, tokens, chat ids, proxy
addresses, level numbers and every figure stay Latin. A reason Telegram gives for a failed send stays in English, as every
server sentence does (D-159).

| key | where | English | Farsi |
|---|---|---|---|
| live-guard `rule.R22(currency, event, minutes, local, broker)` — **PROPOSED** | the day view, level 2, at 15 and at 5 minutes | USD Nonfarm Payrolls in 15 min — at 16:00 your time (15:30 broker time). | USD Nonfarm Payrolls تا 15 دقیقهٔ دیگر — ساعت 16:00 به وقت شما (15:30 ساعت بروکر). |
| live-guard `rule.R23(currency, event, local, until)` — **PROPOSED** | the day view, level 1: the window from 15 before to 15 after | News window: USD Nonfarm Payrolls at 16:00 — until 16:15. | بازهٔ خبر: USD Nonfarm Payrolls ساعت 16:00 — تا 16:15. |
| live-guard `rule.R24(symbol, side, quote, level, note)` — **PROPOSED** | the day view, level 2 | XAUUSD: the Ask reached 3358.42 — your price alert at 3358.40. “note” | XAUUSD: Ask به 3358.42 رسید — هشدار قیمت شما روی 3358.40. «یادداشت» |
| live-guard `news.ignore` — **his own word** | the button on an R22/R23 row | Ignore | نادیده |
| live-guard `news.ignored` — **PROPOSED** | the same button once pressed: pressing again warns again | Ignored — warn again | نادیده گرفته شد — دوباره هشدار بده |
| live-guard `telegramFailed(error)` — **PROPOSED** | after an alert Telegram did not take on its second try | Not sent to Telegram: Telegram answered 401: Unauthorized. | به تلگرام فرستاده نشد: Telegram answered 401: Unauthorized. |
| live-guard `guard.calendarNone` — **PROPOSED** | the strip's status, when no calendar arrived | No news alerts on this account: the recorder (1.30) has not exported MetaTrader’s calendar for it. | هشدار خبر برای این حساب فعال نیست: ثبت‌کننده (1.30) تقویم متاتریدر را برای آن نفرستاده است. |
| live-guard `guard.calendarStale` — **PROPOSED** | the same, when it stopped being rewritten | News alerts read a calendar over two hours old: the recorder in MetaTrader is not running. | هشدار خبر از تقویمی قدیمی‌تر از دو ساعت خوانده می‌شود: ثبت‌کننده در متاتریدر اجرا نیست. |
| live-guard `guard.priceUnjudged(symbols)` — **PROPOSED** | the same, when an armed alert has no usable price | Price alerts are not checked for XAUUSD right now: MetaTrader’s price is not available. | هشدار قیمت XAUUSD الان بررسی نمی‌شود: قیمت متاتریدر در دسترس نیست. |
| price-alerts `open` / `title` — **his own word** | the button, the dialog's title | Price alert | هشدار قیمت |
| price-alerts `symbol` / `price` / `note` — **approved words** | the dialog's boxes | Symbol / Price / Note | نماد / قیمت / یادداشت |
| price-alerts `priceHint(decimals)` — **PROPOSED** | under the price | At this symbol’s own 2 decimals, like MetaTrader shows it. | با 2 رقم اعشار خود این نماد، همان‌طور که متاتریدر نشان می‌دهد. |
| price-alerts `priceError` — **PROPOSED** | a price that does not read at the symbol's decimals | Enter a price like 3358.40, at this symbol’s decimals. | قیمت را مثل 3358.40 و با رقم‌های اعشار همین نماد وارد کنید. |
| price-alerts `direction` — **PROPOSED** | the three choices' legend | Alert me when the price | وقتی هشدار بده که قیمت |
| price-alerts `up` / `down` / `either` — **his ruling (Q3)** | the three choices | from below / from above / either way | از پایین / از بالا / هر دو طرف |
| price-alerts `rule.up` / `rule.down` / `rule.either` — **his ruling (Q3)** | each choice's tooltip | When the Ask reaches this price or above (Ask ≥). · When the Bid reaches this price or below (Bid ≤). · Its side is taken from the price when it is set: below it, Ask ≥; above it, Bid ≤. | وقتی Ask به این قیمت یا بالاتر برسد (Ask ≥). · وقتی Bid به این قیمت یا پایین‌تر برسد (Bid ≤). · سمتش از قیمتِ لحظهٔ گذاشتن معلوم می‌شود: اگر قیمت زیر آن است Ask ≥، اگر بالای آن است Bid ≤. |
| price-alerts `noteHint` — **PROPOSED** | under the note | Optional, up to 60 characters. | اختیاری، حداکثر 60 نویسه. |
| price-alerts `multiDay` — **his own word**; `multiDayHint` — **PROPOSED** | the tick and its hint | Multi-day — Otherwise it expires when the broker’s day ends. | چندروزه — وگرنه با پایان روز بروکر منقضی می‌شود. |
| price-alerts `fromCard` — **PROPOSED** | the dialog opened from a card | Set from this card: it is linked to it. | از همین کارت گذاشته می‌شود و به آن وصل است. |
| price-alerts `save` / `saving` / `saveError` — **PROPOSED** | the dialog's button | Set alert / Setting… / Could not set the alert. | گذاشتن هشدار / در حال گذاشتن… / هشدار گذاشته نشد. |
| price-alerts `refused.*` — **PROPOSED** | under the price, or below the boxes | The Ask is already at or above this price. · The Bid is already at or below this price. · The price is at this level right now. · This account does not define this symbol. · The broker’s clock has not been measured for this account yet: sync a day from MetaTrader first. · It is already active. | Ask همین حالا روی این قیمت یا بالاتر از آن است. · Bid همین حالا روی این قیمت یا پایین‌تر از آن است. · قیمت همین حالا روی این سطح است. · این حساب مشخصات این نماد را ثبت نکرده است. · ساعت بروکر هنوز برای این حساب سنجیده نشده است: اول یک روز را از متاتریدر همگام کنید. · این هشدار همین حالا فعال است. |
| price-alerts `list` / `noSymbols` — **PROPOSED** | the list's name; a button with no symbol to offer | Price alerts / This account defines no symbol yet, so no price alert can be set. | هشدارهای قیمت / این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده، پس هشدار قیمت نمی‌شود گذاشت. |
| price-alerts `state.armed` — **PROPOSED**; `state.fired(at, price)` — **his own word**; `state.expired` — **PROPOSED** | a row's state | Active · Fired 14:32 at 3358.42 · Expired | فعال · فعال شد 14:32 روی 3358.42 · منقضی |
| price-alerts `rearm` / `remove` — **PROPOSED** | a row's buttons | Arm again / Delete | فعال‌سازی دوباره / حذف |
| price-alerts `removeTitle` / `removeBody(what)` — **PROPOSED** | the delete question | Delete this price alert? — The alert at XAUUSD 3360.00 is deleted. Its alerts already fired stay in the day’s log. | این هشدار قیمت حذف شود؟ — هشدار روی XAUUSD 3360.00 حذف می‌شود. هشدارهایی که قبلاً داده، در فهرست هشدارهای روز می‌مانند. |
| telegram `title` / `intro` — **PROPOSED** | the Settings section | Telegram — Alerts of the levels you choose are also sent to your Telegram … in no backup and no export. | تلگرام — هشدارهای سطح‌هایی که انتخاب می‌کنید … در هیچ بک‌آپ و هیچ خروجی‌ای نیست. |
| telegram `token` / `tokenHint` / `tokenSet(last4)` / `tokenError` — **PROPOSED** | the token box | Bot token · From BotFather, like 123456789:AAH…. · A token is set (…AbCd). Leave the box empty to keep it. | توکن ربات · از BotFather، مثل 123456789:AAH…. · توکن ثبت شده است (…AbCd). برای نگه داشتن همان، خانه را خالی بگذارید. |
| telegram `chatId` / `proxy` and their hints — **PROPOSED** | the other two boxes | Chat id · Proxy (optional) — An HTTP proxy, like http://127.0.0.1:10809. | شناسهٔ چت · پراکسی (اختیاری) — یک پراکسی HTTP، مثل http://127.0.0.1:10809. |
| telegram `levels` / `level.1–3` — **PROPOSED** | which levels go to Telegram | Send these levels · Level 1 — day-view lines · Level 2 — warnings · Level 3 — the hard limits | این سطح‌ها فرستاده شوند · سطح 1 — خط‌های صفحهٔ روز · سطح 2 — هشدارها · سطح 3 — حدهای سخت |
| telegram `test` — **his own word**; `testSent` / `testFailed` — **PROPOSED** | the test button and what it says | Send a test · Sent. Check Telegram. · Not sent: … | تست ارسال · فرستاده شد. تلگرام را ببینید. · فرستاده نشد: … |
| telegram `remove` / `removed` — **PROPOSED** | turning it off | Turn Telegram off · Telegram is off: the token is removed from this computer. | خاموش کردن تلگرام · تلگرام خاموش است: توکن از این کامپیوتر پاک شد. |
| common `preferences.reload` — **his own word** | the top bar's reload button | Reload | بارگذاری دوباره |
| accounts `delete.priceAlerts(count)` — **PROPOSED** | an account's delete, when it has price alerts | It also deletes 2 price alerts. | این کار 2 هشدار قیمت را هم حذف می‌کند. |

**His rulings (2026-10-14):**
1. R22: his own time first, the broker's in brackets — as proposed.
2. «بازهٔ خبر» — as proposed.
3. The short form «از پایین» / «از بالا» / «هر دو طرف»; the Bid/Ask rule moves to each choice's tooltip (`rule.*`, above).
4. «فعال‌سازی دوباره» — as proposed.
5. The three level names — approved.

## 62. The account header tile (HEADER-1, D-558) — **APPROVED by the owner, 2026-10-14** (his rulings in CTX-1's brief: Q1 keep «$100,000.00» with its cents; Q2 approved; Q3 keep the tooltip)

The month header's balance tile, after his reference layout: titled with the account's name, the balance with its
currency symbol («$105,303.17»), its change since the start beside it in green or red («+5.30%»), and two muted lines
under it. The words are in `client/features/journal/locale/fa.ts`. Every figure, `$` and `%` stay Latin; the change
and the percentages are isolated left to right, so the sign stays in front of the digits.

| key | where | English | Farsi |
|---|---|---|---|
| journal `header.change` — APPROVED | the tooltip of the change % | Change since the start, deposits and withdrawals left out | تغییر از شروع، بدون واریز و برداشت |
| journal `header.start` — **his own word** | the first muted line, before the initial balance | Started at $100,000.00 | شروع از $100,000.00 |
| journal `header.fromPeak` — **his own word** | the second muted line, before the drawdown and its % | From peak $1,200.00 · 1.18% | از سقف $1,200.00 · 1.18% |
| journal `header.peakOn(day, jalali)` — APPROVED | that line's tooltip | Peak: end of 2026-10-01 (9 مهر) | سقف: پایان 2026-10-01 (9 مهر) |

**The questions, answered (CTX-1's brief):**
1. The start reads «$100,000.00», with cents, as every amount in the journal does — **kept, with cents.**
2. «سقف: پایان 2026-10-01 (9 مهر)» for the tooltip — **approved.**
3. «تغییر از شروع، بدون واریز و برداشت» for the change's tooltip — **kept.**

## 63. «کانتکست روز», the size's weight, R25 / R26 and a setup's least R:R (CTX-1, migration 0033, D-559…D-563) — **APPROVED by the owner, 2026-10-14** (his rulings in WRAP-2's brief: Q1 «افت سرمایه»; Q2 «وزن» in Farsi, the Latin w only in a formula line; Q3 «هم‌جهت با کانتکست» / «خلاف کانتکست»; Q4 the delete line counts days)

صعودی / نزولی / رنج / «تعیین نشده» / «ریسک پایه» / «ریسک وزنی» / «پیشنهاد از آمار» are **his own words** from the brief;
everything else is proposed. Every figure, weight and percentage stays Latin. The words are in
`client/features/day-context/locale/fa.ts`, `client/features/live-guard/locale/fa.ts` (the guard form and R25/R26),
`client/features/sizing/locale/fa.ts`, `client/features/settings/locale/fa.ts`, `client/features/day-review/locale/fa.ts`
and `client/features/accounts/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| day-context `title` — his word | the header toggle's label | Day context | کانتکست روز — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| day-context `context.UP / DOWN / RANGE` — his words | the three choices | Up / Down / Range | صعودی / نزولی / رنج |
| day-context `unset` — his word | beside the toggle, no call yet | Not set | تعیین نشده |
| day-context `note` — **PROPOSED** | the reason box after a choice | Why? (optional) | چرا؟ (اختیاری) |
| day-context `set` / `cancel` — **PROPOSED** | the two buttons beside the reason | Set / Cancel | ثبت / انصراف |
| day-context `pastDay` — **PROPOSED** | a past day with no call | Only the current day's context can be set. | فقط کانتکست روز جاری را می‌توان تعیین کرد. — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| day-context `noClock` — **PROPOSED** | an account whose broker clock is not yet measured | Not yet: the broker's clock has not been measured for this account. Sync a day with MetaTrader first. | هنوز نه: ساعت بروکر برای این حساب سنجیده نشده است. اول یک روز را با متاتریدر همگام کنید. |
| day-context `saveError` — **PROPOSED** | a call not saved | Not saved — try again. | ذخیره نشد — دوباره امتحان کنید. |
| day-context `weight.baseRisk` / `weightedRisk` — his words | the size's readout | Base risk / Weighted risk | ریسک پایه / ریسک وزنی |
| day-context `weight.ctx` / `news` / `drawdown` / `total` — **PROPOSED** | the readout's terms | Context / News / Drawdown / w | کانتکست / خبر / افت سرمایه / وزن — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| day-context `weight.alignment.*` — **PROPOSED** | why w_ctx is what it is | with the context / range day / against the context / context not set | هم‌جهت با کانتکست / روز رنج / خلاف کانتکست / کانتکست تعیین نشده — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| day-context `weight.newsNone` / `newsEvent` / `newsUnknown` — **PROPOSED** | why w_news is what it is | no release near / high-impact USD within 30 min / unknown — calendar not read | خبری نزدیک نیست / خبر پراهمیت USD تا 30 دقیقه / نامعلوم — تقویم خوانده نشده |
| day-context `weight.drawdownOff` / `On` / `Inside` / `Unknown` — **PROPOSED** | why w_dd is what it is | not in drawdown / in drawdown (rule 15c) / already in the per-trade limit / unknown — guard not reading | در افت سرمایه نیست / در افت سرمایه (قانون 15c) / در سقف هر معامله اعمال شده / نامعلوم — نگهبان نمی‌خواند |
| day-context `weight.unsetReminder` — **PROPOSED** (his «تعیین نشده») | beside every size on a day with no call | Day context not set — weight 1.00. | کانتکست روز تعیین نشده — وزن 1.00. — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| day-context `weight.unknownWeights` — **PROPOSED** | the weights could not be read | The weights could not be read — no size until they are. | وزن‌ها خوانده نشد — تا خوانده نشوند حجمی داده نمی‌شود. |
| day-context `suggestion.offer` — his «پیشنهاد از آمار» | beside his v1 weight, at 20+ trades a bucket | Suggested by your trades for range: 0.42 (n=20) | پیشنهاد از آمار برای رنج: 0.42 (n=20) |
| live-guard `settings.ctxWith` / `ctxRange` / `ctxAgainst` / `newsWeight` — **PROPOSED** | the guard form's four weight boxes | Size weight with / on a range day / against the day's context / near high-impact news | وزن حجم هم‌جهت با کانتکست روز / در روز رنج / خلاف کانتکست روز / نزدیک خبر مهم — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| live-guard `settings.*Hint`, `weightError` — **PROPOSED** | under each box | (see the file) | خرید در روز صعودی، فروش در روز نزولی. 1.00 یعنی حجم کامل. · … · وزنی بین 0.00 و 1.00 وارد کنید، مثلاً 0.75. |
| live-guard `rule.R25` — **PROPOSED** | the alert row | XAUUSD Long 0.06 lot against the day's context (down) — the context allows 0.05 lot. | XAUUSD خرید 0.06 لات خلاف کانتکست روز (نزولی) — کانتکست تا 0.05 لات اجازه می‌دهد. — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| live-guard `rule.R26` — **PROPOSED** | the alert row | XAUUSD Long opened with no day context set. | XAUUSD خرید بدون تعیین کانتکست روز باز شد. — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| sizing `rrMin` — **PROPOSED** | beside the computed R:R | minimum 1.00 (setup) / (account) | حداقل 1.00 (ستاپ) / (حساب) |
| settings `setups.rrMin` / `rrMinHint` / `rrMinError` — **PROPOSED** | the setup form's new box | Minimum R:R of this version | حداقل R:R این نسخه |
| day-review `facts.context` / `contextUnset` — **PROPOSED** | a row of the frozen facts | Day context / Not set | کانتکست روز / تعیین نشده — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| accounts `delete.contexts` — **Q4: counted in days** | the delete confirmation | 3 days have a day context; they are deleted too. | 3 روز کانتکست دارند؛ این کار آن‌ها را هم حذف می‌کند. — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |

**The questions:**
1. «افت سرمایه» for the drawdown term, and «در سقف هر معامله اعمال شده» for the panel's note that 15c's halving is already in the per-trade limit — clear?
2. «وزن» for w in the readout («وزن 0.50»), or keep the Latin «w»?
3. «خلاف کانتکست» / «هم‌جهت با کانتکست» for against / with — or your own words?
4. The delete line counts calls («3 کانتکست روز» for a day changed twice): count calls, or days?

**Applied (WRAP-2, 2026-10-14):** Q1 and Q3 were already the words on screen. Q2: the Farsi readout already says «وزن»;
no Farsi line holds a Latin w — the English readout keeps `w`, its formula's own letter. Q4: the confirmation now counts
the **days** with a context (`COUNT(DISTINCT day)`), a day changed twice counted once (D-564…D-567's session).

## 64. Telegram's language and the news day (WRAP-2, D-564…D-567) — **APPROVED by the owner, 2026-10-14** (his rulings in BUG-1's brief: Q1 approved; Q2 his time first, then the release — «16:00 CPI (USD) — 15:30 ساعت بروکر», as built; Q3 approved)

«زبان پیام‌ها», «زبان فعلی اپ», «خبر», «برنامهٔ خبر» and «ببند یا سربه‌سر» are **his own words** from the brief; everything
else is proposed. Release names stay as MetaTrader gives them, in Latin; every time stays Latin, his first and the broker's
beside it. A Telegram alert in Farsi is the day view's own sentence (§61, §63) — nothing new to review there. The words
are in `client/features/settings/telegram/locale/fa.ts`, `client/features/live-guard/locale/fa.ts` and
`client/features/news-day/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| telegram `language` — his words | Settings → Telegram, the three choices' title | Message language | زبان پیام‌ها |
| telegram `appLanguage` — his words | the first of the three choices; the other two are named in their own script (`LANGUAGE_NAMES`), as the language menu names them | The app's current language | زبان فعلی اپ |
| live-guard `telegramTest` — **APPROVED** | «تست ارسال»'s message, in the chosen language | Hamrah journal - test message. Alerts of the levels you chose will arrive here. | ژورنال همراه — پیام آزمایشی. هشدارهای سطح‌هایی که انتخاب کرده‌اید اینجا می‌رسند. |
| news-day `badge` — his word | beside the date; on a tab, in its label | News / News ×2 | خبر / خبر ×2 |
| news-day `tooltip` — **APPROVED** (Q2) | the badge's tooltip, one line per release | 16:00 CPI (USD) — 15:30 broker time | 16:00 CPI (USD) — 15:30 ساعت بروکر |
| news-day `plan` — his words | the strip under the balance tile | News plan | برنامهٔ خبر |
| news-day `planLine` — his words | one release in the strip | CPI · 16:00 · 15:45 flat or breakeven | CPI · 16:00 · 15:45 ببند یا سربه‌سر |
| news-day `later` — his words | the size's news row before its window opens | News today at 16:00 — weight 1.00 for now | خبر امروز ساعت 16:00 — وزن فعلاً 1.00 |

day.md stays English (§59 Q8): its header says `News day: CPI m/m 16:00 (USD) — the trader's local time (n=1).`, or `no`,
or `unknown — the recorder's calendar does not cover this day.`

**The questions:**
1. «ژورنال همراه — پیام آزمایشی …» for the test message — clear?
2. The tooltip «16:00 CPI (USD) — 15:30 ساعت بروکر»: his time first, then the release — or the release first?
3. On a day tab «خبر ×2» does not fit beside the date (a tab is a sixteenth of the column): the tab shows the amber top
   edge, and «خبر ×2» is in its tooltip and beside the date above the day. Is that enough on the tab?

## 65. «برنامهٔ خبر», collapsed and grouped (BUG-1, D-568) — **PROPOSED, awaiting the owner's ruling**

The strip is collapsed to the next release, in §64's `planLine`, with a toggle for the rest; open, the day's releases one
line per minute, past ones muted. The toggle's words are **his own** from the brief; the group line's shape is his example,
its joiner (the Persian comma «، ») is proposed. In `client/features/news-day/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| news-day `more` — his words | the strip's toggle, the same words open or closed | and 5 more | و 5 رویداد دیگر |
| news-day `planGroup` — **PROPOSED** | one minute's releases, once the strip is open | 16:00 · Retail Sales, Core Retail Sales, PPI | 16:00 · Retail Sales، Core Retail Sales، PPI |

**The question:**
1. The names in a group joined by «، » — or by « · », as the rest of the strip is?

## 66. «برنامهٔ خبر» on a day without a plan (BUG-2, D-569) — **PROPOSED, awaiting the owner's ruling**

The strip's row is always there now, so the calendar under the header never shifts. On a day with no plan it is one
muted line. Both Farsi lines are **his own**, from BUG-2's brief; the English is proposed. In
`client/features/news-day/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| news-day `quiet` — his words | the strip's row, the calendar known and no high-impact release on his currencies | No major news today | امروز خبر مهمی نیست |
| news-day `unknown` — his words | the strip's row, the calendar unknown for the day (or not read) | News calendar unavailable | تقویم خبر در دسترس نیست |

**The question:**
1. «امروز خبر مهمی نیست» also shows on a past day with no release, where «امروز» is not that day. Keep it, or say
   «خبر مهمی نیست» on every day?

## 67. The stop and target history on a #trade card (STOP-HIST-1, D-571) — **APPROVED by the owner, 2026-10-18** (his answers in FIELD-1G's plan dialog, applied in D-621: Q1 a target pushed out keeps the muted red; Q2 «کمتر شد» for a stop moved toward the entry and still losing, in plain ink — and «قفل» now in the green)

Under «حد ضرر اولیه», each move of the stop and then of the target, while the position is open and after it closes.
Compact, the latest value alone; «همه (n)» opens the whole list, oldest first, joined by «←» as in the brief's own
example. Prices, times and R stay Latin. «قفل» and «گشاد شد» and «ثبت نشده» are **his own** words from the brief; the
rest is proposed. In `client/features/cards/kinds/trade/stops/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| stops `history.SL` — **PROPOSED** | the label of the stop's history line | SL moves | جابه‌جایی حد ضرر |
| stops `history.TP` — **PROPOSED** | the label of the target's history line | TP moves | جابه‌جایی حد سود |
| stops `locked` — his words | before the R of a stop past the entry | locked +0.37R | قفل +0.37R |
| stops `widened` — his words | before how far a step moved away from the entry, in the muted red | widened −0.20R | گشاد شد −0.20R |
| stops `notRecorded` — his words | in place of the time, on the step only the pair at close knows of (the EA was off) | (not recorded) | (ثبت نشده) |
| stops `removed` — **PROPOSED** | in place of the price, when a line removed the stop or the target | removed | حذف شد |
| stops `all` — **PROPOSED** | the toggle, closed | all 4 | همه (4) |
| stops `less` — **PROPOSED** | the toggle, open | less | کمتر |
| stops `reduced` — his word (Q2, D-621) | before the R of a stop moved toward the entry, still on the losing side | reduced −0.66R | کمتر شد −0.66R |

**The questions:**
1. A target moved further out is "away from the entry" too, so it reads «گشاد شد +0.31R» in the muted red — your brief
   says "Same for TP". Keep the red on a target, or show a target's moves in plain ink?
2. A stop still on the losing side of the entry, moved toward it, shows its R bare («−0.66R») — no word. Want one
   («کاهش ریسک»)?

## 68. Field notes, quick wins: the calendar, closing a modal, ending an alert, the balance's eye, pasting an image (FIELD-1A, D-573…D-577) — **APPROVED by the owner, 2026-10-18** (his rulings in FIELD-1B's brief: Q1 «2 معامله», with no «بسته»; Q2 «منقضی‌شده» for every ended alert, ended by him or by its day; Q3 the × stays «بستن»)

The words of your brief are used as you wrote them. Two differ from the line in `HAMRAH_PROMPT_QUEUE.md`, and the
brief's are the ones here: the question is «… بسته شود؟» (the queue has «… بستن؟»), and an ended alert reads
«منقضی‌شده» (the queue has no new word, and the list said «منقضی», §61). Figures and dates stay Latin.

| key | where | English | Farsi |
|---|---|---|---|
| journal `days.trades` — **PROPOSED** | a day tab's tooltip, after the date; and its name | 2 trades / 1 trade / No trades | 2 معامله / بدون معامله |
| common `discard.title` — your words | the question on `Esc` or × while a modal holds unsaved edits | Unsaved changes — close? | تغییرات ذخیره نشده — بسته شود؟ |
| common `discard.close` — your words | the question's button that closes (a card keeps its draft) | Close | بستن |
| common `discard.keepEditing` — your words | the question's other button | Keep editing | ادامهٔ ویرایش |
| common `close` — §1, unchanged | the name and tooltip of the × on every modal | Close | بستن |
| priceAlerts `expire` — your words | the button on an active alert | Expire | منقضی کردن |
| priceAlerts `state.expired` — your words, **changed from «منقضی» (§61)** | an ended alert's state in the list, muted | Expired | منقضی‌شده |
| priceAlerts `refused.not-expirable` — **PROPOSED** | under the list, when it fired or ended meanwhile | It is no longer active. | این هشدار دیگر فعال نیست. |
| priceAlerts `expireError` — **PROPOSED** | under the list, when the request failed | Could not expire the alert. | هشدار منقضی نشد. |
| journal `header.hideBalance` — **PROPOSED** | the eye's name and tooltip while the figures show | Hide balance | پنهان کردن موجودی |
| journal `header.showBalance` — **PROPOSED** | the eye's name and tooltip while they are hidden | Show balance | نمایش موجودی |
| images `drop.paste` — your words | the button beside «افزودن تصویر» | Paste image | چسباندن تصویر |
| images `notice.clipboardDenied` — your words | the one line when the browser would not let the clipboard be read | Clipboard access was not given. | دسترسی به کلیپ‌بورد داده نشد |

A hidden figure reads «••••» in both languages: a mark, not a word.

**The questions:**
1. The tooltip counts «2 معامله» with no plural ending, as Farsi counts. Right, or «2 معاملهٔ بسته»?
2. «منقضی‌شده» replaces «منقضی» for every ended alert, whether you ended it or its day did. Keep one word for both?
3. The × on a modal is named «بستن», the same word as the question's button that closes. Fine, or «بستن پنجره» for the ×?

**His answers (2026-10-18):** 1 — «2 معامله», no «بسته». 2 — yes, «منقضی‌شده» for both. 3 — the × stays «بستن». All as built; no code changed.

## 69. Live price, live risk and the next add, in an open #trade card (FIELD-1B, D-578…D-581) — **APPROVED by the owner, 2026-10-18** (his rulings in FIELD-1C's brief: Q1 «پله» everywhere; Q2 the two MetaTrader lines kept apart; Q3 «(12 ثانیه پیش)» stands)

Under the trade's own lines, after «قیمت لحظه‌ای» is pressed. **His own words** from the brief and the plan dialog are
marked so; the rest is proposed. `Bid`, `Ask` and `R` stay as MetaTrader and the journal name them; figures stay Latin;
the age reads «(12 ثانیه پیش)», with the unit in words as the stop lines already say it (§37). In
`client/features/live-trade/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `start` — his words | the button, off | Live price | قیمت لحظه‌ای |
| `stop` — his words | the button, on | Stop | توقف |
| `startHint` — **PROPOSED** | the button's tooltip | Read the price from MetaTrader while this card is open. Nothing is saved. | تا این کارت باز است، قیمت از متاتریدر خوانده می‌شود. چیزی ذخیره نمی‌شود. |
| `quote` — **PROPOSED** (the calculator's «پیش», §58) | the quote line | Bid 4155.00 · Ask 4155.30 (12 s ago) | Bid 4155.00 · Ask 4155.30 (12 ثانیه پیش) |
| `stale` — his words | the mark beside a quote two intervals old; every line dims | old | قدیمی |
| `unreachable` — **PROPOSED** | one line, when MetaTrader cannot be reached | MetaTrader cannot be reached. | به متاتریدر دسترسی نیست. |
| `unavailable` — **PROPOSED** | one line, when it answers with nothing for this card (another account, a closed market, another scale) | MetaTrader gives no live figure for this position right now. | متاتریدر الان رقم زنده‌ای برای این پوزیشن نمی‌دهد. |
| `closed` — **PROPOSED** | in place of the button, once MetaTrader no longer holds the position | This position is closed in MetaTrader. | این پوزیشن در متاتریدر بسته شده است. |
| `mismatch` — **PROPOSED** | one line, when the position under the card's ticket is another symbol or side (`data-integrity-reviewer`) | The position MetaTrader holds under this ticket is not this card’s symbol and side. | پوزیشنی که متاتریدر با این شماره دارد، نماد یا جهتش با این کارت یکی نیست. |
| `pnl` — his words | the first line's label | Floating P/L | سود/زیان لحظه‌ای |
| `toBreakEven` — his words | the second line's label | To break-even | فاصله تا سربه‌سر |
| `breakEvenAt` — **PROPOSED** | after the distance | (break-even 4150.14) | (سربه‌سر 4150.14) |
| `locked` — his words | the third line's label | Locked by the current SL | قفل‌شده با حد ضرر فعلی |
| `noStop` — his words (§67's family) | the third line, with no stop | No SL | حد ضرر ندارد |
| `costUnknown` — **PROPOSED** | under the lines, when the card's commission is not known | This trade's commission is not known, so it is not counted in these figures. | کمیسیون این معامله معلوم نیست، پس در این ارقام حساب نشده است. |
| `next.title` — his words | the block's heading | Next add | افزودن بعدی |
| `next.distance` — his words | the box's label | SL distance | فاصلهٔ حد ضرر |
| `next.allBreakEven` — his words | B6 met | Every earlier leg is at break-even. | همهٔ پله‌های قبلی سربه‌سر هستند. |
| `next.legNotYet` — his words | B6 not met, by leg | Leg 2 is not at break-even yet. | پلهٔ 2 هنوز سربه‌سر نیست. |
| `next.someNotYet` — **PROPOSED** | B6 not met, the deals not numbering the leg | An earlier leg is not at break-even yet. | یک پلهٔ قبلی هنوز سربه‌سر نیست. |
| `next.maxAdds` — his words | the adds at their maximum | Maximum adds reached. | حداکثر افزودن انجام شده. |
| `next.belowMin` — his words | the lots below the minimum | An add is not possible at this distance. | افزودن با این فاصله ممکن نیست. |
| `next.todayOnly` — his words | away from today, or the guard off | Today only, with the guard on. | فقط امروز و با نگهبان روشن. |
| `next.plan` — his words | the link | Plan | پلن |
| `next.planHint` — **PROPOSED** | the link's tooltip | Open a #plan with these figures. Nothing is saved until you save it. | یک #plan با همین ارقام باز می‌کند. تا ذخیره نکنید چیزی ثبت نمی‌شود. |
| `settings.title` — his words | Settings, the section | Live price | قیمت لحظه‌ای |
| `settings.note` — **PROPOSED** | under it | How often an open trade card reads MetaTrader once «Live price» is pressed on it. This browser only. | هر چند وقت یک بار کارت معاملهٔ باز، پس از زدن «قیمت لحظه‌ای»، قیمت را از متاتریدر بخواند. فقط برای همین مرورگر. |
| `settings.every` — **PROPOSED** | the choices' legend | Every | هر |
| `settings.choices` — **PROPOSED** | the four choices | 30 s / 1 min / 2 min / 5 min | 30 ثانیه / 1 دقیقه / 2 دقیقه / 5 دقیقه |

The allowed risk, the lots, the weight lines, the profit lock and the other reasons an add is refused are the sizing
panel's own sentences (§43, §44, §63), unchanged.

**«پله» in place of «لِگ» in the sizing panel — his ruling 9, applied** (`client/features/sizing/locale/fa.ts`): `leg`
«پلهٔ 2»; `blocked.earlier-leg` «… یک پلهٔ قبلیِ این پیرامید …»; `blocked.pyramid-unknown` «… پلهٔ کدام پیرامید …»;
`blocked.allowed-unknown` «یک پلهٔ قبلیِ این پیرامید ثبت نشده، پس ریسک پلهٔ بعدی معلوم نیست.» §43's rows are marked
*changed, §69*.

**The questions:**
1. «لِگ» still stands outside the sizing panel: the #trade card's pyramid line and its form («پیرامید · لِگ 2», «1 یعنی
   لِگ اول …»), the guard's R10–R12 sentences, the day sync's rows and the Settings page. Change those to «پله» too —
   one word everywhere — or leave them?
2. A quote MetaTrader cannot give for this card (another account, a closed market) is said apart from an unreachable
   MetaTrader. Keep the two lines, or one line for both?
3. The age reads «(12 ثانیه پیش)», «(1 دقیقه 5 ثانیه پیش)» past a minute. Fine?

**His answers (2026-10-18, FIELD-1C's brief):** 1 — «پله» everywhere: the #trade card's pyramid line, form and hint, the
guard's R10, R11 and max-adds hint, the day sync's add row, the trade review's «از پلهٔ 1» and Settings' own-exit hint now
say «پله» (FIELD-1C applied it; §43's rows are marked). 2 — keep the two lines apart, as built. 3 — the age wording stands.
Nothing else changed.

## 70. Telegram hygiene and reminders on a #note (FIELD-1C, D-583…D-590) — **APPROVED by the owner, 2026-10-18** (his rulings in FIELD-1D's brief, applied in D-592: Q1 R5 «ورود زود پس از زیان» and R17 «کار ناتمام معامله», the other names as proposed; Q2 the Telegram message says «یادآوری», the feature stays «یادآور»; Q3 the sidebar lists the OPEN account's reminders only; Q4 the pressed badge reads «ساکت تا پایان روز»)

**His own words from the brief** are marked so; the rest is proposed. «تلگرام», «سطح», «ساعت بروکر» and the rules' own
words are §61's and the alerts' (§41–§63); «یادآور», «دیرکرد» and «ارسال نشد» are his. Rule ids, times and figures stay
Latin. In `client/features/live-guard/locale/fa.ts` (`muteToday`), `client/features/settings/telegram-rules/locale/fa.ts`,
`client/features/reminders/locale/fa.ts`, `client/features/accounts/locale/fa.ts` (`reminders`),
`client/features/cards/deletion/locale/fa.ts` (`permanent.reminders`) and `shared/reminders/message.ts` (the Telegram
message's two words — the server builds it, so they live beside it, not in a client locale: `scope-warden`).

**On the day view's alert lines** (`muteToday`):

| key | where | English | Farsi |
|---|---|---|---|
| `mute` — his words | the line's button, off | Mute today | ساکت کردن امروز |
| `muted` — his words | the same button, pressed: the badge | Muted until the day ends | ساکت تا پایان روز |
| `hint` — **PROPOSED** | its tooltip, off | Stop sending this alert to Telegram until the broker day ends. It is still shown here. | تا پایان روز بروکر، این هشدار به تلگرام فرستاده نمی‌شود. اینجا همچنان نشان داده می‌شود. |
| `undoHint` — **PROPOSED** | its tooltip, pressed | Send this alert to Telegram again. | این هشدار دوباره به تلگرام فرستاده شود. |
| `notSent(n)` — his words | a run's tooltip | 4 messages not sent to Telegram | 4 پیام به تلگرام فرستاده نشد |

**Settings → Telegram's rules** (`telegram-rules`):

| key | where | English | Farsi |
|---|---|---|---|
| `title` — **PROPOSED** | the section | Telegram: which alerts, how often | تلگرام: کدام هشدارها، هر چند وقت |
| `intro` — **PROPOSED** | under it | Turning a rule off here stops only its Telegram message. The alert is still stored, shown on the day, and sent to Windows and the phone. | خاموش کردن یک قانون اینجا فقط پیام تلگرامش را قطع می‌کند. هشدار همچنان ثبت می‌شود، در روز نشان داده می‌شود و به ویندوز و تلفن می‌رود. |
| `send` — his words | the ticks' legend | Send to Telegram | ارسال به تلگرام |
| `repeat` — **PROPOSED** | the minutes box | Same alert again after (minutes) | تکرار همان هشدار پس از (دقیقه) |
| `repeatHint` — **PROPOSED** | under it | The same alert for the same position — or the account — goes to Telegram once in this time, unless its figure changed. Level 3 always goes. 0 sends every one. | همان هشدار برای همان پوزیشن — یا حساب — در این مدت یک بار به تلگرام می‌رود، مگر رقمش عوض شده باشد. سطح 3 همیشه می‌رود. 0 یعنی همه فرستاده شوند. |
| `repeatError` — **PROPOSED** | a box that does not read | Enter a whole number of minutes from 0 to 1440, like 30. | یک عدد صحیح دقیقه بین 0 و 1440 وارد کنید، مثلاً 30. |
| `save` · `saving` · `saved` · `saveError` · `loadError` | | Save · Saving… · Saved. · Not saved. · These settings could not be read. | ذخیره · در حال ذخیره… · ذخیره شد. · ذخیره نشد. · این تنظیمات خوانده نشد. |

The rules' short names (`rules`), each after its Latin id — **all PROPOSED**:

| id | English | Farsi | id | English | Farsi |
|---|---|---|---|---|---|
| R1 | Daily loss | ضرر روزانه | R14 | Before the day ends | پیش از پایان روز |
| R2 | Entry after the daily limit | ورود بعد از سقف ضرر روزانه | R15 | Day start | شروع روز |
| R3 | No stop | بدون حد ضرر | R16 | Stop moved away | دور شدن حد ضرر |
| R4 | Risk per trade | ریسک هر معامله | R17 | Trade still to do | کار ناتمام معامله — his |
| R5 | Entry soon after a loss | ورود زود پس از زیان — his | R18 | Day summary | جمع‌بندی روز |
| R6 | Trades per day | تعداد معامله‌های روز | R19 | Automatic recording | ثبت خودکار |
| R7 | Outside your hours | بیرون از ساعت‌های مجاز | R20 | Both alternatives open | دو سناریوی جایگزین باز |
| R8 | Drawdown | افت سرمایه | R21 | Chart picture | تصویر چارت |
| R9 | Daily risk budget | سقف ریسک روزانه | R22 | News ahead | خبر پیش رو |
| R10 | Add before break-even | افزایش حجم پیش از سربه‌سر | R23 | News window | بازهٔ خبر |
| R11 | Risk of an add | ریسک پله | R24 | Price alert — his word | هشدار قیمت |
| R12 | Max adds | حداکثر افزایش حجم | R25 | Against the day's context | خلاف کانتکست روز — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| R13 | Profit lock | حفظ سود | R26 | No day context | بدون کانتکست روز — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| R13a | Stops below the profit lock | حد ضررها زیر حفظ سود | R13b | Entry after the profit lock | ورود بعد از حفظ سود |

**«یادآور» on a #note** (`reminders`):

| key | where | English | Farsi |
|---|---|---|---|
| `button` / `title` — his word | the card's bell, the dialog | Reminder | یادآور |
| `buttonHint` — **PROPOSED** | the bell's tooltip | Be reminded of this note later — in this browser, on Telegram, or both. | بعداً این یادداشت یادآوری شود — در همین مرورگر، در تلگرام، یا هر دو. |
| `on` — **PROPOSED** | the form's tick | Remind me | یادآوری شود |
| `date` · `time` · `timeHint` — **PROPOSED** | the fields | Date · Time · 24-hour, like 14:30 — your own clock. | تاریخ · ساعت · 24 ساعته، مثل 14:30 — به ساعت خودتان. |
| `repeat` · `repeats` — **PROPOSED** | the choices | Repeat · Once / Every day / Weekdays (Mon–Fri) | تکرار · یک بار / هر روز / روزهای کاری (دوشنبه تا جمعه) |
| `channels` · `browser` · `telegram` — **PROPOSED** | the channels | Remind me by · Browser notification · Telegram | یادآوری با · اعلان مرورگر · تلگرام |
| `browserNote` — **PROPOSED** | under the browser tick | A browser notification comes only while the journal is open in this browser. | اعلان مرورگر فقط وقتی می‌آید که ژورنال در همین مرورگر باز باشد. |
| `browserDenied` — **PROPOSED** | the same, the browser refused | This browser does not allow notifications, so only Telegram can remind you of it. | این مرورگر اجازهٔ اعلان نمی‌دهد، پس فقط تلگرام آن را یادآوری می‌کند. |
| `problem.time` · `.past` · `.channel` — **PROPOSED** | a save refused | Enter a date and a time like 14:30. · That time has passed — choose a later one. · Choose at least one: the browser or Telegram. | تاریخ و ساعتی مثل 14:30 وارد کنید. · این زمان گذشته است — زمان دیرتری انتخاب کنید. · دست‌کم یکی را انتخاب کنید: مرورگر یا تلگرام. |
| `save` · `saving` · `remove` · `error` — **PROPOSED** | the dialog | Save · Saving… · Remove the reminder · The reminder was not saved. | ذخیره · در حال ذخیره… · حذف یادآور · یادآور ذخیره نشد. |
| `list` — his words | the sidebar's heading | Reminders | یادآورها |
| `empty` — **PROPOSED** | the sidebar, none | No reminders. On a #note, press «Reminder». | یادآوری ندارید. روی یک #note، «یادآور» را بزنید. |
| `snooze` — his words | the sidebar | 10 min later | 10 دقیقه بعد |
| `done` — **PROPOSED** | the sidebar | Done | انجام شد |
| `late` — his word | the bell, the sidebar, the message | late | دیرکرد |
| `unsent` — his words | the bell, the sidebar | not sent to Telegram | ارسال نشد |
| `bell(t)` — **PROPOSED** | the bell's tooltip | Reminder at 14:30 | یادآور ساعت 14:30 |
| `notification` — **PROPOSED** | the browser notification's title | Hamrah — reminder | همراه — یادآور |
| message — **PROPOSED** (`shared/reminders/message.ts`) | the Telegram message | 🔔 Reminder · Check the NFP plan (late) + the day's link — «یادآوری», his word | 🔔 یادآوری · Check the NFP plan (دیرکرد) + پیوند روز |

**The delete confirmations** (rule 6) — **PROPOSED**: the account's «این کار 3 یادآور را هم حذف می‌کند.» (It also deletes
3 reminders.); a destroyed card's «یادآورش هم حذف می‌شود.» (Its reminder is deleted too.)

**The questions:**
1. The rules' short names above — right, or his own for any of them? (R5 «ورود زود بعد از ضرر» and R17 «کار ماندهٔ
   معامله» are the least certain.)
2. The Telegram message's word: «یادآور» or «یادآوری»?
3. The sidebar lists the reminders of **every** account, soonest first — or only the open account's?
4. «امروز ساکت» for the pressed badge — or «ساکت تا پایان روز»?

## 71. His own tags, ★, and the day's filter (FIELD-1D, D-593…D-598) — **APPROVED by the owner, 2026-10-18** (his rulings in FIELD-1E's brief, applied in D-601: Q1 a mistake tag (§48, §59) is «برچسب خطا», his own tags stay «برچسب»; Q2 the star words stand; Q3 «بایگانی» / «بازگردانی» / «بایگانی‌شده» stand; Q4 the faint card's line is «با فیلتر جور نیست — چون الان تغییرش دادید»)

**His own words from the brief** are marked so; the rest is proposed. «حساب», «تنظیمات», «ذخیره» and the save words are
approved words of earlier sections. Tag names, emoji and figures are his and stay as typed; «N از M» keeps Latin digits.
In `client/features/tags/locale/fa.ts`, `client/features/card-filter/locale/fa.ts` and
`client/features/accounts/locale/fa.ts` (`tags`, the account's delete line).

**On a card's header** (`tags`):

| key | where | English | Farsi |
|---|---|---|---|
| `star` · `unstar` — **PROPOSED** | ★'s name, unpressed · pressed | Star this card · Remove the star | ستاره زدن به این کارت · برداشتن ستاره |
| `starError` — **PROPOSED** | ★'s tooltip, a save that failed | The star was not saved. | ستاره ذخیره نشد. |
| `menu` — **PROPOSED** | the «…» button's name | More | بیشتر |
| `menuTags` — his word | the menu's heading | Tags | برچسب‌ها |
| `archived` — **PROPOSED** | beside an archived tag still on the card | archived | بایگانی‌شده |
| `manage` — **PROPOSED** | the menu's link to Settings | Manage tags… | مدیریت برچسب‌ها… |
| `noTags` — **PROPOSED** | the menu, no tags yet | No tags yet — make them in Settings → Tags. | هنوز برچسبی ندارید — در تنظیمات ← برچسب‌ها بسازید. |
| `saveError` — **PROPOSED** | the menu, a tick that failed | The tags were not saved. | برچسب‌ها ذخیره نشد. |

**Settings → «برچسب‌ها»** (`tags`):

| key | where | English | Farsi |
|---|---|---|---|
| `title` — his word | the section | Tags | برچسب‌ها |
| `intro` — **PROPOSED** | under it | Your own labels for any card, beside its hashtag — several per card. Archive a tag to hide it from the menu; the cards that carry it keep it. | برچسب‌های خودتان برای هر کارت، کنار هشتگش — چند تا روی یک کارت. برچسبی را که بایگانی کنید از منو پنهان می‌شود و روی کارت‌هایی که دارندش می‌ماند. |
| `account` · `noAccount` — **PROPOSED** | the account box · none yet | Account · Make an account first: tags belong to one. | حساب · اول یک حساب بسازید: هر برچسب مال یک حساب است. |
| `name` · `nameHint` · `colour` · `emoji` — **PROPOSED** | the fields | Name · Up to 20 characters. · Colour · Emoji (optional) | نام · حداکثر 20 نویسه. · رنگ · ایموجی (اختیاری) |
| `add` · `edit` · `cancel` — **PROPOSED** | the buttons | Add tag · Edit · Cancel | افزودن برچسب · ویرایش · انصراف |
| `archive` · `restore` · `archivedList` — **PROPOSED** | a row's button · the list below | Archive · Restore · Archived | بایگانی · بازگردانی · بایگانی‌شده‌ها |
| `empty` — **PROPOSED** | no tags yet (UX rule 8) | No tags yet. Add the first one above. | هنوز برچسبی ندارید. اولی را بالا اضافه کنید. |
| `nameTaken` — **PROPOSED** | a name already used | There is already a tag with that name (archived ones count too — restore it instead). | برچسبی با این نام هست (بایگانی‌شده‌ها هم حساب‌اند — به‌جایش همان را بازگردانید). |
| `nameProblem` · `emojiProblem` — **PROPOSED** | a field that does not read | Enter a name of 1 to 20 characters, with no space at either end. · An emoji is a few characters at most. | نامی بین 1 تا 20 نویسه وارد کنید، بی فاصله در دو سرش. · ایموجی حداکثر چند نویسه است. |
| `error` · `loadError` — **PROPOSED** | a save or a read that failed | The tag was not saved. · The tags could not be read. | برچسب ذخیره نشد. · برچسب‌ها خوانده نشد. |
| `colours` — **PROPOSED** | the colour box, in order | Green · Red · Olive · Gold · Blue · Teal · Violet · Grey | سبز · قرمز · زیتونی · طلایی · آبی · فیروزه‌ای · بنفش · خاکستری |

**The day's filter** (`card-filter`):

| key | where | English | Farsi |
|---|---|---|---|
| `button` — his word | beside the fold buttons | Filter | فیلتر |
| `count(n, m)` — his words | on the button while a filter is on | 3 of 7 | 3 از 7 |
| `hint` — **PROPOSED** | the button's tooltip | Show only some of this day's cards. The review, the export and the sync still see every card. | فقط بعضی از کارت‌های این روز نشان داده شود. مرور روز، خروجی و همگام‌سازی همچنان همهٔ کارت‌ها را می‌بینند. |
| `kinds` · `tags` — **PROPOSED** | the two groups' legends (the kinds are their hashtags) | Card type · Tag | نوع کارت · برچسب |
| `untagged` · `starred` — his words | the ticks | No tag · Starred | بدون برچسب · ستاره‌دار |
| `clear` — his words | the panel's button | Clear filter | پاک کردن فیلتر |
| `kept` — **his words** (§71 Q4) | the tooltip of a card shown faint (plan dialog Q3) | Does not match the filter — because you just changed it | با فیلتر جور نیست — چون الان تغییرش دادید |

**The account's delete confirmation** (rule 6, plan dialog Q4) — **PROPOSED**: «این کار 3 برچسب را هم حذف می‌کند.» (It also
deletes 3 tags.)

**The questions:**
1. «برچسب» already names a **mistake** tag (§48 «برچسب «دور کردن حد ضرر»», §59 «برچسبی نخورده»). Keep it for his own
   tags too, or another word for one of the two (for example «تگ»)?
2. ★: «ستاره زدن به این کارت» / «برداشتن ستاره», and «ستاره‌دار» in the filter — right?
3. «بایگانی» / «بازگردانی» / «بایگانی‌شده» for archive, restore and archived — or his own?
4. The faint card's line, «با فیلتر جور نیست — چون همین حالا تغییرش دادید نشان داده می‌شود.» — right, or shorter?

## 72. A card's edit history (FIELD-1E, D-601…D-608) — **APPROVED by the owner, 2026-10-18** (his rulings in FIELD-1F's brief, applied in D-610: Q1 «کنار گذاشتن» stays; Q2 the thirteen proposed field names stand, «وضعیت پلن» included; Q3 the card's close line becomes «حد ضرر هنگام بستن · حد سود هنگام بستن» — `targetAtClose`, held equal to the history's label by `labels-agree.test.ts`; Q4 the account's delete line says «تغییر»: «این کار 12 تغییر ثبت‌شده در تاریخچهٔ کارت‌ها را هم حذف می‌کند.»)

**His own words from the brief** are marked so; the rest is proposed. Every field's name is the form's own label, or the
card's where the form has none — held equal to it by `client/features/card-history/labels-agree.test.ts` — **except the
rows marked PROPOSED below**, which no form or card names yet. The table is `shared/card-revisions/labels.ts` (read by
the card and by `day.md`); the accordion's own words are in `client/features/card-history/locale/fa.ts`, the account's
delete line in `client/features/accounts/locale/fa.ts` (`revisions`). Times and figures stay Latin.

**On the card** (`card-history`):

| key | where | English | Farsi |
|---|---|---|---|
| `title(n)` — his words | the collapsed line at the card's foot | Edit history (2) | تاریخچهٔ ویرایش (2) |
| `loading` · `loadError` — **PROPOSED** | while it is read · a read that failed | Reading the history… · The history could not be read. | در حال خواندن تاریخچه… · تاریخچه خوانده نشد. |
| actor badges — his words | beside each revision's time | By hand · Sync · Restore · System | دستی · همگام‌سازی · بازیابی · سامانه |
| image lines — his words | a revision's images | Image added · Image removed | تصویر اضافه شد · تصویر حذف شد |
| empty side — his words | a field that was or became empty | — | — |
| the arrow | between the two sides | → | ← (the Farsi line reads right to left) |

**Field names no form or card has** — **PROPOSED**:

| field | English | Farsi |
|---|---|---|
| `risk_input_mode` (and its values) | Risk entered as (Amount · Percent) | ریسک به (مبلغ · درصد) |
| `plan_source` (and its values) | Plan source (Pending order · Open position) | منبع پلن (سفارش معلق · پوزیشن باز) |
| `settles_card_id` | Its trade | معاملهٔ مربوط |
| `stop_source` | Stop source | منبع حد ضرر |
| `stop_set_broker_time` | Stop set at (broker) | ساعت ثبت حد ضرر (بروکر) |
| `close_target_scaled` | Target at close | حد سود هنگام بستن |
| `mt5_position_ticket` | Position ticket | تیکت پوزیشن |
| `exit_price_scale` | Exit price scale | مقیاس قیمت خروج |
| `exit_reason` (and its values) | Exit reason (Stop · Target · Other) | دلیل خروج (حد ضرر · حد سود · دیگر) |
| `avg_exit_price_scaled` | Average exit | میانگین قیمت خروج |
| `excursion_timeframe` | MFE/MAE timeframe | تایم‌فریم MFE/MAE |
| `copied_from_account` · `copied_from_day` | Copied from account · Copied from day | کپی از حساب · کپی از روز |
| a plan's closure, and an open plan | Plan status · Open | وضعیت پلن · باز |

A closure's two values are the card's own words: «کنار گذاشته شد» (his withdrawal — the plan card's `withdrawn` line) and «در متاتریدر
بسته شد» (the broker's — its `byBroker` line). The stops seen at startup are the card's two words together: «حد ضرر
دیده‌شده هنگام روشن شدن ثبت‌کننده».

**In `day.md`**: the heading «تاریخچهٔ تغییرات» — his words — then one line per edit: `2026-10-18 14:32 · دستی · حد ضرر، توضیحات`.

**The account's delete confirmation** (rule 6) — **PROPOSED**: «این کار 12 ویرایش ثبت‌شده در تاریخچهٔ کارت‌ها را هم حذف
می‌کند.» (It also deletes 12 recorded edits from its cards' history.)

**The questions:**
1. Your brief says «پس گرفتن» for withdrawing a plan, but the card and its button say «کنار گذاشتن» («این پلن را کنار
   گذاشتم», «… کنار گذاشته شد»). The history uses the card's word, as you ruled in Q3. Is that right, or should both
   become «پس گرفتن»?
2. The thirteen proposed field names above — right, or your own? «وضعیت پلن» for the closure line especially.
3. The card's own line for the target at close reads «حد ضرر هنگام بستن · حد سود» (STOP-HIST-1). The history says «حد سود
   هنگام بستن». Should the card's line change to match?
4. «ویرایش ثبت‌شده» in the account's delete line — right, or «تغییر»?

## 73. «حال و هوا», the header's two histories, and «از سقف» off the tile (FIELD-1F, D-610…D-618) — **APPROVED by the owner, 2026-10-18** (his rulings in FIELD-1G's brief, applied in D-620: Q1 the English names Calm/focused, Confident, Impatient, Hesitant, Greedy/FOMO, Angry/revengeful, Tired, Bored; Q2 the tooltip stands, the heading «الان چه حالی داری؟»; Q3 the placeholder «یادداشت (اختیاری) — بعد از نوشتن، حالت را انتخاب کنید»; Q4 «ثبت حال و هوا» stands; Q5 the titles stand)

**His own words from the brief** are marked so; the rest is proposed. The eight names are one table,
`shared/day-mood/labels.ts`, read by the header and by `day.md`; the chip's and picker's words are in
`client/features/day-mood/locale/fa.ts`, the histories' in `client/features/journal/locale/fa.ts` (`header`), the review's
line in `client/features/day-review/locale/fa.ts` (`facts`), the account's delete line in
`client/features/accounts/locale/fa.ts` (`moods`). Times stay Latin.

**The eight moods** — his words (Farsi); the English is proposed:

| value | Farsi | English | icon | tone |
|---|---|---|---|---|
| `CALM` | آرام/متمرکز | Calm/focused | a target | steady |
| `CONFIDENT` | مطمئن | Confident | a shield with a tick | steady |
| `IMPATIENT` | بی‌قرار/عجول | Impatient | fast-forward chevrons | heated |
| `HESITANT` | مردد/ترسیده | Hesitant | a question in a circle | low |
| `GREEDY` | حریص/FOMO | Greedy/FOMO | an arrow chasing up | heated |
| `ANGRY` | عصبانی/انتقام‌جو | Angry/revengeful | a flame | heated |
| `TIRED` | خسته | Tired | a battery nearly empty | low |
| `BORED` | بی‌حوصله | Bored | a flat-mouthed face | low |

**The chip and its menu** (`day-mood`):

| key | where | English | Farsi |
|---|---|---|---|
| `title` — his words | the review's row, the history's button | Mood | حال و هوا |
| `unset` — his words | no mood yet: the chip, the empty history | Not recorded | ثبت نشده |
| `chip(name)` | the chip's tooltip and name | Mood: Calm/focused — press to change | حال و هوا: آرام/متمرکز — برای تغییر بزنید |
| `chipReadOnly(name)` | a past day's chip | Mood: Calm/focused | حال و هوا: آرام/متمرکز |
| `pick` — his words (Q2) | the menu's heading | How are you feeling right now? | الان چه حالی داری؟ |
| `note` — his words (Q3) | the note box, above the eight | Note (optional) — after typing it, pick your mood | یادداشت (اختیاری) — بعد از نوشتن، حالت را انتخاب کنید |
| `noteOnlyWithChange` — his words (Q3) | the note box's tooltip | A note is saved only when the mood changes | یادداشت فقط با تغییر حال و هوا ثبت می‌شود |
| `pastDay` | a past day's chip, after its mood | Only the current day’s mood can be set. | فقط حال و هوای روز جاری را می‌توان ثبت کرد. |
| `noClock` | an account whose broker clock was never measured | Not yet: the broker’s clock has not been measured for this account. | هنوز نه: ساعت بروکر برای این حساب سنجیده نشده است. |
| `saveError` | a failed save, beside the chip | Not saved — try again. | ذخیره نشد — دوباره امتحان کنید. |

**The histories** (`journal` → `header`):

| key | English | Farsi |
|---|---|---|
| `contextHistory` — his words | Context history ▸ | تاریخچهٔ کانتکست ▸ — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| `moodHistory` — his words | Mood ▸ | حال و هوا ▸ |
| `all(n)` — his words | All (4) | همه (4) |
| `allContext(day)` | Every context change — 2026-10-18 | همهٔ تغییرات کانتکست — 2026-10-18 — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| `allMood(day)` | Every mood change — 2026-10-18 | همهٔ تغییرات حال و هوا — 2026-10-18 |
| a row | 09:43 · Range · his reason | 09:43 · رنج · دلیل او |
| an empty context | Not set | تعیین نشده (the context's own word, §63) |

**The review** (`day-review` → `facts`): `mood` «حال و هوا», `moodUnset` «ثبت نشده», and the sequence joined by `moodArrow` —
« ← » in Farsi (the line reads right to left), « → » in English: «حال و هوا: آرام/متمرکز 08:35 ← بی‌قرار/عجول 12:42».

**In `day.md`** (English, his Farsi in brackets — his answer Q5): `## Mood (حال و هوا)`, then
`- 09:12 · impatient (بی‌قرار/عجول) — note: …`, or `Not recorded (ثبت نشده): he set no mood this day.`; the context gains
`Sequence: down 08:10 → range 09:43`; the frozen facts `- Mood: calm → impatient (changes n=2).`

**The account's delete confirmation** (rule 6, his answer Q7): «این کار 5 ثبت حال و هوا را هم حذف می‌کند.» (It also deletes
5 recorded moods.)

**The questions:**
1. The English names — «Restless/impatient», «Hesitant/afraid», «Angry/revenge» especially — right, or your own?
2. The chip's tooltip «حال و هوا: … — برای تغییر بزنید» and the menu's heading «حالتان چطور است؟» — right?
3. The note is typed **before** the mood is picked (one press sets the mood): is the placeholder «یادداشت (اختیاری) — اول
   بنویسید، بعد انتخاب کنید» clear?
4. The delete line counts «ثبت حال و هوا» — right, or «تغییر حال و هوا»?
5. The «همه (N)» dialog's titles «همهٔ تغییرات کانتکست — …» / «همهٔ تغییرات حال و هوا — …» — right?

## 74. The position feed beside the day (FIELD-1G, D-621…D-626) — **APPROVED by the owner, 2026-10-19** (his rulings in FIELD-2's brief, applied in D-629: Q1 «رویدادهای پوزیشن» stands; Q2 «بستن 1.00 از 2.00»; Q3 «خرید 2.00 در 4394.12»; Q4 the «#2» confirmed, deferred to WRAP-3)

**His own words from the brief** are marked so; the rest is proposed. In `client/features/position-feed/locale/fa.ts`.
The step words on a stop or target line are the #trade history's own (§67): «قفل»، «گشاد شد»، «کمتر شد»، «حذف شد». Times, #NN,
prices, lots, R and money stay Latin.

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the box's heading and its landmark name | Position events | رویدادهای پوزیشن |
| `open(n)` | the folded rail's name and tooltip | Position events — 6 today. Press to open. | رویدادهای پوزیشن — امروز 6. برای باز کردن بزنید. |
| `close` | the fold button | Fold the position events | جمع کردن رویدادهای پوزیشن |
| `onlyToday` — his words | any day but today | Today only | فقط امروز |
| `guardOff` — his words | the guard not watching this account | Guard off — not updating | نگهبان خاموش است — بدون به‌روزرسانی |
| `empty` | today, no event yet | No MetaTrader event on today’s trades yet. | هنوز رویدادی از متاتریدر روی معامله‌های امروز نیست. |
| `older(n)` — his words | the fold under the 30 lines | Older (4) | قدیمی‌تر (4) |
| `fewer` | the same, open | Fewer | کمتر |
| `goTo(#NN)` | a line's tooltip | Go to #01 | رفتن به #01 |
| `side` | a fill | Buy · Sell | خرید · فروش (the guard's own, §61) |
| `partial` · `partialOf` — *changed, Q2* | a partial close: «بستن 1.00 از 2.00 4400.00 +5.00» — the volume closed, then the volume it was closed from | Close · of | بستن · از |
| `at` — *added, Q3* | a fill: «خرید 2.00 در 4394.12» | at | در |
| `closed` | a close: «بسته شد 4400.00 −20.00» | Closed | بسته شد |
| `exit` | a closing deal whose volume is not read yet — neither a partial nor a close claimed (D-628) | Exit | خروج |
| `level` | a stop or target move: «حد ضرر 4391.00 کمتر شد −0.66R» | SL · TP | حد ضرر · حد سود |

**The questions:**
1. The box's name «رویدادهای پوزیشن» — right, or your own (e.g. «فید زنده»)?
2. A partial close reads «بستن بخشی 2.00 → 1.00» — the volume before and after. Right, or «بستن 1.00 از 2.00» as the result
   card's «بخشی از» line?
3. A fill reads «خرید 2.00 4394.12» with no «@» — enough, or «خرید 2.00 در 4394.12»?
4. The «#2» on the #trade card's header — your answer 1 asked for it; scope-warden deferred it (D-627) until you confirm it
   again. Build it next session?

---

## 75. The day's alerts folded, and the market-closed days (FIELD-2, D-630, D-631) — **APPROVED by the owner, 2026-10-19** (his rulings in FIELD-3's brief, applied in D-633: Q1 the shorter «همهٔ هشدارها» / «جمع کردن»; Q2 «بازار بسته» stays in the tooltip of a weekend day with a trade)

His own words from the brief are marked so; the rest is proposed. «سطح» is §61's; the digits Latin and a level with no
alert left out (his answer Q3 in FIELD-2's plan). In `client/features/live-guard/locale/fa.ts` and
`client/features/journal/locale/fa.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| live-guard `fold.summary` — his words | the folded line of the day's alerts: the total, then each level's count, highest first | 18 alerts · Level 3: 2 · Level 2: 5 · Level 1: 11 | 18 هشدار · سطح 3: 2 · سطح 2: 5 · سطح 1: 11 |
| live-guard `fold.open` — *changed, Q1* | the folded line's tooltip | Show all of the day’s alerts | همهٔ هشدارها |
| live-guard `fold.close` — *changed, Q1* | the same line's tooltip, open | Fold the day’s alerts | جمع کردن |
| journal `days.marketClosed` — his words | a Saturday or a Sunday's tab: a line of its own in the tooltip | Market closed | بازار بسته |

**The questions:**
1. The two tooltips «نمایش همهٔ هشدارهای روز» / «جمع کردن هشدارهای روز» — right, or shorter («باز کردن» / «جمع کردن»)?
2. A weekend day with a closed trade keeps its money colour, and its tooltip still says «بازار بسته» under the trades —
   keep that line there, or leave it out on a day with a trade?

---

## 76. The trading sessions, and the alerts' region at one height (FIELD-3, D-634…D-638) — **APPROVED by the owner, 2026-10-20** (his rulings in PROP-1's brief, applied in D-643: Q1 «2 س 17 د» stands; Q2 the weekday before a start, «شروع دوشنبه 00:30»; Q3 «+2 دیگر» stands; Q4 the intro is «یک خط برای هر سشن؛ راهنمای خط آن سشن»)

His own words from the brief are marked so; the rest is proposed. In `client/features/sessions/locale/fa.ts` and
`client/features/live-guard/locale/fa.ts`. Times and counts stay Latin — the countdown too, which the brief wrote with
Persian digits (Q1): the guard (`no-locale-digits.test.ts`) and UX rule 5 forbid «۲» on screen.

| key | where | English | Farsi |
|---|---|---|---|
| sessions `title` — his words | the box's heading beside the day, and the line's name on a narrow screen | Trading sessions | سشن‌های معاملاتی |
| sessions `names.sydney` — his words | a session's line | Sydney | سیدنی |
| sessions `names.tokyo` — his words | a session's line | Tokyo | توکیو |
| sessions `names.london` — his words | a session's line | London | لندن |
| sessions `names.new_york` — his words | a session's line | New York | نیویورک |
| sessions `names.london_new_york` — his words | a session's line | London/New York overlap | همپوشانی لندن/نیویورک |
| sessions `left` — his words, Latin digits | an active session: the time left; under an hour, minutes alone | 2 h 17 min · 17 min | 2 س 17 د · 17 د |
| sessions `starts` | an upcoming session: its start on his clock; a weekday first when more than a day away | starts 11:30 · starts Monday 00:30 | شروع 11:30 · شروع دوشنبه 00:30 |
| sessions `closed` — §75's | the box's first line, and the narrow line, on a weekend | Market closed | بازار بسته |
| sessions `close` | the box's fold button | Fold the trading sessions | جمع کردن سشن‌ها |
| sessions `rail` | the folded rail's name and tooltip | Trading sessions — 1 open. Press to open. | سشن‌های معاملاتی — 1 باز. برای باز کردن بزنید. |
| sessions `settings.title` — his words | Settings: the section's heading | Sessions | سشن‌ها |
| sessions `settings.intro` — his words (Q4) | Settings: under the heading | One line per session — a guide to that session’s line. | یک خط برای هر سشن؛ راهنمای خط آن سشن |
| sessions `settings.save` · `saving` · `saved` · `saveError` — §70's | Settings: the button and what it says | Save · Saving… · Saved. · Not saved. | ذخیره · در حال ذخیره… · ذخیره شد. · ذخیره نشد. |
| sessions `settings.loadError` | Settings: the notes could not be read | The notes could not be read. | یادداشت‌ها خوانده نشد. |
| live-guard `fold.more` | folded: past two runs of today's level 3, on the second line — opens the fold | +2 more | +2 دیگر |
| live-guard `fold.none` | open, on a day with no alert | No alerts. | هشداری نیست |
| live-guard `fold.summary` — §75's, approved | a day with no alert: the line of counts is always drawn now | 0 alerts | 0 هشدار |

A past session's line is its name alone, muted (scope-warden's one default, D-640).

**The questions:**
1. The countdown «2 س 17 د» with Latin digits — right, or «2 ساعت 17 دقیقه» in full?
2. A start more than a day away reads «شروع دوشنبه 00:30» — the weekday, or the date («شروع 26 اکتبر 00:30»)?
3. Folded, a third level-3 alert or more reads «+2 دیگر» — right, or «+2 هشدار سطح 3»?
4. The settings intro — right, or shorter («یک خط برای هر سشن؛ راهنمای خط آن سشن»)?

## 77. The prop firm's two limits — R27, R28, the strip, the sizing cap, «قوانین پراپ» (PROP-1, D-643…D-651) — **APPROVED by the owner, 2026-10-20** (PROP-1's plan dialog: "§77 wording as proposed")

His own words from the brief are marked so. In `client/features/live-guard/locale/prop-fa.ts` (embedded as `prop` in the
live guard's locale), `client/features/sizing/locale/fa.ts`, `client/features/day-review/locale/fa.ts` and
`client/features/settings/telegram-rules/locale/fa.ts`. Figures stay Latin and isolated; a percentage carries a space
before its sign, as he wrote it. The phone push keeps its short English line (D-159).

| key | where | English | Farsi |
|---|---|---|---|
| `prop.settings.title` — his words | Settings → account: the group's legend | Prop rules | قوانین پراپ |
| `prop.settings.intro` | under it | The prop firm’s own limits. An empty box switches that rule off. | حدهای خود شرکت پراپ. خانهٔ خالی یعنی آن قانون غیرفعال است. |
| `prop.settings.openRisk` · `floating` | the two boxes | Max open risk (%) · Max floating loss (%) | حداکثر ریسک باز (%) · حداکثر ضرر شناور (%) |
| `prop.settings.basis` · `basisOptions` | the basis | Percentages of: the balance at the start of the broker’s day / the equity now | مبنا: بالانس شروع روز / اکوئیتی فعلی |
| `prop.R27.warn` · `breach` | R27, level 2 · 3 | Open risk reached 80% of its limit: 1.6% of 2% — positions … · Open risk is over its limit: … | ریسک باز به 80 % حد رسید: 1.6 % از 2 % — پوزیشن‌ها … · ریسک باز از حد گذشت: … |
| `prop.R27.unknown` | R27, level 1 | Open risk is unknown — a position has no stop: … | ریسک باز نامعلوم — پوزیشن بدون حد ضرر: … |
| `prop.R27.ok` · `R28.ok` | the «برگشت» row, level 1 | Open risk is back under 75% of its limit: … | ریسک باز به زیر 75 % حد برگشت: … |
| `prop.R28.warn` · `breach` | R28, level 2 · 3 | Floating loss reached 80% of its limit: −1.6% of 2% — … | ضرر شناور به 80 % حد رسید: −1.6 % از 2 % — … · ضرر شناور از حد گذشت: … |
| `prop.dayStart` · `dayLimits` | R15 and its note | Today: the prop limits. · Open risk limit 2% · floating loss limit 2% (of the day’s start balance). | امروز: قوانین پراپ. · حد ریسک باز 2 % · حد ضرر شناور 2 % (از بالانس شروع روز). |
| `prop.strip` — his words | the strip's notices row | Open risk 1.2% of 2% · floating −0.4% of 2% · Open risk unknown | ریسک باز 1.2 % از 2 % · شناور −0.4 % از 2 % · ریسک باز نامعلوم |
| `prop.strip.floatingHint` | its tooltip | Floating = equity − balance: open swap is in it, the commission of closing is not. | شناور = اکوئیتی − بالانس: سواپ باز در آن هست، کمیسیون بستن نیست. |
| sizing `openRiskCap` · `openRiskCapLots` | the panel and «افزودن بعدی» | Open-risk limit: 400.00 USD left — at most 0.35 lot | حد ریسک باز: 400.00 USD جا — حداکثر 0.35 لات |
| sizing `blocked.open-risk-full` — his words | the reason | An add is not possible within the open-risk limit. | افزودن با حد ریسک باز ممکن نیست |
| telegram-rules `R27` · `R28` — his words | Settings → Telegram | Open risk · Floating loss | ریسک باز · ضرر شناور |
| day-review `prop` · `propOpenRisk` · `propFloating` | the review's risk block | Prop rules · open risk 2% · most 160.00 USD | قوانین پراپ · ریسک باز 2 % · بیشترین 160.00 USD |


## 78. A trade's entry stamps, and the review's entries line (GREEN-1, D-653…D-661) — **APPROVED by the owner, 2026-10-21** (GREEN-1's plan dialog: approving the plan approves §78 as proposed)

His own words from the brief are marked so. In `client/features/cards/kinds/trade/stamps/locale/fa.ts` and
`client/features/day-review/locale/fa.ts`. Figures stay Latin. One muted line under the position line; a part that does
not exist is left out, never dashed — «بدون پلن» is the one absence said, because no plan is itself the fact.

| key | where | English | Farsi |
|---|---|---|---|
| `session.asia` · `london` · `overlap` · `new_york` | the line's first part | Asia · London · London/New York overlap · New York | آسیا · لندن · همپوشانی لندن/نیویورک · نیویورک (the last three §76's own) |
| `toNyOpen` — his words | before 16:30 broker, within 90 min | 69 min to the New York open | 69 دقیقه تا باز شدن نیویورک |
| `tradeNo` — his words | the position's number in the broker's day | trade 3 | معاملهٔ 3 |
| `streak` · `mark` — his words | how the closed ones before it ended | before: loss, loss (win · loss · breakeven) | قبلی: ضرر، ضرر (سود · ضرر · سربه‌سر) |
| `planAge` · `noPlan` — his words | the plan's age at the fill | plan 45 min before entry · no plan | پلن 45 دقیقه قبل از ورود · بدون پلن |
| `sinceLoss` — his words | after the broker day's last loss | 5 min after the last loss | 5 دقیقه بعد از آخرین ضرر |
| `mood` | his mood at the fill, the one mood table (§73) | mood: Greedy/FOMO | حال: حریص/FOMO |
| day-review `entry` · `entryMedian` | the review's entries row | Plan to entry (median) · 6 min (n=3) | پلن تا ورود (میانه) · 6 دقیقه (n=3) |
| day-review `entryNoPlan` · `entryFast` · `entryAfterLoss` · `entryMood` | the same row | no plan · under 10 min or no plan 3/3 · within 15 min of a loss 2/3 · mood at first entry: | بدون پلن · کمتر از 10 دقیقه یا بدون پلن 3/3 · تا 15 دقیقه بعد از ضرر 2/3 · حال اولین ورود: |

## 79. Gates at the moment of decision — the mood gate, the prompts, the day's trades, the veil (GREEN-2, D-662…D-670) — **APPROVED by the owner, 2026-10-21** (GREEN-2's plan dialog: approving the plan approves §79 as proposed)

His own words from the brief are marked so. In `client/features/day-rules/locale/fa.ts`, `client/features/day-mood/locale/fa.ts`,
`client/features/live-guard/locale/fa.ts` and `client/features/settings/telegram-rules/locale/fa.ts`. **Figures stay Latin**
(CLAUDE.md UX rule 5): the owner check's «معامله ۰ از ۲» is drawn `معامله 0 از 2`. A mood is said by its name before the
label's «/» (§73's names): حریص، بی‌قرار، عصبانی، … A veiled figure reads `••••` in both languages (FIELD-1A's own).

| key | where | English | Farsi |
|---|---|---|---|
| day-rules `banner` — his words | the red line on every view, until the rollover | Mood logged: Greedy — per rule Q1 the day is over | حال ثبت‌شده: حریص — طبق قانون Q1 امروز تمام است |
| day-rules `gateRow` | the sizing panel's row | ✖ Q1 — mood Greedy logged; the day is over | ✖ Q1 — حال حریص ثبت شد؛ امروز تمام است |
| day-mood `unsetToday` — his words | the chip, on the day that takes a mood and has none | Today’s mood not recorded | حال امروز ثبت نشده |
| day-mood `afterResult` — his words | under a result that closed a position | How are you now? | حالت الان؟ |
| live-guard `rule.R29` | R29's sentence, the day and Telegram | Mood Greedy logged — per rule Q1 the day is over. | حال حریص ثبت شد — طبق قانون Q1 امروز تمام است. |
| telegram-rules `rules.R29` | Settings, Telegram's list | Mood that ends the day | حال پایان روز |
| live-guard `rule.R6` · `rule.R6over` | R6 at his most, and past it (D-662) | Trade 2 of 2 — the day is over. · Trade 3 of 2 — over the day’s maximum. | معامله 2 از 2 — امروز تمام است. · معامله 3 از 2 — بیش از حد روز. |
| live-guard `guard.trades` — his words | the strip's notices row | Trade 2 of 2 | معامله 2 از 2 |
| day-rules `settings.title` · `dayRules` — his words | Settings' new section and its group | Account · Day rules | حساب · قوانین روز |
| day-rules `settings.maxTrades` — his words | the box | Max trades per day | حداکثر معامله در روز |
| day-rules `settings.endMoods` — his words | the ticks | Moods that end the day | حال‌های پایان روز |
| day-rules `settings.balance` — his words | the switch | Show the balance during the day | نمایش موجودی در طول روز |
| day-rules `settings.balanceHint` | under it | Default: off for a prop account. … | پیش‌فرض: خاموش برای حساب پراپ. … |
| day-rules `reveals` — his words | the day review's line | Times the balance was looked at: 2 | دفعات دیدن موجودی: 2 |
| the strip's budget, veiled | the budget row with the balance off | Daily risk budget 2.0 % · used 0.5 % · left 1.5 %. | سقف ریسک روزانه 2.0 % · ریسک مصرف‌شده 0.5 % · باقی‌مانده 1.5 %. (§42's sentence, its figures in %) |
| push `R29` · `R6` (English only) | the phone | mood Greedy logged - per Q1 the day is over · trade 2 of 2 - the day is over | — |

## 80. The prop firm's ceilings and its challenge — R30, R31, the strip, the sizing cap, the header, «قوانین پراپ» moved (PROP-2, D-672…D-680) — **PROPOSED, for the owner's ruling**

His own words from the brief of 2026-10-21 are marked so; the rest follows §77's pattern and is his to correct. In
`client/features/live-guard/locale/ceiling-fa.ts`, `client/features/prop-challenge/locale/fa.ts`,
`client/features/sizing/locale/fa.ts`, `client/features/day-review/locale/fa.ts`, `client/features/day-rules/locale/fa.ts`
and `client/features/settings/telegram-rules/locale/fa.ts`. **Figures stay Latin** (CLAUDE.md UX rule 5), a percentage
with a space before its sign as he writes it. PROP-1's §77 words are unchanged and moved with their form.

| key | where | English | Farsi |
|---|---|---|---|
| telegram-rules `rules.R30` · `rules.R31` — his words | Settings, Telegram's list | Prop daily drawdown · Prop total drawdown | افت روزانهٔ پراپ · افت کل پراپ |
| ceiling `strip.daily` · `strip.total` — his words | the strip's notices row, after PROP-1's line | Daily drawdown 1.2% of 5% · total drawdown 0.4% of 12% | افت روزانه 1.2 % از 5 % · افت کل 0.4 % از 12 % |
| ceiling `strip.dailyUnknown` — «نامعلوم» his | the same, with a position held over midnight | Daily drawdown unknown | افت روزانه نامعلوم |
| ceiling `strip.hint` | its tooltip | The prop firm’s own ceilings — your own budget fires first. … | سقف‌های خود شرکت پراپ — بودجهٔ خود شما زودتر هشدار می‌دهد. … |
| ceiling `R30.l2` · `l3` · `breach` · `ok` — «نقض» his | R30's sentence, the day and Telegram | Prop daily drawdown reached 60% of its limit: 3.0% of 5%. · … 80% … · BREACHED: … · back to normal: … | افت روزانهٔ پراپ به 60 % حد رسید: 3.0 % از 5 % · … 80 % … · — نقض: … · به حالت عادی برگشت: … |
| ceiling `R30.unknown` | R30, start equity not read | Prop daily drawdown is unknown — a position was open at the broker’s midnight … | افت روزانهٔ پراپ نامعلوم — پوزیشنی در نیمه‌شب بروکر باز بود و اکوئیتی آن لحظه خوانده نشد. |
| ceiling `R30.basis` | R30's quiet row, the frozen start equity | Prop daily drawdown measured from the equity at the broker’s midnight: 9,949.50 USD. | مبنای افت روزانهٔ پراپ، اکوئیتی نیمه‌شب بروکر: 9,949.50 USD |
| ceiling `R31.*` | R31's sentence | as R30's, «total» | as R30's, «افت کل پراپ» |
| ceiling `dailyLimit` · `totalLimit` · `basis.*` · `mode.*` | R15's note | daily drawdown limit 5% (of the equity at the broker’s midnight) · total drawdown limit 12% (of the initial balance) | حد افت روزانه 5 % (از اکوئیتی نیمه‌شب بروکر) · حد افت کل 12 % (از موجودی اولیه) |
| ceiling `settings.*` | «قوانین پراپ», the new boxes | Max daily drawdown (%) · Daily drawdown of · Max total drawdown (%) · Total drawdown of · Challenge phase · Profit target (%) · Min trading days | حداکثر افت روزانه (%) · مبنای افت روزانه · حداکثر افت کل (%) · مبنای افت کل · مرحلهٔ چالش · هدف سود (%) · حداقل روزهای معاملاتی |
| ceiling `settings.*Options` | the choices | the equity at the broker’s midnight · the balance at the start of the broker’s day · the initial balance (static) · the balance peak (trailing) · No challenge · Phase 1 · Phase 2 · Funded | اکوئیتی نیمه‌شب بروکر · بالانس شروع روز · موجودی اولیه (ثابت) · سقف بالانس (شناور) · بدون چالش · مرحلهٔ 1 · مرحلهٔ 2 · فاند شده |
| ceiling `settings.save` · `saved` · `saveError` · `loadError` · `minDaysError` | the form | Save prop rules · Saved. · Not saved — try again. · The prop rules could not be read. · Enter a whole number of days from 1 to 365 — or leave it empty. | ذخیرهٔ قوانین پراپ · ذخیره شد. · ذخیره نشد — دوباره امتحان کنید. · قوانین پراپ خوانده نشد. · تعداد روز را به عدد صحیح از 1 تا 365 وارد کنید — یا خالی بگذارید. |
| day-rules `settings.archived` | the section's account picker | FeneFX-6938 (archived) | FeneFX-6938 (بایگانی) |
| prop-challenge line — his words | the header, under «شروع از» | Phase 1 · target 10% · reached 3.2% · trading days 4 of 5 · total drawdown 0.4% of 12% | مرحلهٔ 1 · هدف 10 % · رسیده 3.2 % · روزهای معاملاتی 4 از 5 · افت کل 0.4 % از 12 % |
| prop-challenge `phase.funded` | the same, funded | Funded | فاند شده |
| prop-challenge `banner` — his words | the header, once breached | Account breached — simulation: no trading until next week | حساب نقض شده — شبیه‌سازی: تا هفتهٔ بعد معامله نه |
| prop-challenge `breachDetail` | beside it | total drawdown, from the closed balance · daily drawdown, broker day 2026-10-27 | افت کل پراپ، از بالانس بسته‌شده · افت روزانهٔ پراپ، روز بروکر 2026-10-27 |
| prop-challenge `hint` | the line's tooltip | Phase change is yours: a new phase is a new login — a new journal account. | تغییر مرحله با شماست: مرحلهٔ تازه یعنی لاگین تازه — یک حساب تازه در ژورنال. |
| sizing `blocked.daily-dd-full` · `total-dd-full` | the sizing panel and «افزودن بعدی» | An entry is not possible within the prop daily drawdown. · … total drawdown. | ورود با سقف افت روزانهٔ پراپ ممکن نیست · ورود با سقف افت کل پراپ ممکن نیست |
| sizing `bindingCap*` · `capName` · `capUnknown` | the same, the cap that binds | Binding cap: prop daily drawdown — 250.00 USD left — at most 0.25 lot · Not capped by the prop daily drawdown: its room is unknown. | سقف حاکم: افت روزانهٔ پراپ — 250.00 USD جا — حداکثر 0.25 لات · سقف افت روزانهٔ پراپ نامعلوم — حجم با آن محدود نشد. |
| day-review `ceiling*` | the review's risk block (facts v8) | Prop ceilings: daily drawdown 5% · most 510.00 · total drawdown 12% · most 750.00 · daily drawdown BREACHED | سقف‌های پراپ: افت روزانه 5 % · بیشترین 510.00 · افت کل 12 % · بیشترین 750.00 · افت روزانهٔ پراپ — نقض |
| push `R30` · `R31` (English only) | the phone | prop daily drawdown at 60% of its limit - 300.00 USD of 500.00 USD · … BREACHED … | — |

## 81. A plan's entry type, a missed setup, his exit reason, «پایان روز» (GREEN-3, D-682…D-689) — **PROPOSED, for the owner's ruling**

His own words from the brief of 2026-10-21 and from JOURNAL_REVIEW_FENEFX_96938 are marked so; the rest is his to
correct. In `shared/card-revisions/labels.ts` (the chips' words, shared with the card history),
`client/features/entry-type/locale/fa.ts`, `client/features/exit-why/locale/fa.ts`, `client/features/missed-plan/locale/fa.ts`,
`client/features/day-end/locale/fa.ts`, `client/features/day-review/close/locale/fa.ts`, `client/features/sizing/locale/fa.ts`,
`client/features/day-rules/locale/fa.ts`, `client/features/accounts/locale/fa.ts` and `client/features/live-guard/locale/fa.ts`.
**Figures stay Latin** (CLAUDE.md UX rule 5): the brief's «۰.۵R» is written 0.5R in the default warning, and «۲ — ۱ به هدف» is drawn 2 — 1 به هدف.

| key | where | English | Farsi |
|---|---|---|---|
| labels `entry_type` | the plan form's and the sizing panel's chips, the card's history | SP2L E1 · SP2L E2 · First touch · Second entry (L2/H2) · Breakout pullback · Break & test · Failed breakout · Other | SP2L E1 · SP2L E2 · تاچ اول · ورود دوم (L2/H2) · پولبک بعد از شکست · شکست و تست · شکست ناموفق · دیگر |
| labels `fields.entry_type` · entry-type `label` · `fromPlan` | the chips' heading, the card's line, a trade's line | Entry type · Entry (its plan) | نوع ورود · ورود (از پلن) |
| labels `exit_why` | the result form's chips, the card's line, the review | Target · Stop · Break-even stop · Partial · Rule signal · Time stop · News · Fear · Other | حد سود · حد ضرر · سر به سر · بخشی · سیگنال قانون · توقف زمانی · خبر · ترس · دیگر |
| labels `fields.exit_why` · exit-why `label` | the history, the chips' heading | Exit reason (mine) · Why it closed | دلیل خروج (من) · دلیل خروج |
| missed-plan `mark` — his words | the open plan's actions | Missed | از دست رفت |
| missed-plan `missed` · `undo` | the plan's line once marked | Missed at 10:35. · Undo | ساعت 10:35 از دست رفت. · برگرداندن |
| missed-plan `verdict.*` — «نامعلوم» his | the same line | Would have reached its target · Would have hit its stop · Neither — not filled, or no level touched by the day’s end · Unknown — one bar held both | به هدف می‌رسید · به استاپ می‌خورد · هیچ‌کدام — تا پایان روز پر نشد یا به سطحی نرسید · نامعلوم — هر دو در یک کندل |
| missed-plan `unread` | the same, no verdict yet | Not read yet | هنوز خوانده نشده |
| labels `plan_closure.MISSED` — his words | the plan's history, «وضعیت پلن» | Missed | از دست رفت |
| sizing `gates.dayEnded` — his words | the sizing panel, a ✖ row | ✖ The day is over — ended with «پایان روز» | ✖ روز تمام شده |
| sizing `gates.missedUrge` — his words | the sizing panel, a ⚠ row for 60 min | ⚠ After a missed setup — an urge to make it back? | ⚠ بعد از ستاپ از دست‌رفته — حس جبران؟ |
| day-rules default `first_touch_warning` — his words | the sizing panel, a ⚠ row on «تاچ اول» | (his text) | تاچ اول — دو برندهٔ تاچ اول هر دو زیر 0.5R بودند |
| day-rules `settings.firstTouch*` · `missedUrge*` | Settings → «حساب» → «قوانین روز» | The «first touch» warning · Minutes of «an urge to make it back?» after a missed setup · hints · errors | هشدار ورود «تاچ اول» · دقیقه‌های «حس جبران؟» بعد از ستاپ از دست‌رفته · … |
| day-end `end` · `title` · `save` — his words | the guard strip's button, the dialog | End the day | پایان روز |
| day-end `intro` — his review's words | the dialog | Ending the day is a decision, not something that happens. Why? | پایان روز، تصمیم است نه اتفاق. چرا؟ |
| day-end `reasons.*` | the dialog's chips | Two trades · Mood rule · Time · Urge after a missed setup · Budget · My decision | دو معامله · قانون حال · ساعت · حس جبرانِ ستاپ از دست‌رفته · بودجه · تصمیم خودم |
| day-end `note` | the dialog's one line | One line (optional) | یک خط (اختیاری) |
| day-end `ended` · `undo` | the strip once ended | Day ended — Two trades · Undo | روز تمام شد — دو معامله · برگرداندن |
| day-end `review` · `notEnded` | the review's «پایان روز» row | Day ended by him at 15:10 — Two trades · Not ended with «پایان روز» | روز را ساعت 15:10 تمام کرد — دو معامله · با «پایان روز» تمام نشد |
| review-close `missed*` — the brief's line | the review, facts v9 | Missed setups: 2 — 1 to target, 1 unknown | ستاپ‌های از دست‌رفته: 2 — 1 به هدف، 1 نامعلوم |
| review-close `exits` · `byRule` · `emotional` — the brief's two | the same | Exits: Fear ×1 · by rule 3/5 · emotional 1/5 | خروج‌ها: ترس ×1 · خروج طبق قانون 3/5 · خروج احساسی 1/5 |
| live-guard `missing.exit` | R17's sentence | exit reason | دلیل خروج |
| accounts `deleteAccount.dayEnds` | the account's delete confirmation | It also deletes 2 ended days. | این کار 2 «پایان روز» را هم حذف می‌کند. |
| push `R17` (English only) | the phone | XAUUSD 10:28 still to do - exit reason | — |

## 82. Sending a plan to MetaTrader, its status, «از پلن / دستی», yesterday's open plans (EXEC-1, PLAN-SWEEP, D-695…D-712) — **APPROVED by the owner, 2026-10-23** (EXEC-1's plan dialog: approving the plan approved §82 as proposed) — **except Q1 and Q2 at the end, which changed after the plan and are PROPOSED, for his ruling**

The spec's own words (HAMRAH_PLAN_EXECUTOR_SPEC §4, §5) and the PLAN-SWEEP brief's are marked so; the rest is his to
correct. In `client/features/plan-executor/locale/fa.ts`, `client/features/plan-sweep/locale/fa.ts`,
`client/features/cards/kinds/trade/stamps/locale/fa.ts`, `client/features/day-review/locale/fa.ts` and
`client/features/accounts/locale/fa.ts`. **Figures stay Latin** (CLAUDE.md UX rule 5). Times on the executor's lines are
the broker's clock, and say so («بروکر»): the request and the EA both work on it.

| key | where | English | Farsi |
|---|---|---|---|
| executor `send` — the spec's | an open #plan, beside «از دست رفت», only while the switch is on | Send to MetaTrader | ارسال به متاتریدر |
| `dialogTitle` · `confirm` · `cancel` | the confirm dialog | Send a pending order to MetaTrader · Send · Cancel | ارسال سفارش معلق به متاتریدر · ارسال · انصراف |
| `rows.*` | the dialog's numbers | Entry · Stop · Target · Lots · Risk · R:R · Expires (at 12:52 broker time) | ورود · حد ضرر · حد سود · حجم · ریسک · R:R · انقضا (ساعت 12:52 بروکر) |
| `blocked` | under the rows while one is ✖ | Nothing is sent while a row is ✖ — the plan stays saved. | با ✖ چیزی فرستاده نمی‌شود — پلن ذخیره است. |
| `gates` S1 | the first row | ✓ The plan is complete · ✖ not complete: target, lots · ✖ stop/target on the wrong side · ✖ from 2026-10-21, not today · ✖ not open | ✓ پلن کامل است · ✖ پلن کامل نیست: حد سود، حجم · ✖ حد ضرر/حد سود سمت اشتباه ورود است · ✖ این پلن مال 2026-10-21 است، نه امروز · ✖ این پلن باز نیست |
| S2 | R:R | ✓ R:R 2.00 — the setup’s minimum is 2.00 · ✖ R:R 1.40 is below the setup’s minimum 2.00 · ✓ no minimum is set | ✓ R:R 2.00 — حداقل ستاپ 2.00 · ✖ R:R 1.40 کمتر از حداقل 2.00 (ستاپ) · ✓ حداقل تنظیم نشده |
| S3 | the per-trade risk | ✓ Risk within the per-trade cap · ✖ above it · ✖ The exit cost is not known · ✖ no price definition | ✓ ریسک … در سقف هر معامله … · ✖ ریسک پلن … بیشتر از سقف هر معامله … · ✖ هزینهٔ خروج نامعلوم · ✖ این نماد اینجا تعریف قیمت ندارد |
| S4 | the day’s budget | ✓ The day’s budget has room · ✖ less than the plan’s risk · ✖ not known · ✖ The daily loss limit is reached | ✓ جای بودجهٔ روز … برای … · ✖ جای بودجهٔ روز … کمتر از ریسک پلن … · ✖ بودجهٔ روز نامعلوم · ✖ حد ضرر روزانه پر شده |
| S5 | the prop rooms | Prop open risk · Prop daily drawdown · Prop total drawdown: room less than the plan’s risk | ریسک باز پراپ · افت روزانهٔ پراپ · افت کل پراپ: جای …، کمتر از ریسک پلن … |
| S6 | the day’s rules | ✖ The day is ended · ✖ The mood gate is closed (Q1) · ✖ Trade 2 of 2 — today’s limit is reached · ✖ The window after a loss runs until 12:15 broker time · ✖ Outside your allowed hours · ✖ Less than 15 minutes to the end of the trading day | ✖ روز تمام شده · ✖ قفل حال (Q1: …) · ✖ معاملهٔ 2 از 2 — سقف امروز پر است · ✖ پنجرهٔ پس از زیان تا ساعت 12:15 بروکر · ✖ بیرون از ساعت مجاز · ✖ کمتر از 15 دقیقه تا پایان روز معاملاتی |
| S7 | one live order | ✖ This plan already has a live order · ✖ The other alternative of this scenario has a live order | ✖ این پلن سفارش زنده دارد · ✖ گزینهٔ دیگر این سناریو سفارش زنده دارد |
| S8 — «اجراکننده در متاتریدر روشن نیست» the spec's | the guard and the EA | ✓ The executor is running (DRY_RUN, 1.00) · ✖ The guard is not reading this account · ✖ The executor is not running in MetaTrader · ✖ switched off · ✖ another account is open | ✓ اجراکننده روشن است (DRY_RUN، 1.00) · ✖ نگهبان این حساب را نمی‌خواند · ✖ اجراکننده در متاتریدر روشن نیست · ✖ اجراکننده در متاتریدر خاموش است · ✖ حساب دیگری در متاتریدر باز است |
| S9 | the switch | ✖ Plan execution from the journal is off · ✖ No token is set · ✖ no MetaTrader login | ✖ اجرای پلن از ژورنال خاموش است · ✖ توکن تنظیم نشده · ✖ این حساب لاگین متاتریدر ندارد |
| `status.*` — «در انتظار پر شدن» «رد شد» «پر شد» «منقضی شد» the spec's | the plan's line | Sent — waiting for the executor · DRY_RUN: it would have been placed — nothing is in MetaTrader · Waiting to fill · until 12:52 broker time · Refused: … · Removed · Expired · Filled | فرستاده شد — منتظر اجراکننده · آزمایشی: گذاشته می‌شد — چیزی در متاتریدر نیست · در انتظار پر شدن · تا 12:52 بروکر · رد شد: … · برداشته شد · منقضی شد · پر شد |
| `cancelled` · `reasons.*` — «لغو شد: قانون Q1» the spec's | the same line | Cancel sent: by you · the plan closed · daily loss limit · the day’s trade limit · rule Q1 · the day’s budget · end of day | لغو شد: به دستور شما · پلن بسته شد · حد ضرر روزانه · سقف معاملات روز · قانون Q1 · بودجهٔ روز · پایان روز |
| `cancelOrder` — the spec's · `cancelRefused` | the line while live | Cancel order · The cancel was refused: … | لغو سفارش · لغو رد شد: … |
| `refusals.*` — «نزدیک‌تر از حد مجاز به قیمت» the spec's | after «رد شد:» | the 18 codes of spec §4.2 | فایل درخواست خراب بود · توکن نادرست · حساب دیگری در متاتریدر باز است · درخواست دیر رسید · شناسهٔ تکراری · نماد در متاتریدر نیست · حد ضرر ندارد · حد سود ندارد · حد ضرر سمت اشتباه · حد سود سمت اشتباه · نزدیک‌تر از حد مجاز به قیمت · حجم نامعتبر · حجم بیش از سقف اجراکننده · ریسک بیش از سقف اجراکننده · سفارش‌های معلق به سقف رسیده · زمان انقضا نامعتبر · اجراکننده خاموش است · بروکر نپذیرفت (کد 10016) |
| `settings.*` — «اجرای پلن از ژورنال» the spec's | Settings → «حساب» → «اجرای پلن» | Plan execution from the journal · Executor: DRY_RUN · on · version 1.00 · 8 s ago · Token shared with the executor · A token is set (…wxyz) · Yesterday’s open plans: Ask me / Withdraw automatically / Mark them missed automatically | اجرای پلن از ژورنال · اجراکننده: DRY_RUN · روشن · نسخه 1.00 · 8 ثانیه پیش · توکن مشترک با اجراکننده · توکن تنظیم شده (…wxyz) · پلن‌های باز دیروز: بپرس / خودکار کنار بگذار / خودکار از دست رفته |
| stamps `entrySource.*` — the spec's | a #trade's stamp line | from plan · manual | از پلن · دستی |
| day-review `entries` · `entriesLine` — the spec's | the review, facts v10 | Entries: from a plan: 2 of 2 · manual: 0 | ورودها: ورود از پلن: 2 از 2 · دستی: 0 |
| day-review `sweep` · `sweepLine` | the review of the plan's own day | Yesterday’s plans: 1 withdrawn · 1 missed | پلن‌های دیروز: 1 کنار گذاشته · 1 از دست رفته |
| sweep `title` · `chip` — the brief's | the dialog, the header chip | Yesterday’s open plans · 2 of yesterday’s plans | پلن‌های باز دیروز · 2 پلن دیروز |
| sweep `intro` | the dialog | A plan belongs to its day. Decide each one before today starts — none of them can be sent to MetaTrader today. | پلن مال روز خودش است. پیش از شروع امروز تکلیف هر کدام را روشن کنید — هیچ‌کدام امروز به متاتریدر فرستاده نمی‌شود. |
| sweep `choices.*` — the brief's, «نگه دار» reworded (Q2) | each plan's chips | Withdraw · Missed · Keep open (today only — not sendable) | کنار گذاشتن · از دست رفت · نگه دار (فقط امروز — بدون ارسال) |
| sweep `save` · `later` | the footer | Save · Decide later | ثبت · بعداً |
| sweep `auto.*` — the brief's | a plan the AUTO mode decided | Withdrawn automatically — Settings · Marked missed automatically — Settings | خودکار کنار گذاشته شد — تنظیمات · خودکار از دست رفته ثبت شد — تنظیمات |
| accounts `executorOrders` · `liveOrders` | the account's delete confirmation | It also deletes the record of 3 orders sent from a plan. · 1 pending order sent from a plan may still be waiting in MetaTrader. The account is not deleted while it is — press «Cancel order» on its plan first. | این کار سابقهٔ 3 سفارشِ فرستاده از پلن را هم حذف می‌کند. · 1 سفارش معلق فرستاده از پلن شاید هنوز در متاتریدر منتظر باشد. تا وقتی هست حساب حذف نمی‌شود — اول روی پلنش «لغو سفارش» را بزنید. |

**Q1 — «برداشته شد» for REMOVED.** The spec names no word for an order the EA removed without a cancel of the journal's
(its own expiry fallback, KILL): «برداشته شد» is proposed; with a cancel the line says «لغو شد: …» instead.
**Q2 — «نگه دار».** The brief's «نگه دار» keeps a plan open for today; S1 never sends a plan from before today (owner's
addition (a)), so the chip says «(فقط امروز — بدون ارسال)» and does not promise a send (scope-warden's condition 11).

## 83. The simulator: its window, its transport bar, its account type (SIM-1, D-734…D-738) — **PROPOSED, for the owner's ruling**

«همراه — شبیه‌ساز» is the brief's; the rest is his to correct. In `client/features/sim/locale/fa.ts`, the account form's
type list (`client/features/accounts/AccountForm.tsx`) and the SIM page's clock (`server/sim/browser-clock.ts`). Shown only
in the simulator's journal — his own never shows any of it. **Figures stay Latin** (CLAUDE.md UX rule 5); the bar's time
is the broker's clock, and says so («ساعت بروکر»).

| key | where | English | Farsi |
|---|---|---|---|
| `windowTitle` — the brief's | the browser tab of the simulator's window | hamrah — simulator | همراه — شبیه‌ساز |
| `name` | the chip at the start of the transport bar | Simulator | شبیه‌ساز |
| `bar` · `clock` | the bar's and the clock's names (read aloud) | Simulator clock · Broker time | ساعت شبیه‌ساز · ساعت بروکر |
| `play` · `pause` | the bar's first button | Play · Pause | پخش · توقف |
| `speed` | the speed chips 1× · 5× · 30× | Speed | سرعت |
| `step` · `nextDay` | the bar's buttons | One bar · Next day | یک کندل · روز بعد |
| `hideDates` | the bar's last button — then the clock shows the weekday and the time only | Hide dates | پنهان کردن تاریخ |
| `weekdays.*` | the clock | Sunday … Saturday | یکشنبه · دوشنبه · سه‌شنبه · چهارشنبه · پنجشنبه · جمعه · شنبه |
| `replayDown` | under the bar when the replay does not answer | The replay is not answering — start the simulator with pnpm sim. | شبیه‌ساز جواب نمی‌دهد — آن را با pnpm sim راه‌اندازی کنید. |
| the SIM page's clock, refused | the whole page, before the app loads (so both languages, one line) | The simulator’s clock did not answer (502) — start it with pnpm sim. | ساعت شبیه‌ساز جواب نداد (502) — آن را با pnpm sim راه‌اندازی کنید. |
| account type `SIM` | the account form's type list and the account's row — the only type the simulator offers | Sim | Sim |

**Q1 — «Sim», Latin.** R4 keeps the account types Latin in both languages (Demo / Live / Prop); «Sim» extends it (his
answer to the SIM-1 plan, 2026-10-23). The window's title and the bar still say «شبیه‌ساز».
**Q2 — «یک کندل» for one M1 bar.** As he says it of the chart; «یک دقیقه» would say the time, not the bar.

## 84. The simulator's quote, beside its clock (SIM-2 item 00, owner's first run F5, D-743) — **PROPOSED, for the owner's ruling**

One new line in `client/features/sim/locale/{en,fa}.ts`, shown only in the simulator's transport bar. The pulsing dot
that says the clock plays has no words (the play / pause button already says which).

| key | where | English | Farsi |
|---|---|---|---|
| `quote` | the transport bar, after the clock: the played symbol, then its quote at the played minute | XAUUSD Bid 4093.73 · Ask 4094.13 | XAUUSD Bid 4093.73 · Ask 4094.13 |

**Q1 — `Bid` and `Ask` Latin in both languages**, as §56's ruling for the calculator's line («متاتریدر: Bid … · Ask …»).

## 85. The simulator's manual trade and its slippage (SIM-2b, D-748, D-749) — **PROPOSED, for the owner's ruling**

In `client/features/sim/locale/{en,fa}.ts`, shown only in the simulator's transport bar. Figures stay Latin (UX rule 5).
A refusal's reason is the replay's own sentence (English, as a terminal's journal line is); the line around it is the
copy layer's.

| key | where | English | Farsi |
|---|---|---|---|
| `slippage` | the transport bar, after the quote — every simulated fill and exit moves by it against him (SIM-F6) | Slippage 0 pt | لغزش 0 پوینت |
| `manual.open` | the bar's button that unfolds the control | Manual trade | معاملهٔ دستی |
| `manual.lots` · `manual.sl` · `manual.tp` | the three boxes (their names read aloud, and their placeholders) | Lots · Stop · Target | حجم · حد ضرر · حد سود |
| `manual.buy` · `manual.sell` | the two buttons | Buy · Sell | خرید · فروش |
| `manual.close` | folds the control away | Close | بستن |
| `manual.opened` | after a trade: the side, the lots, the price it opened at | Buy 0.01 at 2900.16 | خرید 0.01 در 2900.16 |
| `manual.refused` | the replay refused it, and why | Refused: the stop is on the wrong side of the price | رد شد: … |
| `manual.bad` | a box that does not read at the symbol's digits | Stop is not a number at this symbol’s digits | حد ضرر با رقم‌های این نماد عدد درستی نیست |
| `manual.replayDown` | the replay did not answer | the replay is not answering | شبیه‌ساز جواب نمی‌دهد |

**Q1 — «معاملهٔ دستی»**, the brief's own word, and «دستی» as the trade card already says it of a trade not from a plan.
**Q2 — «لغزش … پوینت»** for slippage in points; «پیپ» would be a different unit on gold.

## 86. The simulator inside his journal's window (SIM-3, D-750 … D-760) — **APPROVED** (owner's rulings 2026-10-27, Q1–Q8 below)

In `client/features/sim-switch/locale/{en,fa}.ts`: the switch on every toolbar of his journal, the simulator's band and its
settings. One reworded line in `client/features/sim/locale/{en,fa}.ts`. Figures stay Latin (UX rule 5). A refusal's lines are
the launcher's own sentences (English, as a terminal's line is); the line above them is the copy layer's.

**3a — the switch, the band, the settings**

| key | where | English | Farsi |
|---|---|---|---|
| `switchLabel` | the switch's name, read aloud | Which journal | کدام ژورنال |
| `work` · `sim` | the switch's two chips, on every toolbar and in the band | Work · Simulator | کار · شبیه‌ساز |
| `title` | the band's name, in the practice colour | Simulator | شبیه‌ساز |
| `frameTitle` | the framed journal, read aloud | The simulator’s journal | ژورنال شبیه‌ساز |
| `settings` | the band's button that unfolds the settings | Settings | تنظیمات |
| `starting` | while the engine starts | Starting the simulator… | در حال راه‌اندازی شبیه‌ساز… |
| `stopped` · `start` | the engine is off (150 s after the window fell silent), and its button | The simulator is off. · Start | شبیه‌ساز خاموش است. · روشن کردن |
| `refused` · `retry` | above the launcher's sentences, and its button | The simulator did not start: · Try again | شبیه‌ساز راه نیفتاد: · دوباره |
| `unreachable` | his own server did not answer | Your journal’s server did not answer. | سرور ژورنال جواب نداد. |
| `form.title` | the settings, read aloud | Simulator settings | تنظیمات شبیه‌ساز |
| `form.bars` · `form.pick` | the bar file's field, and Windows' file dialog | Bar file (MetaTrader M1 export) · Choose file… | فایل کندل‌ها (خروجی M1 متاتریدر) · انتخاب فایل… |
| `form.barsMissing` | under the field, when no file is at the path | There is no file at this path. | در این مسیر فایلی نیست. |
| `form.offset` · `form.winter` · `form.summer` | the broker's clock and its two choices | Broker clock · UTC+2 — winter · UTC+3 — summer | ساعت بروکر · UTC+2 — زمستان · UTC+3 — تابستان |
| `form.other` | a value in the file that is neither | 150 min from UTC | 150 دقیقه از UTC |
| `form.dst` | under the choice | FeneFX moves from UTC+3 to UTC+2 on the last Sunday of October. Choose the clock of the day you play. | ساعت FeneFX در آخرین یکشنبهٔ اکتبر از UTC+3 به UTC+2 می‌رود. ساعتِ روزی را که بازی می‌کنید انتخاب کنید. |
| `form.account` | under the fields (F2: no field for it) | The practice account is made for you on the first start. | حساب تمرینی در اولین راه‌اندازی خودکار ساخته می‌شود. |
| `form.save` · `form.saved` · `form.close` | the form's buttons and its answer | Save · Saved. A running simulator restarts on it. · Close | ذخیره · ذخیره شد. شبیه‌سازِ روشن با آن دوباره راه می‌افتد. · بستن |
| `replayDown` (§83, reworded) | the transport bar, when the replay does not answer — no terminal any more | The replay is not answering — switch to Work and back to the Simulator. | شبیه‌ساز جواب نمی‌دهد — به «کار» بروید و دوباره به «شبیه‌ساز» برگردید. |

**Q1 — «کار | شبیه‌ساز»**, the brief's own two words, as the switch. **Ruled: yes.**
**Q2 — «راه نیفتاد»** for a start that was refused, as he would say it of the terminal; «اجرا نشد» is the alternative. **Ruled: «راه نیفتاد».**
**Q3 — the DST note names FeneFX**: it is the one broker the simulator's default file comes from. A second broker's file would need its own sentence (C4). **Ruled: yes — one broker for now.**

**3b — the day picker and the packs**

| key | where | English | Farsi |
|---|---|---|---|
| `day.open` · `day.title` | the band's button, and the picker read aloud | Day to play | روز بازی |
| `day.hidden` | the band, in place of the day, on a random day | Date hidden | تاریخ پنهان |
| `day.earlier` · `day.later` | the month's ‹ and ›, read aloud | Earlier month · Later month | ماه قبل · ماه بعد |
| `day.random` | the one-press button | Random day, date hidden | روز تصادفی با تاریخ پنهان |
| `day.reading` · `day.unread` | while the replay reads the bar file, and when it cannot | Reading the bar file… · The bar file could not be read: | در حال خواندن فایل کندل‌ها… · فایل کندل‌ها خوانده نشد: |
| `day.packs` | above the packs | Packs | بسته‌ها |
| `day.packNames` | the four built-in packs (his own carry their own name) | Trend days · Range days · News days · My red days | روزهای ترند · روزهای رنج · روزهای خبری · روزهای قرمز من |
| `day.notInFile` | a pack's day the bar file does not hold (its tooltip; the chip is disabled) | not in the bar file | در فایل کندل‌ها نیست |
| `day.empty` | an empty pack | No days yet — add them under Settings → Packs. | هنوز روزی ندارد — در تنظیمات ← بسته‌ها اضافه کنید. |
| `form.packs` · `form.packsHint` | the packs' JSON field in the settings, and its hint | Packs (JSON) · Each pack: an id, its days as YYYY-MM-DD, and a name for one of your own. | بسته‌ها (JSON) · هر بسته: یک شناسه، روزهایش به شکل YYYY-MM-DD، و برای بستهٔ خودتان یک نام. |
| `form.packsSave` · `form.packsSaved` | its button and its answer | Save packs · Packs saved. | ذخیرهٔ بسته‌ها · بسته‌ها ذخیره شد. |

**Q4 — «روزهای ترند / رنج / خبری / قرمز من»** are the brief's own four names. **Ruled: yes.** **Q5 — «بسته‌ها»** for the brief's "scenario packs"; «سناریوها» is the alternative. **Ruled: «بسته‌ها».**
**Q6 — a random day hides its date in the band and the transport bar only.** The framed journal's day tabs, calendar and address still name it (D-754). Hiding those too is a change through his journal's own components — say if you want it, as its own item. **Ruled 2026-10-27: yes, as SIM-3d** — and `form.packs` as a JSON field goes too, replaced there by a list per pack.

**3c — the transport bar's progress, and the session result** (`client/features/sim/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `progress` | the day's progress bar, read aloud | Day 01:00 → 23:59 | روز از 01:00 تا 23:59 |
| `result.open` | the transport bar's button | Day result | نتیجهٔ روز |
| `result.title` · `result.tag` | the result's title, and its tag | Day result · Simulator | نتیجهٔ روز · شبیه‌ساز |
| `result.loading` · `result.failed` | while it is read, and when it cannot be | Reading the day… · The result could not be read: … | در حال خواندن روز… · نتیجه خوانده نشد: … |
| `result.nextDay` · `result.close` | its two buttons | Next day · Close | روز بعد · بستن |

The result's rows are the daily review's own (§59), unchanged. **Q7 — «جلسه»** for the played session; «روز» is the alternative, but «نتیجهٔ روز» is already the button's. **Ruled: «روز»** — the whole app says «روز» and the button is «نتیجهٔ روز»: one word for one thing (the rows above are as ruled). The keys (Space, the forward arrow, Shift with it) have no words of their own.

**3d — the veiled day, and the packs as lists** (owner's ruling 2026-10-27; `client/features/sim/locale`, `client/features/sim-switch/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `playedDay` | the one day tab of a random day (with its weekday), and the month header's place | Played day · Thursday | روز بازی · پنجشنبه |
| `form.packs` · `form.packsHint` | the settings' packs, replacing «بسته‌ها (JSON)» and its hint | Packs · Add a day from the bar file’s calendar; × takes it out. | بسته‌ها · روزی را از تقویم فایل کندل‌ها اضافه کنید؛ × آن را برمی‌دارد. |
| `form.packsAdd` | a pack's button, opening the file's month | + Day | + روز |
| `form.packsRemove` | a day's ×, read aloud | Remove 2026-10-14 | برداشتن 2026-10-14 |

`form.packsSave` is gone: every press is saved. The result's date line, once «پایان روز» is pressed, is the date itself (`2025-03-13 · 23 اسفند`) and has no words. **Q8 — «روز بازی»** for the tab, the picker's own name (§86 3b), so the two read as one thing; «روز پنهان» is the alternative. **Ruled: «روز بازی».**

**Ruled with §86 (2026-10-27), not yet built — SIM item 00 of the next session:** while a random day is played, card timestamps and the alerts list show HH:MM only; the exports (`trades.csv`, `mode=SIM`) and the day-review page stay as they are — data, and the review opens after the date is revealed.

## 87. The first live day's four findings (WRAP-3-LIVE, D-761 … D-764) — **APPROVED (2026-10-27)**: with the session's plan, and the four *proposed* rows by the owner's ruling — 10017 reworded «… غیرفعال است» so it does not read like 10018's «بازار بسته است»; 10018, 10019, 10025 as proposed

Figures stay Latin (UX rule 5). Rows marked *brief* are the owner's own words in the WRAP-3-LIVE brief.

**Item 1 — the terminal's own refusals** (`client/features/plan-executor/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `gates.algoOff` | the send dialog's S8 row, before the press, when the terminal's «Algo Trading» is off (or the EA does not say) | ✖ Algo Trading is off in MetaTrader (Ctrl+E) | ✖ الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) — *brief* |
| `terminalRefusals.10027` | a refused order's line, retcode 10027 (in place of «بروکر نپذیرفت») | Algo Trading is off in MetaTrader (Ctrl+E) | الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) — *brief* |
| `terminalRefusals.10017` | retcode 10017, trade disabled | Trading is disabled on this account in MetaTrader | معامله روی این حساب در متاتریدر غیرفعال است — *owner, 2026-10-27* (was «… بسته است») |
| `terminalRefusals.10018` | retcode 10018, market closed | The market is closed | بازار بسته است — *approved as proposed* |
| `terminalRefusals.10019` | retcode 10019, no money | Not enough margin | مارجین کافی نیست — *approved as proposed* |
| `terminalRefusals.10025` | retcode 10025, no changes | There was nothing to change | تغییری برای ثبت نبود — *approved as proposed* |

Every other retcode keeps «بروکر نپذیرفت (کد N)»; the five above keep « (کد N)» after their sentence.

**Item 2 — local time beside broker time** (`client/features/settings`, `client/features/news-day`)

| key | where | English | Farsi |
|---|---|---|---|
| `localClock.label` | Settings, the one choice (on by default) | Show local time | نمایش ساعت محلی — *brief* |
| `planLine` | the news line | 15:30 broker · 16:00 Tehran · in 8 min | 15:30 بروکر · 16:00 تهران · 8 دقیقه دیگر — *brief* |
| `inWindow` | the news line, inside a release's flat window | in the window | در پنجره — *brief* |
| `zone` | the local clock's name: Tehran for Asia/Tehran, «local» for any other zone | Tehran · local | تهران · محلی |
| `localTip` | a broker stamp's tooltip (cards, the guard strip) | 16:00 Tehran | 16:00 تهران |

## 88. Fewer clicks from analysis to order (PLAN-2, D-765 … D-770) — **APPROVED (2026-10-27)**: as proposed, except two rows the owner reworded — `absent.stale` and `planGates.warnOnly` (his «۱۰» written Latin, UX rule 5)

Figures stay Latin (UX rule 5). Rows marked *brief* are the owner's own words in the PLAN-2 brief.

**Item 1 — «قیمت لحظه‌ای» under the plan's entry** (`client/features/cards/risk/locale/{en,fa}.ts`, `liveEntry`)

| key | where | English | Farsi |
|---|---|---|---|
| `button` | the press under «قیمت ورود» | Live price | قیمت لحظه‌ای — *brief* |
| `age` | beside it, while the box holds the price taken | 2 s ago | 2 ثانیه پیش — *brief* |
| `noSymbol` | the greyed button's tooltip, no symbol yet | Pick the symbol first | اول نماد را انتخاب کنید — *proposed* |
| `noSide` | the same, no side yet | Pick the side first | اول جهت را انتخاب کنید — *proposed* |
| `absent.connector` / `route` | after a press: the connector is not there | MetaTrader is not connected | اتصال به متاتریدر برقرار نیست — *proposed* |
| `absent.terminal` | the connector answers, the terminal does not | The MetaTrader terminal does not answer | ترمینال متاتریدر پاسخ نمی‌دهد — *proposed* |
| `absent.unreadable` | an answer that does not parse | MetaTrader’s answer could not be read | پاسخ متاتریدر خوانا نبود — *proposed* |
| `absent.other-account` | the terminal is on another login | MetaTrader is on another account | متاتریدر روی حساب دیگری است — *proposed* |
| `absent.undefined-symbol` | the account defines no such symbol | This account has not defined this symbol | این حساب مشخصات این نماد را ثبت نکرده است — the price alerts' existing sentence (`refused.unknown-symbol`) |
| `absent.scale` | the definition's decimals differ from the terminal's | This symbol’s decimals differ from MetaTrader’s | رقم‌های اعشار این نماد با متاتریدر یکی نیست — *proposed* |
| `absent.no-price` | no Bid or Ask | MetaTrader has no price for this symbol | متاتریدر برای این نماد قیمتی ندارد — *proposed* |
| `absent.no-clock` | the broker's clock never measured | (price alerts' sentence) | price alerts' approved sentence, unchanged |
| `absent.stale` | the quote is older than 10 s (a closed market) | MetaTrader’s price is more than 10 seconds old | قیمت متاتریدر قدیمی است (بیش از 10 ثانیه — بازار بسته؟) — *owner's wording* |

**Items 2 and 3 — «اصلاح» and the plan form's live rows** (`client/features/plan-executor/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `fix` | beside a ✖ row of the send dialog that a box of the plan can fix | Fix | اصلاح — *brief* |
| `planGates.notJudged` | the plan form, when the guard has not judged the day (S3–S6 folded into this line) | The guard is not reading this account right now — the day’s rules are checked when you send. | نگهبان این حساب را همین حالا نمی‌سنجد؛ قانون‌های روز هنگام ارسال سنجیده می‌شوند. — *proposed* |
| `planGates.warnOnly` | the plan form, under its rows when one is ✖ | ✖ only warns here: the plan saves; sending stays shut until the row is ✓. | اینجا ✖ فقط هشدار است — پلن ذخیره می‌شود، ارسال نه. — *owner's wording* |
| `planGates.lotsAtCap` | beside the risk, under a ✖ S3 (D-770) | 0.05 lot keeps within the cap. | با 0.05 لات زیر سقف می‌ماند. — *proposed* |

The rows themselves reuse §82's approved S1–S6 sentences, word for word: the form and the dialog say one thing.


## 89. Alive for tomorrow, the survival risk, the setup lock, rule consistency (SURVIVE-1, D-777 … D-784) — **PROPOSED, for the owner's ruling**

Figures stay Latin (UX rule 5), a percentage with a space before its sign. Rows marked *brief* are the owner's own words in the SURVIVE-1 brief (2026-10-27); *proposed* are this session's.

**The strip and the sizing panel** (`client/features/survive/locale/{en,fa}.ts`, `tomorrow.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `question` | the strip's notices row, first; the sizing panel's row | Trade tomorrow? | فردا معامله می‌کنم؟ — *brief* |
| `yes` | the worst case inside every limit | yes | بله — *brief* |
| `atRisk` | past level 2 of a limit | at risk: {limit} reaches {x} % | در خطر: {limit} به {x} % می‌رسد — *brief* |
| `no` | the worst case breaches a limit | no: {limit} is breached | نه: {limit} نقض می‌شود — *brief* |
| `unknown.no-stop` | a position has no stop | unknown — a position has no stop | نامشخص — پوزیشنی بدون حد ضرر — «نامشخص» *brief*, the rest *proposed* |
| `unknown.unpriced` / `exit-cost` / `basis` / `room` | the other four reasons | … | نامشخص — نمادی که ژورنال قیمتش را نمی‌داند / هزینهٔ بستن پوزیشن معلوم نیست / اکوئیتی شروع روز خوانده نشد / جای باقی‌ماندهٔ سقف پراپ سنجیده نشد — *proposed* |
| `limit.own-daily` / `prop-daily` / `prop-total` | the limit named | your daily loss limit / the prop’s daily drawdown / the prop’s total drawdown | حد ضرر روزانهٔ خودت / افت روزانهٔ پراپ / افت کل پراپ — the last two §80's |
| `lastChance` | after the line, no second chance and R31 at 60 % | breach = account over, no second chance | نقض = پایان حساب، بدون شانس دوم — *brief* |
| `hint` | the line's tooltip | If every open stop is hit now: … It only warns. | اگر همین حالا همهٔ حد ضررهای باز بخورد: حد روزانهٔ خودت، و دو سقف پراپ. فقط هشدار می‌دهد. — *proposed* |
| `rules.strip` | the strip, muted, while a finding is open | Rules: {n} inconsistent | قوانین: {n} ناسازگاری — *brief* |
| `survival.label` | the sizing panel's R32 row | Survival risk 0.73 % (worst drawdown 11R × 1.5 in 12 %) | ریسک بقا 0.73 % (بدترین افت 11R × 1.5 در 12 %) — *brief* |
| `survival.capName` | «سقف حاکم: …» when R32 binds (`sizing/locale`) | survival risk | سقف ریسک بقا — *brief* |
| `setupOutside` | the sizing panel's and the plan form's ⚠ row | Setup is not on this account’s list | ستاپ خارج از فهرست این حساب — *brief* |

**Settings → «حساب»** (`rules.*`, `settings.*`, `survival.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `rules.title` | the banner's heading | Rule consistency | سازگاری قوانین — *brief* |
| `rules.clean` | no finding | Your rules and the prop’s agree. | قوانین خودت و پراپ با هم سازگارند. — *proposed* |
| `rules.finding.a` | (a) | Prop rules incomplete — R30/R31 are silent | قوانین پراپ ناقص — R30/R31 ساکت‌اند — *brief* |
| `rules.finding.b-loss` / `b-budget` | (b), split by which cap | Your daily loss cap / daily risk budget is not tighter than the prop’s | سقف ضرر روزانهٔ خودت / بودجهٔ ریسک روزانهٔ خودت از سقف پراپ تنگ‌تر نیست — the brief's «سقف خودت از سقف پراپ تنگ‌تر نیست», naming which |
| `rules.finding.c` | (c) | Risk per trade above the survival risk | ریسک هر معامله بالاتر از ریسک بقا — *brief* |
| `rules.finding.d` | (d) | A full pyramid goes past the prop’s floating limit | پیرامید کامل از ریسک شناور پراپ رد می‌شود — *brief* |
| `rules.finding.e` | (e) | Broker day end is empty — … | پایان روز بروکر خالی — پوزیشن شبانه و مبنای افت روزانه نامشخص — *brief* |
| `rules.finding.f` | (f), information | The prop’s total trails while your own halving measures from the balance peak — different bases | افت کل پراپ شناور است و نصف‌شدن خودت از سقف بالانس — مبناها فرق دارند — *proposed* |
| `rules.pair` | a finding's two figures | yours 1 % · prop 0.73 % | خودت 1 % · پراپ 0.73 % — *proposed* |
| `rules.missing` | (a)'s empty fields | empty: daily drawdown, profit target | خالی: افت روزانه، هدف سود — *proposed* |
| `rules.fix` / `inAccountEditor` | the way to the field | Fix / {field} — in the account editor | اصلاح (§88's word) / {field} — در ویرایش حساب — *proposed* |
| `settings.worstDd` | «قوانین پراپ» | Strategy’s worst drawdown (R) | بدترین افت استراتژی (R) — *proposed* |
| `survival.live` | that box's hint, as he types | Survival risk 0.73 % | ریسک بقا 0.73 % — *brief* |
| `settings.safety` | «قوانین پراپ» | Safety factor | ضریب اطمینان — *proposed* |
| `settings.chanceAgain` + options | «قوانین پراپ» | After a total-drawdown breach: No second chance / A second chance | بعد از نقض افت کل: شانس دوم ندارد / شانس دوم دارد — the brief's «شانس دوم: ندارد» |
| `settings.setups` + hint | «قوانین پراپ» | Setups this account trades — none ticked: any setup … | ستاپ‌های این حساب — هیچ‌کدام علامت نخورده: هر ستاپی … — *proposed* |
| `survival.above` | the account editor's risk-per-trade hint, above R32 | Above the survival risk 0.73 % — see Settings → Account. | بالاتر از ریسک بقا 0.73 % — تنظیمات ← حساب. — *proposed* |

**The trade's stamp line and the day review** (`cards/kinds/trade/stamps/locale`, `survive/locale` `review.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `tomorrow.*` | the stamp line | tomorrow: yes / at risk / no / unknown | فردا: بله / در خطر / نه / نامشخص — *brief* («فردا: بله/در خطر») |
| `setupOutside` | the stamp line | setup off the list | ستاپ خارج از فهرست — *proposed* |
| `review.tomorrow` + line | the review's v11 row | Tomorrow, at entry: yes 1 · at risk 1 · no 0 · unknown 0 · not recorded 2 | فردا، هنگام ورود: بله 1 · در خطر 1 · نه 0 · نامشخص 0 · ثبت نشده 2 — *proposed* |
| `review.rules` | the review's v11 row | Rules: consistent / {n} inconsistent / not read | قوانین: سازگار / {n} ناسازگاری / خوانده نشد — *brief* («قوانین: سازگار / N ناسازگاری») |


## 90. The waiting list (WAIT-1, D-785 … D-791) — **PROPOSED, for the owner's ruling**

Figures stay Latin (UX rule 5); minutes are written with a prime, «15′». Rows marked *brief* are the owner's own words in the WAIT-1 brief (2026-10-22/28); *proposed* are this session's. Calm on purpose: no word counts what is left or hurries.

**The box and the narrow line** (`client/features/wait/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the box's heading | Waiting list | فهرست انتظار — *brief* |
| `close` / `rail` | the fold button; the folded rail's label | Fold the waiting list / Waiting list. Press to open. | جمع کردن فهرست انتظار / فهرست انتظار. برای باز کردن بزنید. — *proposed* (as §76's sessions box) |
| `idle` | the box opened by itself after ten quiet minutes | Waiting time — take the top task | وقت انتظار — بالاترین کار را بردار — *brief* |
| `minutes` | a task's minutes | 15′ | 15′ |
| `kinds.*` | the kind chip; the form's picker | project · study · body · life · no kind | پروژه · مطالعه · بدن · زندگی · بدون نوع — *proposed* («بدون نوع» only in the form, never on a row) |
| `start` / `done` / `skip` | the top task's actions | Start / Done / Skip | شروع / تمام / رد — *brief* |
| `remind` | the tickbox beside «شروع» | Remind me at the end | یادآوری در پایان — *proposed* |
| `left` | the task under way | 9′ left | 9′ مانده — *proposed* |
| `timeUp` | its minutes are up — muted, no toast | Time is up | وقت تمام — *proposed* |
| `empty` | no task on the list | Nothing on the list. Add a short task away from the chart. | فهرست خالی است. یک کار کوتاه دور از چارت اضافه کنید. — *proposed* |
| `add` / `edit` / `delete` | the box's actions (edit/delete on hover or focus) | Add / Edit / Delete | افزودن / ویرایش / حذف — *proposed* (the app's own words) |
| `form.*` | the task dialog | Task · Note · Kind · Minutes · Save · Cancel | کار · یادداشت · نوع · دقیقه · ذخیره · انصراف — *proposed* |
| `form.blank` / `form.tooLong` | the title's problems | Write the task. / At most 80 characters. | کار را بنویسید. / حداکثر 80 نویسه. — *proposed* |
| `confirmDelete` / `keep` | the delete confirmation | Delete this task? / Keep | این کار حذف شود؟ / نگه دار — *proposed* |
| `reminders` | the delete confirmation, when it takes reminders (rule 6) | Its 2 reminders go with it. | 2 یادآورش هم حذف می‌شود. — *proposed* |
| `countError` | the count could not be read; the delete waits | What goes with it could not be counted. | شمارش آنچه با آن حذف می‌شود ممکن نشد. — *proposed* |
| `move` | the drag handle's label | Drag to move | برای جابه‌جایی بکشید — *proposed* |
| `stripLabel` | a screen with no side column: «انتظار: <task> · 15′» | Waiting: | انتظار: — *brief* |
| `loadError` / `saveError` | a failed read / press | The waiting list was not read. / Not saved. | فهرست انتظار خوانده نشد. / ذخیره نشد. — *proposed* |

**The day review, the account's delete, and the ring** (`wait/locale` `review.*`, `accounts/locale` `delete.waitTasks`, `shared/reminders/message.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `review.label` + `line` | the review's v12 row, only on a day he used the list | Waiting tasks done: 3 (40 min) | کارهای انتظار انجام‌شده: 3 (40 دقیقه) — *brief* |
| `delete.waitTasks` | the account's delete confirmation, when it holds tasks of its own | It also deletes 2 waiting-list tasks of its own. | این کار 2 کار فهرست انتظارِ خود حساب را هم حذف می‌کند. — *proposed* |
| (Telegram) | a task's reminder ringing | 🔔 Reminder · {task} | 🔔 یادآوری · {task} — §70's approved words; no day link (the task belongs to no day) |

**Questions for the owner**
- Q1: «رد» for skip, as the brief has it — or «بعداً» (later), since a skipped task goes to the bottom, not away?
- Q2: «یادآوری در پایان» — or the shorter «زنگ پایان»?
- Q3: the four kind words — keep, or his own?

## 91. «گفت‌وگو» — Claude beside the day (AI-1A, D-795 … D-803) — **PROPOSED, for the owner's ruling**

Figures stay Latin (UX rule 5): his «کلید ۷ روز دیگر منقضی می‌شود» is written «کلید 7 روز دیگر منقضی می‌شود». Rows marked *his* are the owner's own words (the AI-1 brief, 2026-10-22, and his inputs of 2026-10-28); *proposed* are this session's. Calm on purpose: nothing counts down or hurries; the meter is faint.

**The box** (`client/features/ai-chat/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the box's heading | Conversation | گفت‌وگو — *his* |
| `close` / `rail` | the fold button; the folded rail's label | Fold the conversation / Conversation with Claude. Press to open. | جمع کردن گفت‌وگو / گفت‌وگو با Claude. برای باز کردن بزنید. — *proposed* (as §90) |
| `meter` / `meterLabel` | the meter in the heading, and its label | 12,400 / 50,000 · Tokens used today of the daily budget | 12,400 / 50,000 · توکن مصرف‌شدهٔ امروز از بودجهٔ روزانه — *proposed* |
| `gates.*` | the line under the thread while open | Morning · Alert — one yes/no question · Evening · Open | صبح · هشدار — یک سؤال بله/خیر · عصر · آزاد — *proposed* |
| `reasons.SIM` | shut in the simulator | Off in the simulator | در شبیه‌ساز خاموش است — *his* |
| `reasons.POSITION` | shut while a position is open or not known to be flat | Position open — the conversation is off until it closes | پوزیشن باز — گفت‌وگو تا بسته شدن خاموش است — *his* |
| `reasons.BUDGET` | the day's budget spent | Today's budget is spent | بودجهٔ امروز تمام شد — *his* |
| `reasons.KEY` | the API refused the key (401/403) | Key invalid or expired | کلید نامعتبر یا منقضی — *his* |
| `reasons.CREDIT` | the API credit is spent (402) | API credit is spent | اعتبار API تمام شده — *his* |
| `reasons.NO_KEY` | no key saved | No API key — Settings → Connections | کلید API تنظیم نشده — تنظیمات ← اتصال‌ها — *proposed*; «حساب» → «اتصال‌ها» 2026-10-31 (SIG-A item 00, D-851: the key lives in «اتصال‌ها» since D-820; the link words are §95's approved «تنظیمات ← اتصال‌ها») |
| `reasons.KEY_EXPIRED` | past the expiry date he entered | The key has expired — enter a new one in Settings → Connections | کلید منقضی شده — کلید تازه را در تنظیمات ← اتصال‌ها وارد کنید — *proposed*; «حساب» → «اتصال‌ها» 2026-10-31 (D-851) |
| `reasons.NO_WINDOW` | gates on, no allowed hours set | No allowed trading hours are set — the morning conversation needs them | ساعت مجاز معامله تعریف نشده — گفت‌وگوی صبح بدون آن باز نمی‌شود — *proposed* |
| `reasons.OUTSIDE_GATES` | gates on, none open now | Closed now — open before the allowed hours, for 10 minutes after a price alert on a plan, and after «End of day» | الان بسته است — صبح پیش از ساعت مجاز، 10 دقیقه پس از هشدار قیمتِ یک پلن، و پس از «پایان روز» باز است — *proposed* |
| `reasons.BUSY` / `NO_DAY` / `OTHER` | an answer still coming; no broker day; no answer | The previous answer is still on its way / The broker's day is not measured yet / No answer came — send it again | پاسخ قبلی هنوز در راه است / روز بروکر هنوز اندازه‌گیری نشده / پاسخی نرسید — دوباره بفرستید — *proposed* |
| `expires` | from 7 days before the key's expiry | The key expires in 7 days · The key expires today | کلید 7 روز دیگر منقضی می‌شود — *his* · کلید امروز منقضی می‌شود — *proposed* |
| `empty` | no question yet today | Ask about today. Only today is sent. | از امروز بپرسید. فقط امروز فرستاده می‌شود. — *proposed* |
| `placeholder` / `send` / `sending` | the question box | A question about today… (Ctrl+V a screenshot, Ctrl+Enter to send) / Send / Answering… | سؤالی دربارهٔ امروز… (Ctrl+V تصویر، Ctrl+Enter ارسال) / ارسال / در حال پاسخ… — *proposed* |
| `images` / `removeImage` | the question's screenshots | 2 images / Remove this image | 2 تصویر / برداشتن این تصویر — *proposed* |
| `imageTooLarge` / `imageType` / `tooMany` | a screenshot refused | An image larger than 5 MB is not sent. / Only PNG, JPEG, WebP or GIF. / At most 4 images. | تصویر بزرگ‌تر از 5 MB فرستاده نمی‌شود. / فقط PNG، JPEG، WebP یا GIF. / حداکثر 4 تصویر. — *proposed* |
| `failed` | an answer cut off by an error | Unfinished | ناتمام — *proposed* |
| `saveAnalysis` / `makePlan` | an answer's two buttons | Save as #analysis / Make #plan | ذخیره به‌عنوان #analysis / ساخت #plan — *his* |
| `trigger` / `invalidation` | the seeded #plan's two lines | Trigger: … / Invalidation: … | شرط ورود: … / ابطال: … — *proposed* |
| `saved` / `saveError` / `loadError` | after a save; a failed save or read | Saved / Not saved. / The conversation was not read. | ذخیره شد / ذخیره نشد. / گفت‌وگو خوانده نشد. — *proposed* |

**Settings → «حساب»** (`settings.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` / `intro` | the section | Conversation (Claude) / Claude is asked only from the server, with today's journal. The key is one for the whole journal. | گفت‌وگو (Claude) / Claude فقط از سرور و با ژورنالِ امروز پرسیده می‌شود. کلید برای همهٔ حساب‌ها یکی است. — *proposed* |
| `key` / `keyHint` | the masked key field | API key (from the Console) / Enter it here only. A key pasted anywhere else counts as burned. | کلید API (از Console) / فقط اینجا وارد کنید. کلیدی که جای دیگری چسبانده شده، سوخته حساب می‌شود. — *proposed* (the hint is his rule) |
| `keySet` / `keyNone` / `replace` | after a save — the key is never shown again | Saved — …3333, expires 2026-11-27 / No key yet. / Replace | ذخیره شده — …3333، انقضا 2026-11-27 / هنوز کلیدی نیست. / جایگزینی — *proposed* |
| `expiresOn` / `keySave` / `keySaved` / `keyError` | the expiry date and the key's save | Expires on (from the Console) / Save key / Key saved. / A key starts with sk-ant- and needs its expiry date. | تاریخ انقضا (از Console) / ذخیرهٔ کلید / کلید ذخیره شد. / کلید با sk-ant- شروع می‌شود و تاریخ انقضا لازم است. — *proposed* |
| `model` / `budget` | per account | Model / Daily budget (tokens) | مدل / بودجهٔ روزانه (توکن) — *proposed* |
| `gates` / `gatesHint` | the time-gate lock, on by default | Time gates: morning, alert, evening / Off: any time no position is open. | قفل زمانی: صبح، هشدار، عصر / خاموش: هر وقت پوزیشنی باز نباشد. — *proposed* |
| `save` · `saving` · `saved` · `saveError` · `loadError` | the form | Save · Saving… · Saved. · Not saved. · The conversation's settings were not read. | ذخیره · در حال ذخیره… · ذخیره شد. · ذخیره نشد. · تنظیمات گفت‌وگو خوانده نشد. — *proposed* |

**The account's delete** (`accounts/locale` `delete.aiDays`)

| key | where | English | Farsi |
|---|---|---|---|
| `delete.aiDays` | the account's delete confirmation, when it holds conversations (rule 6) | It also deletes 3 days of conversation with Claude. | این کار 3 روز گفت‌وگو با Claude را هم حذف می‌کند. — *proposed* |

**Questions for the owner**
- Q1: «شرط ورود» and «ابطال» for a scenario's trigger and invalidation — or «تریگر» / «نقض سناریو», or your own?
- Q2: the gate words «صبح · هشدار · عصر · آزاد» — keep, or your own?
- Q3: «الان بسته است — …» names all three gates in one line; shorter, e.g. «خارج از ساعت گفت‌وگو»?

## 92. The key form's four failures and the restart line (AI-1B item 00, D-804) — **PROPOSED, for the owner's ruling**

His words (2026-10-28 23:11) are the four lines and the restart sentence; the rest is this session's. Figures are Latin.

| key | where | English | Farsi |
|---|---|---|---|
| `settings.keyFormat` | the key does not read as `sk-ant-…` (replaces `keyError`) | The key's format is wrong — it starts with sk-ant- | قالب کلید نادرست — با sk-ant- شروع می‌شود — *his*, the tail *proposed* |
| `settings.keyDate` | no expiry date | The expiry date is required | تاریخ انقضا لازم است — *his* |
| `settings.keyServer` | the server answered with another code, or not at all | The server did not answer (code 404) / The server did not answer | سرور پاسخ نداد (کد 404) / سرور پاسخ نداد — *his* |
| `settings.keySecrets` | `data/secrets/` refused the write | Saving to secrets failed | ذخیره در secrets ناموفق — *his* |
| `restart` | the box, beside «کلید API تنظیم نشده» or the load error, when the server's commit is not the page's | The journal's server is older than this page — restart the journal | سرور از این صفحه قدیمی‌تر است — ژورنال را دوباره راه‌اندازی کنید — the second half *his*, the first *proposed* |

**Questions for the owner**
- Q1: keep the tail «— با sk-ant- شروع می‌شود» on the format line, or just «قالب کلید نادرست»?

## 93. The morning card (AI-1B, D-805 … D-807) — **PROPOSED, for the owner's ruling**

His words (2026-10-28) are «کارت صبح», «پیشنهاد کانتکست: —» and the budget's one line; the rest is this session's. Figures are Latin. The card's own text (`shared/ai/morning.ts` `ZONE_SOURCE_FA`, `server/domain/ai/morning-card.ts`) is written in Farsi on the card; the box's labels are `client/features/ai-chat/locale/{en,fa}.ts` `morning.*`.

| key | where | English | Farsi |
|---|---|---|---|
| `morning.button` / `making` | the box's heading, beside the meter | Morning card / Writing the morning card… | کارت صبح — *his* / در حال نوشتن کارت صبح… — *proposed* |
| `morning.question` | the thread row for the card's question | Morning card — XAUUSD | کارت صبح — XAUUSD — *proposed* |
| `morning.sources.*` (and the card's `ZONE_SOURCE_FA`) | each zone's source | Yesterday's high · Yesterday's low · Today's high so far · Today's low so far · Tested high on H1 · Tested low on H1 | سقف دیروز · کف دیروز · سقف امروز تا الان · کف امروز تا الان · سقف آزموده‌شده روی H1 · کف آزموده‌شده روی H1 — *proposed* (a tested level adds «×3») |
| card text | the zones' heading; the two closing lines | Today's zones — XAUUSD: / Context proposal: — / Confirm at most two zones. | نواحی امروز — XAUUSD: / پیشنهاد کانتکست: — *his* / حداکثر دو ناحیه را تأیید کنید. — *proposed* (his rule) — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| `morning.atMostTwo` / `made` / `refusedCard` | under the zones; after a press; on a refused answer | Confirm at most two zones. / The morning card is in the day. / Not saved: a figure was not in the bars | حداکثر دو ناحیه را تأیید کنید. / کارت صبح در روز ثبت شد. / ذخیره نشد: عددی در داده‌ها نبود — *proposed* |
| `morning.reasons.BUDGET_SHORT` | the answer would not fit in today's budget | Today's budget is too small for the morning card | بودجهٔ امروز برای کارت صبح کافی نیست — *his* (the one-line reason), wording *proposed* |
| `morning.reasons.INVENTED` / `UNREADABLE` | the answer refused | Morning card refused: 4061.00 is not in the bars / …the answer was not in the card's shape | کارت صبح رد شد: 4061.00 در داده‌ها نیست / کارت صبح رد شد: پاسخ در قالب کارت نبود — *proposed* |
| `morning.reasons.NOT_MORNING` / `NO_LOGIN` / `NO_SYMBOL` / `NO_BARS` / `NO_SOURCE` | why there is no card | Only before the allowed hours / No MetaTrader login with a measured clock / No symbol — record a #plan or #trade first / MetaTrader's bars could not be read (day 3/46) / No «Claude» source to sign the card with | کارت صبح فقط پیش از ساعت مجاز نوشته می‌شود / لاگین MetaTrader با ساعت اندازه‌گیری‌شده نیست — داده‌ای برای خواندن نیست / نمادی برای کارت نیست — اول یک #plan یا #trade ثبت کنید / داده‌های MetaTrader خوانده نشد (روز 3/46) / منبع «Claude» برای امضای کارت نیست — *proposed* |

**Questions for the owner**
- Q1: «سقف امروز تا الان» for the session high — or «سقف سشن آسیا», or your own?
- Q2: «آزموده‌شده» for a level tested ×N — or «سطح لمس‌شده ×3»?

## 94. «وضعیت روز», the icon buttons and the (i) hints (UX-6A, D-809 … D-815) — **PROPOSED, for the owner's ruling**

His words (2026-10-29) are «وضعیت روز», «فردا: بله / در خطر / نه» and «در N دقیقه»; the rest is this session's. Figures are Latin.
The context's names (صعودی · نزولی · رنج) are §-approved and read from `day-context`. The icon buttons add **no new words**:
each pencil and trash is named by the approved «ویرایش» / «حذف» of its own screen (its `aria-label` and its tooltip).
Keys: `client/features/day-status/locale/{en,fa}.ts`; `hint` in `client/design/locale/{en,fa}.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the accordion's heading, which is its toggle | Day status | وضعیت روز — *his* |
| `contextUnset` | the folded line, no call yet | Context — | کانتکست — — *proposed* — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| `tomorrow.yes` / `at_risk` / `no` | the folded line: «فردا معامله می‌کنم؟»'s answer | Tomorrow: yes / at risk / no | فردا: بله / فردا: در خطر / فردا: نه — *his* |
| `tomorrow.unknown` / `none` | a worst case not known / nothing to answer (a past day, no limit set, the guard not watching) | Tomorrow: ? / Tomorrow: — | فردا: ؟ / فردا: — — *proposed* |
| `news.ahead` | the folded line: minutes to the next release | News in 12 min | خبر در 12 دقیقه — *his* («در N دقیقه»), «خبر» *proposed* |
| `news.window` / `none` / `unknown` | in the 15 minutes after a release / nothing more today / calendar not read | News: in the window / No news / News: ? | خبر: در پنجره / خبری نیست / خبر: ؟ — *proposed* |
| `hint` | the (i) beside a field's label; its tooltip is the field's hint, unchanged | Help | راهنما — *proposed* |

**Questions for the owner**
- Q1: «فردا: ؟» when a worst case is unknown and «فردا: —» when there is nothing to answer — or one sign for both?
- Q2: «خبر: در پنجره» for the 15 minutes after a release — or the strip's own «در پنجره» alone?

## 95. Settings by category and the toast (UX-6B, D-818 … D-821) — **APPROVED 2026-10-29**

His words (2026-10-29) are the seven category names and «ذخیره نشده — بروم؟»; the rest is this session's. «تنظیمات»,
«ذخیره», «ذخیره شد.», «بستن» and «ظاهر» / «روشن» / «تیره» are already approved (§54, §13, §68). Every moved form keeps its
own approved words; a result that was a line under a form is now the same words in a toast (D-818). Figures are Latin.
Keys: `client/features/settings/locale/{en,fa}.ts` (`categories`, `search`, `archivedFacts`, `save`, `leave`);
`toast.close` and `preferences.theme/light/dark` in `client/design/locale/{en,fa}.ts`; `keyTitle` in
`client/features/ai-chat/locale`; `tokenTitle` in `client/features/plan-executor/locale`.

| key | where | English | Farsi |
|---|---|---|---|
| `categories.account` … `sim` | the nav, each beside its icon; the pane's heading | Account · Connections · Conversation · Alerts · Journal · Backup · Simulator | حساب · اتصال‌ها · گفت‌وگو · هشدارها · ژورنال · پشتیبان · شبیه‌ساز — *his* |
| `categories.label` | the nav's accessible name | Settings categories | دسته‌های تنظیمات — *approved* |
| `search.label` | the search box's name and placeholder | Search settings | جستجو در تنظیمات — *approved* |
| `search.empty` | under the nav when nothing matches | No setting by that name. | تنظیمی با این نام نیست. — *approved* |
| `save.save` / `saving` / `saved` | the category's one button; its toast | Save / Saving… / Saved. | ذخیره / در حال ذخیره… / ذخیره شد. — *approved words* |
| `save.failed(block, reason)` | the toast when a block's write failed | Prop rules: not saved — Request failed (500) | قوانین پراپ: ذخیره نشد — … — *approved* |
| `save.refused(block)` | the toast when a block's own boxes refused | Live guard: not saved — correct the marked boxes. | …: ذخیره نشد — خانه‌های علامت‌خورده را درست کنید. — *approved* |
| `save.savedBefore(blocks)` | after a failure or a refusal, naming what the same press did save | (Saved before it: Account.) | (پیش از آن ذخیره شد: حساب.) — *approved* |
| `leave.title` / `stay` / `leave` | the question before leaving with an edit | Not saved — leave? / Stay / Leave | ذخیره نشده — بروم؟ — *his* / بمانم / بروم — *approved* |
| `archivedFacts` | «حساب» on an archived account, where its facts were | An archived account’s details cannot be edited here; restore it first. | جزئیات حساب بایگانی‌شده این‌جا ویرایش نمی‌شود؛ اول آن را برگردانید. — *approved* |
| `ai.settings.keyTitle` | «اتصال‌ها»: the key's block | Claude key | کلید Claude — *approved* |
| `executor.settings.tokenTitle` | «اتصال‌ها»: the heartbeat and token's block | Plan executor (MetaTrader) | اجراکنندهٔ پلن (متاتریدر) — *approved* |
| `preferences.theme` / `light` / `dark` | «ژورنال»: the theme's two radios | Theme / Light / Dark | ظاهر / روشن / تیره — *approved (§13)* |
| `toast.close` | a toast's × (its name and tooltip) | Dismiss | بستن — *approved (Q3; was «بستن پیام»)* |

**Owner's rulings (2026-10-29)** — the whole section approved.
- Q1: «بمانم» / «بروم» on the leave question — or «ادامهٔ ویرایش» / «بستن», the modal question's approved pair (§68)?
  **«بمانم» / «بروم».**
- Q2: «اتصال‌ها» holds the executor's heartbeat line beside its token; the switch and the sweep stayed in «حساب». Right?
  **Yes, as ruled in plan mode.**
- Q3: «بستن پیام» for a toast's × — or plain «بستن», as every modal's ×? **«بستن»** — `toast.close` changed.

## 96. Two failures that used to be silent (DS-2 item 00, D-823) — **PROPOSED, for the owner's ruling**

A press that the journal refused used to do nothing visible; it now raises the error toast. Three of the five reuse words
already approved (`reminders.error` «یادآور ذخیره نشد.», the simulator's `unreachable` «سرور ژورنال جواب نداد.» or the
server's own sentence); these two are new.

| key | where | English | Farsi |
|---|---|---|---|
| `dayReview.carryOver.notClosed` | «دیدم» on «یک کار برای امروز» did not reach the journal; the line stays up | This was not closed. Try again. | بسته نشد. دوباره امتحان کنید. — *proposed* |
| `dayReview.saved.againFailed` | «ثبت دوبارهٔ مرور» did not reach the journal; «تغییر بعد از مرور» stays | The snapshot was not taken again. | مرور دوباره ثبت نشد. — *proposed* |

## 97. The evening draft (AI-1C, D-827, D-828) — **APPROVED 2026-10-30**

His words (brief of 2026-10-30) are «پیش‌نویس مرور», «پیش‌نویس Claude» and «اعمال»; the three answers' labels reuse §59
(approved); the verdicts reuse §81. The rest approved 2026-10-30. Figures are Latin (UX rule 5).

| key | where | English | Farsi |
|---|---|---|---|
| `aiChat.evening.button` | the button beside «کارت صبح» in «گفت‌وگو» | Review draft | پیش‌نویس مرور — *his* |
| `aiChat.evening.making` | the button while the draft is written | Writing the review draft… | در حال نوشتن پیش‌نویس… — *approved* |
| `aiChat.evening.question` | the mark row in the thread | Review draft | پیش‌نویس مرور — *his* |
| `aiChat.evening.made` | toast when a draft is kept | The review draft is ready — in the day review form. | پیش‌نویس مرور آماده است — در فرم «مرور روز». — *approved* |
| `aiChat.evening.inForm` | under the draft's three lines in the thread | Edit and save it in «Day review». | در «مرور روز» ویرایش و ذخیره کنید. — *approved* |
| `aiChat.evening.refusedDraft` | a refused draft in the thread | Draft refused | پیش‌نویس رد شد — *approved* |
| `aiChat.evening.reasons.NOT_ENDED` | the box's line before «پایان روز» | The review draft is written only after «End the day» | پیش‌نویس مرور فقط پس از «پایان روز» نوشته می‌شود — *approved* |
| `aiChat.evening.reasons.NOT_EVENING` | an alert window open after the day end | An alert window is open — the draft comes after it | پنجرهٔ هشدار باز است — پیش‌نویس بعد از آن — *approved* |
| `aiChat.evening.reasons.NO_CARDS` | a day with no card | Today has no card to review | امروز کارتی برای مرور نیست — *approved* |
| `aiChat.evening.reasons.BUDGET_SHORT` | the answer would not fit in today's budget | Today’s budget is too small for the review draft | بودجهٔ امروز برای پیش‌نویس مرور کافی نیست — *approved* |
| `aiChat.evening.reasons.INVENTED` | a figure not in the export (named) | Draft refused: 47 is not in the day’s export | پیش‌نویس رد شد: 47 در خروجی روز نیست — *approved* |
| `aiChat.evening.reasons.REFS` | a trade or plan that is not today's | Draft refused: it named a trade or plan that is not today’s | پیش‌نویس رد شد: به معامله یا پلنی اشاره کرد که مال امروز نیست — *approved* |
| `aiChat.evening.reasons.UNREADABLE` | an answer not in the draft's shape | Draft refused: the answer was not in the draft’s shape | پیش‌نویس رد شد: پاسخ در قالب پیش‌نویس نبود — *approved* |
| `dayReview.form.fromDraft` | under an answer still exactly as drafted | Claude’s draft | پیش‌نویس Claude — *his* |
| `dayReview.draft.title` | above the form when a draft opened it | Claude’s draft, 19:01 — edit before you save | پیش‌نویس Claude، ساعت 19:01 — پیش از ذخیره ویرایش کنید — *approved* |
| `dayReview.draft.exit` | a trade's proposed close reason | Exit reason: Fear | دلیل خروج: ترس — *approved* |
| `dayReview.draft.tags` | a trade's proposed mistake tags | Mistakes: Entered early | اشتباه: ورود زودهنگام — *approved (Q1; was «برچسب:»)* |
| `dayReview.draft.apply` | applies one proposal to the card | Apply | اعمال — *his* |
| `dayReview.draft.applied` | a proposal the card already holds | On the card | روی کارت — *approved* |
| `dayReview.draft.applyFailed` | toast when «اعمال» did not save | Not applied to the card. | روی کارت اعمال نشد. — *approved* |
| `dayReview.draft.plans` | heading of the plans not acted on | Plans not acted on | پلن‌های اجرانشده — *approved (Q2)* |

**Owner's rulings (2026-10-30)** — the whole section approved.
- Q1: «برچسب» for the proposed mistake tags, or «اشتباه» (the registry is the mistake list; «برچسب» is also his own tags' word, §71)?
  **«اشتباه»** — `dayReview.draft.tags` changed.
- Q2: «پلن‌های اجرانشده» covers missed, not-taken and still-open plans — or «پلن‌هایی که اجرا نشد»? **«پلن‌های اجرانشده».**

## 98. A day judged from its opening balance (TERM-1 item 00, D-829) — **PROPOSED, for the owner's ruling**

His words (brief of 2026-10-30) are «مبنای امروز: موجودی اولیه (حساب امروز ساخته شد)» and «نامعلوم»; the rest are this
session's. Keys: `client/features/live-guard/locale/{en,fa}.ts` (`guard.openingBasis`, `guard.basisUnknown`).
Figures are Latin (UX rule 5).

| key | where | English | Farsi |
|---|---|---|---|
| `guard.openingBasis` | the strip, first of the budget lines, on an account first funded today | Today’s basis: the opening balance (the account was created today). | مبنای امروز: موجودی اولیه (حساب امروز ساخته شد) — *his* |
| `guard.basisUnknown(rules)` | the guard's line when the day has no basis (an old account the derivation leaves at 0) | Not judged right now, because the day’s starting balance is unknown: R1, R4. | الان بررسی نمی‌شود، چون موجودی شروع روز نامعلوم است: R1, R4. — *proposed* |

## 99. «آیا همه‌چیز وصل است؟» — the MetaTrader checklist and one root cause (TERM-1 items 1–4, D-831 … D-834) — **PROPOSED, for the owner's ruling**

His words (brief of 2026-10-30) are «آیا همه‌چیز وصل است؟», «تأییدشده», «در انتظار اولین معامله», «ناسازگار — یک سؤال»,
«تأییدشده با معاملهٔ واقعی روی حساب … · تیکت …», «اولین معاملهٔ بسته‌شده خودش تأیید می‌کند — کاری لازم نیست», «یک معاملهٔ
بسته‌شده با دست‌کم 1.00 USD سود یا زیان», «نماد این حساب هنوز ثبت نشده», and his plan-mode ruling «با معاملهٔ بعدی دوباره
بسنجم؟». «ثبت‌کننده» and «اجراکنندهٔ پلن» reuse §41 and §95. The rest are proposed. Figures, logins, tickets and symbols are
Latin and isolated (UX rule 5). Keys: `client/features/terminal/checklist/locale/{en,fa}.ts`; `define.refusal.needsClosedDeal`
in `client/features/terminal/locale/{en,fa}.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the page's title and the checklist's name | Is everything connected? | آیا همه‌چیز وصل است؟ — *his* |
| `label.*` | each row's label | Account · Algo Trading · Recorder · Plan executor · Symbol · Positions | حساب · معاملهٔ خودکار (Algo Trading) · ثبت‌کننده · اجراکنندهٔ پلن · نماد · پوزیشن‌ها — *proposed (Q1)* |
| `account.unread` | MetaTrader not read | MetaTrader was not read. | متاتریدر خوانده نشد. — *proposed* |
| `account.unbound` | the login is linked to no account | Terminal account 53238766 is linked to no journal account. | حساب ترمینال 53238766 به هیچ حسابی در ژورنال وصل نیست. — *proposed* |
| `account.other` | the terminal is on another account | The terminal is on 53238766 («Alpari-25K-FeneFX-2step»), not on «FeneFx-96440-10K». Log in to it in MetaTrader. | ترمینال روی 53238766 («Alpari-25K-FeneFX-2step») است، نه «FeneFx-96440-10K». در متاتریدر وارد آن شوید. — *proposed* |
| `account.currency` | currencies differ | The terminal’s currency is USD; the journal account’s is EUR. | ارز ترمینال USD است و ارز حساب ژورنال EUR. — *proposed* |
| `account.ok` | all well | 53238766 · Alpari-MT5-Demo · USD — «Alpari-25K-FeneFX-2step» | (the same) — *proposed* |
| `algo.on` / `off` / `unknown` | MetaTrader's Algo Trading button | On / Off — press Ctrl+E in MetaTrader. / Unknown — the plan executor is not answering. | روشن / خاموش — در متاتریدر Ctrl+E را بزنید. / نامعلوم — اجراکنندهٔ پلن پاسخ نمی‌دهد. — *proposed* |
| `recorder.answering` / `silent` | the recorder's heartbeat | Answering · 4 s ago / Not answering · last seen 10 min ago | پاسخ می‌دهد · 4 ثانیه پیش / پاسخ نمی‌دهد · آخرین بار 10 دقیقه پیش — *proposed* |
| `recorder.never` / `unknown` | none seen / unreadable | Never seen on this account — attach HamrahRecorder to a chart. / Unknown — its heartbeat could not be read. | روی این حساب هرگز دیده نشده — HamrahRecorder را روی یک چارت بگذارید. / نامعلوم — ضربان آن خوانده نشد. — *proposed* |
| `executor.ok` / `stale` | the executor's heartbeat | 1.02 · DRY_RUN · token set / Not answering · last seen 1 min ago | 1.02 · DRY_RUN · توکن تنظیم شده / پاسخ نمی‌دهد · آخرین بار 1 دقیقه پیش — *proposed* |
| `executor.never` / `no-token` / `unknown` | | Never seen on this account — attach HamrahExecutor to a chart. / No token is set. / Unknown — could not be read. | روی این حساب هرگز دیده نشده — HamrahExecutor را روی یک چارت بگذارید. / توکنی تنظیم نشده است. / نامعلوم — خوانده نشد. — *proposed* |
| `instrument.confirmed` + `provenance` | a symbol proved by a fill | XAUUSD: confirmed — Confirmed by a real trade on account 53196379 · ticket 385735537 | XAUUSD: تأییدشده — تأییدشده با معاملهٔ واقعی روی حساب 53196379 · تیکت 385735537 — *his* |
| `instrument.byTerminal` | MetaTrader's own reading agrees | XAUUSD: confirmed — MetaTrader’s own specification agrees with itself | XAUUSD: تأییدشده — مشخصات خود متاتریدر با هم می‌خوانند — *proposed* |
| `instrument.waiting` / `waitingNone` + `firstTrade` | nothing proved yet | XAUUSD: waiting for the first trade — The first closed trade confirms it by itself — nothing to do. It needs a closed trade with at least 1.00 USD profit or loss. | XAUUSD: در انتظار اولین معامله — اولین معاملهٔ بسته‌شده خودش تأیید می‌کند — کاری لازم نیست. یک معاملهٔ بسته‌شده با دست‌کم 1.00 USD سود یا زیان لازم است. — *his* |
| `instrument.refused.*` | another login's proof not taken | Account 53196379’s confirmation was not used: this login quotes it to other digits. (contract size differs · the accounts on this server disagree · its trade does not prove this login’s figure) | تأیید حساب 53196379 به کار نرفت: این حساب نماد را با رقم اعشار دیگری نشان می‌دهد. (اندازهٔ قرارداد این حساب فرق دارد · حساب‌های این سرور با هم یکی نیستند · معاملهٔ آن عدد این حساب را ثابت نمی‌کند) — *proposed* |
| `instrument.mismatch` + `unproved` | a deal that proves nothing | XAUUSD: mismatch — one question Trade 395300000 paid 3.00 USD; the figures predict 0.13 USD or 1.25 USD. | XAUUSD: ناسازگار — یک سؤال معاملهٔ 395300000 3.00 USD پرداخت کرد؛ عددها 0.13 USD یا 1.25 USD را پیش‌بینی می‌کنند. — *his (the title)* / *proposed* |
| `instrument.ask` / `yes` | the one question | Measure again with the next trade? / Yes | با معاملهٔ بعدی دوباره بسنجم؟ — *his* / بله |
| `instrument.setAsideFailed` | toast when «بله» did not land | Not set aside. | کنار گذاشته نشد. — *proposed* |
| `instrument.hint` | the (i) beside each symbol row | MetaTrader describes a symbol’s value two ways — from its tick value and from its contract size — and on some brokers they differ by ten. The journal stores neither until a real closed trade pays exactly what one of them predicts. | متاتریدر ارزش یک نماد را از دو راه می‌گوید — از ارزش تیک و از اندازهٔ قرارداد — و در بعضی بروکرها این دو ده برابر فرق دارند. ژورنال هیچ‌کدام را ثبت نمی‌کند تا یک معاملهٔ بسته‌شدهٔ واقعی دقیقاً همان را بپردازد که یکی از آن دو پیش‌بینی می‌کند. — *proposed* |
| `positions` | the counts row | 0 open · 0 pending | 0 باز · 0 در انتظار — *proposed* |
| `confirmed` | toast: a read confirmed a symbol by itself | XAUUSD confirmed by itself — a real trade on account 53196379 · ticket 385735537. | XAUUSD خودش تأیید شد — معاملهٔ واقعی روی حساب 53196379 · تیکت 385735537. — *proposed* |
| `settings.account` / `connections` | a row's link | Settings → Account / Settings → Connections | تنظیمات ← حساب / تنظیمات ← اتصال‌ها — *approved words (§95)* |
| `rootCause.line` / `open` | the one line each no-instrument symptom became, and its button | This account’s symbol is not registered yet · Open the checklist | نماد این حساب هنوز ثبت نشده — *his* · باز کردن فهرست بررسی — *proposed (Q2)* |
| `define.refusal.needsClosedDeal` | «ثبت مشخصات» when MetaTrader contradicts itself — **changed** (§52) | … Only a closed trade of this symbol on this account with at least 1.00 USD profit or loss shows which is right — the first one confirms it by itself; nothing to do. Nothing is stored until then. | … فقط یک معاملهٔ بسته‌شده با دست‌کم 1.00 USD سود یا زیان روی همین نماد در همین حساب نشان می‌دهد کدام درست است — اولین معاملهٔ بسته‌شده خودش تأیید می‌کند — کاری لازم نیست. تا آن وقت چیزی ذخیره نمی‌شود. — *his words, in the proposed sentence* |

**Questions for the owner**
- Q1: «معاملهٔ خودکار (Algo Trading)» — a proposed Farsi name with MetaTrader's own button name beside it — or «معامله‌گری الگوریتمی»?
- Q2: the root-cause button «باز کردن فهرست بررسی» — or «بررسی اتصال‌ها», or the page's own name «متاتریدر»?

## 100. «ساخت #plan» — a whole plan from a scenario, every figure with its source (PLAN-3, D-835 … D-839) — **PROPOSED with the plan and approved with it, 2026-10-30**

His words (brief of 2026-10-30) are «ساخت #plan», «از سقف دیروز», «ATR×1.5», «measured move 1×», «پنل», «دستی», «قواعد اجرا»,
«سربه‌سر», «ورود دور از سطح پلن» and the grades A / B / C. The plan listed the rest; he approved the plan as written. A level's
name is the morning card's own (§93). Figures, ATR multiples and clock times are Latin (UX rule 5) — «لگ 2» with a Latin 2.
Keys: `client/features/plan-build/locale/{en,fa}.ts`; the weights in `client/features/live-guard/locale/{en,fa}.ts`;
`grade` in `shared/card-revisions/labels.ts`; the breakdown's `grade` / `gradeNone` in `client/features/day-context/locale/{en,fa}.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `zone.LONG` / `zone.SHORT` / `scenario` | the buttons on a saved #analysis and in «گفت‌وگو» | #plan Buy / #plan Sell / Make #plan | #plan خرید / #plan فروش / ساخت #plan |
| `reading` / `failed` | while the pack is read; a refused press (toast) | Reading the price pack… / Plan not built — … | خواندن بستهٔ قیمت… / پلن ساخته نشد — … |
| `refusal.*` | why | the answer is not in the journal. · … has no scenario or zone left to build. · the broker’s clock has not been measured … · … no definition of the symbol. · MetaTrader’s bars were not read. · the journal did not answer. | این پاسخ در ژورنال نیست. · در این پاسخ سناریو یا ناحیه‌ای برای ساختن نیست. · ساعت بروکر برای این حساب هنوز سنجیده نشده. · این حساب مشخصات این نماد را ندارد. · کندل‌های متاتریدر خوانده نشد. · ژورنال پاسخ نداد. |
| `source.*` | under each prefilled figure | from Yesterday’s high · from the price pack (H1) · zone edge + ATR×1.00 (BLSH) · next level: … · measured move 1× (… → …) · panel · manual · rule: range | از سقف دیروز · از بستهٔ قیمت (H1) · لبهٔ ناحیه + ATR×1.00 (BLSH) · سطح بعدی: … · measured move 1× (… → …) · پنل · دستی · قاعده: رنج |
| `gap.*` | toast: what the pack could not give | The scenario’s price … is in no bar of the price pack — type the entry. · No stop: fewer than 14 closed M5 bars to measure ATR. · No stop: the buffer would put it below zero. · No target: the price pack has no next level. | قیمت سناریو … در بستهٔ قیمت نیست — ورود را دستی بنویسید. · حد ضرر نیست: کمتر از 14 کندل بستهٔ M5 برای سنجیدن ATR. · حد ضرر نیست: بافر آن را زیر صفر می‌برد. · حد سود نیست: سطح بعدی در بستهٔ قیمت نیست. |
| `atrHint` | (i) beside «قواعد پلن» | ATR: the mean range of the last 14 closed M5 bars (high − low). | ATR: میانگین دامنهٔ 14 کندل بستهٔ M5 (سقف − کف). |
| `grade.*` | the form's chips, the card's line, the reasons, Claude's proposal | Plan grade · Plan grade: B · with the context / range / against / near news / against, near news / no context · Claude proposes B — … | درجهٔ پلن · درجهٔ پلن: B · هم‌جهت / رنج / خلاف / نزدیک خبر / خلاف، نزدیک خبر / بدون کانتکست · پیشنهاد Claude: B — … — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| `rules.*` | «قواعد اجرا» on the form, the card, the send dialog | Execution rules · Invalidation: an M5 close above 2902.50 / a trade below … · At 1R (2901.10): break-even / partial + break-even · Leg 2: only with a fresh M5 signal in direction / none · Out by 19:30 | قواعد اجرا · ابطال: بسته‌شدن M5 بالای 2902.50 / معامله زیر … · در 1R (2901.10): سربه‌سر / پارشیال + سربه‌سر · لگ 2: فقط با سیگنال تازهٔ M5 هم‌جهت / ندارد · خروج تا 19:30 |
| `entryFar` | ⚠ row beside the plan's gates | Entry far from the plan’s level (1.40×ATR) | ورود دور از سطح پلن (1.40×ATR) |
| `settings.*` | Settings → «حساب» → «قواعد پلن» | Plan rules · Stop buffer SP2L / BLSH / TREND (×ATR) · Entry far from level — more than (×ATR) · A multiple between 0.10 and 5.00. | قواعد پلن · بافر استاپ SP2L / BLSH / TREND (×ATR) · ورود دور از سطح — بیش از (×ATR) · ضریبی بین 0.10 و 5.00. |
| `ctxWith` … `newsWeight` | the four weights, now the grade's rows — **changed** (§63) | Weight A — with the context · Weight B — range · Weight C — against the context · Weight C — near news | وزن A — هم‌جهت · وزن B — رنج · وزن C — خلاف کانتکست · وزن C — نزدیک خبر — *«کانتکست» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04)* |
| `weight.grade` / `gradeNone` | the size's breakdown row — **changed** (§63: was «کانتکست») | Grade · no grade | درجه · بدون درجه |

## 101. UX-7 — the week's corrections: the simulator's gold from his journal, the scenario form, the secrets, «گفت‌وگو» (UX-7, D-840 … D-850) — **PROPOSED with the plan and approved with it, 2026-10-31**

The plan listed every row below, and the owner approved the plan as written. His words, from the brief, are
«از ژورنال کار», «افزودن سناریو», «توکن جدید», «کلید جدید», «کپی شد» and «گفت‌وگو». Figures and symbols stay Latin
(UX rule 5).

### Item 9: the simulator takes his journal's trade-proved definition
Keys: `client/features/terminal/checklist/locale/{en,fa}.ts`, under `instrument.fromWork` / `instrument.refusedFromWork`.

| key | where | English | Farsi |
|---|---|---|---|
| `fromWork` | the simulator checklist's instrument row, in a row his journal handed over | From the work journal | از ژورنال کار |
| `refusedFromWork.*` | the same row, when his journal's definition was not taken | Not taken from the work journal: its digits differ from the simulator’s. · … its contract size differs from the simulator’s. · … its accounts disagree. · … its trade does not fit the simulator’s figures. | از ژورنال کار نیامد: تعداد رقم اعشار با شبیه‌ساز فرق دارد. · … اندازهٔ قرارداد با شبیه‌ساز فرق دارد. · … حساب‌های ژورنال کار با هم یکی نیستند. · … معاملهٔ ژورنال کار با مشخصات شبیه‌ساز جور درنمی‌آید. |

### Item 8: «افزودن سناریو» on a hand-written #analysis
Keys: `client/features/cards/kinds/analysis/scenario/locale/{en,fa}.ts`. The symbol, side, stop and target labels are the
position's own (§4, `risk/locale`): «نماد» · «جهت» · «خرید» / «فروش» · «حد ضرر» · «حد سود». The entry is «قیمت ورود» (§4's word)
under a key of its own, because on an #analysis the body box is already "Entry" in English (R8).

| key | where | English | Farsi |
|---|---|---|---|
| `add` / `remove` | the #analysis form | Add a scenario / Remove the scenario | افزودن سناریو / حذف سناریو |
| `legend` / `entry` / `trigger` / `invalidation` / `grade` | the scenario's boxes | Scenario · Entry price · Trigger · Invalidation · Grade (optional) | سناریو · قیمت ورود · ماشه · ابطال · درجه (اختیاری) |
| `incomplete` | the save's refusal, under the form | The scenario is incomplete: Stop, Trigger empty. | سناریو کامل نیست: حد ضرر، ماشه خالی است. |
| `rows.*` | the card, the scenario as rows | Short XAUUSD · Entry price 4016.20 · Stop 4021.00 · Target 4005.50 / Trigger: … / Invalidation: … / Grade: B | فروش XAUUSD · قیمت ورود 4016.20 · حد ضرر 4021.00 · حد سود 4005.50 / ماشه: … / ابطال: … / درجه: B |

The plan listed «درجهٔ خودم در این تحلیل» as the reason for his grade. It is **not used**: a reason goes into
`plan_sources.proposal`, which is Claude's (D-838). His grade opens the plan form as his own choice instead (D-844).

### Item 1: the tokens in «اتصال‌ها»
Keys: `client/features/settings/secret/locale/{en,fa}.ts`; the Claude key's `settings.replace` in `client/features/ai-chat/locale/{en,fa}.ts`.

| key | where | English | Farsi |
|---|---|---|---|
| `replace` | a set token's line | New token | توکن جدید |
| `show` / `hide` | the eye (aria-label, tooltip) | Show the token / Hide the token | نمایش توکن / پنهان کردن توکن |
| `copy` / `copied` | the copy icon; its toast | Copy the token / Copied | کپی توکن / کپی شد (existing) |
| `copyFailed` | toast, the clipboard refused | Not copied — the browser refused. | کپی نشد — مرورگر اجازه نداد. |
| `revealFailed` | toast, the read failed | Could not read the token: … | توکن خوانده نشد: … |
| `settings.replace` | the Claude key's line — **changed** (was «جایگزینی» / Replace) | New key | کلید جدید |

### Item 5: «گفت‌وگو» as a floating button
Keys: `client/features/ai-chat/locale/{en,fa}.ts`. The button's face is the existing `title`, «گفت‌وگو». `close` and `rail`
(«جمع کردن گفت‌وگو», «گفت‌وگو با Claude. برای باز کردن بزنید.») went with the side box.

| key | where | English | Farsi |
|---|---|---|---|
| `open` | the floating button's name and tooltip | Open the conversation | باز کردن گفت‌وگو |

## 102. SIG-A — the shadow signals and the 09:30 proposal (SIG-A core, D-851 … D-859) — **APPROVED by the owner, 2026-10-31** (SIG-A engine's brief: "§102 approved as proposed; the symbol in the proposal line and two decimals are right")

Rows marked *approved* were listed in the plan and approved with it; his words, from the brief, are «سیگنال‌های امروز
(سایه)», «پیشنهاد: …» and «نامعلوم». Rows marked *proposed* appeared while building; he approved them as proposed, 2026-10-31. Figures
and the level names stay Latin (P1, UX rule 5): the brief's «(۰.۷ · ۴.۲ ATR)» is written «(0.77 · 11.9 ATR)».
Item 00 of the same session changed two rows of §91 (`reasons.NO_KEY`, `reasons.KEY_EXPIRED`, D-851).

**«سیگنال‌های امروز (سایه)»** — the side column's fourth box (`client/features/signals/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the box's heading | Today's signals (shadow) | سیگنال‌های امروز (سایه) — *approved* |
| `rail` | the folded rail's label | Signals | سیگنال‌ها — *approved* |
| `close` | the fold button (aria-label, tooltip) | Fold today's signals | جمع کردن سیگنال‌های امروز — *approved* (as §90's «جمع کردن …») |
| `empty` | no signal yet today | No signal yet today — the detector watches 10:30–15:10 broker time | امروز هنوز سیگنالی نیست — بازهٔ آشکارساز 10:30 تا 15:10 ساعت بروکر — *approved* |
| `oldConnector` | the connector was not restarted since `ohlc=1` | Restart the MetaTrader connector once for signals | برای سیگنال‌ها اتصال متاتریدر یک بار دوباره راه‌اندازی شود — *approved* |
| `side.LONG` / `side.SHORT` | a row's side | Buy / Sell | خرید / فروش — *approved* (the glossary's) |
| `context.WITH` / `RANGE` / `NONE` | a row's context in force | with the trend / range / context not set | با ترند / رنج / زمینه تعیین نشده — *approved* — *«زمینه» → «ساختار», replaced by §114 (SMB7-B, 2026-11-04; its Q2)* |
| `news` | a row within ±15 min of a high-impact release | news ±15 | خبر ±15 — *approved* |
| `newsUnknown` | a row whose calendar could not be read for that half hour — never shown as clear (D-859) | news unknown | خبر نامعلوم — *approved* |
| `levels` | a row's three levels, left to right | E1 4161.815 · SL 4155.245 · TP 4174.954 | E1 4161.815 · SL 4155.245 · TP 4174.954 — *approved* (Latin names, as SIG-B's alert line in the queue) |
| `brokerTime` | a row's tooltip | Signal bar 10:51 broker time | میلهٔ سیگنال 10:51 ساعت بروکر — *approved* |

**The proposal on CTX-1's control** (`client/features/day-context/locale/{en,fa}.ts`, `proposal.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `lead` + `labels.*` | the line's words | Proposal: trend up / trend down / range | پیشنهاد: ترند صعودی / ترند نزولی / رنج — *approved* |
| `figures` | after the label, left to right | (XAUUSD · 0.77 · 11.9 ATR) | (XAUUSD · 0.77 · 11.9 ATR) — *approved* without the symbol; the symbol **added after the review** (D-859), *approved 2026-10-31*: a proposal read from another instrument must never pass for gold's. The ratio to hundredths as his `day_context_at_0930.csv` prints it (the brief's example showed tenths) — *approved 2026-10-31* |
| `unknown` | fewer than 60 M5 bars in [01:00, 09:30) | unknown (fewer than 60 M5 bars) | نامعلوم (کمتر از 60 میلهٔ M5) — *approved* |
| `accept` | the one press | Accept | پذیرفتن — *approved* |

## 103. SIG-A engine — a plan's rule that fired, and the sound (SIG-A engine, D-860 … D-865) — **APPROVED by the owner, 2026-11-01** (BRK-1's brief: "the four trigger lines and the sound-setting row as proposed; Q1 ruled = each line shows the OWNER'S clock (same basis as the shadow-signals list)")

His words (the amendment of 2026-10-30) are «ابطال رخ داد: M5 زیر … بست» and "optional sound". The rest are proposed,
from §100's «قواعد اجرا» words («معامله زیر …», «1R», «لگ 2: … سیگنال تازهٔ M5 هم‌جهت», «خروج تا …»). Figures and times
are Latin (UX rule 5). The blind quality call has no words of its own: it is never shown (scope-warden's cut).

**A rule that fired** — one calm line per rule on the plan's card, the latest leading the strip's notices row
(`client/features/plan-conditions/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `invalidation.M5_CLOSE_BEYOND.LONG` / `SHORT` | an M5 bar closed beyond the level | Invalidated: M5 closed below 4151.000 · 12:45 | ابطال رخ داد: M5 زیر 4151.000 بست · 12:45 — *his* / بالای … — *approved 2026-11-01* |
| `invalidation.TRADES_BEYOND.LONG` / `SHORT` | price traded beyond it (SP2L's) | Invalidated: traded below 4157.000 · 12:57 | ابطال رخ داد: معامله زیر 4157.000 · 12:57 / بالای … — *approved 2026-11-01* |
| `oneR` | the quote reached 1R (an open position) | 1R reached: 4158.000 · 14:07 | 1R رسید: 4158.000 · 14:07 — *approved 2026-11-01* |
| `leg2.LONG` / `SHORT` | a fresh M5 signal in direction after the fill | Leg 2 condition: a fresh M5 buy signal · 12:55 | شرط لگ 2: سیگنال تازهٔ M5 خرید · 12:55 / فروش — *approved 2026-11-01* |
| `exit` | his exit time came | Exit time reached: 19:30 | زمان خروج رسید: 19:30 — *approved 2026-11-01* |

**«صدای شرط‌های پلن»** — Settings → «هشدارها», this browser's, off by default

| key | where | English | Farsi |
|---|---|---|---|
| `sound.title` | the block's name (and the search) | Plan condition sound | صدای شرط‌های پلن — *approved 2026-11-01* |
| `sound.label` | the tick | A short sound when one of a plan’s execution rules fires | یک صدای کوتاه وقتی یکی از قواعد اجرای پلن رخ می‌دهد — *approved 2026-11-01* |

**Questions for the owner**
- Q1: the time on a line is **his clock**, as on «سیگنال‌های امروز (سایه)» — the broker's 12:15 M5 close reads «12:45»
  in Tehran. The broker's minute (the one on his MetaTrader chart) is kept with the rule and written in `day.md`; the
  tooltip that would have shown it on screen was cut by scope-warden. Keep his clock, or show the broker's?
  **Ruled 2026-11-01: his clock** — the same basis as «سیگنال‌های امروز (سایه)». The code already prints it so
  (`client/features/plan-conditions/lines.ts`, `conditionLine`); nothing changed but this record.

## 104. BRK-1 — a breakout snapshot on every #plan and #trade, and the automatic #analysis link (BRK-1, D-867 … D-875) — **APPROVED by the owner, 2026-11-01** (BRK-2's brief: "Q1: an approach that is neither spike nor channel reads «بدون رویکرد» (not «بی‌رویکرد»). Q2: yes, the news part states its direction — before the event: «خبر ۴۵ دقیقهٔ دیگر»; after it: «خبر ۴۵ دقیقه پیش». Same compact style, no extra words.")

His words (the brief of 2026-10-28) are «بریک‌اوت: فشردگی 0.62 · ۳ تاچ · کانال · جا 2.4R · لندن · خبر 45 دقیقه» and
«بریک‌اوت: نامعلوم». The rest were proposed, and are approved with the section (Q1 and Q2 as he ruled them). Figures are Latin (UX rule 5): the brief's «۳ تاچ» is written «3 تاچ»; the ratio
and R are written to hundredths, as stored («جا 2.40R»). A part the journal could not derive is left out of the line —
never shown as zero; a snapshot with no part at all reads «بریک‌اوت: نامعلوم»; a snapshot still being read (a minute or two
after the save; a #trade he typed, until the sync fills MetaTrader's stamp) and a card from before BRK-1 show no line.

**The breakout line** — one read-only line on a #plan's and a #trade's card, no control
(`client/features/breakouts/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `lead` | the line's first word | Breakout: | بریک‌اوت: — *his* |
| `unknown` | a snapshot the journal could derive nothing for | Breakout: unknown | بریک‌اوت: نامعلوم — *his* |
| `compression` | mean range of the last 6 M5 bars ÷ ATR | compression 0.62 | فشردگی 0.62 — *his* |
| `touches` | visits to the level's ± ¼ ATR band, last 120 M5 bars | 3 touches / 1 touch | 3 تاچ — *his* |
| `approach.SPIKE` / `CHANNEL` / `NONE` | how price came to the level | spike / channel / no approach | اسپایک — *approved 2026-11-01* / کانال — *his* / بدون رویکرد — *his, 2026-11-01* (was «بی‌رویکرد») |
| `room` | entry → the nearest opposing swing, in R of its stop | room 2.40R | جا 2.40R — *his* |
| `session.*` | the broker-clock session of the moment | Asia · London open · London · New York open · New York · off-session | آسیا · شروع لندن · لندن (*his*) · شروع نیویورک · نیویورک · خارج از سشن — *approved 2026-11-01* |
| `news.ahead` | the nearest release still ahead | news in 45 min | خبر 45 دقیقهٔ دیگر — *his, 2026-11-01* (was «خبر 45 دقیقه دیگر») |
| `news.since` | the nearest release passed | 20 min after news | خبر 20 دقیقه پیش — *his, 2026-11-01* (was «20 دقیقه پس از خبر») |
| `news.now` | a release at the moment itself | news now | هم‌زمان با خبر — *approved 2026-11-01* |

**The automatic #analysis link** — one line on a #plan while its link is still the one the journal made, with its
one-press undo (no dialog, the brief's item 3)

| key | where | English | Farsi |
|---|---|---|---|
| `link.line` | the line, with the analysis's time on his clock | Linked automatically to the #analysis of 12:10 | پیوند خودکار به #analysis ساعت 12:10 — *approved 2026-11-01* (the brief's «خودکار») |
| `link.undo` | the one press | Unlink | برداشتن — *approved 2026-11-01* |
| `link.done` | the toast after it (S4) | The #analysis link was removed | پیوند #analysis برداشته شد — *approved 2026-11-01* |
| `link.failed` | the toast when the save did not go through | The link was not removed — try again | پیوند برداشته نشد — دوباره امتحان کنید — *approved 2026-11-01* |

**The #analysis symbol** (his ruling of 2026-11-01) — no new words: the #analysis form's selector is the plan form's own
«نماد» with its «—» for "not known" (`RISK_WORDS.fields.symbol`) — while a scenario of his is open, the scenario's own «نماد»
names it instead, so the form never shows two — and the card's history names the field «نماد». On the
card the symbol stands beside the timeframe in the header («XAUUSD · M15»).

**Questions for the owner**
- Q1: «بی‌رویکرد» for NONE (price came at the level against the card, or not at all) — or another word?
  **Ruled 2026-11-01: «بدون رویکرد»** — `client/features/breakouts/locale/fa.ts` `approach.NONE`, now pinned in
  `breakouts.test.ts`.
- Q2: the news part names its direction («… دقیقه دیگر» / «… دقیقه پس از خبر»); the brief's example did not. Keep the
  direction, or the brief's bare «خبر 45 دقیقه»?
  **Ruled 2026-11-01: keep the direction, in the brief's compact style** — «خبر 45 دقیقهٔ دیگر» before the release,
  «خبر 45 دقیقه پیش» after it (his ۴۵ written Latin, UX rule 5). The English lines are unchanged.

## 105. BRK-2 — what price did after a #plan, as a quiet badge (BRK-2, D-876 … D-879) — **APPROVED by the owner, 2026-11-01** (SIM-4's brief: "Q1: «ادامه نداد» for STOPPED stands (it covers both a stop hit and a drift that followed through to neither side). Q2: a false break reads «شکست کاذب». Q3: no lead word on the badge — it sits on the plan card and needs no label; «ادامه داد · حداکثر 2.35R» style stands.")

His brief (2026-10-28) names the four verdicts in English only — NO_TRIGGER, FAILED, FOLLOWED, STOPPED — and asks for "a
quiet badge on the plan card"; every Farsi word below was proposed, and is approved with the section. The badge appears once the plan's broker day is over
(written silently, never announced), as one outlined tag under the breakout line, with no colour and no control. The R is
the best move a position from the plan's entry would have had, truncated to hundredths, Latin (UX rule 5); «حداکثر» so it
is never read as his result. A plan that never reached its entry has no R on the badge; a plan with no entry, stop or
direction is never stamped and shows nothing.

**The outcome badge** (`client/features/breakouts/locale/{en,fa}.ts`, `outcome.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `outcome.FOLLOWED` | reached 1.5R before its stop within 2 h of the entry | followed through | ادامه داد — *approved 2026-11-01* |
| `outcome.STOPPED` | its stop first, or neither 1.5R nor the stop within 2 h (his ruling R1) | did not follow through | ادامه نداد — *his, 2026-11-01* |
| `outcome.FAILED` | an M5 bar closed back through the level within the entry's first three bars | false break | شکست کاذب — *his, 2026-11-01* |
| `outcome.NO_TRIGGER` | the entry never reached before the broker day's end | not triggered | فعال نشد — *approved 2026-11-01* |
| `outcome.max` | the best move, after the verdict and a « · » | max 2.35R | حداکثر 2.35R — *approved 2026-11-01* |

As shown: «ادامه داد · حداکثر 2.35R», «ادامه نداد · حداکثر 0.40R», «شکست کاذب · حداکثر 0.20R», «فعال نشد».

**Questions for the owner**
- Q1: STOPPED covers "did not follow through" as well as "stopped" (R1), so its word is «ادامه نداد», not «استاپ خورد».
  Keep it, or another word?
  **Ruled 2026-11-01: «ادامه نداد» stands** — it covers both a stop hit and a drift that followed through to neither side.
- Q2: «شکست کاذب» for FAILED — or your own word for a false break (e.g. «فیک‌اوت»)?
  **Ruled 2026-11-01: «شکست کاذب».**
- Q3: the badge has no lead word; beside «بریک‌اوت: …» it reads as the breakout's outcome. Add one (e.g. «نتیجه:»), or
  leave it bare?
  **Ruled 2026-11-01: no lead word** — the badge sits on the plan card and needs no label; «ادامه داد · حداکثر 2.35R»
  stands. Nothing changed in the code but this record and the locale comments: `client/features/breakouts/locale/fa.ts`
  already held these words, and `breakouts.test.ts` («the outcome badge») already pins each whole line exactly, with no
  lead word before the verdict.

## 106. SIM-4 — the mechanical player: its switch, its day, its cards (SIM-4, D-881 … D-884) — **APPROVED by the owner, 2026-11-02** (SIG-C's brief: "Q1: «بازیکن مکانیکی» stands as the switch label. Q2: yes — the day line leads with «مکانیکی:». Q3: the twin account's display name is Farsi: «مکانیکی · <the SIM account's name>» (the account's own name keeps whatever script it has).")

His brief (2026-11-01) asks for "the toggle, a quiet per-day summary line of the mechanical result (no banner, no alert)",
and that the player's plans be "clearly marked MECHANICAL". Every Farsi word below was proposed, and is approved with the section. scope-warden cut the
rest: no word for each reason a hit was skipped (the reasons are stored, and shown nowhere yet — STATS-1's), and no toast
on the switch (the switch's own pressed state says what the press did; alerts are off in the simulator). Figures Latin
(UX rule 5); money first, R after (RESEARCH_RULES R5); an R that cannot be said is left out, never written 0.

**The switch and the day's line** — in the simulator's transport bar, beside «معاملهٔ دستی»
(`client/features/sim/player/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `switch` | the toggle (pressed = on); on the twin's own page it is not drawn | Mechanical player | بازیکن مکانیکی — *his, 2026-11-02* |
| `noRiskPct` | beside the switch, while it is on and his SIM account has no risk % (the owner's ruling R5: nothing is guessed) | Your SIM account has no risk %: the player takes nothing | درصد ریسک حساب شبیه‌ساز تعیین نشده — بازیکن معامله‌ای نمی‌گیرد — *approved 2026-11-02* |
| `line` | the played day's line: net, R, trades | Mechanical: +140.00 USD · +1.40R · 3 trades | مکانیکی: +140.00 USD · +1.40R · 3 معامله — *his, 2026-11-02* |
| `open` | after the line, while a trade is still open | (1 open) | (1 باز) — *approved 2026-11-02* |
| `noTrade` | a day it took nothing | Mechanical: no trade | مکانیکی: معامله‌ای نبود — *his, 2026-11-02* |
| `failed` | the press did not reach the simulator | The player did not switch — try again | بازیکن تغییر نکرد — دوباره امتحان کنید — *approved 2026-11-02* |
| `held` | a switch-on refused: the twin of a SIM account he deleted still holds the player's login (data-integrity-reviewer — said, never solved by a delete of its own) | An earlier mechanical account still holds the player's login: delete it under Accounts to start a new one | یک حساب مکانیکی قبلی هنوز لاگین بازیکن را دارد — برای شروع دوباره، آن را در «حساب‌ها» حذف کنید — *approved 2026-11-02* |

**On its cards** — the twin's day, drawn as the player's (`MechanicalBadge`): where his actions would be, the one word;
no edit, no delete, no star, no tags (P5)

| key | where | English | Farsi |
|---|---|---|---|
| `badge` | a card of the twin account | Mechanical | مکانیکی — *approved 2026-11-02* |

**The twin's account name** — written once by the simulator at his first switch-on (`server/sim/player/twin.ts`
`MECHANICAL_NAME`), a name like «Sim 10000001», not a word of the copy layer: «مکانیکی · <his SIM account's name>» —
*his, 2026-11-02* (was «Mechanical · <his SIM account's name>»).

**Questions for the owner**
- Q1: «بازیکن مکانیکی» for the switch — or a shorter word (e.g. «مکانیکی»), given the line beside it already says it?
  **Ruled 2026-11-02: «بازیکن مکانیکی» stands** as the switch label — `client/features/sim/player/locale/fa.ts` already
  held it; nothing changed but this record and the locale's header comment.
- Q2: «مکانیکی:» as the line's lead word — the same word as the badge — or another? **Ruled 2026-11-02: yes — the day
  line leads with «مکانیکی:»**, as `fa.ts` already wrote it and `player.test.ts` already pins the whole line.
- Q3: the twin's account name in English («Mechanical · Sim …»), as «Sim <login>» is — or Farsi («مکانیکی · …»)?
  **Ruled 2026-11-02: Farsi, «مکانیکی · <the SIM account's name>»** — the account's own name keeps whatever script it
  has. `MECHANICAL_NAME` is now «مکانیکی» (`twin.ts`), and `routes.integration.test.ts` pins the name the first
  switch-on writes (red against the English one first). A twin made before this keeps its stored name — the name is
  written once, and the twin's own form refuses an edit (D-882, D-885).

## 107. SIG-C — edge health in the header, the execution gap of a taken signal (SIG-C, D-886 … D-890) — **APPROVED by the owner, 2026-11-02** (STATS-1A's brief: "Q1: Latin digits, two places stand («+9.80R» · «5.10%»). Q2: «فاصلهٔ اجرا، هفتهٔ گذشته» stands. Q3: «بک‌تست:» and «هدف · استاپ · سربه‌سر · پایان روز» stand. Q4: «افت» stands.")

His brief (2026-11-02) gives the header line in his own words — «سلامت لبه ۶۰ روز: +9.8R · ۱۱ روز ترند · افت ۵.۱٪», greyed
«نمونه کم» when there are fewer than 8 trend days — and asks for "the gap in R per trade and summed per week". The line is
his; it is written here in the journal's figures: Latin digits (UX rule 5 — `no-locale-digits.test.ts` refuses «۶۰»),
R and % to two places as every other R and percentage in the journal (`signedR`, `formatPct`), a real minus. Every
other Farsi word below was proposed, and is approved with the section. Nothing here is a control or an alert: three calm read-only lines (§9 S5). The header
lines show on today's tab only, under the news, once the weekly pass has run; nothing before the first run.

**The header** — the last row of «وضعیت روز» (`client/features/edge-health/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `health` | the newest week's run: window days, ΣR, trend days, max drawdown | Edge health, 60 days: +9.80R · 11 trend days · drawdown 5.10% | سلامت لبه 60 روز: +9.80R · 11 روز ترند · افت 5.10% — *his, 2026-11-02 (Latin digits, two places — his ruling, Q1)* |
| `few` | after it, the whole line greyed, under 8 trend days | small sample | نمونه کم — *his, 2026-11-02* |
| `week` | under it, when the run's last week holds a taken signal: the summed gap, money first (R5) | Execution gap, last week: −42.00 USD · −0.35R · 2 trades | فاصلهٔ اجرا، هفتهٔ گذشته: −42.00 USD · −0.35R · 2 معامله — *his, 2026-11-02 (Q2)* |

**On a #trade taken from a shadow signal** — one line under its breakout line

| key | where | English | Farsi |
|---|---|---|---|
| `trade` | the backtest's walk of the same signal: its fill (E1) and leg-1 exit, its outcome, and the gap | Backtest: entry 4129.19 · exit 4122.47 (target) — gap −0.12R · −12.00 USD | بک‌تست: ورود 4129.19 · خروج 4122.47 (هدف) — فاصله −0.12R · −12.00 USD — *his, 2026-11-02 (Q3)* |
| `tradeUnfilled` | the backtest's limit never filled within its six bars: the whole of his R is the gap | Backtest: not filled — gap +0.96R · +102.00 USD | بک‌تست: پر نشد — فاصله +0.96R · +102.00 USD — *approved 2026-11-02* |
| `outcome.TARGET` · `STOP` · `BE` · `TIME` | the backtest's leg-1 outcome, in brackets | target · stop · breakeven · day end | هدف · استاپ · سربه‌سر · پایان روز — *his, 2026-11-02 (Q3)* |

**Questions for the owner**
- Q1: the brief's «+9.8R» and «۵.۱٪» are written «+9.80R» and «5.10%» — Latin, two places, as every R and percentage in the
  journal. Keep, or one place for this line alone? **Ruled 2026-11-02: Latin digits, two places stand** («+9.80R» ·
  «5.10%») — `client/features/edge-health/locale/fa.ts` already wrote them so and `edge-health.test.ts` already pins
  the whole line; nothing changed but this record and the locale's header comment.
- Q2: «فاصلهٔ اجرا، هفتهٔ گذشته» for the week's summed gap (his trades against the backtest's walk of the same signals) —
  or your own word for the execution cost? **Ruled 2026-11-02: «فاصلهٔ اجرا، هفتهٔ گذشته» stands.**
- Q3: «بک‌تست:» as the #trade line's lead word, and «هدف · استاپ · سربه‌سر · پایان روز» for the backtest's outcome — or
  others? **Ruled 2026-11-02: «بک‌تست:» and «هدف · استاپ · سربه‌سر · پایان روز» stand.**
- Q4: «افت» is the reference's own max drawdown: close-to-close over the days with a trade, the peak taken from the first
  such day's close (`pyramid_run.py`'s `mdd`, ported as it is — D-886). Keep the word, or «حداکثر افت»? **Ruled
  2026-11-02: «افت» stands.**

## 108. STATS-1A — «آمار», the statistics page, part 1 (STATS-1A, D-893 … D-903) — **APPROVED by the owner, 2026-11-02** (STATS-1B's brief: "Q1: Latin digits stand — «1.3–2.0 بازهٔ شروع». Q2: the line is «کمترین اکوئیتی روز»; the hollow worst-case point is labelled «≤ بدترین حالت» with the tooltip «برآورد از بدترین حرکت معامله‌ها — اکوئیتی واقعی روز از این پایین‌تر نرفته است». Q3: gate rows overridden reads «ورود با وجود هشدار پنل» (replaces the proposed wording). Q4: the small-samples HEADING is «نمونه‌های کم»; the per-cell label stays «نمونه کم».")

His brief (2026-11-02) names the blocks in his own words — «اجرای پلن», «چه چیزی کار می‌کند», «چه چیزی هزینه داشت»,
«منحنی اکوئیتی», «روز بعد از سقف جدید», «ذخیرهٔ CSV» — and the caption «۱.۳–۲.۰ بازهٔ شروع»; «نمونه کم» is §107's, «مکانیکی»
§106's, «خروجی برای AI» the day review's (§59), «طبق پلن بودم؟»'s answers «بله · تا حدی · نه» §48's. Every other word
below is proposed. Figures Latin (UX rule 5 — `no-locale-digits.test.ts` refuses «۱.۳»); money first, R after it (R5).
Labels and figures only: no sentence on the page advises (the brief's standing rule). Part 2's blocks have no word yet.

**The page** (`client/features/stats/locale/{en,fa}.ts`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the sidebar item and the page's title | Statistics | آمار — *proposed* |
| `from` · `to` | the range's two date boxes | From · To | از · تا — *proposed* |
| `loadError` | the report could not be read | The statistics could not be read: … | آمار خوانده نشد: … — *proposed* |
| `empty` | a range with no trade — what to do next (UX rule 8) | No trade in this range — widen the range, or record a #trade first. | در این بازه معامله‌ای نیست — بازه را بزرگ‌تر کنید، یا اول یک #trade ثبت کنید. — *proposed* |
| `mode.SIM` · `mode.MECHANICAL` | the badge over a SIM account's, or the mechanical player's, report | Simulator · Mechanical player | شبیه‌ساز · مکانیکی — *proposed* · *§106* |
| `small` | a cell under five trades, in place of its figures | small sample | نمونه کم — *§107* |
| `noR` | where a trade had no stop to measure R by | no R | بدون R — *proposed* |

**«اجرای پلن»** — the block the page opens with

| key | English | Farsi |
|---|---|---|
| `execution.title` | Plan execution | اجرای پلن — *his* |
| `execution.fromPlan` | From a plan: 4 of 13 | از پلن: 4 از 13 — *proposed* |
| `execution.adherence` | Followed the plan? yes 3 · partly 1 · no 1 · not answered 8 | طبق پلن بودم؟ بله 3 · تا حدی 1 · نه 1 · بی‌پاسخ 8 — *proposed* (the answers §48's) |
| `execution.exits` | Closes by my rule: 5 of 12 · other 6 · reason not known 1 | خروج طبق قانون: 5 از 12 · دیگر 6 · دلیل نامعلوم 1 — *proposed* («خروج طبق قانون» GREEN-3's) |
| `execution.gates` | Entered despite a panel warning: 2 of 13 (3 rows) | ورود با وجود هشدار پنل: 2 از 13 (3 ردیف) — *his, 2026-11-02 (Q3)* |
| `execution.mistakes` | Mistakes per trade: 0.31 (4 tags, n 13) | اشتباه در هر معامله: 0.31 (4 برچسب، n 13) — *proposed* |
| `execution.outside` | Setup outside the account's list: 1 of 9 | ستاپ خارج از فهرست حساب: 1 از 9 — *proposed* |

**The cells** — «چه چیزی کار می‌کند», «چه چیزی هزینه داشت», the mistakes, the small samples

| key | English | Farsi |
|---|---|---|
| `works` · `costs` | What works · What cost | چه چیزی کار می‌کند · چه چیزی هزینه داشت — *his* |
| `mistakes` · `smallTitle` · `none` | Mistakes · Small samples · None in this range. | اشتباه‌ها · نمونه‌های کم · در این بازه نیست. — *proposed* |
| `columns.cell` · `.sum` · `.perTrade` | Cell · Total · Per trade | خانه · جمع · هر معامله — *proposed* (`n` stays n) |
| `dimension.*` | Setup · Entry · Mood at entry · Session · Plan age · Since the last loss · Trade of the day · Exit · Day after a new peak | ستاپ · نوع ورود · حال هنگام ورود · سشن · سن پلن · فاصله از آخرین زیان · معاملهٔ چندم روز · خروج · روز بعد از سقف جدید — *proposed*, the last *his* |
| `key.*` | not recorded · no plan · under 10 min · 10–60 min · over 60 min · under 15 min · 15 min or more · no loss before it · mixed · yes · no · trade 2 · trade 3 or later | ثبت نشده · بدون پلن · کمتر از 10 دقیقه · 10 تا 60 دقیقه · بیش از 60 دقیقه · کمتر از 15 دقیقه · 15 دقیقه یا بیشتر · بدون زیان قبلی · چندگانه · بله · نه · معاملهٔ 2 · معاملهٔ 3 به بعد — *proposed* |

An entry type, an exit reason, a mood and a session are named in the words their chips and lines already use
(`VALUE_LABELS`, `MOOD_LABELS`, the #trade's stamps line); a setup by his own name.

**The mistake registry** (`client/features/cards/kinds/trade/review/locale/{en,fa}.ts`) — RES-1 item 1, entered now (the
owner's ruling R3, 2026-11-02): `mistake.PRE_SPEND` — Pre-spent unearned profit — پیش‌خرج سود نیامده — *his (RES-1 brief)*.
The tag is pickable on a #trade like the other eleven.

**«منحنی اکوئیتی»**

| key | English | Farsi |
|---|---|---|
| `equity.title` | Equity curve | منحنی اکوئیتی — *his* |
| `equity.question` | the chart's title, a question (UI_DESIGN_SYSTEM §6): Where does the account stand, and how near did it come to the firm's limits? | حساب کجا ایستاده و چقدر به حدهای پراپ نزدیک شد؟ — *proposed* |
| `equity.legend.*` | Balance · Lowest equity of the day · Peak · Total limit (R31) · Daily limit (R30) · ≤ worst case | موجودی · کمترین اکوئیتی روز · سقف · حد کل (R31) · حد روزانه (R30) · ≤ بدترین حالت — *approved*; «کمترین اکوئیتی روز» and «≤ بدترین حالت» *his, 2026-11-02 (Q2)* |
| `equity.legend.boundHint` | the hollow point's (i), in the shelf's `InfoHint` (DS §3): Estimated from the trades’ worst moves — the day’s real equity went no lower than this | برآورد از بدترین حرکت معامله‌ها — اکوئیتی واقعی روز از این پایین‌تر نرفته است — *his, 2026-11-02 (Q2)* |
| `equity.profitFactor` · `noLoss` | Profit factor 2.00 (n 12) · Profit factor: no loss (n 3) | ضریب سود 2.00 (n 12) · ضریب سود: بدون زیان (n 3) — *proposed* |
| `equity.caption` | 1.3–2.0 starting range | 1.3–2.0 بازهٔ شروع — *his, in Latin digits (Q1)* |
| `equity.drawdown` · `ofPeak` | Max drawdown: −7.06 USD · −1.50R · 0.07% of the peak · 4 trades | بیشترین افت: −7.06 USD · −1.50R · 0.07% از سقف · 4 معامله — *proposed* |
| `equity.streak` · `trades` | Longest losing streak: 2 trades · −7.06 USD · −1.50R | طولانی‌ترین زنجیرهٔ زیان: 2 معامله · −7.06 USD · −1.50R — *proposed* |
| `equity.worstDay` · `noneYet` | Worst day: 2026-10-20 · +2.36 USD · +0.50R · none | بدترین روز · ندارد — *proposed* |

**The missed setups, and the exports**

| key | English | Farsi |
|---|---|---|
| `missed.title` | Missed setups | ستاپ‌های از دست رفته — *proposed* («از دست رفت» GREEN-3's) |
| `missed.line` | 2 missed — to the target 1 · to the stop 0 · neither 0 · unclear 0 · not read 1 | 2 از دست رفته — به هدف 1 · به حد ضرر 0 · هیچ‌کدام 0 · نامعلوم 0 · خوانده نشده 1 — *proposed* |
| `exports.csv` | Save CSV | ذخیرهٔ CSV — *his* |
| `exports.csvDone` | Saved in <folder> | ذخیره شد در <folder> — *proposed* |
| `exports.csvNone` | No folder chosen — nothing was written. | پوشه‌ای انتخاب نشد — چیزی نوشته نشد. — *proposed* |
| `exports.csvRefused` · `failed` | Not saved: … · Not done: … | ذخیره نشد: … · انجام نشد: … — *proposed* |
| `exports.aiDone` | 7 days and the range's statistics written in <folder> | 7 روز و آمار بازه نوشته شد در <folder> — *proposed* |

**Questions for the owner**
- Q1: the brief's caption «۱.۳–۲.۰ بازهٔ شروع» is written «1.3–2.0 بازهٔ شروع» — Latin digits, as every figure in the
  journal (UX rule 5). Keep? **Ruled 2026-11-02: Latin digits stand** — already so; record only.
- Q2: «کمترین اکوئیتی روز» for the equity line (your ruling R1: the day's lowest equity from the MAE readings), and the
  hollow point's «توخالی: بدترین حالت پوزیشن‌های هم‌زمان» — or other words? **Ruled 2026-11-02: the line is «کمترین
  اکوئیتی روز»; the hollow point is «≤ بدترین حالت», its tooltip «برآورد از بدترین حرکت معامله‌ها — اکوئیتی واقعی روز از
  این پایین‌تر نرفته است»** — the (i) of the shelf's `InfoHint` beside the legend's word (help text, keyboard-reachable;
  DS §3 forbids a native `title=`); nothing added inside the chart's SVG.
- Q3: «ورود زیر ردیف هشدار پنل حجم» for "gate rows overridden" (a trade filled while a ✖/⚠ row of the sizing panel stood:
  Q1, «روز تمام شده», «حس جبران؟», «تاچ اول») — or a shorter word of yours? **Ruled 2026-11-02: «ورود با وجود هشدار
  پنل»** (English "Entered despite a panel warning", `stats.md` the same).
- Q4: «نمونه‌های کم» (plural) as the small samples' heading, with «نمونه کم» in each cell — or «نمونه کم» for both?
  **Ruled 2026-11-02: «نمونه‌های کم» the heading, «نمونه کم» each cell** — already so; record only.

## 109. STATS-1B — «آمار», the statistics page, part 2 (STATS-1B, D-905 … D-908) — **APPROVED by the owner, 2026-11-03** (LIVE-1 + READ-1's brief: "Q1–Q5: every proposed word stands as written. Q6: a trade with NO mood set is EXCLUDED from PERFORMANCE's mood part (its n falls); an unknown is never counted as clean." — D-909)

His words from the briefs: the two captions «زیان با فرایند درست = داده» and «سود با فرایند شکسته = خطر», «پیش‌بینی بریک‌اوت»,
«ضبط حرکت», «مکانیکی در برابر من», «کمترین»; «ادامه داد» and «فعال نشد» are §105's, «فشردگی · تاچ · جا · خبر» and BRK-1's
approach and session names §104's, «مکانیکی» §106's, «نمونه کم» §107's. Every other word below is proposed. Figures Latin
(UX rule 5); money first, R after it (R5); labels and figures only — on the 2×2 nothing but its labels and his captions.
`client/features/stats/locale/{en,fa}.ts`.

**«فرایند × نتیجه»** — Jeff's 2×2

| key | English | Farsi |
|---|---|---|
| `process.title` | Process × outcome | فرایند × نتیجه — *proposed* |
| `process.right` · `broken` · `won` · `lost` | Process right · Process broken · Won · Lost | فرایند درست · فرایند شکسته · سود · زیان — *proposed* (his brief's words) |
| `process.captionLost` | Loss with the right process = data | زیان با فرایند درست = داده — *his* |
| `process.captionWon` | Profit with a broken process = danger | سود با فرایند شکسته = خطر — *his* |
| `process.trades` | the disclosure over a cell's trades: Trades (5) | معامله‌ها (5) — *proposed* |

**The three skills**

| key | English | Farsi |
|---|---|---|
| `skills.title` | Three skills, by month | سه مهارت، ماهانه — *proposed* |
| `skills.name.*` | Idea · Execution · Performance | ایده · اجرا · عملکرد — *proposed* |
| `skills.lowest` | lowest | کمترین — *his* |

**«پیش‌بینی بریک‌اوت»** and **«ضبط حرکت»**

| key | English | Farsi |
|---|---|---|
| `breakouts.title` | Breakout anticipation | پیش‌بینی بریک‌اوت — *his* |
| `breakouts.stamped` | Plans stamped: 8 · not triggered: 1 | پلن‌های مهرخورده: 8 · فعال نشد: 1 — *proposed* («فعال نشد» §105's) |
| `breakouts.columns.*` | Bucket · Triggered · Followed · Taken trades | دسته · فعال‌شده · ادامه داد · معامله‌های گرفته‌شده — *proposed* («ادامه داد» §105's) |
| `breakouts.dimension.*` | Compression · Touches · Approach · Session · Room · News | فشردگی · تاچ · رویکرد · سشن · جا · خبر — *§104's*, «رویکرد» and «سشن» *proposed* |
| `breakouts.key.*` | under 0.60 · 0.60–0.80 · over 0.80 · 2 touches · under 1.50R · 1.50R or more · under 15 min · 15 min or more · not known | کمتر از 0.60 · 0.60–0.80 · بیش از 0.80 · 2 تاچ · کمتر از 1.50R · 1.50R یا بیشتر · کمتر از 15 دقیقه · 15 دقیقه یا بیشتر · نامعلوم — *proposed*; every edge is printed from the constant the report buckets by, never typed in the copy |
| `capture.title` | Move capture | ضبط حرکت — *his* |
| `capture.trades` · `median` | Trades with an excursion reading: 6 · Median capture: 40.00% (n 5) | معامله با خوانش حرکت: 6 · میانهٔ ضبط: 40.00% (n 5) — *proposed* |
| `capture.available` · `realised` · `givenBack` | Best moves · Realised · Given back | بهترین حرکت‌ها · محقق‌شده · پس‌داده — *proposed* |

**«مکانیکی در برابر من»** and **speed**

| key | English | Farsi |
|---|---|---|
| `versus.title` | Mechanical vs me | مکانیکی در برابر من — *his* |
| `versus.only` | said on the block when there is nothing to compare: Compares only the simulator days on which the mechanical player placed a plan — none in this range. | فقط روزهایی از شبیه‌ساز را مقایسه می‌کند که بازیکن مکانیکی در آن‌ها پلن گذاشت — در این بازه روزی نیست. — *proposed* |
| `versus.days` · `me` · `player` | Days the player placed a plan: 2 · Me · Mechanical player | روزهایی که بازیکن پلن گذاشت: 2 · من · مکانیکی — *proposed*, «مکانیکی» *§106's* |
| `speed.title` · `analysisToPlan` · `planToSend` | Speed · Analysis → plan · Plan → send | سرعت · تحلیل ← پلن · پلن ← ارسال — *proposed* |
| `speed.median` | median 3 min 30 s (n 6) | میانه 3 دقیقه 30 ثانیه (n 6) — *proposed* (the units the stop lines already use) |

**The five definitions ruled with the plan (2026-11-02), set out here so the words and the arithmetic are read together**
(scope-warden's must-fix: a formula the brief did not give is shown to him, never buried in code). Approving the plan
ruled them; a change is a new ruling and the code follows it.
- D1 — a skill's score is the mean of its parts that each have n ≥ 5, 0–100; no such part: its n and «نمونه کم».
- D2 — IDEA's grade part is `50 + (A's follow-through % − C's) ÷ 2`, only with ≥ 5 triggered plans of A and of C.
- D3 — a pyramid add takes its leg 1's entry verdict (the add sits off the level by design).
- D4 — "size within the panel" is lots ≤ the panel's lots.
- D5 — adherence is «بله» of the answered; «تا حدی» is not «بله».
- Not measured: "legs with precondition met" — no stored fact says it per leg; it is in the DATA_DICTIONARY's text only.

**Questions for the owner**
- Q1: «فرایند × نتیجه» as the 2×2's title, with «فرایند درست / شکسته» and «سود / زیان» as its labels — or your words?
- Q2: «ایده · اجرا · عملکرد» for IDEA · EXECUTION · PERFORMANCE, under «سه مهارت، ماهانه»?
- Q3: «پلن‌های مهرخورده» (stamped by BRK-2) and «فعال‌شده» (triggered) in «پیش‌بینی بریک‌اوت» — or other words?
- Q4: «بهترین حرکت‌ها · محقق‌شده · پس‌داده» for what the best moves offered, what was realised and what was given back?
- Q5: «مکانیکی در برابر من»'s empty sentence, and «تحلیل ← پلن» / «پلن ← ارسال» for the two speeds?
- Q6 (a definition, raised by `data-integrity-reviewer`, m4): PERFORMANCE's mood part counts a trade with **no mood set**
  as clean (not one of your end moods), while the 2×2 counts every unknown as «فرایند شکسته». Keep it, or leave a trade with
  no mood out of that part (its n then falls)?

## 110. LIVE-1 + READ-1 — #live, one card under another, and the read screen (LIVE-1, AMENDMENT A, READ-1, D-910 … D-914) — **APPROVED by the owner, 2026-11-03** (MENTOR-1A's brief: "Q1–Q7 all stand exactly as proposed («حین معامله», «پیش‌نویس» + its hint, «زیر کارتی بالاتر» / «جدا کردن از کارت بالا», the nine refusal sentences, «خواندن», the format bar's words, and the no-selection line)." — D-915)

His words from the briefs: «#live» (the hashtag, never translated), «دستی» (FIELD-1E's actor word, which a drop's link
reads in the history), «2 کارت متصل». «بازگردانی» and «بستن» are §17's and §21's (the deletion strip), «یادداشت» §35's,
«معاملهٔ مربوط» §72's. Every other word below is proposed. Figures Latin (UX rule 5).

**#live** — `client/features/cards/kinds/live/locale`, `client/features/live-cards/locale`

| key | English | Farsi |
|---|---|---|
| `label` | Mid-trade — the kind's name where a sentence names it («حذف کارت …») | حین معامله — *proposed* |
| `note` | Note — its form's text box | یادداشت — *§35's* |
| `locked` | Its time and its trade are the moment the journal filed; the text is yours. | زمان و معامله‌اش همان لحظه‌ای است که ثبت شد؛ متنش با شماست. — *proposed* |
| `draft` · `draftHint` | Draft · Made from your edit of the open trade; it stays a draft until you edit it. | پیش‌نویس · از ویرایش شما روی معاملهٔ باز ساخته شد؛ تا آن را ویرایش نکنید پیش‌نویس می‌ماند. — *proposed* |
| `tradeOf` | on a #live filed on another day than its trade: Of the trade of 2026-11-01 22:10 | از معاملهٔ 2026-11-01 22:10 — *proposed* |
| history `live_of_card_id` | Its trade | معاملهٔ مربوط — *§72's* (`settles_card_id`'s words) |
| `permanent.moments` | Its 2 #live cards are deleted too. | 2 کارت #liveش هم حذف می‌شود. — *proposed* |
| `wholeDay.moments` | 1 #live of these trades, filed on another day, is deleted with them for good. | 1 کارت #live از این معامله‌ها که در روزهای دیگر ثبت شده، همراهشان برای همیشه حذف می‌شود. — *proposed* |

**One card under another** — `client/features/attach/locale`

| key | English | Farsi |
|---|---|---|
| `menuTitle` · `menuNone` | Under a card above · No card above it to go under | زیر کارتی بالاتر · کارتی بالاتر برای قرار گرفتن زیرش نیست — *proposed* |
| `option` | 10:00 #note — its first words | 10:00 #note — اولین کلمه‌هایش — *the card's own time, hashtag and words* |
| `detach` | Detach from the card above | جدا کردن از کارت بالا — *proposed* |
| `attached` | Drawn under the card above | زیر کارت بالا قرار گرفت — *proposed* |
| `detached` · `undo` · `dismiss` | Detached · 12 s · Undo · Close | جدا شد · 12 ثانیه · بازگردانی · بستن — *proposed*; the last two *§17's, §21's* |
| `saveError` | Not saved | ذخیره نشد — *the app's own* |
| `refused.NOT_ABOVE` | Only onto an older card, above it. | فقط روی کارتی قدیمی‌تر، بالاتر از آن. — *proposed* |
| `refused.OTHER_DAY` · `OTHER_ACCOUNT` | Only under a card of the same day. · …of the same account. | فقط زیر کارتی از همین روز. · فقط زیر کارتی از همین حساب. — *proposed* |
| `refused.SELF` · `DELETED` · `CYCLE` | A card is never drawn under itself. · That card is in the bin. · That card is itself under this one. | کارت زیر خودش قرار نمی‌گیرد. · آن کارت در سطل است. · آن کارت خودش زیر این کارت است. — *proposed* |
| `refused.PLACED_BY_LINK` | A #live stays under its own trade. | #live زیر معاملهٔ خودش می‌ماند. — *proposed* |
| `refused.LINK_ELSEWHERE` | This trade already answers another plan. | این معامله از قبل به پلن دیگری وصل است. — *proposed* |
| `refused.LINK_NOT_HIS` | That link is set by the sync, not by a drag. | این پیوند را همگام‌سازی می‌گذارد، نه کشیدن. — *proposed* |

**Questions for the owner**
- Q1: «حین معامله» as the kind's name in a sentence (the hashtag stays «#live») — or your word?
- Q2: «پیش‌نویس» for a #live you have not touched yet, with its hint — or another word?
- Q3: «زیر کارتی بالاتر» as the «…» menu's section, and «جدا کردن از کارت بالا» for the detach button?
- Q4: the nine refusal sentences — each says why a drop did not land; words as proposed, or yours?

**The read screen** — `client/features/read-screen/locale`

| key | English | Farsi |
|---|---|---|
| `read` | Read — the card's «…» command, the keyboard's way to the read screen | خواندن — *proposed* |
| `attached` | the meta line on a card with cards drawn under it: 2 attached cards | 2 کارت متصل — *his own* |
| `bar` | Format the selected words — the bar's name for a screen reader | قالب کلمه‌های انتخاب‌شده — *proposed* |
| `size` · `small` · `normal` · `large` | Size · Small · Normal · Large | اندازه · کوچک · عادی · بزرگ — *proposed* |
| `tone` · `amber` · `olive` · `rust` · `none` | Colour · Amber · Olive · Rust · No colour — each name written in its own colour | رنگ · کهربایی · زیتونی · آجری · بی‌رنگ — *proposed* |
| `bold` | Bold | پررنگ — *proposed* |
| `select` | while nothing is selected: Select words in the text to format them. | برای قالب‌بندی، کلمه‌هایی از متن را انتخاب کنید. — *proposed* |
| `saveError` | The formatting was not saved (a toast; the marks go back) | قالب ذخیره نشد — *proposed* |
| `back` · `image` | a screenshot filling the page: Back to the card · Image 2 | بازگشت به کارت · تصویر 2 — *proposed* |

- Q5: «خواندن» as the «…» command that opens the read screen — or your word?
- Q6: the bar's words — «اندازه: کوچک · عادی · بزرگ», «رنگ: کهربایی · زیتونی · آجری · بی‌رنگ», «پررنگ» — as proposed, or yours?
  (The three colours are the journal's own quiet tones; their names are the palette's.)
- Q7: «برای قالب‌بندی، کلمه‌هایی از متن را انتخاب کنید.» as the bar's line while nothing is selected?

## 111. MENTOR-1A — «درس‌ها», the lesson library: the page, the form, the import, «تبدیل به درس» (MENTOR-1A, D-916 … D-919) — **APPROVED by the owner, 2026-11-03** (MENTOR-1B's brief: "Q1–Q5: every proposed word stands («منتور», «نقطهٔ قوت/ضعف», the eleven trigger names, «فعال کردن»/«بایگانی»/«درس‌های پیشنهادی (38)», «ژورنال خودم»/«نوشتهٔ Claude»). Q6: the seeds keep their Persian digits verbatim — lesson text is not a UI figure. Q7: the draft polarities and trigger mappings stand for his review at activation — no change." — D-920)

His words from the brief: «درس‌ها», «تبدیل به درس». The spec's: «درس جدید», «پیش‌نویس» (as a status), «شروع روز
معاملاتی». «N مانده» is the day review's counter (§59), «N از M» the card filter's (§71, his words). Every other word
below is proposed. A file's own keys and codes (`mentor`, `triggers`, `BOGUS`) stay Latin inside a Farsi sentence,
isolated, as typed in the file. Figures Latin (UX rule 5).

**The triggers** — `shared/lessons/triggers.ts` (`TRIGGER_LABELS`, one table for the filter, the chips and the form)

| code | English | Farsi |
|---|---|---|
| `MOOD_END_OF_DAY` | End-of-day mood | حال پایان روز — *proposed* |
| `SECOND_LOSS_TODAY` | Second loss today | ضرر دوم امروز — *proposed* |
| `AFTER_LOSS` | After a loss | بعد از ضرر — *proposed* |
| `PLANNED_WIN` | A planned win | سود با پلن — *proposed* |
| `NEAR_DAILY_CAP` | Near the daily cap | نزدیک سقف روزانه — *proposed* |
| `TRADE_COUNT_REACHED` | Trade count reached | سقف تعداد معامله — *proposed* |
| `NO_PLAN_TRADE` | A trade with no plan | معامله بدون پلن — *proposed* («بدون پلن» his) |
| `NEWS_WINDOW` | News window | پنجرهٔ خبر — *proposed* (the spec's seed 8 says it) |
| `PRE_SESSION` | Start of the trading day | شروع روز معاملاتی — *the spec's* (its tip card's «چرا الان») |
| `GREEN_DAY_CLOSE` | End of a green day | پایان روز سبز — *proposed* |
| `WEEKLY_REVIEW` | Weekly review | مرور هفتگی — *proposed* |

**The page** — `client/features/lessons/locale`

| key | English | Farsi |
|---|---|---|
| `title` · `newLesson` · `import` | Lessons · New lesson · Import… | درس‌ها · درس جدید · وارد کردن… — *his · the spec's · proposed* |
| `empty` | No lesson yet. Write one with «New lesson» (N), or bring in the suggested lessons — they arrive as drafts for you to review. | هنوز درسی نیست. با «درس جدید» (N) یکی بنویسید، یا درس‌های پیشنهادی را بیاورید — به‌صورت پیش‌نویس می‌آیند تا مرورشان کنید. — *proposed* |
| `seeds` | Suggested lessons (38) | درس‌های پیشنهادی (38) — *proposed* |
| `noneMatch` · `shown` | No lesson matches these filters. · 12 of 38 | درسی با این فیلترها نیست. · 12 از 38 — *proposed · §71's* |
| `loadError` | The lessons were not read: … | درس‌ها خوانده نشد: … — *proposed* |
| `filters.*` | Mentor · Search the lessons · Trigger · Any trigger · No trigger · Status | منتور · جست‌وجو در درس‌ها · محرک · همهٔ محرک‌ها · بدون محرک · وضعیت — *proposed* |
| `statuses.*` | Active · Draft · Archived | فعال · پیش‌نویس · بایگانی — *proposed* |
| `polarities.*` | Strength · Weakness | نقطهٔ قوت · نقطهٔ ضعف — *proposed* |
| `sourceKinds.*` | Mentor · Book · Video · Study · My journal · Written by Claude | منتور · کتاب · ویدیو · مطالعه · ژورنال خودم · نوشتهٔ Claude — *proposed* |
| `row.*` | Pinned · From a card · From the review of 2026-10-20 · Make active · Archive · Edit the lesson | سنجاق‌شده · از کارت · از مرور روز 2026-10-20 · فعال کردن · بایگانی · ویرایش درس — *proposed* |
| `status.*` (toasts) | Lesson made active · Lesson archived · Lesson back to draft · Not changed: … | درس فعال شد · درس بایگانی شد · درس به پیش‌نویس برگشت · تغییر نکرد: … — *proposed* |

**The form** — the same locale's `form`

| key | English | Farsi |
|---|---|---|
| `titleNew` · `titleEdit` · `titlePromote` | New lesson · Edit the lesson · Make it a lesson | درس جدید · ویرایش درس · تبدیل به درس — *the spec's · proposed · his* |
| `text` · `left` | The lesson, in your words · 37 left | درس، به زبان خودتان · 37 مانده — *proposed · §59's* |
| `detail` · `mentor` · `sourceKind` · `sourceRef` | Note · Mentor · Kind of source · Source | توضیح · منتور · نوع منبع · منبع — *proposed* |
| `sourceRefHint` | Book and chapter, video and minute, a file or a link | کتاب و فصل، ویدیو و دقیقه، فایل یا لینک — *proposed* |
| `triggers` · `polarity` · `polarityMissing` | When it applies · A strength or a weakness · Say whether it is a strength or a weakness. | کِی به کار می‌آید · نقطهٔ قوت یا ضعف · بگویید نقطهٔ قوت است یا ضعف. — *proposed* |
| `status` · `pinned` | Status · Pinned — in the start-of-day rotation | وضعیت · سنجاق — در چرخش شروع روز — *proposed* |
| `fromCard` · `fromReview` | From a card — it stays its source. · From the review of 2026-10-20 — it stays its source. | از کارت — منبعش می‌ماند. · از مرور روز 2026-10-20 — منبعش می‌ماند. — *proposed* |
| `save` · `saved` · `notSaved` | Save · Lesson saved · The lesson was not saved: … | ذخیره · درس ذخیره شد · درس ذخیره نشد: … — *the app's · proposed* |
| `promote` | Make it a lesson — on a card's «…», and beside a saved review answer | تبدیل به درس — *his* |

**The import** — the same locale's `importDialog`

| key | English | Farsi |
|---|---|---|
| `title` · `pick` | Import lessons · Choose a file… | وارد کردن درس‌ها · انتخاب فایل… — *proposed* |
| `seedsHint` | From the spec and Jeff Holden (SMB). They arrive as drafts; a lesson the library holds is left out. | از مشخصات و Jeff Holden (SMB). به‌صورت پیش‌نویس می‌آیند؛ درسی که در کتابخانه هست دوباره نمی‌آید. — *proposed* |
| `format` | A markdown file: one lesson to a «- » line, its fields indented under it. | فایل markdown: هر درس یک خطِ «- »، و فیلدهایش با تورفتگی زیر آن. — *proposed* |
| `imported` · `skippedIn` | 36 imported as drafts · 2 already in the library · Left out, already there — spec-seeds.md, lines 9, 17 | 36 درس به‌صورت پیش‌نویس وارد شد · 2 تا از قبل در کتابخانه بود · نیامد، چون هست — spec-seeds.md، خط‌های 9، 17 — *proposed* |
| `refused` · `at` | Nothing was imported. Fix these lines and import again: · mine.md, line 5 | چیزی وارد نشد. این خط‌ها را درست کنید و دوباره وارد کنید: · mine.md، خط 5 — *proposed* |
| `errors.UNKNOWN_TRIGGER` · `UNKNOWN_LINE` | an unknown trigger code BOGUS · an unknown field status / a line that is neither a lesson nor a field: … | کد محرک ناشناخته BOGUS · فیلد ناشناخته status / خطی که نه درس است نه فیلد: … — *proposed* |
| `errors.UNKNOWN_VALUE` · `MISSING` · `TOO_LONG` | an unknown kind PODCAST · no mentor · text is 281 characters — too long | مقدار ناشناخته برای kind: PODCAST · mentor ندارد · text 281 نویسه است — بیش از اندازه — *proposed* |
| `errors.FIELD_WITHOUT_LESSON` · `NO_LESSONS` | source is under no lesson · no lesson in the file | source زیر هیچ درسی نیست · هیچ درسی در فایل نیست — *proposed* |
| `notRead` · `notImported` | The file could not be read. · Not imported: … | فایل خوانده نشد. · وارد نشد: … — *proposed* |

**The account's delete** (`accounts/locale` `delete.lessons`) — rule 6, when the account holds lessons of its own

| key | English | Farsi |
|---|---|---|
| `delete.lessons` | It also deletes 2 lessons of its own. | این کار 2 درسِ خود حساب را هم حذف می‌کند. — *proposed* (the waiting list's sentence, §90) |

**Questions for the owner**
- Q1: «منتور» for a lesson's mentor (filter, chip, form, and the MENTOR source kind) — or «استاد» / «مربی» / your word?
- Q2: «نقطهٔ قوت» / «نقطهٔ ضعف» for a lesson's polarity, and «نقطهٔ قوت یا ضعف» as the form's question?
- Q3: the eleven trigger names above — as proposed, or yours? (`PRE_SESSION`'s is the spec's own.)
- Q4: «فعال کردن» and «بایگانی» as a draft's two one-press buttons; «درس‌های پیشنهادی (38)» for the bundled seeds?
- Q5: «ژورنال خودم» and «نوشتهٔ Claude» for the OWN_JOURNAL and CLAUDE source kinds?
- Q6 (the seeds, not the app's words): the spec's seeds 3, 4, 5, 9, 19 and 21 keep its Persian digits («۳ برابر», «۲ از ۲»,
  «۱R» …). The app writes figures Latin (UX rule 5), but these are lesson texts you approved once. Keep them as written,
  or make them Latin before you import? (They arrive verbatim; you can edit each draft.)
- Q7 (for your review of the drafts, not words): Toma's five (spec seeds 14–18) were given STRENGTH, WEAKNESS, STRENGTH,
  WEAKNESS, WEAKNESS; SMB's T1, T2 and T11 (about a trade already open) carry no trigger, the other twelve the closest
  code (D-917). Each is a DRAFT — correct any as you activate it.

## 112. MENTOR-1B + SMB7 items 2–3 — the mentor's tips: the card, the window, «به‌دردبخور بود», the day's useful tips, the settings, the review's block (MENTOR-1B, D-921 … D-925) — **APPROVED by the owner, 2026-11-03** (SMB7-A's brief: "Q1–Q6 every proposed word stands («نکتهٔ منتور», «نکته‌های به‌دردبخور امروز», words-not-thumbs in the window, «بی‌پاسخ», the settings labels and the this-computer line, the T2 waiting line)." — D-926)

The spec's own words (§5): «چرا الان: …», «به‌دردبخور بود», «الان نه», «✓ ثبت شد», «همهٔ درس‌ها»، «حداکثر نکته در
روز»، «فاصلهٔ تکرار»، «نکته‌های امروز». «بستن» is §21's. The trigger names are §111's (approved). Every other word below
is proposed. Figures Latin (UX rule 5).

**Why a tip was shown** — `shared/tips/reasons.ts` (`TIP_REASON_LABELS`: the eleven trigger names, and one more)

| code | English | Farsi |
|---|---|---|
| `ROTATION` | From the mentor — the rotation's tips, which no moment of the day fires | نکتهٔ منتور — *proposed* |

**His two answers and the close** — `shared/tips/words.ts` (`TIP_ANSWER_WORDS`: the page's tip card and the window's
buttons say the same words)

| key | English | Farsi |
|---|---|---|
| `useful` · `notNow` · `close` | Useful · Not now · Close | به‌دردبخور بود · الان نه · بستن — *the spec's · §21's* |

**The tip in the page** — `client/features/tips/locale`

| key | English | Farsi |
|---|---|---|
| `label` | The mentor's tip — the tip's name for a screen reader | نکتهٔ منتور — *proposed* |
| `why` | Why now: Second loss today | چرا الان: ضرر دوم امروز — *the spec's* |
| `answered` | ✓ Noted — a tip answered, folded to one line | ✓ ثبت شد — *the spec's* |
| `allLessons` | All lessons → | همهٔ درس‌ها ← — *the spec's* |
| `answerError` | The answer was not saved (a toast) | پاسخ ثبت نشد — *proposed* |
| `liked.title` · `close` · `rail` | Today's useful tips · Fold today's useful tips | نکته‌های به‌دردبخور امروز · جمع کردن نکته‌های به‌دردبخور امروز — *proposed* |
| `liked.empty` | None yet — a tip you mark useful collects here for the day. | هنوز هیچ — نکته‌ای که به‌دردبخور بزنید، برای امروز اینجا جمع می‌شود. — *proposed* |

**Settings → «ژورنال» → «نکته‌ها»** — the same locale's `settings`

| key | English | Farsi |
|---|---|---|
| `title` | Tips | نکته‌ها — *proposed* |
| `maxPerDay` · `maxPerDayHint` | Most tips a day · 0 turns them off. «End-of-day mood» and «Second loss today» always come. | حداکثر نکته در روز · 0 یعنی خاموش. «حال پایان روز» و «ضرر دوم امروز» همیشه می‌آیند. — *the spec's · proposed* |
| `repeatGap` | Days before a lesson repeats | فاصلهٔ تکرار (روز) — *the spec's, with its unit* |
| `windowSeconds` | Seconds the tip's window stays | ماندن پنجرهٔ نکته (ثانیه) — *proposed* |
| `desktop` · `desktopHint` | The mentor's tip in a window in the screen's corner · At random times, after you first open the journal that day; never while a dialog of the journal is open. | نکتهٔ منتور در پنجره‌ای در گوشهٔ صفحه · در زمان‌های تصادفی، پس از اولین باز کردن ژورنال در آن روز؛ هرگز وقتی پنجره‌ای از ژورنال باز است. — *proposed* |
| `machine` | These are this computer's settings — not in a backup. Tips are never sent to Telegram. | این‌ها تنظیمات همین رایانه است — در پشتیبان نیست. نکته‌ها هرگز به تلگرام نمی‌روند. — *proposed* |
| `loadError` · `saveError` · `error` | The tips' settings were not read. · …not saved · A whole number from 1 to 30. | تنظیمات نکته‌ها خوانده نشد. · …ذخیره نشد · عددی صحیح از 1 تا 30. — *proposed* |

**The day review and «درس‌ها»** — the same locale's `review` and `lessons`

| key | English | Farsi |
|---|---|---|
| `review.title` · `none` | Today's tips · No tip was shown that day. | نکته‌های امروز · آن روز نکته‌ای نشان داده نشد. — *the spec's · proposed* |
| `review.answers.none` | not answered | بی‌پاسخ — *proposed* |
| `lessons.week` | This week: 4 tips · 2 useful · 1 not now | این هفته: 4 نکته · 2 به‌دردبخور · 1 الان نه — *proposed* |
| `lessons.row` | shown 3 · useful 1 — on each lesson's row | 3 بار · 1 به‌دردبخور — *proposed* |
| `lessons.waiting` | Tips begin once T2 is active — «Do not look at your P&L during an active trade». | نکته‌ها با فعال شدن T2 شروع می‌شوند — «در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن». — *proposed* |

**Questions for the owner**
- Q1: «نکتهٔ منتور» — the rotation's «چرا الان», the review's reason for a rotation tip, and the tip's spoken name — or yours?
- Q2: «نکته‌های به‌دردبخور امروز» for the box beside the day's cards (SMB7 item 3) — or «نکته‌های پسندیده» / yours?
- Q3: the window's buttons are the two words, not thumbs (a word reads at a glance from across the desk; the page's card
  has the thumbs with these words as their names) — keep, or thumbs in the window too?
- Q4: «بی‌پاسخ» for a tip he did not answer, in the review's frozen list?
- Q5: the settings block's four labels and the line «این‌ها تنظیمات همین رایانه است — در پشتیبان نیست…» — as proposed?
- Q6: the T2 line on «درس‌ها» while the journal waits — as proposed?

## 113. SMB7-A — the journal suggests three of Holden's mistakes on a closed #trade, and «اشتباه‌های این روز» beside the day's cards (SMB7-A, D-927 … D-930) — **APPROVED by the owner, 2026-11-04** (the quality-input FIX's brief: "Q1 his words replace §48's and «(ترس)» goes; Q2 «نه» stands; Q3 MOVED_STOP keeps «دور کردن حد ضرر»; Q4 the three evidence lines stand; Q5 «اشتباه‌های این روز» stands." — D-931)

His words from the brief: «ثبت این اشتباه», «ورود با تعقیب قیمت», «خروج زودهنگام» (and «نگه‌داشتن ضرر», see Q3). «گشاد
شد» is his STOP-HIST-1 word (§67); «خرید» / «فروش» the guard's (§61); «برای باز کردن بزنید» the position feed's rail
(§74). Every other word below is proposed. Figures Latin (UX rule 5); ×ATR and R as the plan form and the outcome line
print them.

**Two registry words change** (his ruling R1: the existing ids CHASED and EXITED_EARLY are the tags the journal suggests,
so no id was added) — `client/features/cards/kinds/trade/review/locale`

| id | English | Farsi | was |
|---|---|---|---|
| `CHASED` | Chased the entry | ورود با تعقیب قیمت — *his* | دنبال قیمت دویدن / ورود دیرهنگام (§48) |
| `EXITED_EARLY` | Exited early | خروج زودهنگام — *his* | خروج زودهنگام (ترس) (§48) |
| `MOVED_STOP` | Moved stop away | دور کردن حد ضرر — *unchanged, see Q3* | — |

**The suggestion on the #trade card** — the same locale's `suggest`

| key | English | Farsi |
|---|---|---|
| `label` | Suggested mistake — the row's name for a screen reader | اشتباه پیشنهادی — *proposed* |
| `ask` | Chased the entry? — the tag's words as a question | ورود با تعقیب قیمت؟ — *proposed form* |
| `accept` · `dismiss` | Record this mistake · No | ثبت این اشتباه · نه — *his · proposed* |
| `chase` | Filled 1.60×ATR past the plan's level (line 0.50×ATR) | ورود 1.60×ATR فراتر از سطح پلن (مرز 0.50×ATR) — *proposed* |
| `earlyExit.TARGET` | Closed by hand; after the exit the plan reached its target (2.00R) | خروج دستی؛ بعد از خروج، پلن به هدفش رسید (2.00R) — *proposed* |
| `earlyExit.FOLLOW_MARK` | Closed by hand; after the exit the plan reached 1.50R — a plan with no target | خروج دستی؛ بعد از خروج، پلن به 1.50R رسید — *proposed* |
| `stopWidened` | The stop widened 2× | حد ضرر 2 بار گشاد شد — *proposed* |

**The box beside the day's cards** — `client/features/mistakes-box/locale`

| key | English | Farsi |
|---|---|---|
| `title` · `close` | This day's mistakes · Fold this day's mistakes | اشتباه‌های این روز · جمع کردن اشتباه‌های این روز — *proposed* |
| `rail` | This day's mistakes — 2. Press to open. | اشتباه‌های این روز — 2. برای باز کردن بزنید. — *proposed* |
| `goTo` | Go to the trade of 10:42 | رفتن به معاملهٔ 10:42 — *proposed* |

**Questions for the owner**
- Q1: «ورود با تعقیب قیمت» and «خروج زودهنگام» replace §48's words for CHASED and EXITED_EARLY everywhere (the review's
  ticks, the card line, the statistics' table) — the «(ترس)» goes, since the journal now suggests the tag without knowing
  why he closed. Keep, or keep «(ترس)»?
- Q2: the question form «ورود با تعقیب قیمت؟» with «ثبت این اشتباه» and «نه» — or «نه، اشتباه نبود» / yours for «نه»?
- Q3: MOVED_STOP keeps «دور کردن حد ضرر» — what the journal measured (a stop moved to the worse side). Or his brief's
  «نگه‌داشتن ضرر», the mistake it stands for?
- Q4: the three evidence lines (`chase`, `earlyExit`, `stopWidened`) — as proposed?
- Q5: «اشتباه‌های این روز» for the box — or «اشتباه‌های امروز» (it shows on any day you open) / yours?

## 114. SMB7-B — «ساختار» replaces «کانتکست», and the five context questions after a #trade opens (SMB7-B, D-934 … D-936) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: every question as written; the two that were not a choice of words, his rulings the same day: Q4 keep the glyphs, Q6 keep — English follows the rename)

His words: «ساختار» for what the journal called «کانتکست» (SMB7 ruling 5a: the day's call صعودی / نزولی / رنج and
PLAN-3's weight rows — "context" becomes a part of it, the #trade's five questions); the five questions are Holden's,
in his Farsi (`reviews/MENTOR_NOTES_SMB_7mistakes.md`), Q1, Q2 and Q5 reworded by his plan-mode ruling of 2026-11-04
so that «بله» is always the healthy side; «بله» / «خیر» / «نمی‌دانم» are the brief's. Every other word below is
proposed. Figures Latin (UX rule 5). **Unchanged on purpose**: table and column names (`day_contexts`,
`context_in_force`), ids (R25, R26), keys, `day.md`'s and the AI packs' English («Day context», «context in force» —
the export contract, C6), the morning cards and notes already in his journal, and seed lesson T7 («کانتکستِ اطرافش» is
Holden's sense — the five questions' word).

**The rename** — every row that said «کانتکست» (or, in §102, «زمینه») for the day's call; each old row says
"replaced by §114". English follows ("context" → "structure"), so "context" names only the five questions.

| key | where | English now | Farsi now | was |
|---|---|---|---|---|
| day-context `title` | the header's row, the group's name | Day structure | ساختار روز | کانتکست روز (§63, his) |
| day-context `pastDay` | a past day with no call | Only the current day’s structure can be set. | فقط ساختار روز جاری را می‌توان تعیین کرد. | §63 |
| day-context `suggestion.bucket.AGAINST` | «پیشنهاد از آمار» in the guard's settings | against | خلاف ساختار | خلاف کانتکست |
| day-context `weight.alignment.*` | the size's grade row, the calculator and the panel | with the structure / range day / against the structure / structure not set | هم‌جهت با ساختار / روز رنج / خلاف ساختار / ساختار تعیین نشده | §63 |
| day-context `weight.unsetReminder` | beside every size on a day with no call | Day structure not set — weight 1.00. | ساختار روز تعیین نشده — وزن 1.00. | §63 |
| live-guard `rule.R25` | the alert row and Telegram | XAUUSD Long 0.06 lot against the day’s structure (down) — the structure allows 0.05 lot. | XAUUSD خرید 0.06 لات خلاف ساختار روز (نزولی) — ساختار تا 0.05 لات اجازه می‌دهد. | §63 |
| live-guard `rule.R26` | the alert row and Telegram | XAUUSD Long opened with no day structure set. | XAUUSD خرید بدون تعیین ساختار روز باز شد. | §63 |
| live-guard `settings.ctxWith` · `ctxAgainst` | the guard form's weight boxes, the settings search | Weight A — with the structure · Weight C — against the structure | وزن A — هم‌جهت · وزن C — خلاف ساختار | §100 |
| live-guard `settings.newsWeightHint` | under the news weight | … Against the structure and near news: the smaller of the two weights. | … خلاف ساختار و نزدیک خبر: کوچک‌ترِ دو وزن. | §100 |
| journal `header.contextHistory` · `allContext(day)` | the header's history button, its «همه (N)» | Structure history · Every structure change — 2026-11-04 | تاریخچهٔ ساختار · همهٔ تغییرات ساختار — 2026-11-04 | §73 (his «تاریخچهٔ کانتکست») |
| plan-build `grade.reason.UNSET` (and `WITH`'s English) | the plan figure's «قاعده: …», the grade's reasons | no structure · with the structure | بدون ساختار · هم‌جهت | §100 |
| telegram-rules `R25` · `R26` | Settings → alerts → Telegram rules | Against the day’s structure · No day structure | خلاف ساختار روز · بدون ساختار روز | §70 |
| day-review `facts.context` | a row of the frozen facts | Day structure | ساختار روز | §63 |
| day-status `contextUnset` | «وضعیت روز» folded, no call yet | Structure — | ساختار — | §94 |
| accounts `delete.contexts` | the account delete's confirmation | 3 days have a day structure; they are deleted too. | 3 روز ساختار دارند؛ این کار آن‌ها را هم حذف می‌کند. | §63 |
| signals `context.NONE` | a shadow signal's row | structure not set | ساختار تعیین نشده | زمینه تعیین نشده (§102) — see Q2 |
| the morning card's line (`server/domain/ai/morning-card.ts`) | an AI #analysis card written from now on | — | پیشنهاد ساختار: — | پیشنهاد کانتکست: — (§93, his) |
| the phone push and Windows toast, R25 · R26 (English, ASCII) | `shared/live-guard/notify/push-text.ts` | … lot against the day's down structure - the structure allows 0.05 · … opened with no day structure set | — | "context" |

**The five questions** — `client/features/trade-context/locale`, `questions.*.ask` and `.short` (the card line's name)

| id | English | Farsi | short (fa · en) |
|---|---|---|---|
| `fresh_move` | Is this the second day of a move driven by fresh information — not the seventh day of an extended rally? | روز دومِ یک حرکت با محرک تازه است — نه روز هفتمِ یک رالی کش‌آمده؟ — *his, reworded (R2)* | حرکت تازه · fresh move |
| `volume` | Is trading volume expanding? | حجم معاملات در حال باز شدن است؟ — *his, reworded (R2)* | حجم · volume |
| `institutions` | Is institutional participation increasing? | حضور پول نهادی در حال بیشتر شدن است؟ — *his* | پول نهادی · institutions |
| `catalyst` | Is the price action supported by meaningful market catalysts? | پرایس‌اکشن پشتوانهٔ یک محرک معنادار دارد؟ — *his* | محرک · catalyst |
| `strength` | Is the current move showing strength — not signs of exhaustion? | حرکت فعلی نشانهٔ قدرت دارد — نه خستگی؟ — *his, reworded (R2)* | قدرت · strength |

**The flow under the open #trade** — the same locale

| key | English | Farsi |
|---|---|---|
| `offer` · `start` · `skip` | This trade’s context — 5 questions · Start · Skip | کانتکست این معامله — 5 سؤال · شروع · رد کردن — *proposed* |
| `resume` | Continue — «شروع» over a draft he left half answered | ادامه — *proposed* |
| `progress(n, of)` | Question 2 of 5 | سؤال 2 از 5 — *proposed* |
| `answers.YES` · `NO` · `UNKNOWN` | Yes · No · Don’t know | بله · خیر · نمی‌دانم — *the brief's* |
| `keys(back)` | 1 yes · 2 no · 3 don’t know · ← back · Esc later | 1 بله · 2 خیر · 3 نمی‌دانم · → قبلی · Esc بعداً — *proposed* (`back` is the arrow that steps back on the page: → right to left, ← left to right, as the read screen's walk) |
| `saved` · `skipped` | Context recorded. · Context skipped. | کانتکست ثبت شد. · کانتکست رد شد. — *proposed* |
| `saveError` | Not saved — your answers are kept; try again. | ذخیره نشد — پاسخ‌ها ماند؛ دوباره امتحان کنید. — *proposed* |
| `already` | Already answered — the first answers stand. | قبلاً پاسخ داده شده — همان پاسخ‌های اول می‌ماند. — *proposed* |

**The line on the #trade card, read only** — the same locale's `line`

| key | English | Farsi |
|---|---|---|
| `label` | Context: | کانتکست: — *proposed* |
| `answer.YES` · `NO` · `UNKNOWN` · `SKIPPED` | yes · no · don’t know · skipped | بله · خیر · نمی‌دانم · رد شد — *proposed* |
| `allSkipped` | Context: skipped | کانتکست: رد شد — *proposed* |
| (a whole line) | Context: fresh move yes · volume no · institutions don’t know · catalyst yes · strength skipped | کانتکست: حرکت تازه بله · حجم خیر · پول نهادی نمی‌دانم · محرک بله · قدرت رد شد |

**Glyphs (not words, so outside the locale)** — the answers 👍 بله · 👎 خیر · 🤷 نمی‌دانم; one per question 📅 حرکت تازه
· 📊 حجم · 🏦 پول نهادی · 📰 محرک · 💪 قدرت. Each beside its words, never instead of them (law 1).

**Questions for the owner**
- Q1: «ساختار» in each renamed row — «خلاف ساختار»، «هم‌جهت با ساختار»، «ساختار —»، «بدون ساختار»، «۳ روز ساختار دارند» — as
  written, or a form of yours for any of them?
- Q2: the signals box said «زمینه تعیین نشده» for the same day's call — renamed «ساختار تعیین نشده» with the rest. Keep,
  or put «زمینه» back?
- Q3: the five questions — R2's rewording of Q1, Q2 and Q5 («— نه روز هفتمِ یک رالی کش‌آمده؟»، «در حال باز شدن است؟»،
  «— نه خستگی؟») so «بله» is the healthy side. As written / yours? A change of meaning after answers exist needs a new
  column, so a ruling before many trades is the cheap one.
- Q4: the glyphs — 👍 / 👎 / 🤷 for the answers and one per question — keep, change, or words only?
- Q5: «کانتکست این معامله — 5 سؤال» for the offer, and «کانتکست:» for the card's line — or yours?
- Q6: English follows the rename ("Day structure", "against the structure"…), so "context" names only the five
  questions in both languages — keep?

## 115. PREP-1 — the card «پرپ خودکار 09:30», its levels and «تأیید پرپ», and day.md's prep line (PREP-1, D-937 … D-946) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: every question as written; Q4, not a choice of words, his ruling the same day: keep the line «سمت پلن‌ها: …»)

His words: the card's name «پرپ خودکار ۰۹:۳۰», the day fact «پرپ انجام شد», the button «تأیید پرپ», and the warning
«اختلاف محاسبه با اندیکاتور — یکی خطا دارد» are the brief's (spec §7, PREP-1 items 3 and 5). The plan text's rules are
his playbook's own lines (PLAY-1 §4, PLAY-2, MARKET_PREP stage 2), kept as text by his plan-mode ruling R1. Every other
word below is proposed. Figures Latin (UX rule 5) — **so the name is written «پرپ خودکار 09:30»** (Q1): the digit guard
(`no-locale-digits.test.ts`) refuses «۰۹:۳۰» in the app's text. The chart's own labels and the indicator's Alert stay
English (spec §2 `LabelLang = EN`, his answer pending).

**The card's text** — written once by the journal (`shared/prep/card-words.ts`, Farsi only: it is his card's content)

| line | Farsi (as written) |
|---|---|
| title | پرپ خودکار 09:30 — XAUUSD · 2026-11-09 — *his, Latin digits (Q1)* |
| reading | ساختار (اندیکاتور): رنج · 0.43 · 8.0 ATR · ATR5 4.27 · ATR1 1.62 · 102 میلهٔ M5 |
| labels | ترند صعودی · ترند نزولی · رنج — *§102's words* |
| levels | سطوح: — then one line per level, highest first: `PDH 4107.05 ×2`; `RN 4100.00 — مگنت`; `MM 4134.60 — تارگت ساختاری` |
| news | خبر (±15 دقیقه، ساعت بروکر): `15:15–15:55 CPI، Claims` · خبر: امروز خبر پرتأثیری نیست · خبر: نامعلوم |
| account | حساب: بودجهٔ امروز 200.00 USD (نصف) · تا سقف روزانه 450.00 · تا سقف کل 1,200.00 · نصف ریسک (3% از پیک): نه · or حساب: نامعلوم |

**Under the card** — `client/features/prep/locale`

| key | English | Farsi |
|---|---|---|
| `record` · `noRecord` | SIG-A: range · 0.43 · 8.1 ATR · SIG-A: no reading of this day yet | SIG-A: رنج · 0.43 · 8.1 ATR · SIG-A: هنوز خوانشی از امروز ندارد |
| `differ` · `differBy` | The indicator’s figures differ — one of them is wrong (ratio 0.0230 apart) | اختلاف محاسبه با اندیکاتور — یکی خطا دارد — *his* · (نسبت 0.0230 فاصله) |
| `side` · `from` | Plans follow: range (SIG-A) — your call · SIG-A · the indicator | سمت پلن‌ها: رنج (پیشنهاد SIG-A) — ساختار شما · پیشنهاد SIG-A · اندیکاتور |
| the four buttons | #plan Buy · #plan Sell — *§100's* | #plan خرید · #plan فروش — *§100's* |
| `confirm` · `confirming` · `saved` · `failed` | Confirm prep · Saving… · Prep confirmed. · Not saved — try again. | تأیید پرپ — *his* · در حال ثبت… · پرپ تأیید شد. · ذخیره نشد — دوباره امتحان کنید. |
| `confirmed(time)` | Prep confirmed at 10:02 | پرپ ساعت 10:02 تأیید شد |
| `done` · `notDone` | Prep done: yes · Prep done: not yet — … | پرپ انجام شد: بله — *his* · پرپ انجام شد: هنوز نه — … |
| `missing.*` | «Confirm prep» not pressed · no structure called · no #plan written | «تأیید پرپ» زده نشد · ساختار روز تعیین نشد · هیچ #plan ی نوشته نشد |
| plan-build `prepLevel.*` | OR high (01:00–09:30) · OR low (01:00–09:30) | سقف OR (01:00–09:30) · کف OR (01:00–09:30) |
| plan-build `gap.AFTER_TRIGGER` | Stop and target after the trigger — their rules are in the plan’s text. | حد ضرر و حد سود بعد از تریگر — قاعده‌شان در متن پلن است. |
| plan-build `refusal.NO_PREP` | this prep card’s levels are not in the journal. | سطوح این کارت پرپ در ژورنال نیست. |

**A prep level's plan text** (R1) — the plan's body when «ساخت #plan» opens it

| play | Farsi |
|---|---|
| both | PDH 4107.05 ×2 — پرپ خودکار 09:30 |
| PLAY-1 (trend) | ورود: لیمیت روی لبهٔ کندل Key — بعد از تریگر · استاپ: کندل قبل از Signal ∓ 1.0×ATR1 (ATR1 1.62) · تارگت: 2R از E1 · تارگت ساختاری: MM 3972.68 — *his PLAY-1* |
| PLAY-2 (range) | ورود: تاچ دوم + کندل برگشتی — بعد از تریگر · استاپ: آن‌سوی لبه + 1.0×ATR5 (ATR5 4.27) · تارگت: لبهٔ مقابل (PLAY-2) — *his PLAY-2* |

**day.md** — `## Prep (پرپ)`, then «پرپ انجام شد: بله» or «پرپ انجام شد: نه — ساختار روز تعیین نشد، هیچ #plan ی نوشته نشد», and
the warning line when the two readings differ. No section on a day the indicator wrote no prep for.

**Questions for the owner**
- Q1: the card's name in Latin digits, «پرپ خودکار 09:30» (the app's rule) — or another name without the time?
- Q2: «مگنت» for RN and «تارگت ساختاری» for MM beside their prices — or yours?
- Q3: the account line — «تا سقف روزانه / تا سقف کل» is the room left to the prop's daily and total drawdown if every open
  position stops out; «نصف ریسک (3% از پیک)» is R8's halving. As written?
- Q4: «سمت پلن‌ها: … (پیشنهاد SIG-A)» — the line that says whose trend the four buttons follow (your R2). Keep, or drop it?
- Q5: PLAY-2's three lines (a range day's plan) are taken from PLAY-2 as it stands, its target still open there — as
  written, or yours?

## 116. SMB7-C — «آیین پیش‌بازار», «هویت و چالش», the challenge's line atop «آمار», and day.md's routine section (SMB7-C, D-947 … D-950) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1–Q4 as written; Q5 his own example «من معامله‌گری هستم که فقط پلنِ نوشته‌شده را اجرا می‌کند.»)

His words: «آیین پیش‌بازار», «دیدم», «پنج دقیقه سکوت», «هویت معاملاتی» are the SMB7 rulings' (items 6 and 8); the stages'
names «پیش از چارت», «سناریوها و کارت‌های #plan», «دابل‌چک با AI» and the No-Trade sentence «وسط رنج / خلاف روز / بعد از E-Gap»
are `playbook/MARKET_PREP.md`'s; «تأیید پرپ», «کارت صبح» and the account line are §115's and AI-1B's. Every other word below
is proposed. Figures Latin (UX rule 5). Never «کانتکست»: the day's call is its «ساختار» (D-934). **§115's three
«پرپ انجام شد» lines (`done`, `notDone`, `missing.*`, under the card and in day.md) are withdrawn** — the derived fact is
gone (S2, D-947); «پرپ ساعت … تأیید شد» under the card stays.

**The day's top row and the flow** — `client/features/routine/locale`

| key | English | Farsi |
|---|---|---|
| `offer` · `start` · `resume` | Pre-market routine — 5 steps · Start routine · Continue routine | آیین پیش‌بازار — 5 مرحله · شروع آیین · ادامهٔ آیین |
| `deadline(time)` | by 10:30 broker | تا 10:30 بروکر |
| `done(time)` · `doneSkipped` | Pre-market routine done — 10:14 · skipped: morning card, five minutes of silence | آیین پیش‌بازار انجام شد — 10:14 · رد شده: کارت صبح، پنج دقیقه سکوت |
| `progress` · `titles.*` | Step 1 of 5 · Before the chart · The day’s structure · Scenarios and #plan cards · Double-check with AI · Five minutes of silence | مرحلهٔ 1 از 5 · پیش از چارت · ساختار روز · سناریوها و کارت‌های #plan · دابل‌چک با AI · پنج دقیقه سکوت |
| `identity` · `identityMissing` | «…his sentence…» · No identity sentence yet — write it in Settings › Account › «Identity and challenge». | «…» · جملهٔ هویت معاملاتی هنوز نوشته نشده — در تنظیمات › حساب › «هویت و چالش» بنویسید. |
| `account` · `accountUnknown` | §115's line · Account: unknown — the guard is not watching this account | §115's line · حساب: نامعلوم — نگهبان این حساب را نمی‌پاید |
| `newsHeading` · `newsLine` | Today’s high-impact news — ±15 minutes, no orders: · 15:30 broker (17:00 yours) — CPI USD | خبرهای پرتأثیر امروز — ±15 دقیقه بدون سفارش: · 15:30 بروکر (17:00 شما) — CPI USD |
| `newsNone` · `newsUnknown` | No high-impact news today · News: unknown — the calendar has not been read | امروز خبر پرتأثیری نیست · خبر: نامعلوم — تقویم خوانده نشده |
| `mood` · `seen` | Morning mood: · Seen | خلق صبح: · دیدم — *his* |
| `structure.reading` · `noReading` | Today’s structure: up · No automatic prep today — say the structure yourself. | ساختار امروز: صعودی · پرپ خودکار امروز نیست — ساختار را خودتان بگویید. |
| `structure.called` · `confirm` · `change` | Your call: down · Confirm · Change | ساختار شما: نزولی · تأیید · تغییر |
| `structure.strengthAsk` · `strengthMove` · `strength.*` | How strong is the trend? · move 4.1 × ATR · Strong · Weak | قدرت روند؟ · حرکت 4.1 × ATR · قوی · ضعیف |
| `scenarios.plans` · `levels` · `noLevels` | Today’s #plan cards: 1 — 2 to 3 · A #plan from a prep level: · No prep levels today — build plans with «Build #plan» on an #analysis. | کارت‌های #plan امروز: 1 — 2 تا 3 · #plan از سطح پرپ: · امروز سطح پرپ نیست — پلن را با «ساخت #plan» روی یک #analysis بسازید. |
| `scenarios.lineLabel` · `linePrefill` | What keeps me out (No-Trade) · No-Trade: mid-range / against the day / after an E-Gap | چه چیزی مرا بیرون نگه می‌دارد (No-Trade) — *MARKET_PREP §2* · No-Trade: وسط رنج / خلاف روز / بعد از E-Gap — *his* |
| `scenarios.write` · `written` · `next` | Record the No-Trade line · No-Trade line recorded ✓ · Next | ثبت خط No-Trade · خط No-Trade ثبت شد ✓ · بعدی |
| `morning.*` | The morning card checks your prep — optional, never automatic. · Morning card · Writing… · Morning card written. · Skip | کارت صبح پرپ شما را چک می‌کند — اختیاری، هرگز خودکار. · کارت صبح · در حال نوشتن… · کارت صبح نوشته شد. · رد کردن |
| `silence.*` | Close the chart. Five minutes of nothing. · Skip | چارت را ببندید. پنج دقیقه هیچ. · رد کردن |
| `keys` · `later` | 1 / 2 / 3 choose · ← back · Esc later · Later | 1 / 2 / 3 انتخاب · → قبلی · Esc بعداً · بعداً |
| `saved` · `noTradeSaved` · `saveError` | Pre-market routine recorded. · No-Trade line recorded. · Not saved — your place is kept; try again. | آیین پیش‌بازار ثبت شد. · خط No-Trade ثبت شد. · ذخیره نشد — جای شما ماند؛ دوباره امتحان کنید. |

**Settings › حساب › «هویت و چالش»** (per account, his ruling R3)

| key | English | Farsi |
|---|---|---|
| `settings.title` · `identity` | Identity and challenge · Trading identity (one sentence) | هویت و چالش · هویت معاملاتی (یک جمله) |
| `settings.identityHint` · `identityError` | ~~For example: I am a trader who executes PLAY-1 only, from a ready card.~~ For example: I am a trader who executes only a written plan. · One sentence: one line, at most 200 characters | ~~نمونه: من معامله‌گری هستم که فقط PLAY-1 را از کارت آماده اجرا می‌کند.~~ **نمونه: من معامله‌گری هستم که فقط پلنِ نوشته‌شده را اجرا می‌کند.** — *his (Q5)* · یک جمله: یک خط، حداکثر 200 نویسه |
| `settings.challenge` · `challengeFrom` · `challengeStarts` | 30-day one-setup challenge · From 2026-11-10 — 30 days, only the setups on this account’s list · Starts today once saved | چالش 30 روزهٔ یک ستاپ · از 2026-11-10 — 30 روز، فقط ستاپ‌های فهرست این حساب · با ذخیره، از امروز شروع می‌شود |
| `settings.noList` | This account has no setup list — set one in «Prop rules»; until then the challenge counts nothing. | این حساب فهرست ستاپ ندارد — در «قوانین پراپ» بنویسید؛ تا آن وقت چالش چیزی نمی‌شمارد. |

**Atop «آمار»** (R4)

| key | English | Farsi |
|---|---|---|
| `stats.identity` | Identity: «…» | هویت: «…» |
| `stats.challenge` · `broken` | One-setup challenge: day 10 of 30 · kept 4 · broken: 11-03, 11-06 | چالش یک ستاپ: روز 10 از 30 · پایبند 4 · شکسته: 11-03، 11-06 |
| `stats.over` · `noList` | One-setup challenge over: kept 24 of 30 · One-setup challenge: this account has no setup list — nothing is counted | چالش یک ستاپ تمام شد: پایبند 24 از 30 · چالش یک ستاپ: این حساب فهرست ستاپ ندارد — چیزی شمرده نمی‌شود |

**The account's delete** — `accounts` `deleteDialog.routines`: It also deletes **3 days** of the pre-market routine. ·
این کار **3 روز «آیین پیش‌بازار»** را هم حذف می‌کند.

**day.md** — `shared/routine/day-words.ts` (Farsi only, his export): `## Routine (آیین پیش‌بازار)`, then «تأیید پرپ: 10:02» or
«تأیید پرپ: نه», «آیین پیش‌بازار: انجام شد 10:14» or «آیین پیش‌بازار: نه», «قدرت روز: قوی / ضعیف» when he gave it, and
«رد شده: کارت صبح، پنج دقیقه سکوت» when the finish passed them by. `## Prep (پرپ)` keeps only «اختلاف محاسبه با اندیکاتور — یکی
خطا دارد», on a day the two readings differ.

**Questions for the owner**
- Q1: the day's top row «آیین پیش‌بازار — 5 مرحله · تا 10:30 بروکر · شروع آیین» — as written?
- Q2: «پایبند» for a day kept and «شکسته» for a day broken in the challenge's line — or yours?
- Q3: the No-Trade box's label «چه چیزی مرا بیرون نگه می‌دارد (No-Trade)» and its prefill — as written?
- Q4: «قوی / ضعیف» and «قدرت روز» for the strength of a trend day (your R1) — or yours?
- Q5: the identity example in the hint («من معامله‌گری هستم که فقط PLAY-1 را از کارت آماده اجرا می‌کند.») — keep, change, or
  no example?

## 117. WATCH-1 — «دیده‌بانی» under the day's date (WATCH-1, D-955) — **APPROVED by the brief, 2026-11-10**

His words, from WATCH-1's brief: «دیده‌بانی: 09:31–15:10 · کامل / ناقص / نبود». Nothing else on the line is a word; the span is
the broker's clock, isolated left to right (Latin digits, UX rule 5). day.md's `## Watch` is English only — no Farsi there.

`client/features/watch/locale`

| key | English | Farsi |
|---|---|---|
| `line(span, verdict)` | Watch: 09:31–15:10 · full — or, with no read to name: Watch: none | دیده‌بانی: 09:31–15:10 · کامل — or: دیده‌بانی: نبود |
| `verdict.*` | full · partial · none | کامل · ناقص · نبود |

## 118. PLAN-LINES-1 — «نمایش روی چارت» in an open #plan's «…» (PLAN-LINES-1, D-961) — **APPROVED by the owner, 2026-11-12** (NOTE-1A's brief: "§118 Q1 «نمایش روی چارت ذخیره نشد.» — APPROVED." — D-963)

«نمایش روی چارت» is his own label, from PLAN-LINES-1's brief; it is still listed here, with the one other line the tick
says, so the pair is ruled together. The tick appears only on an open plan; «Hamrah Prep» then draws the plan's entry,
stop and target on the MetaTrader chart. The chart's own text stays English (`LONG 10:42 E 4107.05`, D-937) — no Farsi
there.

`client/features/plan-lines/locale`

| key | English | Farsi |
|---|---|---|
| `show` | Show on chart | نمایش روی چارت |
| `error` | Show on chart was not saved. | نمایش روی چارت ذخیره نشد. |

- **Q1** — the failure line follows ★'s («ستاره ذخیره نشد.»). Keep it, or say what did not happen: «روی چارت نرفت؛ دوباره بزنید.»?

## 119. NOTE-1A — the #note editor: its paragraph row, «تمام‌صفحه», the autosave's line, and its setting (NOTE-1A, D-964 … D-967) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: every question as written)

The editor's own words. READ-1's bar keeps its §110 words, approved (size, the three colours, «بی‌رنگ», «پررنگ»), and the
close question is D-574's «تغییرات ذخیره نشده — بسته شود؟», unchanged. A clock time is isolated left to right, in Latin
digits (UX rule 5).

`client/features/note-editor/locale`

| key | English | Farsi |
|---|---|---|
| `blocks` | Shape the paragraph | شکل پاراگراف |
| `heading` | Heading | عنوان |
| `subheading` | Subheading | زیرعنوان |
| `bullet` | List | فهرست |
| `number` | Numbered list | فهرست شماره‌دار |
| `quote` | Quote | نقل‌قول |
| `code` | Code | کد |
| `rtl` | Right to left | راست‌به‌چپ |
| `ltr` | Left to right | چپ‌به‌راست |
| `full` | Full screen | تمام‌صفحه |
| `saved(time)` | Saved automatically at 10:42:30 | ذخیرهٔ خودکار 10:42:30 |
| `failed` | Autosave failed — it tries again. | ذخیرهٔ خودکار نشد؛ دوباره تلاش می‌کند. |
| `stopped` | This note changed elsewhere — autosave stopped; your text is kept in this browser. | این یادداشت جای دیگری تغییر کرد؛ ذخیرهٔ خودکار ایستاد — متن شما در این مرورگر نگه داشته شده. |
| `settings.title` | Note autosave | ذخیرهٔ خودکار یادداشت |
| `settings.note` | How often the note open in the editor is saved. Its history records Ctrl+S and closing only. | یادداشتِ باز در ویرایشگر هر چند وقت یک‌بار ذخیره شود. تاریخچه فقط Ctrl+S و بستن را ثبت می‌کند. |
| `settings.every` | Every | هر |
| `settings.choices` | 15 seconds · 30 seconds · 1 minute · 2 minutes | 15 ثانیه · 30 ثانیه · 1 دقیقه · 2 دقیقه |

- **Q1** — the eight paragraph words: «عنوان / زیرعنوان», «فهرست / فهرست شماره‌دار», «نقل‌قول», «کد», «راست‌به‌چپ /
  چپ‌به‌راست» — or yours (e.g. «تیتر», «بولت», «نقل قول»)?
- **Q2** — «تمام‌صفحه» for the button that fills the window, pressed while it does — keep?
- **Q3** — the autosave's three lines: «ذخیرهٔ خودکار 10:42:30», «ذخیرهٔ خودکار نشد؛ دوباره تلاش می‌کند.», and the stop line
  — keep, or shorter?
- **Q4** — the setting's name «ذخیرهٔ خودکار یادداشت» and its line under it — keep?

## 120. NOTE-1B — a card's reference id in its «…», its copy, and the held send in «گفت‌وگو» (NOTE-1B, D-975) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1, Q3 as written; Q2 «#N-7K3QM کپی شد.» alone)

Every card has a reference id, `N-7K3QM` — its kind's letter, a hyphen and five characters. It stays in the card's «…»
(the card's face is unchanged); one press copies `#N-7K3QM`, ready to paste into «گفت‌وگو», which sends that card's text
with the question. day.md and the «گفت‌وگو» pack print the id after the card's hashtag, in Latin — no Farsi there. The id
is Latin and isolated left to right inside a Farsi sentence (UX rule 5).

`client/features/card-ref/locale`

| key | English | Farsi |
|---|---|---|
| `copy(ref)` | Copy id N-7K3QM | کپی شناسه N-7K3QM |
| `copied(ref)` | ~~#N-7K3QM copied — paste it into «Conversation».~~ #N-7K3QM copied. | ~~#N-7K3QM کپی شد — در «گفت‌وگو» بچسبانید.~~ **#N-7K3QM کپی شد.** — *his (Q2)* |
| `failed` | The id was not copied. | شناسه کپی نشد. |

`client/features/ai-chat/locale` — your ruling: an id that names no card holds the send; your text stays in the box.

| key | English | Farsi |
|---|---|---|
| `unknownRefs(refs)` | No card in this account has #N-ZZZZZ — nothing was sent. Check the id in the card’s «…». | در این حساب کارتی با شناسهٔ #N-ZZZZZ نیست — چیزی فرستاده نشد. شناسه را در «…» کارت ببینید. |
| `reasons.UNKNOWN_REF` | An id in the message names no card in this account — nothing was sent | شناسه‌ای در پیام به هیچ کارتی در این حساب نمی‌خورد — چیزی فرستاده نشد |

- **Q1** — «شناسه» for the id (and «کپی شناسه» on the menu item) — or yours (e.g. «کد کارت», «آی‌دی»)?
- **Q2** — the copied line names where to paste it («در «گفت‌وگو» بچسبانید») — keep, or just «#N-7K3QM کپی شد.»?
- **Q3** — the held send's line: «در این حساب کارتی با شناسهٔ … نیست — چیزی فرستاده نشد.» and its pointer to «…» — keep?


## 121. UX-8 — prep plans and their trigger, the 1R target, the prep grade, inactive plans, a silence that silences, a #result's trade (UX-8 groups A and B, D-977 … D-981) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1, Q2, Q4, Q5, Q7 as written; Q3 «تارگت ساختاری:»; Q6 «ژورنال مشغول بود — دوباره باز کنید»; Q2, not a choice of words, his ruling the same day: keep both, the ≈ figure and «قطعی: …»)

Group A of UX-8. Figures stay Latin at the symbol's digits; `≈` marks a figure written before the trigger. Signs are
written out (−, +) by the plan's side, never «∓». Group B's strings follow in the same section.

### A1 — a prep level's plan text (`client/features/prep/locale`)

The boxes stay empty until the trigger; the text carries the approximate figures — the shape of your hand-written cards
of 2026-11-09. `ورود ≈` and `استاپ ≈` are also what the chart reads back (dotted lines), so their wording is one list
(`shared/plan-lines/approx.ts`).

| key | English | Farsi |
|---|---|---|
| `plan.entry(price, how)` | Entry ≈ 4107.05 — limit at the edge of the Key candle, after the trigger | ورود ≈ 4107.05 — لیمیت روی لبهٔ کندل Key، بعد از تریگر |
| `plan.how.PLAY_2` | second touch + a reversal candle, after the trigger | تاچ دوم + کندل برگشتی، بعد از تریگر |
| `plan.stopTrend(…)` | Stop ≈ 4111.32 (edge + 1.0×ATR5 4.27) — final: the candle before the Signal + 1.0×ATR1 (1.62) | استاپ ≈ 4111.32 (لبه + 1.0×ATR5 4.27) — قطعی: کندل قبل از Signal + 1.0×ATR1 (1.62) |
| `plan.stopRange(…)` | Stop ≈ 4111.32 (edge + 1.0×ATR5 4.27) | استاپ ≈ 4111.32 (لبه + 1.0×ATR5 4.27) |
| `plan.target(sign, price)` | Target ≈ entry − 2R → 4098.51 | تارگت ≈ ورود − 2R → 4098.51 |
| `plan.structuralMM(price)` | Structural target: 3972.68 (MM) | ~~ساختاری:~~ **تارگت ساختاری:** 3972.68 (MM) — *his (Q3)* |
| `plan.structuralEdge(price, kind)` | Structural target: 4025.89 (opposite edge PDL) | ~~ساختاری:~~ **تارگت ساختاری:** 4025.89 (لبهٔ مقابل PDL) |
| `plan.behind.LONG` / `.SHORT` (A4) | If price comes back here the up / down structure is void — PLAY-2 | اگر قیمت به این‌جا برگردد ساختار صعودی / نزولی باطل است — PLAY-2 |

`client/features/plan-build/locale` — the toast after «ساخت #plan» on a prep level:

| key | English | Farsi |
|---|---|---|
| `gap.AFTER_TRIGGER` (changed) | Entry, stop and target after the trigger — their approximate figures are in the plan’s text. | ورود، حد ضرر و حد سود بعد از تریگر — ارقام تقریبی‌شان در متن پلن است. |

### A2 — «تریگر زد» (`client/features/plan-trigger/locale`, `client/features/plan-executor/locale`)

Your ruling: one press stamps the minute, with a 15-second undo. Where «ارسال» would be, until you press it.

| key | English | Farsi |
|---|---|---|
| `press` | Triggered | تریگر زد |
| `stamped(time)` | Trigger: 10:42 | تریگر: 10:42 |
| `strip(time, seconds)` | Trigger 10:42 stamped · 15 s | تریگر 10:42 ثبت شد · 15 ثانیه |
| `undo` / `dismiss` | Undo / Close | برگرداندن / بستن |
| `notStamped` | The trigger was not stamped — press again. | تریگر ثبت نشد — دوباره بزنید. |
| `notUndone` | The trigger was not taken back: an order was sent for this plan. | تریگر برنگشت: برای این پلن سفارش فرستاده شده است. |
| `gates.awaitingTrigger` (S1) | ✖ Waiting for the trigger — press «Triggered» first | ✖ منتظر تریگر — اول «تریگر زد» را بزنید |

### A3 — the 1R target (`client/features/plan-build/locale`)

| key | English | Farsi |
|---|---|---|
| `source.auto1r` | auto 1R | 1R خودکار |
| `twoR(price)` | 2R: 4115.59 | 2R: 4115.59 |

### A4 — the prep grade's reasons (`client/features/plan-build/locale`, `grade.reason`)

| key | English | Farsi |
|---|---|---|
| `AHEAD_NEAREST` | the nearest level in the trend’s path | نزدیک‌ترین سطح در مسیر روند |
| `AHEAD_FURTHER` | the second level in the path | سطح دوم در مسیر |
| `BEHIND` | behind the price | پشت قیمت |
| `NO_ROOM` | structural room under 1R | جای ساختاری کمتر از 1R |

Shown as «قاعده: …» beside the grade, as the other reasons are.

### A6 — an inactive plan's chip (`client/features/plan-closure/locale`, `state`)

| key | English | Farsi |
|---|---|---|
| `state.MISSED` | Missed | از دست رفت |
| `state.WITHDRAWN` | Set aside | کنار گذاشته شد |

Both are the words the plan's own line already uses (§81, §34).

- **Q1** — «تریگر زد» on the button and «تریگر: 10:42» on the card — keep, or «تریگر خورد»?
- **Q2** — the stop line on a trend day carries both the ≈ figure and «قطعی: کندل قبل از Signal …» — keep both, or the figure only?
- **Q3** — «ساختاری:» for the structural target line — keep, or «تارگت ساختاری:» as before?
- **Q4** — «1R خودکار» under the target box — keep, or «خودکار 1R» / «1R (خودکار)»?
- **Q5** — the grade reasons «نزدیک‌ترین سطح در مسیر روند», «سطح دوم در مسیر», «پشت قیمت», «جای ساختاری کمتر از 1R» — yours?

### Group B (D-980, D-981) — B1 and B2 add no words

B1 reuses «ساکت تا پایان روز» as it is; B2 changes what a press does, not what anything says.

### B3 — a statistics read that failed (`client/features/stats/locale`)

The page said «آمار خوانده نشد: internal error». Now the server names the failure and the page says the name; the
cause itself is written to `journal-server.log`.

| key | English | Farsi |
|---|---|---|
| `failure.JOURNAL_BUSY` | the journal was busy — open it again | ~~ژورنال همان لحظه مشغول بود — چند لحظه بعد صفحه را دوباره باز کنید~~ **ژورنال مشغول بود — دوباره باز کنید** — *his (Q6)* |
| `failure.JOURNAL_UNREADABLE` | the journal file could not be opened — the server log says why | فایل ژورنال باز نشد — علتش در لاگ سرور ثبت شد |
| `failure.DATA_INCOHERENT` | the statistics data does not agree with itself — the server log says where | داده‌های آمار با هم نمی‌خوانند — جایش در لاگ سرور ثبت شد |
| `failure.UNKNOWN` | server error — the details are in the server log | خطای سرور — جزئیاتش در لاگ سرور ثبت شد |
| `accountsError(why)` | The accounts could not be read: … | حساب‌ها خوانده نشد: … |

Each `failure.*` follows «آمار خوانده نشد: » (§108's `loadError`, unchanged).

### B4 — a #result's line to its #trade (`client/features/settled-link/locale`)

| key | English | Farsi |
|---|---|---|
| `line(time)` | From the trade of 10:55 | از معاملهٔ 10:55 |
| `go` | Go to the trade | رفتن به معامله |

- **Q6** — «ژورنال همان لحظه مشغول بود — چند لحظه بعد صفحه را دوباره باز کنید» — yours, or shorter («ژورنال مشغول بود — دوباره باز کنید»)?
- **Q7** — «از معاملهٔ 10:55» / «رفتن به معامله» — keep, or «بستنِ معاملهٔ 10:55» / «برو به #trade»?


## 122. GREEN-4 — a prep plan's link, the order type, the news marks (GREEN-4 session, D-982 … D-985) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q2–Q4 as written; Q1 the shorter sentence; Q5 the shorter legend)

Figures and MetaTrader's words stay Latin. Your plan-mode rulings: the order type from the connector's read, old trades
filled as their days are synced, high releases in front of the news line.

### N3 — a prep level's plan keeps its prep card (`client/features/plan-build/locale`)

Was the server's English sentence («a plan waits for its trigger only when it is made from a prep card …»). Now the
form says it under «از تحلیل» before anything is sent; your text stays.

| key | English | Farsi |
|---|---|---|
| `prepLink` | A prep plan — «From analysis» must stay on its prep card. | ~~این پلن از سطح پرپ ساخته شده و منتظر تریگر است — «از تحلیل» را روی همان کارت «پرپ خودکار 09:30» نگه دارید.~~ **پلن پرپ — «از تحلیل» باید همان کارت پرپ بماند.** — *his (Q1)* |

- **Q1** — keep the sentence, or shorter («پلن پرپ — «از تحلیل» باید همان کارت پرپ بماند.»)?

### 1a — how a #trade's order was placed (`client/features/cards/broker-facts/locale`, `shared/card-revisions/labels.ts`, `client/features/stats/locale`)

Your brief's own line. MetaTrader's word stays Latin in both languages; a trade whose order was not read shows no line.
The card's history names the field with the card's word (`labels-agree.test.ts`).

| key | English | Farsi |
|---|---|---|
| `order` (card line, history field) | Order: Stop | سفارش: Stop |
| `VALUE_LABELS.order_type` | Market / Stop / Limit | Market / Stop / Limit |
| `dimension.order_type` (statistics table) | Order type | نوع سفارش |

- **Q2** — «سفارش: Stop» with the Latin word — keep, or «سفارش: استاپ» / «نوع سفارش: Stop»?
- **Q3** — the statistics table «نوع سفارش» — keep, or «سفارش»?

### 1b — the news line's marks (`client/features/news-day/locale`)

One mark per release on «برنامهٔ خبر» — ● high-impact, ○ medium — told apart by shape, never by colour alone. Each
mark's word is read to a screen reader; the legend is the (i) beside «برنامهٔ خبر». Release names stay Latin.

| key | English | Farsi |
|---|---|---|
| `importance.HIGH` | High impact | مهم |
| `importance.MEDIUM` | Medium impact | متوسط |
| `legend` | ● High impact — window and alerts · ○ Medium impact — shown only | ~~● مهم: پنجرهٔ ±15 دقیقه و هشدارها برای این‌هاست · ○ متوسط: فقط این‌جا دیده می‌شود — نه چیزی را می‌بندد، نه درجه می‌دهد، نه هشدار~~ **● مهم — پنجره و هشدار · ○ متوسط — فقط نمایش** — *his (Q5)* |

A day with medium releases only keeps «امروز خبر مهمی نیست» (§66) and the toggle «و N رویداد دیگر» (§65) — no new words.

- **Q4** — «مهم» / «متوسط» for the two — keep, or «خبر مهم» / «خبر متوسط», or «پراثر» / «کم‌اثر»?
- **Q5** — the legend's sentence — keep, or shorter («● مهم — پنجره و هشدار · ○ متوسط — فقط نمایش»)?

## 123. STATS-1C — «آمار»: R completeness and the page's layout (STATS-1C, D-986 …) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1, Q5, Q7, Q8 as written; Q2 «میانگین برد» / «میانگین باخت»; Q3 «بازهٔ اطمینان 95%»; Q4 «به تفکیک پلی», the column «پلی»; Q6 the rule numbers dropped («افت روزانه» / «افت کل»); Q9 the shorter sentence)

Figures stay Latin (UX rule 5); money comes first and R after it, always beside it (R5). Your brief's own words are yours:
«R نامعلوم: n» and «نمونه کم است». The no-play rows reuse the review form's words you ruled in §48 — «بدون ستاپ (به
تشخیص خودم)» and «انتخاب نشده» — so a play reads the same on the card and on «آمار». Labels and figures only.

### Group A — expectancy, average win and loss, rolling, per play (`client/features/stats/locale`)

| key | English | Farsi |
|---|---|---|
| `expectancy.title` | Expectancy | امید ریاضی |
| `expectancy.mean` | Expectancy per trade | امید ریاضی هر معامله |
| `expectancy.interval` | 95% confidence interval −0.18R to +0.64R | ~~بازهٔ 95%:~~ **بازهٔ اطمینان 95%:** −0.18R تا +0.64R — *his (Q3)* |
| `expectancy.n` | n 12 · with an R 11 | n 12 · با R 11 |
| `expectancy.unknownR` | R unknown: 1 | R نامعلوم: 1 — *yours* |
| `expectancy.small` | small sample | نمونه کم است — *yours* |
| `expectancy.winLoss` | Average win · average loss | ~~میانگین سود · میانگین زیان~~ **میانگین برد · میانگین باخت** — *his (Q2)* |
| `expectancy.win` / `.loss` | Average win / Average loss | ~~میانگین سود / میانگین زیان~~ **میانگین برد / میانگین باخت** |
| `expectancy.ratio` | Ratio 1.67 · in R 1.39 | نسبت 1.67 · به R 1.39 |
| `expectancy.noRatio` | Ratio: needs a win and a loss | نسبت: یک سود و یک زیان لازم است |
| `expectancy.flat` | Net exactly 0: 1 | خالص دقیقاً صفر: 1 |
| `unit.label` (the chips' name; the chips themselves are the account's currency and the symbol R, not words) | Show in | نمایش به |
| `rolling.title` | Expectancy over time | امید ریاضی در طول زمان |
| `rolling.question` (the chart's title) | Is my expectancy holding over my last 20 and last 50 trades? | امید ریاضی‌ام در 20 و 50 معاملهٔ آخر پایدار مانده است؟ |
| `rolling.w20` / `.w50` | Last 20 trades / Last 50 trades | 20 معاملهٔ آخر / 50 معاملهٔ آخر |
| `rolling.notYet` | Drawn from 20 closed trades — 12 so far. | با 20 معاملهٔ بسته رسم می‌شود — تا الان 12. |
| `rolling.latest` | latest | آخرین |
| `plays.title` | By play | به تفکیک پلی |
| `plays.columns.play` | Play | ~~پلی (ستاپ)~~ **پلی** — *his (Q4)* |
| `plays.columns.winRate` | Win rate | نرخ برد |
| `plays.columns.expectancy` | Expectancy | امید ریاضی |
| `plays.columns.net` | Net | خالص |

- **Q1** — «امید ریاضی» for expectancy — keep, or «انتظار سود»?
- **Q2** — «میانگین سود» / «میانگین زیان» — keep, or «میانگین برد» / «میانگین باخت» (beside «نرخ برد»)?
- **Q3** — «بازهٔ 95%» — keep, or «بازهٔ اطمینان 95%»?
- **Q4** — «به تفکیک پلی» and «پلی (ستاپ)» — keep, or «بر اساس ستاپ» / «ستاپ», since a play is read from the setup?

### Group B — the KPI row, the drawdown bars, daily P&L, the outcome split, the trade table (`client/features/stats/locale`)

The KPI row is the page's top (your B1). «طبق پلن» and «R:R هدف» are yours (the brief); the table's answers reuse the
review form's «بله / تا حدی / نه / پاسخ داده نشده» (§48). «≤» before a drawdown means its day's low is the worst case of
overlapping positions (§108's «≤ بدترین حالت»), so it used at most this.

| key | English | Farsi |
|---|---|---|
| `kpi.title` | At a glance | نمای کلی |
| `kpi.winRate` | Win rate | نرخ برد |
| `kpi.winRateValue` | 50.00% (6 of 12) | 50.00% (6 از 12) |
| `kpi.trades` | Trades | معامله‌ها |
| `kpi.tradesValue` | 12 closed · 1 open | 12 بسته · 1 باز |
| `kpi.daily` | Daily drawdown | ~~افت روزانه (R30)~~ **افت روزانه** — *his (Q6)* |
| `kpi.total` | Total drawdown | ~~افت کل (R31)~~ **افت کل** |
| `kpi.used` | ≤ 80.00 USD of 500.00 USD (16.00%) | ≤ 80.00 USD از 500.00 USD (16.00%) |
| `kpi.worstDay` | worst day 2026-10-21 | بدترین روز 2026-10-21 |
| `kpi.unmeasured` | days not measured: 1 | اندازه‌گیری نشده: 1 روز |
| `kpi.noneMeasured` | no day measured — 3 without a reading | روزی اندازه‌گیری نشد — 3 روز بی‌خوانش |
| `kpi.off` | off | خاموش |
| `kpi.trailing` (R31 trailing: said, not measured — the review's finding, D-987) | of the balance peak — not measured here | ~~از سقف بالانس — این‌جا سنجیده نمی‌شود: متاتریدر سقف را با هر معامله جابه‌جا می‌کند، ژورنال روزانه نگهش می‌دارد~~ **از سقف بالانس — این‌جا سنجیده نمی‌شود** — *his (Q9)* |
| `outcomes.title` | Outcomes | نتیجهٔ معامله‌ها |
| `outcomes.question` (the bar's title) | How did my closed trades end? | معامله‌های بسته‌ام چطور تمام شدند؟ |
| `outcomes.part.win` | Win | برد |
| `outcomes.part.loss` | Loss | باخت |
| `outcomes.part.breakeven` | Breakeven | سربه‌سر |
| `outcomes.part.early_exit` | Exit before target | خروج پیش از هدف |
| `outcomes.part.outside_plan` | Outside plan | خارج از پلن |
| `outcomes.winRate` | Win rate 50.00% (6 of 12) | نرخ برد 50.00% (6 از 12) |
| `outcomes.count` | 5 · 41.67% | 5 · 41.67% |
| `daily.title` | Daily P&L | سود و زیان روزانه |
| `daily.question` (the chart's title) | What did each day’s trades make, and where does the period stand? | معامله‌های هر روز چقدر ساختند، و دوره کجا ایستاده است؟ |
| `daily.bars` | The day’s trades | معامله‌های روز |
| `daily.line` | Running total | جمع تا این روز |
| `daily.total` | period total | جمع دوره |
| `trades.title` | Trades | معامله‌ها |
| `trades.summary` | Closed trades (2) | معامله‌های بسته (2) |
| `trades.columns.day` / `.setup` / `.net` | Day / Setup / Net | روز / ستاپ / خالص |
| `trades.columns.adherence` | Per plan | طبق پلن — *yours* |
| `trades.columns.rr` | R:R target | R:R هدف — *yours* |

- **Q5** — «نمای کلی» for the KPI row — keep, or «شاخص‌ها» / no heading at all?
- **Q6** — «افت روزانه (R30)» / «افت کل (R31)» — keep the rule numbers, or drop them («افت روزانه» / «افت کل»)?
- **Q7** — the split's parts «برد · باخت · سربه‌سر · خروج پیش از هدف · خارج از پلن» — keep, or «سود / زیان» for the first two?
- **Q8** — «جمع تا این روز» for the running total — keep, or «تجمعی»?
- **Q9** — R31 trailing opens with your live strip's own words «از سقف بالانس» (§77); keep the sentence after it, or shorter («از سقف بالانس — این‌جا سنجیده نمی‌شود»)?

## 124. PLAY-1A — a play on every plan, trade and MISSED plan (PLAY-1A, D-990 … D-994) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q2–Q4 as written; Q1 «پلی» everywhere, the existing «ستاپ» surfaces included — Settings, the trade form, «آمار», the hints; the built-in choice stays «Main»)

Figures stay Latin (UX rule 5). Your brief's own words are yours: «پلی», «بدون پلی», «فرضی», «هرگز جمع نمی‌شود». A play's
name and version are your own spelling (`PLAY-1 v1`), the same in both languages. Item 00 adds no string: the curve's
legend says R31 trailing in the KPI tile's own words (§123 Q9) — «حد کل (R31): » then that sentence.

### The play, one press (`client/features/plays/locale`)

| key | English | Farsi |
|---|---|---|
| `label` (the chips' name, on the plan form) | Play | پلی — *yours* |
| `none` (the last chip) | No play | بدون پلی — *yours* |
| `required` (the plan form's refusal, his Q4) | Choose a play — or “No play”. | یک پلی انتخاب کنید — یا «بدون پلی». |
| `side.LONG` / `.SHORT` | Long / Short | خرید / فروش (as §77) |
| `untagged.title` (under «روز تمام شد») | Today’s trades with no play: 1 — one press each | معامله‌های امروز بدون پلی: 1 — برای هر کدام یک انتخاب |
| `untagged.saved` (toast) | Play saved | پلی ثبت شد |
| `untagged.failed` (toast) | Not saved: … | ثبت نشد: … |

### The day mark on a setup (`client/features/settings/locale`, form)

| key | English | Farsi |
|---|---|---|
| `form.dayContext` | This play’s day | روز این پلی |
| `form.dayContextChip.TREND` / `.RANGE` | Trend day / Range day | روز روند / روز رنج — *yours* (MARKET_PREP) |
| `form.dayContextHint` | A plan made from a prep level opens with this play on a day of that context. Optional. | پلنی که از سطح پرپ ساخته شود، در روزی با همین ساختار روز با این پلی باز می‌شود. اختیاری. |
| `form.dayContextHeld` | PLAY-1 already has “Trend day” — one play per day. Clear one of them. | «روز روند» را PLAY-1 دارد — هر روز یک پلی. یکی را بردارید. |

### The missed plans per play (`client/features/stats/locale`, `missed.plays`)

| key | English | Farsi |
|---|---|---|
| `missed.plays.caption` | By play — hypothetical: had I taken them. Never added to the real trades. | به تفکیک پلی — فرضی: اگر گرفته بودم. هرگز با معامله‌های واقعی جمع نمی‌شود. — *yours* in part |
| `missed.plays.columns.play` | Play | پلی |
| `missed.plays.columns.target` / `.stop` | To the target / To the stop | به هدف / به حد ضرر (as the missed line) |
| `missed.plays.columns.winRate` | Hypothetical win rate | نرخ برد فرضی |
| `missed.plays.columns.meanR` | Hypothetical mean R | میانگین R فرضی |
| `missed.plays.noDecided` | none has reached its target or its stop yet | هنوز هیچ‌کدام به هدف یا حد ضرر نرسیده |
| `missed.plays.unknownR` | R unknown: 3 | R نامعلوم: 3 (as §123) |

- **Q1** — the field's word: the new surfaces say «پلی»; the **existing** ones still say «ستاپ» — the trade form's select,
  the plan card's line «ستاپ …», the Settings page's list «ستاپ‌ها», «آمار»'s «پلی (ستاپ)» column and its no-play rows
  «بدون ستاپ (به تشخیص خودم)» / «انتخاب نشده» (§48). **Proposed: «پلی» everywhere, «بدون پلی» for «بدون ستاپ»** — one
  locale edit per key, no code; or keep «ستاپ» where it stands?
- **Q2** — «روز این پلی» for the Settings mark — keep, or «کانتکست روز» / «روز بازی»? («کانتکست» is retired outside the five
  questions — «ساختار», D-934; the hint therefore says «ساختار روز».)
- **Q3** — the untagged list's line «برای هر کدام یک انتخاب» — keep, or «با یک کلیک ثبت کنید»?
- **Q4** — the caption's «اگر گرفته بودم» — keep, or «اگر معامله شده بود»?

**Q1 as applied (UX-11B item 00, D-1039)** — «پلی» for «ستاپ» wherever it names the field, English "Play" for "Setup" with it
(§114 Q6's precedent): the trade form's select and the card's line («پلی SP2L v1.0», «پلی —»), the card history's label;
Settings' list («پلی‌ها», «پلی تازه», its errors and the retire sentence); «آمار»'s dimension, the trade table's column, the
per-play column «پلی» (§123 Q4), «پلی خارج از فهرست حساب» and the missed section «پلی‌های از دست رفته»; the trade stamp and
the survive block («پلی خارج از فهرست …», «پلی‌های این حساب», «هر پلی‌ای»); the routine's challenge («چالش 30 روزهٔ یک
پلی», «فقط پلی‌های فهرست این حساب», «فهرست پلی ندارد»); the day review («پلی نام برده شده», «پلی‌های از دست‌رفته»); the
guard's list of what a trade lacks and the R:R gate's source «(پلی)»; the day-end urge «حس جبرانِ پلیِ از دست‌رفته» and
its setting. «Main» stays (§134). **Kept:** «ستاپ واضح», §133's answer, approved as written in the same ruling — what
he saw on the chart, not the field; «استاپ» is the stop, another word.

## 125. PLAYS-1B — «تکمیل داده‌ها»: every trade and plan with no play, one press each (PLAYS-1B item 1, D-996 …) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: every question as written)

Figures stay Latin (UX rule 5). Your brief's own words are yours: «پلی», «بدون پلی». §124 is not ruled yet, so nothing of
its Q1–Q4 is applied here: the existing «ستاپ» surfaces are as they were, and this screen speaks as PLAY-1A's new ones do.
Reused, not new: the chips («پلی», «بدون پلی»), the toast «پلی ثبت شد» / «ثبت نشد: …» (§124), «آمار»'s «از» / «تا»
(§108), and a side's «خرید» / «فروش» (§77).

### The screen (`client/features/completion/locale`)

| key | English | Farsi |
|---|---|---|
| `title` (the toolbar, and the link on «آمار»'s never-tagged rows) | Complete the data | تکمیل داده‌ها |
| `remaining` | With no play: 3 left | بدون پلی: 3 مانده |
| `hint` | One press each. A play already set is never changed; a trade’s plan takes the same play when it has none. | برای هر کدام یک انتخاب. پلی‌ای که گذاشته‌اید هرگز عوض نمی‌شود؛ پلنِ یک معامله اگر پلی نداشته باشد، همان را می‌گیرد. |
| `empty` | Every trade and plan in this range has a play. | همهٔ معامله‌ها و پلن‌های این بازه پلی دارند. |
| `state.OPEN` | Open | باز (as the day review) |
| `state.CLOSED` | Closed | بسته شد |
| `state.FILLED` | Filled | پر شد (as the day review) |
| `state.NOT_TAKEN` | Not taken | گرفته نشد (as the day review) |
| `state.NOT_FILLED` | Not filled | پر نشد (as the day review) |
| `state.WITHDRAWN` | Set aside | کنار گذاشته شد (as §121, UX-8 A6) |
| `state.MISSED` | Missed | از دست رفت — *yours* |
| `kept` (a toast: the card already held a play) | This card already has a play — left as it was | این کارت پلی دارد — همان ماند |
| `loadError` | Could not read the cards: … | کارت‌ها خوانده نشد: … |
| `accountsError` | Could not read the accounts: … | حساب‌ها خوانده نشد: … |

- **Q1** — the screen's name «تکمیل داده‌ها» (the queue block's) — keep, or «پلی‌های جامانده» / «برچسب‌گذاری پلی»?
- **Q2** — «بدون پلی: 3 مانده» — keep, or «3 کارت بدون پلی مانده»?

## 126. PLAYS-1C — the trades with no R, each cause, and a risk typed afterwards (PLAYS-1C, D-1001 …) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q2 as written; Q1 «R نامعلوم: 3»; Q3 «استاپ دیرتر — زمانش نامعلوم»; Q4 the hint’s last sentence dropped)

Figures stay Latin (UX rule 5): an amount at two decimals with its currency code, an R as `−1.20R`, a time as `14:02`.
The queue block's own words are used as written — «ریسک بعداً وارد شد», «بدون استاپ», «استاپ بعداً گذاشته شد — زمانش دیده
نشد», «ریسک نامعلوم», «ریسک بعداً واردشده:» — and «برگرداندن» is the trigger strip's (§121). **§124 and §125 are still not
ruled, so nothing of them is applied here**: the screen keeps PLAYS-1B's words, and no «ستاپ» surface was relabelled.

### The trades with no R (`client/features/completion/locale`, `noR`)

| key | English | Farsi |
|---|---|---|
| `noR.count` | R unknown: 3 · risk typed afterwards: 1 | ~~بدون R از استاپ: 3~~ **R نامعلوم: 3** · ریسک بعداً واردشده: 1 — *his (Q1)* |
| `noR.hint` | A closed trade with no stop to measure its R by. You may type its risk in money, once — 15 seconds to take it back, then it is final. ~~«آمار» shows these on a line of their own, never in an R figure.~~ | معاملهٔ بسته‌ای که استاپی برای سنجیدن R ندارد. می‌توانید ریسکش را یک بار به پول وارد کنید — 15 ثانیه برای برگرداندن، بعد قطعی است. ~~«آمار» این‌ها را در خطی جدا نشان می‌دهد، هرگز در یک رقم R.~~ — *his (Q4): the last sentence dropped* |
| `noR.empty` | Every closed trade in this range has an R from its stop. | همهٔ معامله‌های بستهٔ این بازه R از استاپ دارند. |
| `noR.cause.NO_STOP` | No stop | بدون استاپ — *the queue's* |
| `noR.cause.STOP_LATER_UNSEEN` | Stop set later — its moment unknown | ~~استاپ بعداً گذاشته شد — زمانش دیده نشد~~ **استاپ دیرتر — زمانش نامعلوم** — *his (Q3)* |
| `noR.cause.RISK_UNKNOWN` | Risk unknown | ریسک نامعلوم — *the queue's* |
| `noR.label` (the box) | Risk (USD) | ریسک (USD) |
| `noR.preview` (under the box, as he types) | = −1.20R | = −1.20R |
| `noR.invalid` (under the box) | An amount above 0, at most two decimals | مبلغی بیشتر از 0، حداکثر دو رقم اعشار |
| `noR.save` | Save | ثبت |
| `noR.strip` (the 15-second strip) | Risk 50.00 USD saved · 12 s | ریسک 50.00 USD ثبت شد · 12 ثانیه |
| `noR.undo` / `noR.dismiss` | Undo / Close | برگرداندن (as §121) / بستن |
| `noR.typed` (a typed row's line) | Risk typed afterwards: 50.00 USD · −1.20R · 14:02 | ریسک بعداً وارد شد: 50.00 USD · −1.20R · 14:02 — *the queue's* |
| `noR.untyped` (toast) | Risk taken back | ریسک برگردانده شد |
| `noR.failed` / `noR.undoFailed` (toasts) | Not saved: … / Not taken back: … | ثبت نشد: … / برگردانده نشد: … |

### «آمار» and the card's history (`client/features/stats/locale`, `shared/card-revisions/labels.ts`)

| key | English | Farsi |
|---|---|---|
| `expectancy.typedLater` (the expectancy tile's second line) | Risk typed afterwards: | ریسک بعداً واردشده: — *the queue's* |
| `FIELD_LABELS.risk_typed_minor` (a history line: «— → 50.00») | Risk typed afterwards | ریسک بعداً واردشده |

The tile's link beside «R نامعلوم» is §125's «تکمیل داده‌ها» — no new word.

- **Q1** — the section's line «بدون R از استاپ: 3» — keep, or «R نامعلوم: 3» (the tile's own words, §123)?
- **Q2** — two forms of one phrase, both from the queue: «ریسک بعداً وارد شد» on a typed row, «ریسک بعداً واردشده» on
  «آمار»'s line, the count and the history — keep both, or one everywhere?
- **Q3** — «استاپ بعداً گذاشته شد — زمانش دیده نشد» — keep, or shorter («استاپ دیرتر — زمانش نامعلوم»)?
- **Q4** — the hint's last sentence («… هرگز در یک رقم R») — keep, or drop it (the line on «آمار» says it by being apart)?

## 127. PIN-1 — the open plans' numbers in an always-on-top panel (PIN-1, D-1005, D-1006) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1, Q3 as written; Q2 «ارقام تقریبی — چیزی برای کپی نیست.»; Q1's icon, his ruling the same day: the name stays «پنل پلن‌ها» — shown as an icon, it is the icon's tooltip and spoken name)

Figures stay Latin (UX rule 5) and are exactly what a press copies: `1.50`, `3358.42`. Most of the panel's words are
already approved and are reused unchanged: the figure captions are the card's own (§4: «حجم», «قیمت ورود», «حد ضرر»,
«حد سود» — in MetaTrader's order, as the order strip, §66), the side «خرید» / «فروش» (R3), «کپی شد» and the failure
sentence «کپی نشد — کلیپ‌بورد هنوز محتوای قبلی را دارد.» (§15), «در حال بارگذاری…» (§1), the play's «بدون پلی» (§124,
still unruled — the panel says what the code says), and the root-cause line «نماد این حساب هنوز ثبت نشده» with its
button (TERM-1). A plan's name is the card's own — his label for an either/or plan, else `#plan · XAUUSD · 10:42`.

### The toolbar and the panel (`client/features/plan-pin/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `button` | the day view's toolbar, between «محاسبهٔ حجم» and «حساب‌ها» | Plans panel | پنل پلن‌ها |
| `heading` | the panel's first line, then `· account name`; also the window's title | Open plans | پلن‌های باز |
| `none` | the panel, no open plan | No open plan. | پلن بازی نیست. |
| `approximate` | a plan with no entry, stop or target typed — a prep plan before its trigger | Approximate figures — nothing to copy. | ~~فقط ارقام تقریبی، در متن پلن — چیزی برای کپی نیست.~~ **ارقام تقریبی — چیزی برای کپی نیست.** — *his (Q2)* |
| `readFailed` | the panel, when the open plans could not be read (no number is shown then) | The plans could not be read — nothing to copy until they are read again. | پلن‌ها خوانده نشد — تا دوباره خوانده نشوند چیزی برای کپی نیست. |
| `inMt5` | beside the side, on a plan MetaTrader already holds (his Q3) | In MetaTrader | در متاتریدر |
| `notCopied` | a figure's caption for 5 s after a refused copy (the sentence above shows under the list) | Not copied | کپی نشد |
| `openFailed` (toast, in the journal) | the browser refused to open the window | The panel did not open: … | پنل باز نشد: … |

- **Q1** — the button «پنل پلن‌ها» — keep, or «پنجرهٔ پلن‌ها» / «پلن‌ها کنار متاتریدر»? The toolbar is tight: at 1280 px the
  button leaves the account's name 54 px in Farsi (none in English). A shorter word («پنل») gives some back; an icon (a window
  with a small one in its corner, «پنل پلن‌ها» as its tooltip) would give about 40 px more.
- **Q2** — the approximate line — keep, or shorter: «ارقام تقریبی — چیزی برای کپی نیست.»?
- **Q3** — «در متاتریدر» — keep, or «سفارشش در متاتریدر است»?

## 128. UX-9 — a plan sent again, the plan ↔ trade lines, «طبق پلن؟» (UX-9, D-1012 … D-1014) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1, Q2 as written; Q3 the shorter line; Q4 «پر شد: معاملهٔ 16:04»)

Figures and times stay Latin (UX rule 5). A send's time and a cancel's are his own clock (as every card's); the order's
expiry stays «… بروکر», the status line's own words (§82). Reused unchanged: «برداشته شد», «منقضی شد», «رد شد», «پر شد»,
the cancel reasons («به دستور شما», «قانون Q1», …) and «لغو سفارش» (§82), «رفتن به معامله» (§121 B4).
His plan-mode rulings that this section carries: **Q2** — the review line's slot is his «طبق پلن بودم؟», so it says so;
**Q3** — every send and every cancel listed on the plan.

### S7 in the send dialog — a plan sent again (`client/features/plan-executor/locale`, `gates.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `noLive` | never sent *(unchanged, §82)* | ✓ No live order for this plan | ✓ این پلن سفارش زنده ندارد |
| `resend` + `ended.*` | its orders all ended unfilled; names how the newest ended | ✓ This plan’s last order expired — it can be sent again | ✓ سفارش قبلی این پلن منقضی شد — ارسال دوباره |
| `ended` | the five ends | was removed · expired · was refused · was a dry run · was not sent | برداشته شد · منقضی شد · رد شد · آزمایشی بود · فرستاده نشد |
| `planWaiting` *(since EXEC-SENT-1: §152 string 6)* | a send still unanswered by the EA, at any age | ✖ The last order still awaits the executor’s answer — not sent again until it comes | ✖ سفارش قبلی هنوز منتظر جواب اجراکننده است — تا جوابش نیاید دوباره فرستاده نمی‌شود |
| `planLive` | an order in MetaTrader with no end answered | ✖ This plan’s order is in MetaTrader (until 12:52 broker time) — cancel it first | ✖ سفارش این پلن در متاتریدر است (تا 12:52 بروکر) — اول «لغو سفارش» |
| `planCancelling` | his cancel written, not yet answered | ✖ Its cancel was sent — waiting for the order to be removed | ✖ لغو سفارش فرستاده شد — منتظر برداشته شدن |
| `planUnknown` *(since EXEC-SENT-1: §152 string 1)* | a refusal that cannot rule out a placed order (DUPLICATE_ID; a timeout or lost connection) | ✖ Whether the last order was placed is not known — look in MetaTrader | ~~✖ نتیجهٔ سفارش قبلی معلوم نیست — در متاتریدر ببینید؛ این پلن دوباره فرستاده نمی‌شود~~ **✖ معلوم نیست سفارش قبلی گذاشته شد یا نه — در متاتریدر ببینید** — *his (Q3)* |
| `planFilled` | the plan's order filled, ever | ✖ This plan’s order filled — a filled plan is not sent again | ✖ سفارش این پلن پر شد — پلن پرشده دوباره فرستاده نمی‌شود |
| *(removed)* `planPlaced` | §82's "one order per plan, ever" — no longer said | — | ~~✖ برای این پلن یک بار سفارش گذاشته شده — هر پلن یک سفارش؛ پلن تازه بنویسید~~ |

### Every send and every cancel, on the plan card (his Q3)

| key | where | English | Farsi |
|---|---|---|---|
| `sentAt` | an earlier send, under the plan's status line: `ارسال 10:42 · منقضی شد` | Sent 10:42 | ارسال 10:42 |
| `cancelledAt` | a cancel whose moment was kept (0073): `ارسال 11:05 · لغو 11:20: به دستور شما` | Cancel sent 11:20: by you | لغو 11:20: به دستور شما |

A cancel written before 0073 keeps §82's «لغو شد: …» — its moment was never kept.

### A plan and the trade recorded from it (`client/features/settled-link/locale`, UX-9 4d)

| key | where | English | Farsi |
|---|---|---|---|
| `planTrade` | on the plan, its trade of the day, beside «رفتن به معامله» (§121 B4) | Filled: the trade of 16:04 | ~~معاملهٔ 16:04~~ **پر شد: معاملهٔ 16:04** — *his (Q4)* |
| `tradePlan` | on the trade, its plan of the day | From the plan of 16:02 | از پلن 16:02 |
| `goPlan` | the press on the trade's line | Go to the plan | رفتن به پلن |

### The trade's review line (`client/features/cards/kinds/trade/review/locale`, his Q2)

| key | where | English | Farsi |
|---|---|---|---|
| `line.noAdherence` | «طبق پلنم عمل کردم؟» not answered — it read «پلن —», taken for "no plan" | As planned? — | طبق پلن؟ — |
| `line.adherence` | answered: `طبق پلن: بله` | As planned: yes | طبق پلن: … |

- **Q1** — `resend`: «ارسال دوباره» at the end of a ✓ row — keep, or «— می‌شود دوباره فرستاد»?
- **Q2** — `planLive` ends «اول «لغو سفارش»» — keep, or «برای ارسال دوباره اول سفارش را لغو کنید»?
- **Q3** — `planUnknown` — keep, or shorter: «✖ معلوم نیست سفارش قبلی گذاشته شد یا نه — در متاتریدر ببینید»?
- **Q4** — the plan's line «معاملهٔ 16:04» — keep, or «پر شد: معاملهٔ 16:04»?

## 129. UX-10A — the day newest first, the day bar's icons, «بازگشت», «نمایش روی چارت» beside ★ (UX-10A, D-1015) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1, Q2 as written; Q3 «به ترتیب زمان»)

Figures stay Latin (UX rule 5). Reused unchanged as icon names (`aria-label` and tooltip): «فیلتر» and its hint (§71),
«جمع کردن همه» / «باز کردن همه» (§16), «همگام‌سازی این روز» (§29), «نمایش روی چارت» (§118, APPROVED). Removed with the
day status's sizing panel (item 4; his ruling: «تاچ اول» moves, the rest goes): its «حجم ورود بعدی» lines (§43, §52);
«محاسبهٔ حجم» leaves the top bar and stays the sidebar's (§36). «تاچ اول»'s warning is his own text (§81), now in the
plan form under the entry type; only its hint moved:

| key | where | English | Farsi |
|---|---|---|---|
| `day-rules.firstTouchHint` | Settings → the day rules, under «تاچ اول» | Shown with ⚠ in the plan form when you pick «first touch». It only warns. | وقتی در فرم پلن «تاچ اول» را انتخاب کنید، همین جمله با ⚠ نشان داده می‌شود. فقط هشدار است. |

### Attaching, no longer «above» (`client/features/attach/locale`, §110 — item 2: the day can be drawn newest first)

| key | where | English | Farsi |
|---|---|---|---|
| `menuTitle` | the «…» item, folded until pressed (item 1) | Under an older card | زیر کارتی قدیمی‌تر |
| `menuNone` | open, with no card to go under | No older card to go under | کارتی قدیمی‌تر برای قرار گرفتن زیرش نیست |
| `detach` | the icon on a card drawn under another | Detach from its parent card | جدا کردن از کارت مادر |
| `attached` | the toast after an attach | Drawn under the older card | زیر کارت قدیمی‌تر قرار گرفت |
| `refused.NOT_ABOVE` | a drop or a tick onto a newer card | Only onto a card older than it. | فقط روی کارتی قدیمی‌تر از آن. |

### The day's order (`client/features/cards/locale`, `order.*` — item 2)

| key | where | English | Farsi |
|---|---|---|---|
| `newest` | the icon beside «فیلتر», its name while newest first (the default) | Newest first | جدیدترین بالا |
| `oldest` | its name while oldest first | Oldest first | قدیمی‌ترین بالا |
| `toOldest` | its tooltip's second line while newest first | Press for the day as it happened, oldest first. A card drawn under another stays under it. | با یک کلیک: ~~روز به ترتیب وقوع~~ **به ترتیب زمان**، قدیمی‌ترین بالا. کارت متصل زیر کارت مادرش می‌ماند. — *his (Q3)* |
| `toNewest` | … while oldest first | Press for the newest first. A card drawn under another stays under it. | با یک کلیک: جدیدترین بالا. کارت متصل زیر کارت مادرش می‌ماند. |

### «بازگشت» (`client/app/locale`, `back` — item 5) and «نمایش روی چارت»'s state (`client/features/plan-lines/locale` — item 9)

| key | where | English | Farsi |
|---|---|---|---|
| `back` | the arrow at the head of every bar but the journal's | Back | بازگشت |
| `on` / `off` | «نمایش روی چارت»'s tooltip, under its name | On · Off | روشن · خاموش |

- **Q1** — «کارت مادر» for the card a card is drawn under — keep, or «کارت اصلی»?
- **Q2** — the order's names «جدیدترین بالا» / «قدیمی‌ترین بالا» — keep, or «اول جدیدترها» / «اول قدیمی‌ترها»?
- **Q3** — `toOldest` «روز به ترتیب وقوع» — keep, or «به ترتیب زمان»?

## 130. UX-10C — his cancel conditions at the send, and each end's cause and moment (UX-10C, D-1016, D-1017) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q3, Q4 as written; Q1 one sentence for both refusals; Q2 «زیر نظر دارد» / «زیر نظر نیست»)

Figures, prices and times stay Latin (UX rule 5). Every time here is the broker's clock and says so («… بروکر»), as the
order's expiry always has (§82); his plan-mode Q1: an HH:MM he types is the broker's too. «Bid» stays Latin — it is
what MetaTrader's quote column says, and «Bid ≥ 4160.00» reads as one left-to-right run in a Farsi line. Reused
unchanged: «برداشته شد», «منقضی شد», «پر شد», «رد شد», «لغو سفارش» (§82), «✖ کمتر از 15 دقیقه تا پایان روز معاملاتی» (§82,
for a time asked in the day's last quarter hour), «اجراکننده» for HamrahExecutor (§82). His rulings this carries: the
price compares **Bid**; a live order's conditions are **never changed** (cancel and send again — so no edit words);
**a time always**; the price **needs MetaTrader open** and the dialog says so; his Q2's addition — **the dialog and
the card say in one line how the time is kept**.

### The send dialog's block (`client/features/plan-executor/locale`, `conditions.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the block's heading, under the numbers | Cancel conditions | شرط‌های لغو |
| `timeLabel` | the time box's label | Cancel at | لغو در |
| `modes.minutes` / `modes.until` | the two chips beside it | minutes from now · broker time | دقیقه از حالا · ساعت بروکر |
| `modesLabel` | the chips' group name (screen readers) | How the time is given | زمان به چه شکل |
| `stepUp` / `stepDown` | the minutes box's two step buttons (screen readers) | Five minutes more · Five minutes less | پنج دقیقه بیشتر · پنج دقیقه کمتر |
| `minutesError` | under the minutes box, not whole digits | Whole minutes, as digits | دقیقهٔ کامل، با رقم |
| `untilError` | under the HH:MM box, not a time | A broker time as HH:MM | ساعت بروکر به شکل HH:MM |
| `untilPlaceholder` | inside the empty HH:MM box | HH:MM | HH:MM |
| `priceLabel` | the price box's label — optional, not drawn in the simulator | Cancel if Bid reaches | لغو اگر Bid برسد به |
| `priceNote` | under the price box, always | Optional. HamrahExecutor watches it — MetaTrader must stay open. | اختیاری. HamrahExecutor آن را ~~می‌پاید~~ **زیر نظر دارد** — متاتریدر باید باز باشد. — *his (Q2)* |
| `priceError` | under the price box, more decimals than the symbol, or zero | A price above zero, with at most 2 decimals | قیمتی بالای صفر، با حداکثر 2 رقم اعشار |
| `rule.GE` / `rule.LE` | the side and level, inside the rows and the card | Bid ≥ 4160.00 · Bid ≤ 4140.00 | Bid ≥ 4160.00 · Bid ≤ 4140.00 |

### Its rows (`conditions.rows.*`) — judged on the server, ✖ keeps «ارسال» shut

| key | where | English | Farsi |
|---|---|---|---|
| `timeOk` | his time, resolved | ✓ Cancelled at 12:45 broker time (45 min) unless filled first | ✓ لغو در ساعت 12:45 بروکر (45 دقیقه) — اگر زودتر پر نشود |
| `timeBeforeNow` | an HH:MM at or before now — never moved to tomorrow | ✖ 11:30 has passed — a time is never moved to tomorrow | ✖ ساعت 11:30 گذشته — به فردا برده نمی‌شود |
| `timeTooSoon` | under five minutes from now | ✖ At least 5 minutes from now | ✖ دست‌کم 5 دقیقه از حالا |
| `timeAfterCap` | later than today's rule (send + 60 min, ≤ midnight − 15) | ✖ Later than today’s limit, 13:00 broker time | ✖ دیرتر از سقف امروز، ساعت 13:00 بروکر |
| `timeNoClock` | no measured broker clock | ✖ The broker’s clock is not known | ✖ ساعت بروکر نامعلوم |
| `priceOk` | his level, its side fixed now from the Bid | ✓ Cancelled if Bid ≥ 4160.00 unless filled first — MetaTrader must stay open | ✓ لغو اگر Bid ≥ 4160.00 — اگر زودتر پر نشود؛ متاتریدر باید باز باشد |
| `priceEaOld` | an EA before 1.02 (the simulator's too — never worded as the simulator) | ✖ The executor 1.01 cannot watch a price — version 1.02 is needed | ✖ اجراکنندهٔ 1.01 قیمت را ~~نمی‌پاید~~ **زیر نظر ندارد** — نسخهٔ 1.02 لازم است |
| `priceEaOff` | no fresh heartbeat | ✖ The executor is not running — a price cannot be watched | ✖ اجراکننده روشن نیست — قیمت ~~پاییده نمی‌شود~~ **زیر نظر نیست** |
| `priceNoBid` | no Bid, or one older than 10 s | ✖ No fresh Bid from MetaTrader — the side cannot be set | ✖ Bid تازه‌ای از متاتریدر نیست — جهت شرط معلوم نمی‌شود |
| `priceAtBid` | the level is the Bid now | ✖ The Bid is at 4155.00 now | ✖ Bid همین حالا 4155.00 است |
| `priceDead` | the Bid reaches it before the entry can fill | ~~✖ The Bid reaches 4152.00 before the entry can fill — the order would never fill~~ ✖ This level is on the entry’s side — either the order never fills or the condition never cancels | ~~✖ Bid پیش از پر شدن ورود به 4152.00 می‌رسد — سفارش هرگز پر نمی‌شود~~ **✖ این سطح سمت ورود است — یا سفارش هرگز پر نمی‌شود یا شرط هرگز لغو نمی‌کند** — *his (Q1): one sentence for both* |
| `priceBeyond` | it lies past the entry | ~~✖ 4149.00 is past the entry — the order fills first, so it never cancels~~ the same sentence as `priceDead` | ~~✖ 4149.00 آن سوی ورود است — سفارش اول پر می‌شود و این شرط هرگز لغو نمی‌کند~~ **the same sentence as `priceDead`** (one key, `priceSide`) |

### How the time is kept (`conditions.kind.*`) — one line, in the dialog and on a live order's card (his Q2)

| key | where | English | Farsi |
|---|---|---|---|
| `SPECIFIED` | the symbol allows the broker's own expiry — the only one that works with everything closed | Time cancel by the broker itself — with MetaTrader closed too | لغو زمانی با خود بروکر — حتی با متاتریدر بسته |
| `DAY` | a day order: the EA at his time, the broker at the day's end | Time cancel by the executor while MetaTrader is open; closed, the broker removes it at the trading day’s end | لغو زمانی با اجراکننده وقتی متاتریدر باز است؛ اگر بسته باشد، بروکر در پایان روز معاملاتی برمی‌دارد |
| `GTC` | neither: only the EA | Time cancel by the executor only — MetaTrader must stay open; the broker never removes it | لغو زمانی فقط با اجراکننده — متاتریدر باید باز بماند؛ بروکر برنمی‌دارد |
| `unknown` | an EA before 1.02, not running, or a symbol it does not list | How the time is kept is not known — HamrahExecutor 1.02 says it | نوع لغو زمانی نامعلوم — اجراکنندهٔ 1.02 آن را می‌گوید |

### The plan card (`card.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `priceCancel` | after a live order's status: `در انتظار پر شدن · تا 12:52 بروکر · لغو اگر Bid ≥ 4160.00` | · cancel if Bid ≥ 4160.00 | · لغو اگر Bid ≥ 4160.00 |
| `notWatchedOld` | a live order with a level, the EA older than 1.02 | ✖ The cancel price is not being watched — executor 1.01 | ✖ قیمت لغو ~~پاییده نمی‌شود~~ **زیر نظر نیست** — اجراکنندهٔ 1.01 |
| `notWatchedOff` | a live order with a level, no EA running | ✖ The cancel price is not being watched — the executor is not running | ✖ قیمت لغو ~~پاییده نمی‌شود~~ **زیر نظر نیست** — اجراکننده روشن نیست |
| `removedPrice` | the EA removed it for his level | Removed: the Bid reached 4160.00 · 12:31 broker time | برداشته شد: Bid به 4160.00 رسید · 12:31 بروکر |
| `endedAt` | after «منقضی شد», «پر شد», «رد شد», «برداشته شد»: the EA's moment | · 12:52 broker time | · 12:52 بروکر |
| *(removed)* `rows.expires`, `expiresValue` | the dialog's «انقضا» number — his time is the conditions block's own row now | — | ~~انقضا · ساعت 12:52 بروکر~~ |

- **Q1** — `priceDead` / `priceBeyond`: both refuse; is the difference worth two sentences, or one «✖ این سطح سمت ورود است — یا سفارش هرگز پر نمی‌شود یا شرط هرگز لغو نمی‌کند»?
- **Q2** — «می‌پاید / پاییده نمی‌شود» for "watches / is not watched" — or «زیر نظر دارد / زیر نظر نیست»?
  **As applied (D-1039):** the executor's watch of a price — `priceNote`, `priceEaOld` («… قیمت را زیر نظر ندارد …»),
  `priceEaOff`, `notWatchedOld`, `notWatchedOff`. The guard's «نگهبان این حساب را نمی‌پاید» (§116, §131) was approved as
  written and stays.
- **Q3** — the kind line's subject «لغو زمانی»: keep, or «لغو در زمان» / «انقضای سفارش»?
- **Q4** — `minutes from now` · `broker time` as chips beside the box, or «دقیقه» · «ساعت» alone (the box's label already says «لغو در»)?

## 131. UX-10B — the day's trades, and the structure re-check (UX-10B, D-1018 …) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1 «معامله‌های بستهٔ این روز»; Q2 «کندل» in every place; Q3 «از بررسی دوباره»)

Figures, prices and times stay Latin (UX rule 5). Reused unchanged: «معامله‌ها», «روز», «ستاپ», «خالص», «طبق پلن», «R:R هدف» (§123); «خرید» / «فروش», «حد ضرر», «هدف», «ورود» (the app's own words); «ندارد» for a figure not recorded (§123); «دوباره امتحان کنید» and «در حال بارگذاری…» (the shelf's).

### The trade table's new columns (`stats/locale`, `trades.columns`, `trades.side`)

| key | where | English | Farsi |
|---|---|---|---|
| `columns.time` | the first column on a day's own page, which names no date | Time | ساعت |
| `columns.symbol` | the table, both pages | Symbol | نماد |
| `columns.side` | the table, both pages | Side | سمت |
| `columns.entry` | the table, both pages | Entry | ورود |
| `columns.stop` | the table, both pages | Stop | حد ضرر |
| `columns.target` | the table, both pages | Target | هدف |
| `columns.swap` | the trade's own and its closes', as far as recorded | Swap | سواپ |
| `columns.commission` | the same | Commission | کمیسیون |
| `side.LONG` / `side.SHORT` | a row's side | Buy / Sell | خرید / فروش |

### The fold on the day's page (`stats/locale`, `dayTrades`)

| key | where | English | Farsi |
|---|---|---|---|
| `summary` | the fold's line, closed by default | This day’s closed trades | ~~معامله‌های بسته‌شدهٔ ثبت‌شده در این روز~~ **معامله‌های بستهٔ این روز** — *his (Q1)* |
| `none` | opened, and no closed trade is filed on the day | No closed trade is filed on this day. | در این روز معاملهٔ بسته‌ای ثبت نشده است. |
| `loadError` | the read failed, with «دوباره امتحان کنید» beside it | The trades could not be read. | معامله‌ها خوانده نشد. |

### «بررسی دوبارهٔ ساختار» (`day-context/locale`, `recheck`)

«بررسی دوبارهٔ ساختار» and «وصف جلسه تا اینجا، نه پیش‌بینی» are his (the brief). Reused unchanged: «پذیرفتن», «ترند صعودی», «ترند نزولی», «رنج» and «نامعلوم (کمتر از 60 میلهٔ M5)» (§102); «کندل‌های متاتریدر خوانده نشد.» (§105).

| key | where | English | Farsi |
|---|---|---|---|
| `action` | the icon beside the 09:30 proposal: its name and tooltip | Re-check the structure | بررسی دوبارهٔ ساختار |
| `measuring` | while the bars are read | Measuring the last 102 closed M5 bars… | در حال سنجش 102 ~~میلهٔ~~ **کندل** بستهٔ آخر M5… — *his (Q2): «کندل» in every place* |
| `lead` | before the reading: `102` the bars measured, `14:00` the last one's close | Re-check (102 closed M5 bars, to 14:00 broker time): | بررسی دوباره (102 ~~میلهٔ~~ **کندل** بستهٔ M5، تا 14:00 بروکر): |
| `caveat` | after the reading, always | a description of the session so far, not a forecast | وصف جلسه تا اینجا، نه پیش‌بینی |
| `close` | closes the row | Close | بستن |
| `changed` | his «پذیرفتن» found a newer reading: nothing was written | A new bar closed and the reading moved — this is the new one. | ~~میلهٔ~~ **کندل** تازه‌ای بسته شد و نتیجه عوض شد — این نتیجهٔ تازه است. |
| `callChanged` | a toast: he made another call while the bars were read | The day's structure changed in the meantime — nothing was adopted. | ساختار روز در این فاصله عوض شد — چیزی پذیرفته نشد. |
| `history` | «تاریخچهٔ ساختار», beside a call he adopted from a re-check | from the re-check | ~~بررسی دوباره~~ **از بررسی دوباره** — *his (Q3)* |
| `reason.SIM` | no reading: the simulator | Not available in the simulator. | در شبیه‌ساز در دسترس نیست. |
| `reason.NOT_WATCHED` | the guard is on no account, or another | The guard is not watching this account. | نگهبان این حساب را نمی‌پاید. |
| `reason.NOT_TODAY` | not the current broker day | Only the current day can be re-checked. | فقط روز جاری را می‌توان دوباره بررسی کرد. |
| `reason.NO_CLOCK` | the broker's clock not measured | The broker's clock has not been measured for this account. | ساعت بروکر برای این حساب هنوز سنجیده نشده است. |
| `reason.NO_PROPOSAL` | no 09:30 proposal on the day yet | The 09:30 proposal is not in yet. | پیشنهاد 09:30 هنوز ثبت نشده است. |
| `reason.NO_SYMBOL` | the proposal's symbol has no definition here | The proposal's symbol is not defined on this account. | نماد پیشنهاد روی این حساب تعریف نشده است. |
| `reason.NO_BARS` | MetaTrader closed, or the read failed | MetaTrader's bars could not be read. | کندل‌های متاتریدر خوانده نشد. |
| `reason.OLD_CONNECTOR` | a connector before `ohlc=1` | The connector is too old to serve these bars. | نسخهٔ کانکتور برای خواندن این کندل‌ها قدیمی است. |

- **Q1** — `summary`: «معامله‌های بسته‌شدهٔ ثبت‌شده در این روز» says exactly what it lists (a trade opened yesterday and closed today is on yesterday's page) — or the shorter «معامله‌های بستهٔ این روز»?
- **Q2** — «میله» (as §102 says for M5) in `lead` and `measuring`, while `reason.NO_BARS` keeps §105's «کندل»: one word for both, and which?
  **As applied (D-1039): «کندل» in every place the app said «میله»** — these three rows, `changed`, §102's «نامعلوم (کمتر
  از 60 کندل M5)», the signals box's «کندل سیگنال 10:51 ساعت بروکر», and the prep card's reading line («… 102 کندل M5»,
  `shared/prep/card-words.ts` — the cards written from now on; a card already written keeps its own text).
- **Q3** — `history`: «بررسی دوباره» beside the call, or «از بررسی دوباره»?

## 132. THEME-1 — a third theme, «طلوع» (THEME-1, D-1021 … D-1023) — **APPROVED by the owner, 2026-11-19** («طلوع» his own word; Q1 ruled)

The theme's name is his: «طلوع» (his message of 2026-11-19, replacing his first answer «نیمه‌شب»). The toolbar's
two-way button becomes a menu of three (his ruling), so its two "switch to" sentences go; the menu's button is named by
the approved legend word, and its items are the three names. Reused unchanged: «ظاهر» / Theme, «تیره» / Dark,
«روشن» / Light (§13).

### The theme's name (`design/locale`, `preferences`)

| key | where | English | Farsi |
|---|---|---|---|
| `preferences.sunrise` | Settings › «ژورنال» › «ظاهر»'s third radio; the toolbar menu's third item | Sunrise | طلوع |
| `preferences.theme` | **also** the toolbar menu's button: its name and tooltip (it was the Settings legend only) | Theme | ظاهر |
| *(removed)* `preferences.toLight` | the two-way button's name while dark — the menu replaces it | — | ~~تغییر به ظاهر روشن~~ |
| *(removed)* `preferences.toDark` | the two-way button's name while light | — | ~~تغییر به ظاهر تیره~~ |

- **Q1** — the English for «طلوع»: "Sunrise" (the word's own sense, stored as `sunrise`), or "Dawn"? **Ruled 2026-11-19: "Sunrise" is right for «طلوع».**

## 133. HOUG-1 — the questions after a result (HOUG-1 items 1 + 6, D-1024, D-1025) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1 «حرکت از دست‌رفته»; Q2 «دلیل ورود:»; Q3 as written — his ruling the same day: keep)

«طبق پلن؟» and «چه چیزی مرا وارد کرد؟» are his (the brief); the six answers are the brief's list in his Farsi. Reused
unchanged: «حالت الان؟» and the eight moods' names (§73, §79); «خرید» / «فروش» (the app's own words); «پایان روز» (§81).
Times and counts stay Latin (UX rule 5).

### The dialog (`after-result/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the dialog's title, before `HH:MM · side · symbol` | After the result | پس از نتیجه |
| `progress` | above each question | Result 1 of 2 · Question 1 of 3 | نتیجهٔ 1 از 2 · سؤال 1 از 3 |
| `questions.adherence` | the second question | As planned? | طبق پلن؟ |
| `questions.trigger` | the third, where asked | What brought me in? | چه چیزی مرا وارد کرد؟ |
| `adherence.YES` / `PARTLY` / `NO` | its three answers (as the trade form's) | Yes / Partly / No | بله / تا حدی / نه |
| `trigger.BOREDOM` | answer 1 | Boredom | کسالت |
| `trigger.RECOVER_LOSS` | answer 2 | Recovering a loss | جبران ضرر |
| `trigger.MISSED_MOVE` | answer 3 | A move I missed | ~~حرکتی که از دست رفت~~ **حرکت از دست‌رفته** — *his (Q1)* |
| `trigger.FEAR_GIVING_BACK` | answer 4 | Fear of giving back profit | ترس از پس دادن سود |
| `trigger.LONG_WAIT` | answer 5 | A long wait | انتظار طولانی |
| `trigger.CLEAR_SETUP` | answer 6 | A clear setup | ستاپ واضح |
| `keys` | under the answers | 1–6 answer · Esc close | 1–6 پاسخ · Esc بستن |
| `saveError` | a toast when a press is not saved | Not saved — try again. | ذخیره نشد — دوباره بزنید. |

### The warning, in the same dialog (`after-result/locale`, `warning`, `short`)

| key | where | English | Farsi |
|---|---|---|---|
| `warning.title` | before the list | Left unanswered: | بی‌پاسخ می‌ماند: |
| `short.mood` / `adherence` / `trigger` | the list (and nowhere else) | mood / as planned / what brought me in | حالت الان / طبق پلن / چه چیزی مرا وارد کرد |
| `warning.more` | while later results also ask | and 1 more result | و 1 نتیجهٔ دیگر |
| `warning.later` | under it | They are asked again once you end the day. | پس از «پایان روز» دوباره پرسیده می‌شود. |
| `warning.keepAnswering` | the primary button | Keep answering | ادامهٔ پاسخ |
| `warning.close` | the focused button (Enter) | Close without answering | بستن بدون پاسخ |

### Under a closing result, and under «روز تمام شد» (`after-result/locale`, `line`, `strip`)

| key | where | English | Farsi |
|---|---|---|---|
| `line.mood` | the line under a closing result | Mood: | حالت: |
| `line.adherence` | the same | As planned: | طبق پلن: |
| `line.trigger` | the same, where asked | Reason for entry: | ~~ورود:~~ **دلیل ورود:** — *his (Q2)* |
| `line.answer` / `strip.answer` | the press that opens the dialog | Answer | پاسخ دادن |
| `strip.count` | the strip row once the day is ended | Answers left: 2 results | پاسخ‌های مانده: 2 نتیجه |

- **Q1** — `trigger.MISSED_MOVE`: «حرکتی که از دست رفت» (the brief's "a missed move") — or the shorter «حرکت از دست‌رفته»?
- **Q2** — `line.trigger`: «ورود:» before what brought him in reads short on the card's line — or «دلیل ورود:»?
- **Q3** — `warning.later`: «پس از «پایان روز» دوباره پرسیده می‌شود.» — the strip row asks again only once the day is
  ended, so «پس از» rather than «در».

## 134. HOUG-1 — «Main», the built-in play (HOUG-1 item 8, D-1026, D-1027) — **APPROVED by the owner, 2026-11-20** (UX-11B, D-1039: Q1 «Main» in Latin in the Farsi interface too)

«Main» is his word (the brief), Latin in both languages as every play's name is (§124: `PLAY-1 v1`, his spelling). It
replaces two strings that named the built-in no-setup choice; the words that mean "not chosen" are unchanged and keep
their meaning alone: «انتخاب نشده» (§48), «معامله‌های امروز بدون پلی: N» and «بدون پلی: N مانده» (§124, §125).

| key | where | English | Farsi |
|---|---|---|---|
| *(removed)* `review.setup.none` | the trade form's select, the card's setup line, Settings' built-in row, «آمار»'s per-play row | ~~No setup (discretionary)~~ → **Main** | ~~بدون ستاپ (به تشخیص خودم)~~ → **Main** |
| *(removed)* `plays.none` | the last chip of «پلی», the pin panel's play | ~~No play~~ → **Main** | ~~بدون پلی~~ → **Main** |
| `plays.required` | under the chips when he cleared them and saves | Choose a play — or “Main”. | یک پلی انتخاب کنید — یا «Main». |

- **Q1** — «Main» in Latin in the Farsi interface too (as `PLAY-1 v1` is), or a Farsi name beside it?

## 135. UX-11A1 — how a plan ends: one control, «منقضی شد», and a plan that closes by itself (UX-11A1 items 1 + 8, 14; D-1028 …) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1 «کنار گذاشتم»; Q2, Q3, Q5 as written; Q4 «فرستاده شد و رد شد»)

Times stay Latin (UX rule 5) and are his clock, as every closure line's. Reused unchanged: «از دست رفت» (§81, GREEN-3),
«کنار گذاشته شد» (§34), «باز کردن دوباره» (§34), «برگرداندن» (§81). His own words from the brief: «کنار گذاشتم» (item 8, the
control's default press), «منقضی شد» (item 1), «بسته شد — فرستاده نشد» (item 14(b)(v), his ruling). The line keeps the
shape of «ساعت 12:58 کنار گذاشته شد.» (§34) beside which it sits, so the three read alike.

### The control (`plan-closure/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `withdraw` | the control's one press, in the plan's body (was «این پلن را کنار گذاشتم», §34) | Set aside | کنار گذاشتم |
| `more` | the ▾ beside it — its name and tooltip | Close another way | بستن به شکل دیگر |
| `expire` | the first item of its menu (the second is «از دست رفت», unchanged) | Expired | منقضی شد |

### The line and the chip (`plan-closure/locale`, `card-revisions/labels.ts`, `completion/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `expired` | the line under an expired plan, with «باز کردن دوباره» | Expired at 12:58. | ساعت 12:58 منقضی شد. |
| `lapsed.unsent` | the line under a plan that closed by itself, never sent (item 14(b)(v), his words) | Closed by itself at 13:30 — never sent. | ساعت 13:30 خودش بسته شد — فرستاده نشد. |
| `lapsed.unplaced` | … sent, and refused every time — no order was ever placed | Closed by itself at 13:30 — sent and refused. | ساعت 13:30 خودش بسته شد — ~~سفارشی گذاشته نشد.~~ **فرستاده شد و رد شد.** — *his (Q4)* |
| `lapsed.ended` | … its order cancelled or removed by its price, not sent again within 15 minutes (item 14(a)) | Closed by itself at 13:30 — its order ended and it was not sent again. | ساعت 13:30 خودش بسته شد — سفارشش تمام شد و دوباره فرستاده نشد. |
| `state.EXPIRED` / `state.LAPSED` | the inactive plan's chip (UX-8 A6), and the history line's value | Expired · Closed | منقضی شد · بسته شد |
| `completion.state.EXPIRED` / `.LAPSED` | «تکمیل داده‌ها»'s row — a plan's, beside a trade's own «بسته شد» | Expired · Closed by itself | منقضی شد · خودش بسته شد |

- **Q1** — the press «کنار گذاشتم» alone (his word in item 8), or keep «این پلن را کنار گذاشتم»?
- **Q2** — the chip «بسته شد» for a plan that closed by itself, and «خودش بسته شد» where a trade's «بسته شد» stands beside
  it (the line and «تکمیل داده‌ها») — or «خودش بسته شد» everywhere?
- **Q3** — the ▾'s name «بستن به شکل دیگر», or «گزینه‌های دیگر»?

### Item 14 — Settings → «حساب» → «اجرای پلن», and the retired sweep's line (`plan-executor/locale`, `plan-sweep/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `settings.lapse` | the field's label, in place of «پلن‌های باز دیروز» and its three choices | Close an unsent plan by itself (minutes) | بستن خودکار پلن فرستاده‌نشده (دقیقه) |
| `settings.lapseNote` | under the box, always | After it was written, last edited or triggered. A prep plan waits to the trading day’s end; a plan with «Out by», to that minute; a plan whose order ended, 15 minutes. | پس از نوشتن، آخرین ویرایش یا تریگر. پلن پرپ تا پایان روز معاملاتی؛ پلنی با «خروج تا» در همان ساعت؛ پلنی که سفارشش تمام شد، 15 دقیقه بعد. |
| `settings.lapseError` | under the box, not 15…720 whole minutes | A whole number from 15 to 720 | عددی صحیح از 15 تا 720 |
| `auto.WITHDRAWN` / `auto.MISSED` | the line on a plan the retired morning sweep decided (§82) — «— تنظیمات» dropped, the setting it named is gone | Withdrawn automatically · Marked missed automatically | خودکار کنار گذاشته شد · خودکار از دست رفته ثبت شد |
| *(removed)* the sweep dialog's words (§82) | the day's first open asking about yesterday's plans — retired with the sweep (D-1030) | ~~Yesterday’s open plans …~~ | ~~پلن‌های باز دیروز …~~ |

- **Q4** — «سفارشی گذاشته نشد» for a plan sent and refused every time, or say it as «فرستاده شد و رد شد»?
- **Q5** — the field's label: «بستن خودکار پلن فرستاده‌نشده (دقیقه)», or «پلن فرستاده‌نشده پس از … دقیقه بسته شود»?

## 136. UX-11A2 — his cancel time to the day's end, one order button, a live order's conditions changed, a plan held by hand (UX-11A2, D-1033 …) — **APPROVED by the owner, 2026-11-20** (UX-11B item 00, D-1039: Q1, Q3–Q6 as written; Q2 «از پنجرهٔ خبر مهم می‌گذرد», the word §122 uses)

Times stay Latin (UX rule 5): an order's times are the broker's and say so («… بروکر», as §130's); his allowed hours are
his own clock and say nothing. Release names stay as the calendar writes them (Latin). Reused unchanged: «لغو سفارش»
(§82), «ارسال به متاتریدر» (§82, now the button's name and tooltip), «شرط‌های لغو» and its rows (§130).

### Item 6 — the time is his up to the trading day's end (`plan-executor/locale`, `conditions.rows`, `conditions.warn`)

| key | where | English | Farsi |
|---|---|---|---|
| `rows.timeAfterDay` | his time past the broker day's end − 15 — replaces `timeAfterCap` | ✖ Later than the trading day’s end, 23:45 broker time | ✖ دیرتر از پایان روز معاملاتی، ساعت 23:45 بروکر |
| *(removed)* `rows.timeAfterCap` | the 60-minute ceiling (§130) — gone by his ruling | ~~✖ Later than today’s limit, 13:00 broker time~~ | ~~✖ دیرتر از سقف امروز، ساعت 13:00 بروکر~~ |
| `warn.news` | ⚠ under the rows: the order's life crosses a high-impact news window — never a refusal | ⚠ Still waiting through a high-impact news window: 15:15–15:45 broker time (Nonfarm Payrolls) | ⚠ تا آن زمان از پنجرهٔ خبر ~~پراهمیت~~ **مهم** می‌گذرد: 15:15–15:45 بروکر (Nonfarm Payrolls) — *his (Q2)* |
| `warn.newsWindow` | one window inside that line; two are joined by « · » | 15:15–15:45 broker time (Nonfarm Payrolls) | 15:15–15:45 بروکر (Nonfarm Payrolls) |
| `warn.hours` | ⚠ under the rows: the order is still waiting after his allowed hours (R7) end — his clock | ⚠ Still waiting after your allowed hours end, at 17:00 | ⚠ پس از پایان ساعت‌های مجاز شما، 17:00، هم منتظر می‌ماند |

- **Q1** — «پایان روز معاملاتی» for the broker day's end − 15 (the words §82 uses for it), or «پایان روز بروکر»?
- **Q2** — «از پنجرهٔ خبر پراهمیت می‌گذرد», or «با خبر پراهمیت هم‌زمان می‌شود»?

### Item 7 — the plan's one primary (`plan-executor/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `sendFace` | the primary's face beside the rocket, while the plan has no live order (his word) — `send` stays its name and tooltip | MetaTrader | متاتریدر |
| `cancelling` | the primary's face, shut, while a cancel is written and not yet answered | Cancelling | در حال لغو |
| `cancelOrder` *(reused, §82)* | the primary's other face, while the order is live — no longer a second button beside the status line | Cancel order | لغو سفارش |

- **Q3** — «در حال لغو» for the shut face while MetaTrader has not answered the cancel, or «لغو فرستاده شد»?

### Item 11 — a live order's conditions changed by one press (`plan-executor/locale`, `edit.*`, `conditions.rows`)

| key | where | English | Farsi |
|---|---|---|---|
| `edit.open` | the press on the line that says how the time is kept (its name and tooltip, with the line's words after it) — and the dialog's title | Change the cancel conditions | تغییر شرط‌های لغو |
| `edit.line` | the dialog's one line, before the press (his ruling: it says so, and what is left) | The live order is cancelled and this plan sent again with these conditions; if the second send is refused, the plan is left with no order. | سفارش فعلی لغو و همین پلن با این شرط‌ها دوباره فرستاده می‌شود؛ اگر ارسال دوباره رد شود، پلن بی‌سفارش می‌ماند. |
| `edit.press` | the dialog's primary | Cancel and send again | لغو و ارسال دوباره |
| `edit.working` | while the server does both halves | Cancelling the order and sending again — up to 30 seconds… | در حال لغو سفارش و ارسال دوباره — تا 30 ثانیه… |
| `edit.sent` | the toast once the new order is sent | Conditions changed — the new order is sent | شرط‌ها تغییر کرد — سفارش تازه فرستاده شد |
| `edit.secondRefused` | the dialog's line: cancelled, the second send refused (its rows above) | The old order was cancelled; sending again was refused — this plan has no live order now. | سفارش قبلی لغو شد؛ ارسال دوباره رد شد — این پلن اکنون سفارش زنده‌ای ندارد. |
| `edit.filled` | … the order filled before its cancel | The order filled before its cancel — nothing was sent again. | سفارش پیش از لغو پر شد — چیزی دوباره فرستاده نشد. |
| `edit.cancelRefused` | … MetaTrader refused the cancel (its reason, §82's words) | MetaTrader refused the cancel: the request arrived too late — the order stands as it was. | متاتریدر لغو را نپذیرفت: درخواست دیر رسید — سفارش همان‌طور که بود ماند. |
| `edit.noAnswer` | … no answer to the cancel within 30 s | The cancel is written, but MetaTrader did not answer within 30 seconds — nothing was sent again. Once the order reads «Removed», send it from «MetaTrader». | لغو نوشته شد ولی متاتریدر تا 30 ثانیه پاسخ نداد — دوباره فرستاده نشد. وقتی سفارش «برداشته شد» خواند، از «متاتریدر» بفرستید. |
| `edit.noRead` | … the order removed, but no read of the deals after it (the simulator paused) | The old order was removed, but no read of the day’s deals came after it within 30 seconds — nothing was sent again; send it from «MetaTrader». | سفارش قبلی برداشته شد، ولی تا 30 ثانیه خواندن معامله‌های روز پس از آن نرسید — دوباره فرستاده نشد؛ از «متاتریدر» بفرستید. |
| `edit.notSent` | … cancelled, then something failed before a second send | The old order was cancelled, but nothing was sent again — this plan has no live order now. | سفارش قبلی لغو شد، ولی چیزی دوباره فرستاده نشد — این پلن اکنون سفارش زنده‌ای ندارد. |
| `edit.notLive` | … the order was no longer live at the press — nothing written | This order is no longer live — it ended, filled or was cancelled meanwhile. Nothing was written. | این سفارش دیگر زنده نیست — در این فاصله تمام شد، پر شد یا لغو شد. چیزی نوشته نشد. |
| `replacedReason` | the send list: a cancel a change made — «ارسال 10:42 · لغو 11:20: تغییر شرط‌ها» (his own word in item 11) | conditions changed | تغییر شرط‌ها |
| `conditions.rows.priceSideMoved` | the second send refused: the Bid crossed his level since the press | ✖ The Bid crossed 4160.00 since your press — the same level would cancel from the other side | ✖ Bid از زمان فشار شما از 4160.00 گذشته — همین سطح از سمت دیگر لغو می‌کرد |

- **Q4** — «لغو و ارسال دوباره» for the press, or «تغییر شرط‌ها» (the result rather than the act)?
- **Q5** — «بی‌سفارش می‌ماند», or «سفارش زنده‌ای نخواهد داشت»?

### The holds on a plan's closing by itself (`plan-lapse/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `hold` | the press in the plan's body, after the closure control (his word) | Placed by hand | دستی گذاشتم |
| `holdName` | its name and tooltip | I placed this plan in MetaTrader by hand — keep it open | این پلن را دستی در متاتریدر گذاشتم — باز بماند |
| `held` | held: one quiet line, his clock | Placed in MetaTrader by hand · 10:42 — kept open to the trading day’s end | دستی در متاتریدر گذاشته شد · 10:42 — تا پایان روز معاملاتی باز می‌ماند |
| `release` / `releaseName` | the press after the line, and its name | Release · Let it close by itself again | برداشتن · دوباره خودش بسته شود |

The editing hold has no words: it is the plan's edit form or send dialog being open, nothing he presses.

- **Q6** — «دستی گذاشتم» on the press (his word), or «دستی در متاتریدر گذاشتم»?

## 137. UX-11B — a card's kind by its name, no «#» (UX-11 item 5, D-1040), and «زیر کارتی قدیمی‌تر»'s rows (item 4, D-1041) — **APPROVED by the owner, 2026-11-20** (before the commits: Q1 keep «حین معامله» / "Live"; Q2 the chip «واریز/برداشت», sentences keep «واریز یا برداشت»; Q3 keep «کارت معامله» / «کارت نتیجه» / «کارت حین معامله» where the bare name could be read as the deal; Q4 English sentences use ordinary plural, lower-case nouns — "2 plans were drawn from this analysis")

His brief (item 5): everywhere the interface names a kind it reads Plan, Result, Trade, Note, Analysis, Live — without
«#». His plan-mode answer of 2026-11-20: **in Farsi, the words the card forms already use** («پلن جدید», «ویرایش معامله»).
So no new name is coined: each kind's `name` is its approved label (§3, §35, §110) but `#live`'s English, his word "Live".
Figures, times and references stay Latin (UX rule 5); a name takes its own direction (`dir="auto"`), never an LTR isolate.

**Not display names, unchanged** (his brief: change no export without his word): day.md's headings `### 10:42 #plan
P-NKA0D` and the AI packs that embed them, the reference id `#N-7K3QM` and its copy (§120), the analytics files (kind
ids), and the server's own English refusal sentences.

### The names (`client/features/cards/kinds/*/locale`, `name`)

| kind | English | Farsi |
|---|---|---|
| analysis | Analysis | تحلیل |
| plan | Plan | پلن |
| trade | Trade | معامله |
| result | Result | نتیجه |
| note | Note | یادداشت |
| live | **Live** (his word; its sentences keep "Mid-trade") | حین معامله |
| balance | ~~Deposit or withdrawal~~ **Deposit/withdrawal** (its chip; sentences: "deposit or withdrawal") | ~~واریز یا برداشت~~ **واریز/برداشت** (its chip — *his Q2*; sentences keep «واریز یا برداشت») |
| the day's review (no kind) | Review of the day | مرور روز (the form's own legend) |

Where: the card's chip, the new-card picker (and its spoken name «پلن، میانبر 2»), the filter's kinds, the read screen's
meta line and name, «زیر کارتی قدیمی‌تر», «تکمیل داده‌ها»'s rows, the plans panel's names, the either/or line, the delete
dialogs and the deletion strip, the sync and reconcile rows, the opening-balance warning.

### The strings that spelled a hashtag by hand (the name, as a noun, in its place)

| key | where | English | Farsi |
|---|---|---|---|
| plan-build `zone.LONG` / `.SHORT` | the buttons on an analysis's zone and a prep level | ~~#plan Buy / Sell~~ Buy plan / Sell plan | ~~#plan خرید / فروش~~ **پلن خرید / پلن فروش** |
| plan-build `scenario`, ai-chat `makePlan` | «ساخت …» on a scenario and in «گفت‌وگو» | ~~Make #plan~~ Make a plan | ~~ساخت #plan~~ **ساخت پلن** |
| ai-chat `saveAnalysis` | «گفت‌وگو»'s save | ~~Save as #analysis~~ Save as an analysis | ~~ذخیره به‌عنوان #analysis~~ **ذخیره به‌عنوان تحلیل** |
| ai-chat `reasons.NO_SYMBOL` | the held send's reason | … record a plan or a trade first | نمادی برای کارت نیست — اول یک **پلن یا معامله** ثبت کنید |
| calculator `toPlan` | the calculator's button (English only changed — the Farsi was already «ساخت پلن از این محاسبه») | Create a plan from this calculation | — |
| attach `refused.PLACED_BY_LINK` | a drop of a live card | A live card stays under its own trade. | **کارت حین معامله** زیر معاملهٔ خودش می‌ماند. |
| breakouts `link.line` / `link.done` | the automatic link line and its toast | Linked automatically to the analysis of 10:42 · The analysis link was removed | پیوند خودکار به **تحلیل** ساعت 10:42 · پیوند **تحلیل** برداشته شد |
| deletion `delete.moments` / `permanent.moments` | the delete's count of a trade's live cards | N live card(s) … | N **کارت حین معامله** از این معامله‌ها … · N **کارت حین معامله‌اش** هم حذف می‌شود. |
| day-sync `alreadyRecorded` | a sync row already on a card | … is already on a trade card in this account … | … همین حالا روی یک **کارت معامله** در این حساب هست … |
| live-guard `settings.autoRecordHint` | the guard's settings | A trade card when a position opens and a result card at each exit. … | با باز شدن هر معامله یک **کارت معامله** و با هر خروج یک **کارت نتیجه**. … |
| live-trade `planHint` | «پلن» on the position feed | Open a plan with these figures. … | یک **پلن** با همین ارقام باز می‌کند. … |
| plan-executor `settings.intro` | Settings → the executor | A saved plan can be sent … | یک **پلن** ذخیره‌شده با فشار شما … |
| reminders `empty` | the sidebar's reminders | No reminders. On a note, press «Reminder». | یادآوری ندارید. روی یک **یادداشت**، «یادآور» را بزنید. |
| routine `titles.SCENARIOS`, `scenarios.plans` / `levels` / `noLevels` | the routine's third step | Scenarios and plan cards · Today’s plan cards: 1 — 2 to 3 · A plan from a prep level: · … with «Make a plan» on an analysis. | سناریوها و کارت‌های **پلن** · کارت‌های **پلن** امروز: 1 — 2 تا 3 · **پلن** از سطح پرپ: · … با «ساخت **پلن**» روی یک **تحلیل** بسازید. |
| settings `sources.intro` | Settings → the AIs a card may name | The AIs an analysis or a note may name … | AIهایی که یک **تحلیل یا یادداشت** می‌تواند … |
| stats `empty` | «آمار» with no trade | … or record a trade first. | … یا اول یک **معامله** ثبت کنید. |

### The sentences that take a kind (the kind in place of the hashtag; no other word changes)

**As ruled (Q4):** inside a sentence the kind is a **noun** — in English lower-case and plural unless its count is one
("Link to your plan of 15:21", "1 trade was recorded from this plan", "2 plans were drawn from this analysis", "Deleted
plan at 10:42"); in Farsi its label, which a number does not inflect («2 پلن»), so `#balance` reads «واریز یا برداشت» in a
sentence. Chips, lists and row labels say the name.

deletion `strip.oneDeleted` («پلن ساعت 10:42 حذف شد — …»), `permanent.linked` / `drawn` / `linkedDeleted` / `settledBy`
(«1 معامله از این پلن ثبت شده است.», «این معامله، 2 کارت نتیجه دارد.»); cards `picker.shortcut` («پلن، میانبر 2»);
day-sync `twin`, `choice.link`, `planTwin`, `destroyed`, `deleted`, `closureLine`, `fromTypedTrade`, `noTrade`,
`tradeNotInJournal`, `notClosing`, `beforeOpened`; plan-link `propose` / `linked` («وصل کردن به پلن ساعت 10:42 خودتان»);
reconcile `unsynced`, `heldBack.openingUnrecorded` / `tradeRowSkipped`, `resultDiffers`; opening-balance `cards` («این
کارت‌های واریز یا برداشت پیش از نخستین معاملهٔ شما هستند:»).

- **Q1** — `#live` reads «حین معامله» on its chip (the forms' word) and "Live" in English (yours) — keep, or a shorter
  Farsi chip?
- **Q2** — `#balance` reads «واریز یا برداشت» on its chip — the longest name in the header — keep, or a shorter word?
- **Q3** — where a bare name could be read as the deal rather than the card, the sentence says «کارت معامله» /
  «کارت نتیجه» / «کارت حین معامله» — keep, or the bare name everywhere?
- **Q4** — English sentences take the name as it is, unpluralised ("2 Plan were drawn from this Analysis.", as the
  hashtag read before) — keep, or plural forms?

### «زیر کارتی قدیمی‌تر» — a row of the list (`client/features/attach/locale`, `option`; item 4, his answer: the time first)

Newest first, whatever the day's order. Was «10:00 #note — first 40 characters of the text».

| key | where | English | Farsi |
|---|---|---|---|
| `option(time, kind, ref)` | each older card it may go under, in the card's «…» | 11:55 · Plan · P-NKA0D | 11:55 · پلن · P-NKA0D — the time and the reference Latin, isolated; a card with no reference reads «11:55 · پلن» |

No question: the row's shape is his answer.

## 138. PLAN-CANCEL-1A — «لغو ساختاری» on a plan: the box, the card's line, the send dialog's prefill, the plan that closes by itself (D-1043 … D-1046) — **APPROVED by the owner, 2026-11-20** (as written; Q1–Q6 the first wording each)

His own words where he wrote them in #P-M0ESF and his rulings: «لغو ساختاری (اختیاری)», «لمس 3560.00», «چرا», «ساعت انقضا»,
«ابطال بعد از پر شدن». The invalidation's two kinds keep §100's words («بسته‌شدن M5», «معامله»). Figures and times stay
Latin (UX rule 5); a broker time says «بروکر». Reused unchanged: «تغییر شرط‌های لغو» (§136, item 11's press), «منقضی شد» and
its line (§135 — a plan never sent now also closes so at its own «ساعت انقضا»), «باز کردن دوباره» (§34).

### The plan form's box (`client/features/plan-cancel/locale`, `box.*`, `summary.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `box.title` | the closed box's title, his words | Structural cancel (optional) | لغو ساختاری (اختیاری) |
| `box.level` | the level's box | Cancel on a touch of | لغو با لمس |
| `box.why` | one line under it, his word | Why | چرا |
| `box.expiry` | the plan's own expiry, his word | Expiry time | ساعت انقضا |
| `box.expiryHint` | its (i) | Broker time, HH:MM. «MetaTrader» opens with it; a plan not sent closes as «Expired» at it. | ساعت بروکر، HH:MM. «متاتریدر» با همین ساعت باز می‌شود؛ پلنی که فرستاده نشود در این ساعت منقضی می‌شود. |
| `box.expiryPlaceholder` | inside the empty box | HH:MM | HH:MM |
| `box.invalidation` | the third part's heading, his words (13:57) | Invalidation after the fill | ابطال بعد از پر شدن |
| `box.kindLabel` | its chips' name | Invalidation kind | نوع ابطال |
| `box.kinds.M5_CLOSE_BEYOND` | a chip (§100's word) | M5 close | بسته‌شدن M5 |
| `box.kinds.TRADES_BEYOND` | a chip (§100's word) | Trades | معامله |
| `box.invalidationLevel` | its level's box | Invalidation level | سطح ابطال |
| `box.fromStructure` | under the level: the figure «ساخت #plan» derived (P2) | From the structure | از ساختار |
| `box.manual` | under the level: one he typed (P2, the word PLAN-3 uses) | By hand | دستی |
| `summary.level(level)` | the closed box's line, his words | touch 3560.00 | لمس 3560.00 |
| `summary.expiry(time)` | … joined by « · » | until 13:00 | تا 13:00 |
| `summary.invalidation[kind][side]` | … in «قواعد اجرا»'s words (§100) | invalidation: M5 close above 3591.50 | ابطال: بسته‌شدن M5 بالای 3591.50 |

- **Q1** — *his answer (2026-11-20): «لغو با لمس», as written.* (asked: «لغو با لمس» for the level's box, or «سطح لغو ساختاری» (the box's title already says «لغو ساختاری»)?)
- **Q2** — *his answer (2026-11-20): «از ساختار», as written.* (asked: «از ساختار» under a level «ساخت #plan» derived, or the stop's own wording of its source?)

### What refuses the save, under its box (`refuse.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `refuse.equalsEntry` | the level is the entry | The structural cancel is the entry itself — put it above or below the entry. | سطح لغو ساختاری همان قیمت ورود است — آن را بالا یا پایین ورود بگذارید. |
| `refuse.needsEntry` | a level with no entry | A structural cancel is read against the entry — write the entry first. | لغو ساختاری با قیمت ورود سنجیده می‌شود — اول قیمت ورود را بنویسید. |
| `refuse.reasonAlone` | «چرا» with no level | A reason needs its level — write the level, or clear the reason. | «چرا» بدون سطح ذخیره نمی‌شود — سطح را بنویسید یا «چرا» را پاک کنید. |
| `refuse.reasonLong` | over 200 characters | At most 200 characters. | حداکثر 200 نویسه. |
| `refuse.passed(bid)` | his ruling: the price has already passed it (a Bid read in the last 10 s) | The price has already passed this level (Bid 3559.00). | قیمت از این سطح گذشته است (Bid 3559.00). |
| `refuse.expiry` | «ساعت انقضا» not HH:MM | A time as HH:MM, broker time. | ساعتی به شکل HH:MM، ساعت بروکر. |
| `refuse.invKind` | a level with no kind | Choose its kind. | نوعش را انتخاب کنید. |
| `refuse.invSide.LONG` | an invalidation above a buy's entry | For a buy, the invalidation is at or below the entry. | برای خرید، ابطال در قیمت ورود یا زیر آن است. |
| `refuse.invSide.SHORT` | … below a sell's entry | For a sell, the invalidation is at or above the entry. | برای فروش، ابطال در قیمت ورود یا بالای آن است. |

- **Q3** — *his answer (2026-11-20): «قیمت از این سطح گذشته است», as written.* (asked: «قیمت از این سطح گذشته است» or «قیمت همین حالا از این سطح رد شده است»?)

### The card (`card.*`; `plan-closure/locale`; `plan-conditions/locale`; `completion/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `card.line(level)` | one quiet line among the figures | Structural cancel: touch 3560.00 | لغو ساختاری: لمس 3560.00 |
| `card.until(time)` | … with «ساعت انقضا» | until 13:00 broker time | تا 13:00 بروکر |
| `card.expiryOnly(time)` | a plan with the time alone | Expiry time: 13:00 broker time | ساعت انقضا: 13:00 بروکر |
| `card.spent` | an open plan whose cancel was touched once (reopened, or the level edited after) | touched once — no longer watched | یک بار لمس شده — دیگر زیر نظر نیست |
| `card.mismatch(parts)` | his item 5: a live order lacking a value edited on the plan after the send, beside «تغییر شرط‌های لغو» | The live order does not carry this: touch 3550.00 · until 14:00 | سفارش زنده این شرط پلن را ندارد: لمس 3550.00 · تا 14:00 |
| `plan-conditions structural(level, time)` | the touch, on the card and the strip (§103's shape) | Structural cancel: 3560.00 touched · 10:42 | لغو ساختاری رخ داد: لمس 3560.00 · 10:42 |
| `plan-closure structural(time)` | the closure line | Closed at 10:42 by its structural cancel. | ساعت 10:42 با لغو ساختاری بسته شد. |
| `plan-closure state.STRUCTURAL` | the inactive plan's chip (§121) | Structural cancel | لغو ساختاری |
| `completion state.STRUCTURAL` | «تکمیل داده‌ها»'s state | Voided by its structural cancel | با لغو ساختاری بسته شد |
| history `structural_cancel_price_scaled` | «تاریخچهٔ ویرایش»'s field (the card's word) | Structural cancel | لغو ساختاری |
| history `structural_cancel_reason` | … | Why it cancels | چرای لغو ساختاری |
| history `plan_expiry_broker_minute` | … (the box's word) | Expiry time | ساعت انقضا |
| history `invalidation_kind` / its values | … (the box's words) | Invalidation after the fill — M5 close / Trades | ابطال بعد از پر شدن — بسته‌شدن M5 / معامله |
| history `invalidation_level_scaled` | … | Invalidation level | سطح ابطال |
| history closure `STRUCTURAL` | «وضعیت پلن» | Structural cancel | لغو ساختاری |

- **Q4** — *his answer (2026-11-20): «لغو ساختاری رخ داد: لمس 3560.00 · 10:42», as written.* (asked: the touch's line «لغو ساختاری رخ داد: لمس 3560.00 · 10:42» (§103's «ابطال رخ داد: …»), or «لغو ساختاری لمس شد: 3560.00 · 10:42»?)
- **Q5** — *his answer (2026-11-20): «یک بار لمس شده — دیگر زیر نظر نیست», as written.* (asked: «یک بار لمس شده — دیگر زیر نظر نیست» for a cancel spent after a reopen, or «لمس شده بود؛ دوباره زیر نظر گرفته نمی‌شود»?)

### The send dialog (`plan-executor/locale`, `conditions.fromPlan`)

| key | where | English | Farsi |
|---|---|---|---|
| `conditions.fromPlan` | under a box the plan filled, while it holds the plan's value (P2) — and before the price box's own note | From the plan | از پلن |

- **Q6** — *his answer (2026-11-20): «از پلن», as written.* (asked: «از پلن», or «از لغو ساختاری پلن» / «از ساعت انقضای پلن» named per box?)

## 139. UX-11B2 — a new plan on the chart by default (UX-11 item 28, D-1051) — **APPROVED by the owner, 2026-11-20** (Q1 the card icon's words; Q2 as written)

His words for the switch, from the item: «پلن تازه روی چارت نشان داده شود». The chart icon's own words are unchanged
(«نمایش روی چارت», §118, §129). English is the source (O4).

### Settings → «ژورنال» (`client/features/plan-chart/locale`, `settings.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `settings.title` | the block's heading — the card icon's own words (Q1) | Show on the chart | نمایش روی چارت |
| `settings.switch` | the switch, his words | Show a new plan on the chart | پلن تازه روی چارت نشان داده شود |
| `settings.switchHint` | its (i) | Acts once, when a plan is first saved — whoever made it. A plan you turned off stays off; the chart icon on a card still turns one plan on or off. | یک بار عمل می‌کند، هنگام نخستین ذخیرهٔ پلن — هر که آن را ساخته باشد. پلنی که خاموشش کرده‌اید خاموش می‌ماند؛ نماد چارت روی کارت هنوز هر پلن را جدا روشن یا خاموش می‌کند. |
| `settings.machine` | under it, the tips' sentence (§112) | This is this computer's setting — not in a backup. | این تنظیم همین رایانه است — در پشتیبان نیست. |
| `settings.loadError` | the block could not read it | The chart setting was not read. | تنظیم چارت خوانده نشد. |
| `settings.saveError` | the category's «ذخیره» failed on it | The chart setting was not saved | تنظیم چارت ذخیره نشد |

- **Q1** — *his answer (2026-11-20): «نمایش روی چارت», the card icon's own words; English "Show on the chart".* (asked: the heading «پلن روی چارت», or «نمایش روی چارت» (the card icon's own words)?)

### «سیگنال‌های امروز (سایه)» — a #plan from a signal (UX-11 item 29, D-1052; `client/features/signals/locale`, `plan.*`)

| key | where | English | Farsi |
|---|---|---|---|
| `plan.make` | a row's press — «ساخت پلن»'s own word (§100) | Make a plan | ساخت پلن |
| `plan.made` | a row a plan was made from, quiet, in the press's place | Plan made | پلن ساخته شد |
| `plan.reading` | the pressed row while the panel is read | Reading… | در حال خواندن… |
| `plan.failed` | a toast: the account's settings were not read | The plan did not open — the account’s settings were not read. | پلن باز نشد — تنظیمات حساب خوانده نشد. |
| `plan.from(time, broker, structure)` | the plan's text, one line | From the shadow signal of 12:01 (signal bar 11:31 broker time) — structure: range | از سیگنال سایهٔ 12:01 (کندل سیگنال 11:31 ساعت بروکر) — ساختار: رنج |
| `plan.structure.UP` · `DOWN` · `RANGE` · `NONE` | its structure — the day's call in the words of «ساختار روز» (`day-context` locale); none set | up · down · range · not set | صعودی · نزولی · رنج · تعیین نشده |

- **Q2** — *his answer (2026-11-20): «از سیگنال سایهٔ …», as written.* (asked: the plan's line «از سیگنال سایهٔ …», or «سیگنال سایهٔ …» alone?)

## 140. MOD-1 — Settings → «افزونه‌ها», every part of the app read only (D-1057, D-1058) — **APPROVED by the owner, 2026-11-21** (Q1 "Add-ons"; Q2, Q3 as written)

His word: «افزونه‌ها». The app's own words kept: «اجراکنندهٔ پلن» and «در متاتریدر روشن نیست» (§95), «ثبت‌کننده» (§99),
«نگهبان», «گفت‌وگو», «شبیه‌ساز», «منتور». English is the source (O4). Hosts, program names, versions and logins are
Latin and isolated left to right.

### The category (`client/features/settings/locale`, `categories.modules`)

| key | where | English | Farsi |
|---|---|---|---|
| `categories.modules` | the nav item and the pane's heading, before «شبیه‌ساز» | Add-ons | افزونه‌ها |

### The list (`client/features/modules/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `title` | the table's name (read aloud) and the search box | Add-ons | افزونه‌ها |
| `intro` | over the table — **replaced by §173 row 5** (SCAN-1, APPROVED 2026-12-15 15:10) | Every part of the app: what it contacts outside this computer, the program it needs, and the version the journal sees. All are part of the core today — none can be switched off yet. | هر بخش اپ: آنچه بیرون از این رایانه با آن تماس می‌گیرد، برنامه‌ای که لازم دارد، و نسخه‌ای که ژورنال می‌بیند. امروز همه جزو هستهٔ اپ‌اند — هنوز هیچ‌کدام خاموش نمی‌شود. |
| `columns.area` · `contacts` · `needs` · `seen` | the four headings | Part · Contacts · Needs · Version seen | بخش · تماس با · نیاز به · نسخهٔ دیده‌شده |
| `nothing` | Contacts, for a part that reaches no host | Nothing outside this computer | هیچ چیز بیرون از این رایانه |
| `notes.telegram` | under Telegram's host | Through your proxy, if one is set. | از راه پراکسی شما، اگر تنظیم شده باشد. |
| `notes.risk` | under the risk row's contacts | Its alerts reach your phone through MetaTrader’s own push (the recorder). | هشدارهایش از راه پوش خود متاتریدر (ثبت‌کننده) به گوشی شما می‌رسد. |
| `none` | Needs and Version seen, for a part that needs no program | None | هیچ |
| `minimum(version)` | after a program the journal checks | 1.02 or later | 1.02 یا بالاتر |
| `seen.version(version, login)` | the executor EA's heartbeat for the page's account | 1.02 · 53196379 | 1.02 · 53196379 |
| `seen.notRunning(login)` | no heartbeat for that login | not running in MetaTrader on 53196379 | در متاتریدر روی 53196379 روشن نیست |
| `seen.noLogin` | the account has no MT5 number | this account has no MetaTrader login | این حساب لاگین متاتریدر ندارد |
| `seen.noAccount` | the journal has no account | no account | حسابی نیست |
| `seen.reading` · `seen.failed` | the read on its way · it failed | Reading… · could not be read | در حال خواندن… · خوانده نشد |
| `seen.reportsNone` | the recorder and HamrahPrep: no version on what the journal reads | reports no version | نسخه‌ای اعلام نمی‌کند |
| `seen.notRead` | the connector: its `/health` says it, the journal does not read it | not read by the journal | ژورنال آن را نمی‌خواند |

### The parts (`areas.<id>.name`)

| id | English | Farsi |
|---|---|---|
| `journal` · `stats` | Journal · Statistics | ژورنال · آمار |
| `risk` | Risk rules and the live guard | قوانین ریسک و نگهبان |
| `metatrader` | Reading MetaTrader | خواندن متاتریدر |
| `backup` · `settings` | Backup and export · Settings, themes and language | پشتیبان و خروجی · تنظیمات، ظاهر و زبان |
| `reminders` | Reminders, waiting list, price alerts | یادآورها، فهرست انتظار، هشدار قیمت |
| `executor` · `chart-lines` | Plan executor · Plan lines on the chart | اجراکنندهٔ پلن · خط‌های پلن روی چارت |
| `prep` · `signals` | Market prep · Shadow signals | پرپ بازار · سیگنال‌های سایه |
| `ai` · `telegram` · `mentor` | Conversation (AI) · Telegram · Mentor | گفت‌وگو (هوش مصنوعی) · تلگرام · منتور |
| `sim` · `breakouts` · `lang-fa` | Simulator · Breakouts · Farsi | شبیه‌ساز · شکست‌ها · فارسی |

- **Q1** — *his answer (2026-11-21): "Add-ons", wherever the interface names the category and the list; the code's own
  word stays "module".* (asked: English for «افزونه‌ها» — "Modules" (the spec's word, as written), or "Add-ons"?)
- **Q2** — *his answer (2026-11-21): «تماس با» · «نیاز به», as written.* (asked: the headings «تماس با» · «نیاز به»
  (as written), or «با چه تماس می‌گیرد» · «چه لازم دارد»?)
- **Q3** — *his answer (2026-11-21): «خواندن متاتریدر» and «پرپ بازار», as written.* (asked: «خواندن متاتریدر» for the
  read path (as written), or «اتصال متاتریدر»? And «پرپ بازار» or «آمادگی پیش‌بازار»?)

## 141. UX-11B3 — «فشرده», the day's third density (UX-11 item 15, D-1064), and a filled plan's line (item 17, D-1065) — **APPROVED by the owner, 2026-11-22** (Q1 «فشرده»; Q2 «نمای کارت‌ها»; Q3 as proposed, the figure after the time)

His word: «فشرده». The two beside it keep theirs: «جمع کردن همه», «باز کردن همه». English is the source (O4).

### The day bar's density (`client/features/cards/locale`, `fold`)

| key | where | English | Farsi |
|---|---|---|---|
| `fold.compact` | the new icon's name and tooltip, first of the three | Compact | فشرده |
| `fold.density` | the three's group, read aloud only | Card density | نمای کارت‌ها |

- **Q1** — «فشرده» for the icon, his own word (proposed), or «یک‌خطی»?
- **Q2** — the group's spoken name: «نمای کارت‌ها» (proposed), «چگالی کارت‌ها», or «تراکم کارت‌ها»?

### A filled plan's line (UX-11 item 17, D-1065) — no new words

The plan's trade line gains its trade's net once it closed whole: «پر شد: معاملهٔ 16:04 · +125.50 USD · رفتن به معامله»
(English "Filled: the trade of 16:04 · +125.50 USD · Go to the trade"); «••••» on a day whose balance is hidden. The words
are §128's, approved; the figure is `Money`'s.

- **Q3** — the figure after the time, as above (proposed), or before it («پر شد با +125.50 USD: معاملهٔ 16:04»)?

## 142. UX-11B4 — a plan's lines on the chart, one by one from «پنل پلن‌ها» (UX-11 item 3, D-1067) — **APPROVED by the owner, 2026-11-22** (Q1 «بخشی»; Q2 «چارت»; both as proposed)

English is the source (O4). The three lines are named as the panel's own figures above them name their prices
(`cards/risk/locale` `position`, approved): «قیمت ورود», «حد ضرر», «حد سود». A failed press says §118's approved line
«نمایش روی چارت ذخیره نشد.» — no new words there.

### The card's icon (`client/features/plan-lines/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `partly(drawn)` | the tooltip's second line while some of the plan's lines are switched off | Partly: Entry · Target | بخشی: قیمت ورود · حد سود |
| `nothingDrawn` | the same, when an edit took away the one price left switched on | On, but none of its lines is drawn | روشن، ولی هیچ خطی از آن کشیده نمی‌شود |

### The row under a plan's figures in «پنل پلن‌ها»

| key | where | English | Farsi |
|---|---|---|---|
| `panel.chart` | the row's first cell, under the size | Chart | چارت |
| `panel.group` | the row's name, read aloud | Lines on the chart | خط‌های روی چارت |
| `line.entry` · `line.stop` · `line.target` | each switch's words | Entry · Stop · Target | قیمت ورود · حد ضرر · حد سود |
| `panel.lineOn.entry` · `.stop` · `.target` | each switch's name, read aloud (`aria-pressed` says whether it is on) | Entry line on the chart · Stop line on the chart · Target line on the chart | خط قیمت ورود روی چارت · خط حد ضرر روی چارت · خط حد سود روی چارت |

- **Q1** — the icon's third state: «بخشی» (proposed) or «نیمه»?
- **Q2** — the row's first cell: «چارت» (proposed) or «روی چارت»?

## 143. UX-11B5 — the sidebar's tools, «دیده شد» (UX-11 items 24–27, D-1069), «پلن‌های فعال» and the filter's names (items 9 + 10, D-1070), the tag form's emoji box (item 21, D-1071) — **APPROVED by the owner, 2026-11-22** (Q1 «ابزارها»; Q2 «فقط …»; Q3 «جست‌وجو به انگلیسی»; all as proposed)

English is the source (O4). The four tools and the archive icon are named by their pages' own approved titles
(«متاتریدر», «محاسبهٔ حجم», «پشتیبان», «تنظیمات», «حساب‌های بایگانی‌شده»), as their tooltips and spoken names — no new
words there. The reminders' empty line keeps its approved words (§70, as UX-11B item 5 left it).

### The sidebar (`client/app/locale`, `nav`)

| key | where | English | Farsi |
|---|---|---|---|
| `nav.tools` | the row of four icons under the names, read aloud only | Tools | ابزارها |

### A reminder (`client/features/reminders/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `done` | each reminder's button in the sidebar — his word (item 27); the stored state stays `done` | Seen | دیده شد |

- **Q1** — the row's spoken name: «ابزارها» (proposed), or «ابزارهای ژورنال»?

### The day's filter (`client/features/card-filter/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `openPlans` | one choice of the panel's «نوع کارت» group, after the kinds — his words (item 9) | Open plans | پلن‌های فعال |
| `only(name)` | each choice's name, read aloud: pressing it keeps that choice alone and closes the panel (item 10) | Only {name} | فقط {name} |

- **Q2** — a name's spoken press: «فقط …» (proposed: «فقط یادداشت»), or «فقط همین: …»?

### The tag form's emoji box (`client/features/tags/locale`, `picker`)

The emoji themselves are named in English only (CLDR's short names, read aloud and searched) — 150 Farsi names would
be a review of their own; the search's placeholder says so.

| key | where | English | Farsi |
|---|---|---|---|
| `picker.box` | the box's name, read aloud | Emoji | ایموجی‌ها |
| `picker.search` | the search's placeholder and name | Search in English | جست‌وجو به انگلیسی |
| `picker.none` | the quiet press that empties the field | No emoji | بدون ایموجی |
| `picker.nothing` | a search that finds none | No emoji by that name. | ایموجی‌ای با این نام نیست. |

- **Q3** — the search's placeholder: «جست‌وجو به انگلیسی» (proposed), or «جست‌وجو (نام انگلیسی)»?

## 144. SIG-HIST-1 — the shadow signals' history: the day's list on every day (D-1075) — **PROPOSED**, for his ruling

English is the source (O4). His plan-mode answer Q3 of 2026-11-22 chose **Set A**, his summary line's own words («13 سیگنال
· 4 تارگت · 5 استاپ · 2 پر نشد · گرفته‌شده 1»); «پلن ساخته شد» is §139's approved word. One word not in Set A, added by the
design's review (data-integrity-reviewer: «let pass» is never said while his trade may not be recorded yet): «نامعلوم», the
journal's own word for "not known" (the news mark, the completion page). Figures are Latin.

### The day's box (`client/features/signals/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `titlePast` | the box's heading on a day that is not today | This day’s signals (shadow) | سیگنال‌های این روز (سایه) |
| `closePast` | its fold press, read aloud | Fold this day’s signals | جمع کردن سیگنال‌های این روز |
| `emptyPast` | a past day with none | No shadow signal on this day | در این روز سیگنال سایه‌ای نبود |
| `summary.*` | the line on top, zero counts left out | {n} signals · {n} target · {n} stop · {n} breakeven · {n} day end · {n} unfilled · {n} open · {n} not judged · taken {n} | {n} سیگنال · {n} تارگت · {n} استاپ · {n} سربه‌سر · {n} پایان روز · {n} پر نشد · {n} باز · {n} داوری نشده · گرفته‌شده {n} |
| `outcome.*` | what the market did, by the rule (TIME = flat at 23:50 broker) | Target · Stop · Breakeven · Day end · Unfilled | تارگت · استاپ · سربه‌سر · پایان روز · پر نشد |
| `verdict.*` | why there is no outcome | Open · Not judged · No bar · Below min lot | باز · داوری نشده · بدون کندل · زیر حداقل حجم |
| `action.*` | what he did | Taken · Sent, unfilled · Plan made · Let pass · Not known | گرفته‌شده · فرستاده شد، پر نشد · پلن ساخته شد · رها شد · نامعلوم |
| `dayRule.*` | the rule's own day, apart (his Q2) | Busy · Capped · Day stop | مشغول · سقف روز · توقف روز |
| `dayRuleTitle.*` | their tooltips | The rule’s own trade was still open · The rule had taken two already · The rule had stopped for the day at −2 % | معاملهٔ خود قانون هنوز باز بود · قانون دو معامله‌اش را گرفته بود · قانون در −2٪ روز را بسته بود |
| `realOpen` | his trade, not closed whole | open | باز |
| `hypothetical` | the detail's money label | At 1 % of 10 000: | با 1٪ از 10 000: |
| `details(time)` | the row's press, read aloud | The {time} signal’s levels | سطح‌های سیگنال {time} |

- **Q1** — «نامعلوم» for "not known whether he took it" (proposed), or «هنوز معلوم نیست»?
- **Q2** — the past day's title: «سیگنال‌های این روز (سایه)» (proposed), or «سیگنال‌های روز (سایه)»?

### «آمار»'s section (`client/features/signals/locale`, `stats`) — the stats CSV's own approved words (§117) for the press

| key | where | English | Farsi |
|---|---|---|---|
| `stats.title` | the section's heading | Shadow signals | سیگنال‌های سایه |
| `stats.csv` | its one press | Save CSV | ذخیرهٔ CSV |
| `stats.csvDone` | written, before the folder | Saved in | ذخیره شد در |
| `stats.csvNone` | no folder chosen | No folder chosen — nothing was written. | پوشه‌ای انتخاب نشد — چیزی نوشته نشد. |
| `stats.csvRefused(why)` | refused | Not saved: {why} | ذخیره نشد: {why} |
| `stats.failed(why)` | the range not read | The shadow signals were not read: {why} | سیگنال‌های سایه خوانده نشد: {why} |

### «ساخت پلن» — item 29's line (`client/features/signals/locale`, `plan`)

| key | where | English | Farsi |
|---|---|---|---|
| `plan.reached(time, levels)` | the plan's second line, when the bars reached a level since the signal ("reached", never "filled") | By {time} the price had already reached {E1 · SL} | تا {time} قیمت به {E1 · SL} رسیده بود |
| `plan.notRead` | a passing note when the bars could not be read — never in the plan | The price since the signal was not read — the plan opened without that line. | قیمت از زمان سیگنال خوانده نشد — پلن بدون آن خط باز شد. |

- **Q3** — the line: «تا 12:14 قیمت به E1 · SL رسیده بود» (proposed), or «قیمت تا 12:14 از E1 · SL گذشته بود»?

### «آمار»'s table (`client/features/signals/locale`, `table`)

| key | where | English | Farsi |
|---|---|---|---|
| `table.caption` | the table's caption | By structure — what the rule’s walk made of each signal, at its own size (1 % of 10 000) | بر پایهٔ ساختار — آنچه پیمایش قانون از هر سیگنال ساخت، با اندازهٔ خودش (1٪ از 10 000) |
| `table.side` · `structure` · `hour` · `action` | the filters' names | Side · Structure · Hour · What you did | سمت · ساختار · ساعت · کاری که کردی |
| `table.allHours` | the hour filter's first choice | All hours | همهٔ ساعت‌ها |
| `table.region` | the scrolling table, read aloud | Shadow signals by structure | سیگنال‌های سایه بر پایهٔ ساختار |
| `table.head.*` | the columns | Structure · Signals · Target · Stop · Breakeven · Day end · Unfilled · Not taken · Taken · Rule would not · Not judged | ساختار · سیگنال · تارگت · استاپ · سربه‌سر · پایان روز · پر نشد · گرفته‌نشده · گرفته‌شده · قانون نمی‌گرفت · داوری نشده |
| `table.total` | the last row | All | همه |
| `table.small` | a figure under the page's n (§123's words) | small sample | نمونه کم است |
| `table.unknownN(n)` | beside «not judged» | not known whether taken: {n} | معلوم نیست گرفته شد یا نه: {n} |
| `table.empty` | filters that leave nothing | No shadow signal with these filters. | با این فیلترها سیگنال سایه‌ای نیست. |

- **Q4** — the filter «کاری که کردی» (proposed, the journal speaking to him), or «اقدام»?

## 145. SHOT-1 part B — «منتظر عکس»: the image box armed for the next picture (D-1082) — **APPROVED AS PROPOSED by Claude for the owner, 2026-11-23** (BATCH 2 session 2's brief: Q1 «منتظر عکس», Q2 «اینجا می‌نشیند»)

English is the source (O4). The press beside «چسباندن تصویر» (§68, approved) arms the box; while armed, one quiet status
line under the box's buttons says what it waits for and how to stop it. The sentence speaks to him as the box's hint
already does («… پیست کنید، یا اینجا رها کنید»): the polite plural.

### The image box (`client/features/cards/images/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `drop.wait` | the press that arms the box (`aria-pressed`) | Wait for a picture | منتظر عکس |
| `drop.waiting` | the status line while armed | Waiting for a picture — copy one anywhere; it lands here when you come back to the journal. Esc stops. | منتظر عکس — هر جا تصویری کپی کنید؛ با برگشتن به ژورنال اینجا می‌نشیند. Esc لغو می‌کند. |

- **Q1** — the press «منتظر عکس» (his own word, proposed), or «در انتظار عکس»?
- **Q2** — «اینجا می‌نشیند» (proposed), or «به این کارت اضافه می‌شود»?

## 146. SHOT-1 part A — «از پنجره»: one frame of a window, cropped in the image box (D-1083) — **APPROVED by the owner 2026-11-23 17:20** (Q1 «از پنجره», Q2 «پنجرهٔ کوچک‌شده» — as proposed; Q3 **«اگر نکشید، کل تصویر»**, not the proposed «بی‌کشیدن، کل تصویر» — the string changed by EXEC-CANCEL-1's item 00, 2026-11-24)

English is the source (O4). The press sits after «منتظر عکس» (§145) in the image box; its tooltip states the limits.
Pressed, the browser's own chooser opens (its words, not ours); the frame then shows in the box with one hint line under
it. The two refusals are the box's one notice line, beside «دسترسی به کلیپ‌بورد داده نشد» (§68). The polite plural, as
the box's hint and §145.

### The image box (`client/features/cards/images/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `drop.window` | the press | From a window | از پنجره |
| `drop.windowTip` | its tooltip — the limits | One picture of a window you choose. The browser asks which window every time; a minimised window gives no picture. | یک تصویر از پنجره‌ای که انتخاب می‌کنید. مرورگر هر بار می‌پرسد کدام پنجره؛ پنجرهٔ کوچک‌شده تصویری نمی‌دهد. |
| `drop.cropLabel` | the crop's name, read aloud | The window’s picture | تصویر پنجره |
| `drop.crop` | the crop's one hint line | Drag over the part to keep — Enter keeps it (with no drag, the whole picture). Esc drops it. | روی بخشی که می‌خواهید نگه دارید بکشید — Enter نگهش می‌دارد (اگر نکشید، کل تصویر). Esc لغو می‌کند. |
| `notice.noWindow` | the chooser closed with no window | No window was chosen, so nothing was added. | پنجره‌ای انتخاب نشد، پس چیزی اضافه نشد. |
| `notice.captureFailed` | a window gave no picture (no frame in 3 s) | No picture came from that window — a minimised window gives none. Nothing was added. | از آن پنجره تصویری نیامد — پنجرهٔ کوچک‌شده تصویری نمی‌دهد. چیزی اضافه نشد. |

- **Q1** — the press «از پنجره» (the brief's word, proposed), or «عکس از پنجره»?
- **Q2** — «پنجرهٔ کوچک‌شده» for a minimised window (proposed), or «پنجرهٔ مینیمایزشده»?
- **Q3** — the hint's «بی‌کشیدن، کل تصویر» (proposed), or «اگر نکشید، کل تصویر»? → **RULED: «اگر نکشید، کل تصویر»** (the table above holds it).

## 147. TAG-2 — his tags on a lesson (D-1084) — **APPROVED AS PROPOSED by the owner 2026-11-23 17:20** (Q1 «همهٔ برچسب‌ها», Q2 «برچسب‌های این درس», Q3 the proposed line)

English is the source (O4). The tags themselves are his words (Settings → «برچسب‌ها», §71); the menu's heading, its
«بایگانی‌شده», «هنوز برچسبی نیست…» and «مدیریت برچسب‌ها…» are the cards' own (§71), unchanged. When more than one account
offers a tag, the menu's headings are the accounts' names — his data, not copy. The polite plural, as §71 and §111.

### The lessons page and form (`client/features/lessons/locale`)

| key | where | English | Farsi |
|---|---|---|---|
| `filters.tag` | the tag filter's name, read aloud (beside «محرک») | Tag | برچسب |
| `filters.anyTag` | its first choice | Any tag | همهٔ برچسب‌ها |
| `filters.noTag` | a lesson with no tag (as the day's filter's «بدون برچسب», §71) | No tag | بدون برچسب |
| `row.tags` | a lesson row's «…», read aloud and its tooltip | Tags of this lesson | برچسب‌های این درس |
| `form.tags` | the form's field, and its «…»'s name | Tags | برچسب‌ها |

### The account's delete (`client/features/accounts/locale`, rule 6)

| key | where | English | Farsi |
|---|---|---|---|
| `delete.taggedLessons` | after «… N برچسب را هم حذف می‌کند», when a lesson carries one of them | Its tags also come off **N lessons** of the library; the lessons stay. | برچسب‌هایش از **N درسِ** کتابخانه هم برداشته می‌شود؛ خود درس‌ها می‌مانند. |

- **Q1** — the filter's first choice «همهٔ برچسب‌ها» (proposed, as «همهٔ محرک‌ها» beside it), or «هر برچسب»?
- **Q2** — the row's «…» «برچسب‌های این درس» (proposed), or the card's own «بیشتر»?
- **Q3** — the delete's line «برچسب‌هایش از N درسِ کتابخانه هم برداشته می‌شود؛ خود درس‌ها می‌مانند.» (proposed), or
  «N درسِ کتابخانه برچسب‌های این حساب را از دست می‌دهند؛ خود درس‌ها می‌مانند.»?

## 148. EXEC-CANCEL-1 — a cancel that is refused or never answered: the true reason, the press open again, the toast and the desktop window (D-1087 … D-1090) — **APPROVED with the plan by the owner, 2026-11-23 18:10** ("I agree"; Q-a «پاسخی نیامد», Q-b «پاسخ نداد»)

English is the source (O4). `{order}` = «{symbol} {side} {lots}», e.g. «XAUUSD فروش 0.16» / "XAUUSD sell 0.16" — a
CANCEL_ALL's orders joined with «، » / ", ". `{seconds}` is `CANCEL_ANSWER_MS / 1000` (15), never a literal in the copy.
The ✖ before 3 and 5 is not in the string: the page's error toast draws its own glyph, and the desktop window its mark in
`--danger`. The window's × keeps `TIP_ANSWER_WORDS.close` («بستن»). Moved, not changed (no review): the refusal codes and
the terminal's retcodes (§82, D-761), now `shared/executor/refusal-words.ts`.

### The refusal's words (`shared/executor/refusal-words.ts`)

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `terminalRefusals[10031]` | retcode 10031 — a send's refusal or a cancel's (0083 keeps a cancel's code) | MetaTrader had no connection to the broker’s server | متاتریدر به سرور بروکر وصل نبود |

### The card's line and the page's toasts (`client/features/plan-executor/locale`)

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 2 | `cancelUnanswered` | the line: a cancel past the bound with no answer | Cancel sent {time} — no answer | لغو {time} — پاسخی نیامد |
| 5 | `notice.noAnswer` | toast: his cancel with no answer | The cancel of {order} got no answer in {seconds} seconds — {why}. The order may still be in MetaTrader: press «Cancel order» again, or remove it there. | لغو سفارش {order} تا {seconds} ثانیه پاسخی نگرفت — {why}. ممکن است سفارش هنوز در متاتریدر باشد: دوباره «لغو سفارش» را بزنید یا آن را در متاتریدر بردارید. |
| 6 | `notice.whyOff` | why — no heartbeat, or one older than 30 s | the executor is not running in MetaTrader | اجراکننده در متاتریدر روشن نیست *(= `settings.heartbeatNone`, approved)* |
| 7 | `notice.whySilent` | why — a fresh heartbeat | MetaTrader did not reply | متاتریدر پاسخ نداد |

### The refused cancel's sentence — the page's toast and the desktop window alike (`shared/executor/cancel-notice.ts`)

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 3 | `refused` | toast and desktop window: a refused cancel | MetaTrader refused to cancel {order}: {why} — the order is still in MetaTrader. | متاتریدر لغو سفارش {order} را نپذیرفت: {why} — سفارش هنوز در متاتریدر است. |
| 4 | `brokerTime` | the desktop window's quiet line | {time} broker time | {time} بروکر |
| 8 | `side.LONG` / `side.SHORT` | the order's side in its name | buy / sell | خرید / فروش *(the plan's own words, approved)* |

- **Q-a** — the line's «بی‌پاسخ» or «پاسخی نیامد» (2)? → **RULED: «پاسخی نیامد»**.
- **Q-b** — «جواب نداد» or «پاسخ نداد» (7)? → **RULED: «پاسخ نداد»**.

## 149. UX-12A item 8 — trades that closed together, answered once in the dialog after a result (D-1094) — **APPROVED AS PROPOSED by the owner 2026-11-24 ~17:15** (Q1 «2 معامله»)

English is the source (O4). `{n}` is the count of trades the screen answers (2 or more); the trades themselves follow the
count as «HH:MM:SS lots», Latin tabular digits in a left-to-right isolate — no word. The counters («نتیجهٔ 1 از 2 · سؤال 1
از 3», §133) are unchanged: they now count the screens' units.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `group.count` | the dialog after a result: under the counters, a screen for two or more trades | {n} trades | {n} معامله |
| 2 | `group.split` | the quiet ghost press at that line's end: ask each trade on its own | Answer each separately | جدا پاسخ می‌دهم *(his word, the week note ruled 2026-11-23 14:51)* |

- **Q1** — the count: «2 معامله» (as the week note wrote it) or «2 ترید»? → proposed **«2 معامله»** (the after-result
  dialog's own noun, «پس از نتیجه»; «معامله» is the #trade kind's Farsi name). → **RULED: «2 معامله»**.

## 150. DESK-NOTIFY-1 — the desktop speaks: a plan's fill heard, a new shadow signal on the desktop, one speaker for every voice (D-1095 …) — **APPROVED by the owner** — rows 1–18 as proposed 2026-11-24 ~17:15 (Q1 «پر شد», Q2 «اعلان‌ها»); row 19, found missing when that approval was recorded, **in his words 2026-11-25** («تنظیم ذخیره نشد …»)

English is the source (O4). Every string of the plan's §7, at once, so he rules once: **1A** (built 2026-11-24, BATCH 3)
uses rows 1, 5–7, 16–18; **1B** (BATCH 4) the rest — written here now so the words are ruled before its code. `{time}` is
HH:MM of his clock (the deal's or the signal's own minute, the box's rule), the quiet line's `{time}` the broker's. `{side}`
is the plans' own «خرید» / «فروش» (approved). `{lots}` the trade's own volume (`0.08`), `{ref}` the plan's reference id
(`P-…`) — left out with its «·» when a plan from before 0067 has none, never "null". Latin digits throughout. No money and
no price on a fill's line. The speaker has no visible words: rows 2–12 are its accessible name (the first line of its
tooltip) and the tooltip's second line, which says the state and what a press does. Kept, not reviewed again: the
window's × «بستن» (§112), «صدای شرط‌های پلن» and the tips' «desktop» label (their own sections), the side words.

### Settings → the account (`client/features/settings/voices`) — 1A

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `voices.title` | the block's title | Notices | اعلان‌ها |
| 5 | `voices.fill.label` | the row's text and the speaker's name | Sound when a plan fills | صدای پر شدن پلن |
| 6 | `voices.fill.on` | its tooltip, on | On — a short sound and a note in the screen's corner when a plan's order fills. | روشن — وقتی سفارش یک پلن پر شود، صدایی کوتاه و یادداشتی در گوشهٔ صفحه. |
| 7 | `voices.fill.off` | its tooltip, off | Off — a fill is only written on its card. | خاموش — پر شدن فقط روی کارتش نوشته می‌شود. |
| 19 | `voices.saveError` | the error toast when a press is not saved (in the code since D-1097, left out of this list by mistake) — **RULED 2026-11-25: «تنظیم», not «کلید»** (the English follows his noun) | The setting was not saved — it is as it was. | تنظیم ذخیره نشد — همان‌طور که بود ماند. *(proposed «کلید ذخیره نشد …»)* |

### The fill's desktop window (`server/live/fill-words.ts`) — 1A

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 17 | `line` | one line per fill (two plans in one tick: two lines, one chime) | {time} · filled · {symbol} {side} {lots} · {ref} | {time} · پر شد · {symbol} {side} {lots} · {ref} |
| 18 | `brokerTime` | the quiet line | {time} broker time | {time} بروکر *(= §148 row 4, approved)* |

### A notice window's one press (`shared/tips/words.ts` `DESK_OPEN_WORDS`) — built in 1A, first pressed in 1B

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 16 | `DESK_OPEN_WORDS` | the signal window's press: the journal on that day | Open the journal | باز کردن ژورنال |

### The signals box's speaker and the signal's window — 1B

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 2 | `notice.label` | the box head's speaker, its name | Desktop notice for new signals | اعلان سیگنال‌های تازه روی دسکتاپ |
| 3 | `notice.on` | its tooltip, on | On — each new signal of today shows in the screen's corner. Press to turn it off. | روشن — هر سیگنال تازهٔ امروز در گوشهٔ صفحه نشان داده می‌شود. برای خاموش کردن بزنید. |
| 4 | `notice.off` | its tooltip, off | Off — new signals stay in this box. Press to be told on the desktop. | خاموش — سیگنال‌های تازه فقط در همین جعبه می‌مانند. برای اعلان روی دسکتاپ بزنید. |
| 13 | `window.line` | the signal window, line 1 | {time} · {symbol} {side} · shadow | {time} · {symbol} {side} · سایه |
| 14 | `window.prices` | line 2 | E1 {e1} · SL {sl} · TP {tp} | E1 {e1} · SL {sl} · TP {tp} *(§102's marks, Latin in both)* |
| 15 | `window.quiet` | the quiet line | Today's signals (shadow) · candle {time} broker | سیگنال‌های امروز (سایه) · کندل {time} بروکر |

### The conversions to the speaker — 1B

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 8 | `muteToday.label` | an alert line's speaker, its name | This alert's voice | صدای این هشدار |
| 9 | `muteToday.on` | its tooltip, on | On — press to silence it everywhere until the broker day ends; its rule still holds. | روشن — بزنید تا تا پایان روز بروکر همه‌جا ساکت شود؛ قانونش همچنان اجرا می‌شود. |
| 10 | `muteToday.off` | its tooltip, off | Silent until the broker day ends — press to hear it again. | ساکت تا پایان روز بروکر — برای شنیدن دوباره بزنید. |
| 11 | `tips.desktopOn` / `desktopOff` | the tips' «desktop» speaker, on / off | On — the mentor's window comes at its times. Press to turn it off. / Off — no window. Press to turn it on. | روشن — پنجرهٔ منتور در زمان‌هایش می‌آید. برای خاموش کردن بزنید. / خاموش — پنجره‌ای نمی‌آید. برای روشن کردن بزنید. |
| 12 | `sound.on` / `off` | «صدای شرط‌های پلن»'s speaker, on / off | On — a short tone when a plan's rule fires. Press to turn it off. / Off. Press to turn it on. | روشن — وقتی قاعدهٔ یک پلن بزند، صدایی کوتاه. برای خاموش کردن بزنید. / خاموش. برای روشن کردن بزنید. |

Leaving with 1B (their meaning moves to 8–10): `muteToday.mute`, `.muted`, `.hint`, `.undoHint`.

- **Q1** — the fill's word: «پر شد» (his own, the week note's item 16) or «اجرا شد»? → proposed **«پر شد»**. → **RULED: «پر شد»**.
- **Q2** — the block's title «اعلان‌ها» (Settings → the account) — the name NOTIF-1's centre will also want; proposed as is. → **RULED: «اعلان‌ها»**.

## 151. EXEC-CANCEL-2 — the journal tries its own refused cancel again, and says so once when it gives up (D-1100) — **APPROVED by the owner 2026-11-26 ~10:30** — strings 1 and 3 as proposed, string 2 with his verb (Q-c «تلاش کرد»)

English is the source (O4). `{order}` = «{symbol} {side} {lots}» (`orderNameOf`, §148, approved), the orders of one
moment joined with «، » / ", "; `{why}` = the refusal's own words (`refusalWordsOf`, §82 / §148, approved); `{n}` the row's
try, `{max}` = `CANCEL_TRIES` (4, his Q1 = A) — never literals in the copy. Latin digits. A final code and his own
refusal keep §148's approved sentence unchanged; the window's × keeps «بستن». The reason words on the line are today's
(approved). The ✖ is not in string 2: the toast draws its glyph, the window its mark in `--danger`.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `cancelTry` (`client/features/plan-executor/locale`) | the plan's line, after its cancel: which of the journal's tries the row's cancel is — open, refused or carried out; its first only when refused with a try to come; never on his cancel. States the try, never a promise of the next | · try {n} of {max} | · تلاش {n} از {max} |
| 2 | `gaveUp` (`shared/executor/cancel-notice.ts`) | the desktop window and the page's toast, once: the journal's own cancel refused at its last try | The journal tried {max} times and MetaTrader refused to cancel {order}: {why} — the order is still in MetaTrader. | ژورنال {max} بار تلاش کرد و متاتریدر لغو سفارش {order} را نپذیرفت: {why} — سفارش هنوز در متاتریدر است. |
| 3 | `cancelNotNow` (`client/features/plan-executor/locale`) | the error toast when his «لغو سفارش» is refused (409): a cancel already open — a journal try in flight — or the order no longer live; the plan's line is then read again | This order cannot be cancelled right now — a cancel is already on its way, or it is no longer live. The plan’s line was read again. | این سفارش همین حالا لغو نمی‌شود — لغوی برایش در راه است یا دیگر زنده نیست. خط پلن دوباره خوانده شد. |

Examples on the line: «در انتظار پر شدن · تا 12:52 بروکر · لغو رد شد: متاتریدر به سرور بروکر وصل نبود (کد 10031) · تلاش 1 از 4»;
an open try «… · لغو 12:28: پلن بسته شد · تلاش 2 از 4»; removed after a try «لغو 12:28: حد ضرر روزانه · تلاش 2 از 4».

- **Q-c** — string 2's verb: «کوشید» or «تلاش کرد» («ژورنال 4 بار تلاش کرد و …»)? → proposed **«کوشید»** (short; «تلاش» is
  already string 1's noun on the same card, so the window does not read as the line repeated). → **RULED: «تلاش کرد»**
  (his word, 2026-11-26 ~10:30: the plain word he would say himself; written with EXEC-SENT-1's item 00 — a commit after
  EXEC-CANCEL-2's gate would have voided it). The English is unchanged.

## 152. EXEC-SENT-1 — a send MetaTrader answered unclearly, settled: by the journal reading MetaTrader, or by his word (D-1101 …) — **APPROVED by the owner 2026-11-30 14:00, all of it as proposed** (asked once, the whole table shown in EXEC-SENT-1's session 3; the two §128 strings it replaces named to him; strings 8 and 8b had been the desktop window's since session 2)

English is the source (O4). His words of 2026-11-25 15:48 stand and are not asked again: «گذاشته نشد» (strings 7b, 12) and
«تکلیفش را روشن کرد» (string 10). `{why}` is the refusal's own words (`refusalWordsOf`, §82 / §148, approved); `{time}` is his own
clock; `{order}` MetaTrader's own number, `{card}` / `{plan}` the card's reference. Latin digits.

**Two APPROVED strings of §128 change — approved by him with the rest: 1 (`planUnknown`, his Q3 of 2026-11-20) and 6 (`planWaiting`).**

| # | key (`client/features/plan-executor/locale` unless named) | where | English | Farsi |
|---|---|---|---|---|
| **1** | `gates.planUnknown` — **in place of §128's approved one** | the send dialog's S7 ✖, a doubt; `{read}` is 7c or 7d | ✖ MetaTrader gave no clear answer ({why}) — the order may have been placed. The journal is looking for it ({read}). | ✖ متاتریدر جواب روشنی نداد ({why}) — شاید سفارش گذاشته شده باشد. ژورنال دنبالش می‌گردد ({read}). |
| 1b | `settle.ask` | under that row, before its two presses | If it is in MetaTrader, or is not, say so: | اگر در متاتریدر هست یا نیست، بگویید: |
| 2 | `settle.there` | press — the card's line and the S7 row | It is in MetaTrader | در متاتریدر هست |
| 3 | `settle.notThere` | press — the same two places | It is not in MetaTrader | در متاتریدر نیست |
| 4 | `settle.ticket` · `settle.record` (`cancel` is §82's «انصراف») | the number's field, opened by 2, and its press | Order number in MetaTrader · Record | شمارهٔ سفارش در متاتریدر · ثبت |
| 5 | `gates.settleRead` | S7 ✖ after a «not placed» — his or the journal's — until a read after it shows no trace of the order (≈ 5–10 s) | ✖ The journal reads MetaTrader once more before this plan is sent again — a few seconds | ✖ ژورنال پیش از ارسال دوبارهٔ این پلن یک بار دیگر متاتریدر را می‌خواند — چند ثانیه |
| **6** | `gates.planWaiting` — **in place of §128's approved one** | S7 ✖, a request the executor has not answered | ✖ The executor has not answered since {time} — if MetaTrader is closed, open it: its answer comes when it starts | ✖ اجراکننده از {time} جواب نداده — اگر متاتریدر بسته است بازش کنید؛ با روشن شدنش جواب می‌آید |
| 7 | `settle.maybe` + `settle.looking` | the card's line, a doubt, after the refusal's words | — it may have been placed · the journal is looking for it ({read}) | — شاید گذاشته شده باشد · ژورنال دنبالش می‌گردد ({read}) |
| 7c | `settle.lastRead` | `{read}` in 1 and 7: **the DEALS read** | last deals read {time} | آخرین خواندن معامله‌ها {time} |
| 7d | `settle.noRead` | `{read}`, with no read since the doubt | the deals are not read since | معامله‌ها از آن پس خوانده نشده |
| 7b | `settle.foundByJournal` · `foundByYou` | the line, after a found order's own words (waiting; his word, at any end too) | · found in MetaTrader by the journal {time} · by your word {time} | · ژورنال در متاتریدر پیدایش کرد {time} · به گفتهٔ شما {time} |
| 7e | `settle.seenByJournal` | the line, after a found order that has ended | · seen in MetaTrader by the journal {time} | · ژورنال در متاتریدر دیدش {time} |
| 7b | `settle.notPlacedByJournal` · `notPlacedByYou` | the line, in place of the refusal | Not placed — the journal did not find it in MetaTrader {time} · Not placed — by your word {time} | گذاشته نشد — ژورنال در متاتریدر نیافت {time} · گذاشته نشد — به گفتهٔ شما {time} |
| 8 | `TURN_UP_WORDS.turnedUp` (`shared/executor/turn-up-notice.ts`) | the desktop window (until ×) and the page's toast: an order recorded as not placed is in MetaTrader — waiting, or filled | Order {order} of plan {plan} is in MetaTrader, though it was recorded as not placed. | سفارش {order} از پلن {plan} در متاتریدر هست، با اینکه «گذاشته نشد» ثبت شده بود. |
| 8b | `TURN_UP_WORDS.two` (same) | its second line, when the plan holds another live order — and, on the page, a line of its own while two of the plan's orders are live | Two orders of this plan are in MetaTrader now — remove one there. | اکنون دو سفارش این پلن در متاتریدر است — یکی را همان‌جا بردارید. |
| 9 | `settle.unwatched` | a line under an adopted order with a price condition, or whose time the broker does not keep | The executor does not watch this order’s conditions — «Cancel and send again» gives it back. | اجراکننده شرط‌های این سفارش را نمی‌پاید — «لغو و ارسال دوباره» آن را به دیدش برمی‌گرداند. |
| 9b | `settle.unwatchedPast` | after 9, where the broker does not keep its time (m4) | Past its cancel time a stopped day does not remove it either. | پس از ساعت لغوش، روزِ متوقف هم آن را برنمی‌دارد. |
| 10 | `settle.already` | toast — his word came after the journal's (409 `settled`) | The journal has just settled it from MetaTrader — your word was not recorded. | ژورنال همین حالا از روی متاتریدر تکلیفش را روشن کرد — گفتهٔ شما ثبت نشد. |
| 11 | `settle.notThatOrder` | the number's field, its error (409 `not-a-candidate`) | That order is not in the journal’s last deals read as this plan’s — check the number, or press again after the next read. | این سفارش در آخرین خواندن معامله‌ها سفارشِ این پلن نیست — شماره را ببینید، یا پس از خواندن بعدی دوباره بزنید. |
| 12 | `gates.ended.NOT_PLACED` | the word inside S7's ✓ resend row: «✓ سفارش قبلی این پلن {word} — ارسال دوباره» | was not placed | گذاشته نشد |
| 13 | `settle.held` | in place of the two presses, when another card holds that order as its own | Order {order} is in MetaTrader but held by card {card} — settle that card first. | سفارش {order} در متاتریدر هست ولی در کارت {card} ثبت شده — اول آن کارت را روشن کنید. |
| 14 | `delete.settlements` (`client/features/accounts/locale`) | the account's delete confirm, under the line of its sent orders, when any decision exists | And {n} decision(s) on orders MetaTrader answered unclearly — whether each was placed. | و {n} تصمیم دربارهٔ سفارش‌هایی که متاتریدر جواب روشنی برایشان نداد — گذاشته شد یا نه. |
| 15 | `settle.notAsRead` | toast — his «در متاتریدر نیست» while the journal's read shows the order but cannot take it, or is newer than his press (409 `not-a-candidate`) | Your word was not recorded: the journal’s last deals read does not agree with it — see the plan’s line, and press again after the next read. | گفتهٔ شما ثبت نشد: آخرین خواندن معامله‌ها با آن نمی‌خواند — خط پلن را ببینید و پس از خواندن بعدی دوباره بزنید. |

- **String 1 departs from the plan's draft in one thing**: its end («اگر در متاتریدر هست یا نیست، بگویید:») is 1b, drawn with
  the presses — the same row stands, without them, in «تغییر شرط‌های لغو»'s dialog, where a sentence ending in ":" would promise
  presses that are not there.
- **7c is named as the DEALS read** (his note with the brief; GUARD-BOX-1's ask): the journal reads the deals when something
  happens; GUARD-BOX-1's «آخرین خواندن از متاتریدر» will be the account's 5-second read — never two moments under one name.
- **String 5 departs from the plan's draft** («پس از گفتهٔ شما ژورنال یک بار دیگر …»): the same ✖ row stands after the
  journal's OWN «not placed» too (its read a minute after the doubt), where "after your word" would be untrue: one
  sentence true for both, approved so.
- **String 8's {order} is MetaTrader's own number** (405771851) and {plan} the card's reference (P-VY1FE): the two he can look
  up. A plan destroyed for good leaves «از پلن …» out. The quiet line is the approved «13:07 بروکر» (§148).
- **No window and no toast when the order had already ended unfilled** by the time it turned up: «در متاتریدر هست» would be untrue.
- **7e is not the plan's word** (it drew «پیدایش کرد» there too): the row keeps its latest decision alone, and an order he named
  with «هست» is followed to its end by the journal — "found by the journal" would be untrue of it, "seen" is true of both
  (data-integrity-reviewer's second reading). So H1 reads «پر شد · 13:02 بروکر · ژورنال در متاتریدر دیدش …».
- **Strings 1b, 7c, 7d, 7e, 9b and 15 are new** (not in the plan's §9): 1b and 7c from the two notes above; 7d is what 1 and 7 say
  before the first read; 9b is m4's (data-integrity-reviewer on D-1104); 15 words, for «نیست», the 409 that 11 words for a number.
- String 12 is his word (Q-a), placed in the approved §128 sentence «✓ سفارش قبلی این پلن … — ارسال دوباره».
- String 14 is new (not in the plan's §9): the table is deleted with the account by cascade, and his own «هست / نیست» are
  among its rows, so the confirm names them (rule 6) — shown only when there is one.

## 153. UX-12B — a folded plan's prices, the filter strip and its line (D-1109 …) — **APPROVED** (BATCH 4, UX-12B-1; his ruling of 2026-12-01: as proposed — «E · SL · TP» (E, not E1), «برچسب (N)», «فیلتر:»)

English is the source (O4). The plan's §7 numbered these 152.1–152.3; §152 is EXEC-SENT-1's. Latin digits.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `entry` · `stop` · `target` (`client/features/cards/kinds/plan/prices/locale`) | a folded plan's line: each price's short mark, the same in both languages (`parity.ts`) — **Q-a: «E» or «E1»** | E · SL · TP | E · SL · TP |
| 1b | `list` (same) | joins the line's accessible name: «قیمت ورود 3607.35، حد ضرر 3611.63، حد سود 3598.80» — the captions are §4's, the comma §101's, all approved | “, ” | «، » |
| **2** | `tagsPress(n)` (`client/features/card-filter/locale`) | the filter strip: the press that shows his tags, N = how many he has | Tags ({n}) | برچسب ({n}) |
| **3** | `lineLead` (same) | the sticky line's first word while a filter is on, before the chosen names | Filtered: | فیلتر: |

- **Q-a**: «E» is the mark his indicator draws at a plan's entry line (`HamrahPlanLines.mqh`) — proposed and built; «E1» is §102's
  word for a signal's FIRST entry, and a plan has one entry. **RULED 2026-12-01: «E».**

## 154. UX-12B-2 — a picture's sizes, «عکس N», a child card, «تکثیر» (D-1112 …) — **APPROVED** by the owner, 2026-12-01 22:38 — every row as proposed, **except row 13's second form: «پلن تکثیر شد، در روز امروز»** (not «در امروز»); Q-b «عکس»

English is the source (O4). The plan's §7 numbered its part 152.4–152.10. Latin digits.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `smaller` · `normalSize` (`client/features/read-screen/locale`) | a picture's press on the read screen, after its number in its name: «عکس 2 · کوچک‌تر» | Smaller · Normal size | کوچک‌تر · اندازهٔ عادی |
| **2** | `fullScreen` (same) | the icon at a picture's corner — the note editor's approved word | Full screen | تمام‌صفحه |
| **3** | `image(n)` (same) — **changes §110's approved «تصویر N»** | a picture's number, drawn at its corner, and its name | Image {n} | عکس {n} |
| **4** | `pictureWord` (`client/features/text-marks/locale`) | the word a reference is written with — data, matched in every pack, never drawn by itself | image | عکس |
| **5** | `goToPicture(n)` (same) | the link's accessible name — its drawn text is his own | Go to image {n} | رفتن به عکس {n} |
| **6** | `strip.number(n)` (`client/features/cards/images/locale`) | a thumbnail's corner in the form — row 3's word | Image {n} | عکس {n} |
| **7** | `strip.renumbered` (same) | under the strip, while a reorder has changed what a reference in the text means | The pictures were reordered — “image N” in the text now means the picture in place N. | ترتیب عکس‌ها عوض شد — «عکس N» در متن حالا یعنی عکسِ جای N. |
| **8** | `under(kind)` (`client/features/attach/locale`) | the right-click menu and the card's «…»: the kind's own noun from the registry | {Kind} under this card | {kind} زیر این کارت |
| **9** | `underMenu` (same) | the right-click menu's accessible name — never drawn | Make a card under this one | ساختن کارتی زیر این کارت |
| **10** | `duplicate` (`client/features/plan-duplicate/locale`) | the first entry of a #plan's «…» — his word | Duplicate | تکثیر |
| **11** | `why.orders` (same) | under the shut entry: an order of the plan's, or of its alternative, is or may be in MetaTrader | An order of this plan is in MetaTrader, or may be | سفارشی از این پلن در متاتریدر هست، یا شاید باشد |
| **12** | `why.state` (same) | under the shut entry: neither open nor ended without a trade | This plan was filled, recorded or missed | این پلن پر شده، ثبت شده یا از دست رفته است |
| **13** | `made` · `madeToday` (same) | the toast: drawn under its source — or, from another day, on today | The plan was duplicated · The plan was duplicated, on today | پلن تکثیر شد · پلن تکثیر شد، در روز امروز (his words, 2026-12-01) |
| **14** | `undo` (same) | the toast's action, fifteen seconds — his word | Undo | واگرد |
| **15** | `undone` · `undoError` (same) | after «واگرد» | The duplicate is in the bin · The duplicate was not taken back | نسخهٔ تکثیرشده به سطل رفت · تکثیر برگردانده نشد |
| **16** | `saveError` (same) | a press that failed | The plan was not duplicated | پلن تکثیر نشد |
| **17** | `ORIGIN` (`server/domain/plan-duplicate/words.ts`) | **written into the card's text**, its last line, when the source is on another day — his words, in the page's language | Duplicated from {ref} | تکثیر از {ref} |

- **Row 3 is a question (Q-b of the plan):** he writes «عکس 2» in his texts (46 times in his journal, «تصویر» twice, in a pasted answer) — so the
  caption, the name and the word his references are written with say one word. Proposed: «عکس». **RULED 2026-12-01: «عکس».**

## 155. DAY-PIN-1 — «سنجاق»: up to two cards at the top of their day (D-1117, D-1118) — **APPROVED** by the owner, 2026-12-02 — every row as proposed (BATCH 4, session 3; marked by PAUSE-1's session 1, item 00)

English is the source (O4). The plan's §7 numbered these 153.1–153.5. Latin digits. `client/features/day-tack/locale`.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `tack` · `untack` | the press beside ★, its name by its state (and in its tooltip) | Tack to the top of the day · Remove the tack | سنجاق به بالای روز · برداشتن سنجاق |
| **2** | `tacked` | the day's top, its accessible name — never drawn | Tacked | سنجاق‌شده‌ها |
| **3** | `goTo` | a top row's press, in its tooltip — the row's own text names the card (the plan had «رفتن به {کارت}») | Go to the card | رفتن به کارت |
| **4** | `full(first, second)` | the refusal of a third: the two, each «10:42 · پلن · P-NKA0D» (§129's approved form); the plan's «فقط دو کارت در هر روز سنجاق می‌شود — اول یکی را بردارید: … · …», said so that it is the tack that is taken, not the card | Only two cards a day can be tacked — remove one tack first: {first} and {second} | در هر روز فقط دو کارت سنجاق می‌شود — اول سنجاق یکی را بردارید: {first} و {second} |
| **5** | `notBack` | a card back from the bin whose place was taken meanwhile (the plan: «کارت برگشت؛ سنجاقش نه — … سنجاق‌اند.») | The card is back, but not its tack — two other cards of this day are tacked. | کارت برگشت، ولی سنجاقش نه — دو کارت دیگر این روز سنجاق شده‌اند. |
| **6** | `saveError` | a press that failed (not in the plan's list; ★'s twin) | The tack was not saved | سنجاق ذخیره نشد |

- «سنجاق» is his ruled word. **Found:** «سنجاق‌شده» is already the lessons' word (a lesson kept in the day-start rotation, drawn with ★) — one
  meaning, "kept in front of me", in two places that never meet. The exports' ` (tacked)` (day.md) and `tacked` (trades.csv) are
  contract tokens in English (C6), not copy.

## 156. PAUSE-1 — «مکث»: a pause of the trading day, and the stop that always asks (D-1119 … D-1125) — **APPROVED** by the owner, 2026-12-02 — every row as proposed (shown to him in one table in PAUSE-1's session 2; session 1 opened it with rows 1–2, session 2 added the plan's §7 as rows 3–28)

English is the source (O4). Latin digits. The plan's §7 numbers its 24 rows 1–24; this section numbers in the order the strings are built, and names the plan's row beside each.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `pauses(n)` (`client/features/accounts/locale`) — not in the plan's §7 | the account's delete confirmation: its pauses go with it (rule 6) — shown only when there is one, as «پایان روز»'s line beside it | It also deletes {n} recorded pause(s). | این کار {n} «مکث» ثبت‌شده را هم حذف می‌کند. |
| **2** | `paused(until)` · `pausedOpen` (`client/features/plan-executor/locale/gates-{en,fa}.ts`) — the plan's §7 row 18 | the send dialog's S6 row while «مکث» is in force: timed / open (the ruled example «✖ روز در مکث است — تا 14:30» with «بروکر», as every broker time) | ✖ The day is paused — until {broker} broker · ✖ The day is paused — until you resume | ✖ روز در مکث است — تا {broker} بروکر · ✖ روز در مکث است — تا ادامهٔ شما |
| **3** | `pause.name` · `pause.hint` (`client/features/day-pause/locale`) — §7 rows 1–2 | the pause press: its name (tooltip, screen reader) and its tooltip's second line | Pause · Until you resume or the time you choose: no new plan, no send. Orders already in MetaTrader and open positions are not touched. | مکث · تا ادامه یا تا ساعتی که انتخاب می‌کنید: نه پلن تازه، نه ارسال. سفارش‌های داخل متاتریدر و پوزیشن‌های باز دست نمی‌خورند. |
| **4** | `resume.name` · `resume.hint` (same) — row 3 | the play press, shown only while paused | Resume · Ends the pause now | ادامه · مکث را همین حالا تمام می‌کند |
| **5** | `menu.heading` · `menu.note` (same) — row 5 | the popover's heading and its first line | Pause trading · Orders already in MetaTrader and open positions are not touched. | مکث معامله · سفارش‌های داخل متاتریدر و پوزیشن‌های باز دست نمی‌خورند. |
| **6** | `menu.open` · `menu.openLine` (same) — row 6 | the open choice and its second line | Until I resume · at the latest, the trading day’s end | تا خودم ادامه دهم · حداکثر تا پایان روز معاملاتی |
| **7** | `menu.timed(n, at)` (same) — row 7 | a timed choice: its minutes and its end — `at` carries its clock's word (row 16), so «تا 14:15 بروکر», where the plan's row had the bare time (§7's own note: every broker time says «بروکر») | {n} minutes — until {at} | {n} دقیقه — تا {at} |
| **8** | `menu.until` · `menu.field.broker` · `menu.yourTime(local)` · `menu.press` (same) — row 8 | «تا ساعت …», folded; opened, its box's label, his own time beside what he typed, and its press | Until… · Broker time · {local} your time · Pause | تا ساعت … · ساعت بروکر · {local} به وقت شما · مکث |
| **9** | `menu.field.local` (same) — not in §7 | the box's label on an account bound to no login (his own clock — no broker to name) | Time | ساعت |
| **10** | `menu.shut(end)` (same) — row 9 | under a choice that would pass the trading day's end, shut — `end` «00:00 بروکر» | Past the trading day’s end ({end}) | بعد از پایان روز معاملاتی ({end}) |
| **11** | `menu.fieldError(end)` (same) — row 10 | the box's error: no time, not after now, or not before the day's end | A time after now and before {end} | ساعتی بعد از اکنون و پیش از {end} |
| **12** | `refused.PAUSED` · `DAY_ENDED` · `NOT_PAUSED` (same) — row 11 | the server's refusals, inline in the menu | The day is already paused · The day is ended — no pause needed · The day is not paused | روز همین حالا در مکث است · روز تمام شده — مکث لازم نیست · روز در مکث نیست |
| **13** | `refused.NO_CLOCK` (same) — not in §7 | inline, should MetaTrader's clock be unread at the press (the presses are not drawn without it) | MetaTrader’s clock has not been read today — no pause yet | ساعت متاتریدر امروز هنوز خوانده نشده — فعلاً مکث نمی‌شود |
| **14** | `failed.pause` · `failed.resume` (same) — not in §7 | a press that did not reach the journal: inline in the menu / a toast for the play | The pause was not saved · The pause was not ended | مکث ذخیره نشد · مکث تمام نشد |
| **15** | `state.timed(at)` · `state.open` (same) — row 12 | the written state beside the presses, and «وضعیت روز»'s first fact while folded | Paused until {at} · Paused | مکث تا {at} · مکث |
| **16** | `brokerAt(time)` (same) — §7's note | a broker time, said as such — every `at` above and below («14:30 بروکر») | {time} broker | {time} بروکر |
| **17** | `state.tip(from, at, local)` (same) — row 13 | the state's tooltip | Since {from} · until {at} ({local} your time) | از {from} · تا {at} ({local} به وقت شما) |
| **18** | `early.title(at)` · `early.line(at, left)` (same) — row 14 | the play before a timed pause's end: the one question | Resume before {at}? · You paused until {at} — {left} minutes left. | ادامه پیش از {at}؟ · تا {at} مکث کرده‌اید — {left} دقیقه مانده. |
| **19** | `early.stay` · `early.now` (same) — row 15 | its two presses, «در مکث بمان» first and focused | Stay paused · Resume now | در مکث بمان · همین حالا ادامه |
| **20** | `birth.timed(at)` · `birth.open` (same) — row 16 | every door of a new plan, shut: its tooltip, the form's line, «تکثیر»'s note | The day is paused until {at} — no new plan until then. · The day is paused — no new plan until you resume. | روز تا {at} در مکث است — تا آن وقت پلن تازه ساخته نمی‌شود. · روز در مکث است — تا ادامه ندهید پلن تازه ساخته نمی‌شود. |
| **21** | `birth.kept` (same) — row 17 | the plan form's line, after the sentence | Your text is kept. | متن شما نگه داشته می‌شود. |
| **22** | `stopHint` (`client/features/day-end/locale`) — row 4 | the stop press: named «پایان روز» (§81's word, unchanged), and its tooltip's second line | Asks first | اول می‌پرسد |
| **23** | `consequences.orders(n)` · `consequences.none` (same) — row 19 | the stop's confirm, first line: the count is E-6's own set (`live_orders`) | The journal removes its {n} pending orders from MetaTrader within a few seconds. · The journal has no pending order in MetaTrader now. | ژورنال {n} سفارش معلق خودش را در چند ثانیه از متاتریدر برمی‌دارد. · ژورنال اکنون سفارش معلقی در متاتریدر ندارد. |
| **24** | `consequences.untouched` (same) — row 20 | its second line | Open positions and orders you placed by hand are not touched. | پوزیشن‌های باز و سفارش‌هایی که خودتان گذاشته‌اید دست نمی‌خورند. |
| **25** | `consequences.sends` (same) — row 21 | its third line | No plan can be sent for the rest of the trading day. | تا پایان روز معاملاتی هیچ پلنی فرستاده نمی‌شود. |
| **26** | `consequences.final` (same) — row 22, Q1 = B (his ruling of 2026-11-25 17:27: the stop is final for the day) | its fourth line — §81's «برگرداندن» and its `undo` are removed | This cannot be undone today. | این کار امروز برگشت ندارد. |
| **27** | `consequences.paused` (same) — row 23 | its last line, only while paused | The pause ends with it. | مکث هم با آن تمام می‌شود. |
| **28** | `openedInPause` (`client/features/day-pause/locale`, drawn on the #trade's View) — row 24, ruled | one quiet line on a #trade opened by hand inside a pause | opened during a pause | در مکث باز شد |

- **Rows 3–28 are the plan's §7 at once** (session 2 of PAUSE-1), so he rules on the whole section in one table; the strings of commits
  4b–6 are listed here before they are drawn. Row 2 (§7 row 18) is session 1's. Q1 = B is his ruling: §7 row 22's A line
  («برگرداندن» روز را امروز برمی‌گرداند …) is not built.

## 157. CHART-1 — «چارت»: his levels on the MetaTrader chart, the indicator's own tab, the plan's two more lines (D-1126 …) — **APPROVED** by the owner, 2026-12-03 03:01 — every row as proposed, **except rows 4, 26 and 36 in Claude's recommended words**; **row 37 APPROVED** by the owner, 2026-12-03, as proposed (added by commit 2 after his word of 03:01; his word came with CHART-1's session 2) (shown to him in one table at the start of CHART-1's session 1, `specs\plans\CHART-1_PLAN.md` §7)

English is the source (O4). Latin digits. The numbers are the plan's §7 rows, kept: row 28 (the day-end warning) was cut by
scope-warden, rows 32–35 («سطوح به چارت», its two toasts, «ذخیره به‌صورت #analysis») go with CHART-1D. Where a string will be
built is named; only row 36 is drawn in session 1 (the account's delete confirmation, rule 6, with migration 0089) — the panel's
strings (rows 1–29) are session 3's, the send dialog's (30–31) commit 11's. Chart text stays English ASCII (D-937): `DH <p>`,
`DL <p>`, `<label> CANCEL <p>`, `<label> INVAL <p>`; the prep items' labels in the tab are the indicator's own.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `tabs.plans` · `tabs.levels` · `tabs.indicator` (`client/features/plan-lines/locale`) | «پنل پلن‌ها»'s three tabs (ruled 2026-11-25 17:27) | Plans · Levels · Indicator | پلن‌ها · سطوح · اندیکاتور |
| **2** | `levels.box` (same) | the levels box's label | Levels — type or paste: a price or a range, then its meaning | سطوح — بنویسید یا بچسبانید: یک قیمت یا یک بازه، سپس معنایش |
| **3** | `levels.keys` (same) | under the box | Enter puts them on the chart · Shift+Enter a new line | Enter روی چارت می‌گذارد · Shift+Enter خط تازه |
| **4** | `levels.unread(n)` (same) | the lines the parser could not read, kept in the box | {n} line(s) not read — correct them here, then Enter | {n} خط خوانده نشد — همین‌جا درست کنید، بعد Enter — **his word: Claude's change** (the plan's «درستش کنید» is singular; n is often more than one) |
| **5** | `reason.heading` (same) | under an unread line: a line with no digit | a heading — no price | سرخط — قیمتی ندارد |
| **6** | `reason.noPrice` (same) | … no price where the line starts | no price at the start of the line | اول خط قیمتی نیست |
| **7** | `reason.finer(sym, d)` (same) | … a price finer than the symbol's own scale (refused, never rounded) | finer than {sym}'s {d} decimals | ریزتر از {d} رقم اعشار {sym} |
| **8** | `reason.sameEdges` (same) | … a range whose two edges are one price | the range's two prices are the same | دو قیمت بازه یکی است |
| **9** | `reason.tooMany(max)` (same) | … past the ceiling of what the symbol's file carries | more than {max} levels today for this symbol | امروز برای این نماد بیش از {max} سطح |
| **10** | `levels.onChart(n)` (same) | the list's head | On the chart ({n}) | روی چارت ({n}) |
| **11** | `levels.drawn(n, t, age)` (same) | … what the indicator reports drawn | drawn {n} of {t} · {age} ago | کشیده‌شده {n} از {t} · {age} پیش |
| **12** | `levels.removeAll` · `levels.removeOne(p)` (same) | the head's press · a row's × | Remove all · Remove {p} | برداشتن همه · برداشتن {p} |
| **13** | `levels.removed(n)` · `levels.undo` (same) | the panel's line for 15 s after a removal | {n} level(s) removed · Undo | {n} سطح برداشته شد · واگرد |
| **14** | `levels.keep` · `levels.kept` (same) | a row's keep press and its state (Q1 = A, ruled) | Keep after today · kept | بعد از امروز بماند · ماندگار |
| **15** | `kind.none` · `.resistance` · `.support` · `.zone` · `.note` (same) | a row's kind (its colour and style only) | Level · Resistance · Support · Zone · Note | سطح · مقاومت · حمایت · ناحیه · یادداشت |
| **16** | `levels.empty` (same) | the tab with no level | No level today. Paste your levels here — each line a price or a range and its meaning. | امروز سطحی نیست. سطح‌هایتان را اینجا بچسبانید — هر خط یک قیمت یا بازه و معنایش. |
| **17** | `levels.notSaved` (same) | a write that did not reach the journal | The levels were not saved — they are still in the box. | سطوح ذخیره نشد — هنوز در کادر هست. |
| **18** | `levels.notRunning(t)` (same) | the indicator not seen | HamrahPrep is not seen on this account's charts (last {t}) — your levels are kept and drawn when it runs. | HamrahPrep روی چارت‌های این حساب دیده نمی‌شود (آخرین بار {t}) — سطوح نگه داشته می‌شوند و وقتی اجرا شود کشیده می‌شوند. |
| **19** | `ind.charts` · `ind.row(sym, tf, ver, age)` (same) | «اندیکاتور»: the charts it runs on, one line each | On the charts · {sym} {tf} · {ver} · {age} ago | روی چارت‌ها · {sym} {tf} · {ver} · {age} پیش |
| **20** | `ind.silent(age)` · `ind.stopped(t)` (same) | a chart's line when its status is old / written «stopped» | not answering for {age} · removed {t} | {age} است جواب نمی‌دهد · برداشته شد {t} |
| **21** | `ind.notSeen` (same) | no status file of 1.03 | HamrahPrep 1.03 has not run on this account's charts yet — its switches appear here once it does. | HamrahPrep 1.03 هنوز روی چارت‌های این حساب اجرا نشده — کلیدهایش وقتی اجرا شود اینجا می‌آیند. |
| **22** | `ind.fromInput` · `ind.reset` (same) | a value that is the indicator's input · the press that clears every override | as the indicator's input · Back to the indicator's inputs | طبق ورودی اندیکاتور · برگشت به ورودی‌های اندیکاتور |
| **23** | `ind.sections` (same) | the tab's three groups | What the chart shows · Alert · Colours | روی چارت · هشدار · رنگ‌ها |
| **24** | `item.day_hl` (same) | a switch: today's high and low, live | Today's high and low (live) | سقف و کف امروز (زنده) |
| **25** | `item.plans` · `item.levels` · `item.corner` (same) | three switches | Plans' lines · My levels · Corner label | خطوط پلن‌ها · سطوح من · برچسب گوشه |
| **26** | `item.level_text` (same) | the switch of a level's chart text | Level text on the chart: as typed · price only | متن سطح روی چارت: همان‌طور که نوشتم · فقط قیمت — **his word: Claude's change** (the plan had «همان‌که نوشتم») |
| **27** | `item.alert_near` · `item.alert_atr5` (same) | the alert's switch and its distance | Alert near a prep level · Distance × ATR(14, M5) | هشدار نزدیک سطح پرپ · فاصله × ATR(14, M5) |
| **29** | `ind.notSaved` (same) | a setting that did not reach the journal (§150 row 19's words) | The setting was not saved — it is as it was. | تنظیم ذخیره نشد — همان‌طور که بود ماند. |
| **30** | `send.onChart` (`client/features/plan-executor/locale`) — commit 11 | the send dialog's two checkboxes: the price condition's level, the invalidation | On the chart | روی چارت |
| **31** | `send.invalRow(l)` (same) — commit 11 | a read-only row while the plan has an invalidation | Void after fill: {l} — the order does not carry it | ابطال بعد از پر شدن: {l} — سفارش آن را ندارد |
| **36** | `levels(n)` (`client/features/accounts/locale`) — commit 3 | the account's delete confirmation: his levels go with it (rule 6) — shown only when there is one, as «مکث»'s line beside it | It also deletes {n} chart level(s). | این کار {n} سطح چارت را هم حذف می‌کند. — **his word: Claude's change** (the plan's bare «{n} سطح چارت»; a sentence, as §156 row 1's) |
| **37** | `reason.longLabel(max)` (`client/features/plan-lines/locale`) — **APPROVED** 2026-12-03 as proposed (the string and its pin: session 2's item 00), not in the plan's §7 (found by the parser, CHART-1 commit 2: a meaning longer than the table keeps is never cut, the line stays in the box) | under an unread line whose meaning passes the ceiling | the meaning is longer than {max} characters | معنا بیش از {max} نویسه است |

- Counted for row 36: his levels not removed (`removed_at IS NULL`) — a level he removed is not one he would lose.

## 158. PANEL-2 and CHART-1C — «پنل پلن‌ها» compact, and the new words of the panel's tabs (D-1132 …) — **APPROVED** by the owner, 2026-12-03 — every row as proposed (shown to him in one table in CHART-1's session 3, asked once before its last commit)

English is the source (O4). The head's one chart icon (his Q2 = A of 2026-11-30): its name, and its tooltip's second line by
its state. **Gone with the boxes**: §127's «کپی نشد» (a figure's caption after a refused copy) — a refused copy now shows the
bang in its sign's place, and §127's approved sentence under the list says why; nothing replaces the word.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `lines` (`client/features/plan-pin/locale`) | the head's chart icon: its name, read aloud and the tooltip's first line | Lines on the chart | خط‌های روی چارت |
| **2** | `linesShown` (same) | its tooltip's second line while the switches show | Shown under each plan — press to hide them | زیر هر پلن پیداست — برای پنهان کردن بزنید |
| **3** | `linesHidden` (same) | … while they are put away (the default) | Hidden — press to show them under each plan | پنهان است — برای نشان دادن زیر هر پلن بزنید |
| **4** | `levels.symbol` (`client/features/plan-lines/locale`) — CHART-1 commit 9 | «سطوح»'s symbol picker, shown with two instruments or more (not in the plan's §7) | Symbol | نماد |

## 159. ORDER-END-1 part 2 — an order of a plan that ends without a fill is told: one desktop window with its own sound, one toast on the day's page, and its speaker in «اعلان‌ها» (D-1138) — **APPROVED** by the owner, 2026-12-04 — every row as proposed (shown to him in one table in DESK-NOTIFY-1B, BATCH 5, session 1, asked once before its last commit)

English is the source (O4). The why of each end is the card's own approved words (plan-executor's locale): «منقضی شد»,
«برداشته شد: Bid به {level} رسید» (its « · {time} بروکر» left out — the window and the toast say the time first), «لغو شد:
{reason}» and its reasons («پلن بسته شد», «حد ضرر روزانه», «سقف معاملات روز», «قانون Q1», «بودجهٔ روز», «پایان روز»); the quiet
line «{time} بروکر» is §148 row 4 / §150 row 18; the sides are the plans' own. Latin digits; never money, never a size. Kept,
not reviewed again: «اعلان‌ها» (§150 row 1), the window's × «بستن».

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `orderEnd.label` (`client/features/settings/voices/locale`) | Settings → the account → «اعلان‌ها», the second row's text and its speaker's name | Notice when a plan's order ends unfilled | اعلان پایان سفارش پلن بدون پر شدن |
| **2** | `orderEnd.on` (same) | its tooltip, on | On — a soft sound, and a note in the screen's corner and on the day's page, when a plan's order ends without filling. It closes by itself. | روشن — وقتی سفارش یک پلن بدون پر شدن تمام شود، صدایی آرام و یادداشتی در گوشهٔ صفحه و در صفحهٔ روز؛ خودش بسته می‌شود. |
| **3** | `orderEnd.off` (same) | its tooltip, off | Off — an order's end is only written on its plan. | خاموش — پایان سفارش فقط روی پلنش نوشته می‌شود. |
| **4** | `line` (`shared/live-guard/order-end-words.ts`) | the window's line and the toast's — one per end; a part that is missing is left out with its «·» | {time} · {why} · {symbol} {side} · {ref} | {time} · {why} · {symbol} {side} · {ref} — e.g. «13:10 · برداشته شد: Bid به 3564.50 رسید · XAUUSD خرید · P-CSSP2» |
| **5** | `cancelled` (same), English only | the why of a journal's cancel — the card's English says "Cancel sent: …", which an ended order is past | Cancelled: {reason} | لغو شد: {reason} *(the card's, approved)* |
| **6** | `removedPrice` (same) | the why of a price removal, without the card's time | Removed: the Bid reached {level} | برداشته شد: Bid به {level} رسید *(the card's, approved, less « · {time} بروکر»)* |

## 160. GUARD-BOX-1 — the guard's now as a side box under «سشن‌ها», «وضعیت روز» keeps one faint line (D-1139 … D-1141) — **APPROVED by the owner, 2026-12-04 15:53, every row as proposed** (BATCH 5, session 2; the plan's §6 rows 1–25, shown to him in one table and asked once before the session's last commit)

English is the source (O4). Kept, not reviewed again: the box's title «نگهبان ریسک» (§40), the guard's sentences (§40), the budget's sentence (§42, now the risk line's tooltip), the prop and ceilings lines (§77, §80), «معامله n از max» (§79), PAUSE-1's state line (§156). Figures Latin and isolated; a percentage with a space before its sign; never money on the rail or the faint line. Rows 26–39 (the last read from MetaTrader) are session 3's.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `now.close` (`client/features/live-guard/locale/now-fa.ts`) | the box's fold button (its name and tooltip) | Fold the live guard | جمع کردن نگهبان ریسک |
| **2** | `now.rail(left)` (same) | the folded rail's name, a budget set (`{left}` isolated with `ltrPlain`) | Live guard — {left} of today's risk budget left. Press to open. | نگهبان ریسک — {left} از سقف ریسک امروز باقی است. برای باز کردن بزنید. |
| **3** | `now.railNone` (same) | the folded rail's name, no budget set / not watching | Live guard. Press to open. | نگهبان ریسک. برای باز کردن بزنید. |
| **4** | `now.railUnknown` (same) | the folded rail's name, the risk used unknown («؟» on the rail) | Live guard — today's risk used is unknown. Press to open. | نگهبان ریسک — ریسک مصرف‌شدهٔ امروز نامعلوم است. برای باز کردن بزنید. |
| **5** | `now.left` (same) | the first emphasised line's name | Risk left | ریسک باقی‌مانده *(«باقی‌مانده» §42)* |
| **6** | `now.trades` (same) | the second emphasised line's name («1 از 2») | Trades | معامله *(§79)* |
| **7** | `now.daily` (same) | the third emphasised line's name | Daily drawdown | افت روزانه *(§80)* |
| **8** | `now.total` (same) | the fourth emphasised line's name | Total drawdown | افت کل *(§80)* |
| **9** | `now.of` (same) | between a figure and its limit | of | از |
| **10** | `now.state.near` (same) | a figure's state, in its accessible name and tooltip (with ⚠) | near its limit | نزدیک حد |
| **11** | `now.state.edge` (same) | a figure's state, the same (with the filled alert mark) | at its limit | در لبهٔ حد |
| **12** | `now.state.unknown` (same) | a figure that cannot be told («؟», ⚠) | cannot be told | نامعلوم *(§40)* |
| **13** | `now.limitReached` (same) | the box's first lines — R1's fact, not a stop (§1.6) | The daily loss limit was reached today | سقف ضرر روزانهٔ امروز پر شد |
| **14** | `now.stop.R6(n, max)` (same) | the box's first line, the day stopped by the trades' count | Day stopped — trade {n} of {max} | روز متوقف است — معامله {n} از {max} |
| **15** | `now.stop.R29(mood)` (same) | the same, by the mood gate (his mood's own short name) | Day stopped — mood {mood} | روز متوقف است — حال {mood} |
| **16** | `now.stop.dayEnd` (same) | the same, by his «پایان روز» | Day ended | روز تمام شد *(day-end's)* |
| **17** | `now.faint.left(pct)` (same) | «وضعیت روز»'s faint line, the risk left as the share of today's budget | Risk left {pct} | ریسک باقی‌مانده {pct} |
| **18** | `now.faint.watching(time)` (same) | the faint line, the guard in two words | Watching {time} | زیر نظر {time} |
| **19** | `now.faint.starting` (same) | the same | Starting | در حال شروع |
| **20** | `now.faint.notRunning` (same) | the same (no connector, an old connector, an answer it could not read) | Not running | کار نمی‌کند |
| **21** | `now.faint.waiting` (same) | the same (MetaTrader not running, the broker's clock not measured) | Waiting | منتظر |
| **22** | `now.faint.idle` (same) | the same (MetaTrader on a login no account is linked to) | Idle | بیکار *(§40's word)* |
| **23** | `now.faint.otherAccount` (same) | the same | Other account | حساب دیگر |
| **24** | `now.faint.open` (same) | the faint line's name as a button, while the side column is not drawn | The live guard now — press for all of it | نگهبان ریسک الان — برای دیدن همه بزنید |
| **25** | `now.faint.close` (same) | the open disclosure's fold | Fold | جمع کردن *(§75)* |

Row 4's «؟» is drawn from a key of its own, `now.unknownFigure` («؟»; "?" in English) — on the rail, on a measure whose figure cannot be told, and on the faint line — the mark the approved row names, not a new word (C4, D-1141).

## 161. GUARD-BOX-1 C5 — «آخرین خواندن از متاتریدر», the last read from MetaTrader in a start column before the day (D-1143) — **APPROVED by the owner, 2026-12-04 18:35, every row as proposed** (BATCH 5, session 3; the plan's §6 rows 26–39, row 31 cut with the press; rows 40–41 added in the build; shown to him in one table and asked once before the session's last commit)

English is the source (O4). Kept, not reviewed again: the guard's two words in the box while it reads no account of his (§160 rows 18–23); «#NN» as the feed writes it (§74). Every figure Latin and isolated (`ltr`, D-1139); the time to the second, his clock. No press to read again in this section: its words are GUARD-READ-1's (the plan's §6 last row).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **26** | `title` (`client/features/mt-read/locale/fa.ts`) | the start column's box title; the line's name in the guard's now | Last read from MetaTrader | آخرین خواندن از متاتریدر *(his)* |
| **27** | `ago(seconds)` (same) | the read's age beside its time, under a minute («{s}» isolated) | {s} s ago | {s} ثانیه پیش |
| **28** | `agoMin(minutes)` (same) | the same, a minute and after | {m} min ago | {m} دقیقه پیش |
| **29** | `silent` (same) | the connector, MetaTrader or its route not answering, or an answer it cannot read — in the warning ink | MetaTrader is not answering | متاتریدر جواب نمی‌دهد *(his)* |
| **30** | `lastAnswer(time)` (same) | faint after row 29: the last answer this visit saw | last answer {time} | آخرین پاسخ {time} |
| **32** | `lastChange(time, number, what)` (same) | under the time: the newest of today's position events; in the box a press to its card | Last change {time} · {number} {what} | آخرین تغییر {time} · {number} {what} |
| **33** | `what.fill` (same) | row 32's {what}: a fill | filled | پر شد *(§150)* |
| **34** | `what.partial` (same) | a partial close | part closed | بخشی بسته شد |
| **35** | `what.closed` (same) | a close | closed | بسته شد *(§74)* |
| **36** | `what.sl` (same) | a stop moved | stop moved | حد ضرر جابه‌جا شد |
| **37** | `what.tp` (same) | a target moved | target moved | حد سود جابه‌جا شد |
| **38** | `noChange` (same) | in place of row 32 on a day with no event | No change today | امروز تغییری نبوده |
| **39** | `lastChangeHint` (same) | row 32's and row 38's tooltip: what it covers | Today’s fills, closes and stop or target moves | پر شدن، بستن و جابه‌جایی حد ضرر یا حد سودِ امروز |
| **40** | `what.exit` (same) | a closing deal whose volume is not known — the feed's own «exit», which claims neither a partial nor a close | exit | خروج *(§74's word)* |
| **41** | `stale` (same) | the ⚠'s name beside a read past 20 s, or not seen since the page woke — never colour alone | not current | به‌روز نیست |

Rows 40 and 41 are the build's: the feed has a fifth event the plan's list did not name (row 40, §74's word kept), and the warning mark needs a name (row 41).

## 162. The eye of one account's hidden balance — on «آمار» and in the reconcile dialog (BATCH 5, decision 1 of its report; D-1144)

**APPROVED by the owner 2026-12-04 19:46, both rows as proposed** (asked once, in one table). The month header's own eye
words (journal `header.showBalance` / `header.hideBalance`), reused for the same eye where a page draws one account's money
away from the header: «آمار»'s trades and the reconcile dialog's two balances (`client/features/day-rules/VeilEye.tsx`).

| # | key (day-rules) | where | English | Farsi |
|---|---|---|---|---|
| **1** | `eye.show` | the eye's name and tooltip while the figures are hidden | Show balance | نمایش موجودی |
| **2** | `eye.hide` | its name and tooltip during a look | Hide balance | پنهان کردن موجودی |

## 163. GUARD-READ-1 — «خواندن دوباره», a real read of MetaTrader on his press, and E-6's own "stopped" in the guard's now (D-1147, D-1148) — **APPROVED by the owner, 2026-12-04 23:18, every row as proposed** (GUARD-READ-1, its one session; shown to him in one table and asked once)

English is the source (O4). Every figure Latin and isolated (`ltr`, D-1139); row 4's time to the second, his clock — the read's own moment. Rows 1–5 sit in «آخرین خواندن از متاتریدر» (§161): under the time in the start column's box, after it in the guard's now; in the faint line's tooltip the words alone (no press can be reached there). Rows 6–7 are the guard's now's stop line beside §160's R6, R29 and «روز تمام شد»: E-6's own reading, lent to the status (D-1147) — R9 is no stopped day, so its words say what E-6 does, not "the day stopped".

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `again.press` (`client/features/mt-read/locale/fa.ts`) | the press, ↻ before it | Read again | خواندن دوباره *(his)* |
| **2** | `again.hint` (same) | the press's tooltip: what it reads | Reads everything from MetaTrader again now — positions, orders and today’s deals | همین حالا همه‌چیز را دوباره از متاتریدر می‌خواند — پوزیشن‌ها، سفارش‌ها و معامله‌های امروز |
| **3** | `again.reading` (same) | beside the press, from the press until a later status says its count | Reading… | در حال خواندن… |
| **4** | `again.read(time)` (same) | the same, once read — the read's own moment | Read {time} | خوانده شد {time} |
| **5** | `again.notRead` (same) | the same, past 20 s with no read (still listening), or refused — in the warning ink; never a guessed cause | Not read yet | هنوز خوانده نشد |
| **6** | `now.stop.R1` (`client/features/live-guard/locale/now-fa.ts`) | the guard's now's stop line: E-6's R1 | Day stopped — daily loss limit | روز متوقف است — سقف ضرر روزانه |
| **7** | `now.stop.R9` (same) | the same: E-6 removing the orders whose risk is more than the budget left — no stopped day | Orders being removed — their risk is more than the budget left | سفارش‌ها برداشته می‌شوند — ریسکشان از بودجهٔ باقی‌مانده بیشتر است |

## 164. BATCH 6 session 1 — UX-13A: a closed trade's «خالص» in «فشرده», the tag menu's search, a chart's numbers under the pointer (D-1151, D-1153, D-1154) — **APPROVED by the owner, 2026-12-05 11:36, every row as proposed** (BATCH 6, session 1; shown to him in one table and asked once, before the session's last commit)

English is the source (O4). Every figure Latin and isolated (`ltr`, D-163). Row 1 sits before a closed trade's whole net
in a «فشرده» row, the net with no currency (as a #result's row); rows 2–3 in a card's «…» and both lesson pickers;
rows 4–6 in the box beside a chart's column on «آمار» (and read aloud).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `compactNet` (`client/features/cards/kinds/trade/outcome/locale/fa.ts`) | «فشرده»: before a closed trade's whole net — only once closed whole | Net | خالص *(his ruling's word)* |
| **2** | `search` (`client/features/tags/locale/fa.ts`) | the tag menu's search box: its placeholder and its name | Find a tag | جست‌وجوی برچسب |
| **3** | `noMatch` (same) | under the box when no tag's name holds what is typed | No tag by that name. | برچسبی با این نام نیست. |
| **4** | `pointer.hint` (`client/features/stats/locale/fa.ts`) | after a chart's question, its name for the keyboard (read aloud) | use ← and → to read each point | با ← و → هر نقطه را بخوانید |
| **5** | `pointer.trade(k)` (same) | the box's title on «امید ریاضی در طول زمان»: the trade's number in close order | trade {k} | معاملهٔ {k} |
| **6** | `pointer.unknown` (same) | a line's value where its R is not known — never a money fallback | not known | نامعلوم *(the «R نامعلوم» of the expectancy tile)* |

## 165. DAY-STATS-1 C2 + C3 — «کارنامهٔ روز», a day's own results in the position feed's slot, and its narrow line in «وضعیت روز» (D-1158, D-1159) — **APPROVED AS PROPOSED by the owner 2026-12-05 16:47** (all 30 rows, asked once in one table before the last commit; BATCH 6, session 3; the plan's §6 rows 1–28, every string at once; rows 29–30 added in the build; row 21 reworded by C1's review)

English is the source (O4). Every figure Latin and isolated (`ltr`, D-1157); in an attribute (the rail's name) by `ltrPlain`. A line is pairs (UI_DESIGN_SYSTEM §4): in Farsi the figure comes first where Farsi says it so («11 معامله»), the name first where it reads so («میانگین برد +1.02R»). Not new, not asked: «خرید» / «فروش» (the app's), «در حال خواندن…» and «دوباره» (COMMON). The narrow line in «وضعیت روز» (C3) is built from rows 5, 9 and 10 and the net R — no string of its own. His words: «کارنامهٔ روز», «طبق پلن» (the block of 2026-11-25); «برد», «باخت», «میانگین برد», «میانگین باخت» («آمار»'s §123); «سربه‌سر» (§14); «تا حدی» (HOUG-1's); «پله», «پیرامید» (§43, §69); «جمع کردن» (§75).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `title` (`client/features/day-results/locale/fa.ts`) | the box's title | The day's results | کارنامهٔ روز *(his)* |
| **2** | `close` (same) | the box's fold button (its name and tooltip) | Fold the day's results | جمع کردن کارنامهٔ روز |
| **3** | `rail(r)` (same) | the folded rail's name, every closed trade with an R (`{r}` e.g. −1.42R) | The day's results — net {r}. Press to open. | کارنامهٔ روز — خالص {r}. برای باز کردن بزنید. |
| **4** | `railNone` (same) | the folded rail's name, no closed trade (or the read on its way) | The day's results. Press to open. | کارنامهٔ روز. برای باز کردن بزنید. |
| **5** | `trades(n)` (same) | line 1: the day's #trade cards | Trades {n} | {n} معامله |
| **6** | `ideas(n)` (same) | line 1, only when ideas ≠ trades | Ideas {n} | {n} ایده |
| **7** | `ideasHint` (same) | the ideas' tooltip | The legs of one pyramid are one idea | پله‌های یک پیرامید یک ایده‌اند |
| **8** | `open(n)` (same) | line 1, only when one is still open | Open {n} | {n} باز |
| **9** | `wins(n)` (same) | line 2 (and the narrow line) | Won {n} | {n} برد |
| **10** | `losses(n)` (same) | line 2 (and the narrow line) | Lost {n} | {n} باخت |
| **11** | `flat(n)` (same) | line 2, only when one netted exactly 0 | Breakeven {n} | {n} سربه‌سر |
| **12** | `flatHint` (same) | the breakeven's tooltip | Net exactly 0 | خالص دقیقاً صفر |
| **13** | `net` (same) | line 3's name, before the money and the R | Net | خالص |
| **14** | `rOf(n, of)` (same) | line 3, faint after the R, when not every closed trade has one | R for {n} of {of} | R برای {n} از {of} |
| **15** | `noR` (same) | line 3, when no closed trade has an R | No R | بدون R |
| **16** | `avgWin` (same) | line 4: a winner's mean R | Average win | میانگین برد |
| **17** | `avgLoss` (same) | line 4: a loser's mean R | Average loss | میانگین باخت |
| **18** | `balance` (same) | line 5's name, before start → end | Balance | بالانس |
| **19** | `changeHint` (same) | the change's tooltip («+0.77%») | The day's profit or loss over the balance it started from — deposits and withdrawals are not in it | سود یا زیان روز نسبت به بالانس شروع روز — واریز و برداشت در آن نیست |
| **20** | `againstStart` (same) | line 5 with the balance hidden: the % alone | Against the day's start | نسبت به شروع روز |
| **21** | `movedOtherwise` (same) | one faint line under line 5, when the balance's change differs from the trades' net — **reworded from the plan's «…هم جابه‌جا شد»**: C1's review (NOTE 2) found the difference runs BOTH ways, and an open trade's own costs are among its causes (MINOR 1); «و برداشت» added by C2's review (NOTE 6: a withdrawal moves it too) | The balance's change differs from the trades' net — a close on another day, a result with no trade, a deposit or withdrawal, or an open trade's costs | تغییر بالانس با خالص معامله‌های روز فرق دارد — بستن در روزی دیگر، نتیجهٔ بدون معامله، واریز و برداشت، یا هزینهٔ معاملهٔ باز |
| **22** | `adherence(yes, of)` (same) | line 6, over the closed trades | Per plan {yes} of {of} | طبق پلن {yes} از {of} *(his)* |
| **23** | `partly(n)` (same) | line 6, faint, only when > 0 | Partly {n} | {n} تا حدی |
| **24** | `unanswered(n)` (same) | line 6, faint, only when > 0 — never «نه» | Unanswered {n} | {n} بی‌پاسخ |
| **25** | `best` (same) | line 7's name, the press | Best trade | بهترین معامله |
| **26** | `bestGo(side, time)` (same) | the press's name and tooltip; with no side known, the second form | Go to the {side} trade of {time} · Go to the trade of {time} | رفتن به معاملهٔ {side} {time} · رفتن به معاملهٔ {time} |
| **27** | `none` (same) | the box on a day with no trade | No trade was recorded on this day. | در این روز معامله‌ای ثبت نشد. |
| **28** | `loadError` (same) | the box when its read failed, before «دوباره» | The day's results were not read. | کارنامهٔ روز خوانده نشد. |
| **29** | `railPartial(n, of)` (same) — *added in the build: §2.2's rail label* | the folded rail's name when not every closed trade has an R (no figure drawn) | The day's results — R for {n} of {of}. Press to open. | کارنامهٔ روز — R برای {n} از {of}. برای باز کردن بزنید. |
| **30** | `avgOf(n, of)` (same) — *added in the build: §2.2 line 4's «3 از 5»* | line 4, faint after a side's mean R, when fewer than all its trades have one | {n} of {of} | {n} از {of} |

## 166. BATCH 7 session 1 — «آمار» for an address naming no open account; a live trade's sign (D-1162, D-1165) — **APPROVED by the owner, 2026-12-06 09:50, every row as proposed** (shown to him in one table, asked once, before this session's last commit)

English is the source (O4). Figures Latin and isolated (`ltr`, D-1157). Reused, not new: «بازگشت به حساب‌ها» (`COMMON_WORDS.backToAccounts`, approved).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `unknownAccount` (`client/features/stats/locale/fa.ts`) | «آمار» opened at an address that names none of his open accounts (made in another tab, archived, deleted) — the one quiet line above «بازگشت به حساب‌ها»; no figures | No open account of yours has this address. | هیچ‌یک از حساب‌های باز شما این نشانی را ندارد. |
| **2** | `sign.open` (`client/features/live-trade/locale/sign-fa.ts`) | a #trade's sign in its kind's chip while its position is open in MetaTrader and the read is fresh — its tooltip and its name (UX-13 item 3, D-1165) | Open in MetaTrader — last read {time} | در متاتریدر باز است — آخرین خواندن {time} |
| **3** | `sign.unknown` | the same chip while its state cannot be told (no fresh read, another account, a read without its ticket); without `— last read {time}` when there is no read of this account to name | Its state in MetaTrader is not known now — last read {time} | وضعیتش در متاتریدر الان نامعلوم است — آخرین خواندن {time} |
| **4** | `sign.silent` | the same, while MetaTrader is not answering («متاتریدر جواب نمی‌دهد», §161's) | MetaTrader is not answering — its state is not known | متاتریدر جواب نمی‌دهد — وضعیتش نامعلوم است |

## 167. CLOCK-1 — the day's clock in the start column, and AMENDMENT A's local ⇄ broker converter (D-1167 …) — **APPROVED by the owner, 2026-12-06 ~12:32, every row as proposed** (all 16 rows — 1–8 with 1b, the converter's 9–15 — shown to him in one table, asked once, before this session's last commit; BATCH 7, session 2)

English is the source (O4). Figures, times, offsets and days Latin and isolated (`ltr` on screen, `ltrPlain` in an attribute, D-1139). The broker's word is the account's own field (C14); his zone's word is §87's (`LOCAL_CLOCK_WORDS.zone`: «تهران» / «محلی»), and the local line under the face is §87's `tip` («11:39:37 تهران»), reused. «ساعت شبیه‌ساز» takes SIM's bar word (§83).

| # | key (`client/features/day-clock/locale/fa.ts`) | where | English | Farsi |
|---|---|---|---|---|
| **1** | `caption.broker(broker)` | under the clock's face: whose time it shows — the broker's, its offset measured on today's broker day | {broker} time | ساعت {broker} |
| **1b** | `caption.stored(broker, day)` | the same, while the offset was measured on another broker day (after a weekend, before today's first read) — never shown as "now" with no sign | {broker} time · measured {day} | ساعت {broker} · اندازه‌گیری {day} |
| **2** | `caption.local(zone)` | the same, where no broker clock can be read (no login, an unmeasured login, a failed read) — his own clock | {zone} time | ساعت {zone} |
| **3** | `caption.played` | the same, on the simulator's page — the played clock | Simulator time | ساعت شبیه‌ساز |
| **4** | `face.analogue` · `face.led` | the two faces, named in the press's name (C3b) | analogue · LED | عقربه‌ای · دیجیتال |
| **5** | `name(caption, time, face)` | the clock's accessible name: whose time, the time to the minute, and what a press does | {caption} {time}. Press for the {face} face. | {caption} {time}. برای ساعت {face} بزنید. |
| **6** | `hint.measured(offset, day)` | the clock's tooltip: the offset and the BROKER day it was measured on | Broker offset {+02:00}, measured on broker day {2026-11-26} | اختلاف ساعت بروکر {+02:00}، اندازه‌گیری روز بروکر {2026-11-26} |
| **7** | `hint.local` | the tooltip, for every "your own clock" case (one line, scope-warden's cut 5) | The broker's time is not known here — your own clock is shown. | ساعت بروکر اینجا معلوم نیست — ساعت خودتان نشان داده می‌شود. |
| **8** | `hint.played` | the tooltip on the simulator's page — never a measured day (the simulator's veil, D-759) | The simulator's played moment. | لحظهٔ بازی‌شدهٔ شبیه‌ساز. |
| **9** | `converter.name` | AMENDMENT A (D-1169): the converter's two fields, named as a group for a reader (not drawn) | Local ⇄ broker time | ساعت محلی ⇄ ساعت بروکر |
| **10** | `converter.local` | the word over the field of his own clock (his ruled word, 2026-11-30) | Local | محلی |
| **11** | `converter.broker` | the word over the field of the broker's clock (his ruled word) | Broker | بروکر |
| **12** | `converter.nextDay` | under the converted time, when it falls on the calendar day after the typed one (his ruled word) | next day | روز بعد |
| **13** | `converter.previousDay` | the same, the day before (his ruled word) | previous day | روز قبل |
| **14** | `converter.clear` | the ×'s name and tooltip: both fields emptied (no shared «clear» word exists — the filter's «پاک کردن فیلتر» is its own) | Clear | پاک کردن |
| **15** | `converter.unknown` | under the fields where no offset is known (the face shows his own clock): nothing is converted, never guessed | The broker's offset is not known here — nothing is converted. | اختلاف ساعت بروکر اینجا معلوم نیست — چیزی تبدیل نمی‌شود. |

The converter's stale mark is row 1b's `measured` («اندازه‌گیری {day}»), the face's own words.

## 168. BATCH 7 session 3 — «تکمیل داده‌ها» and Settings for an address naming none of his accounts; the small window's folded day and time (D-1171 …) — **APPROVED, both rows as proposed, 2026-12-06 14:27** (shown to him in ONE table, asked once, before this session's last commit; applied in that commit, SEARCH-1 commit 2)

English is the source (O4). Figures Latin and isolated. Reused, not new: «بازگشت به حساب‌ها» (`COMMON_WORDS.backToAccounts`, approved); «هیچ‌یک از حساب‌های باز شما این نشانی را ندارد.» (§166 row 1, approved) — «تکمیل داده‌ها» draws open accounts only, as «آمار», and says it in «آمار»'s line.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `unknownAccount` (`client/features/settings/locale/fa.ts`) | Settings opened at an address naming NONE of his accounts — the one quiet line above «بازگشت به حساب‌ها», in a category whose blocks are one account's, in place of the account picker. Not «آمار»'s line: Settings lists his archived accounts too, so "open" would not be true here (D-1171) | No account of yours has this address. | هیچ‌یک از حساب‌های شما این نشانی را ندارد. |
| **2** | `when.change` (`client/features/cards/locale/fa.ts`) | in a small window (under 900 × 800), the press at the end of a #note's or an #analysis' folded day-and-time line («روز · زمان وقوع · ساعت» as labelled values): opens the boxes in place (UX-13 plan §6 row 6; D-1172) | Change the day and time | تغییر روز و ساعت |

## 169. SEARCH-1 — «جست‌وجو», one search for the journal: the page, the magnifier, Ctrl+K and the landing on a card (D-1177 …) — **APPROVED by the owner, 2026-12-07 ~12:08, all 18 rows as proposed** (shown to him in ONE table, asked once, before the commit that carries them — SEARCH-1 commit 3 carries rows 1–15, 17, 18; commit 4 row 16; BATCH 8, session 1)

English is the source (O4). Figures Latin and isolated (`<bdi dir="ltr">`); his words in «…» isolated by their own direction. Copied, not imported (a word is no cross-feature edge), from what is already approved: row 9's «درس‌ها» (MENTOR-1A), «مرور روز» (the day review), «فهرست انتظار» (the waiting list's title), «پلی‌ها» (§124); row 11's «کنارگذاشته» (ruled 2026-10-12); row 12's «پیش‌نویس» and «بایگانی» (the lessons' own statuses); row 18's «روز بازی» (SIM-3d, ruled). The card kinds' headings are the registry's own names, not new words. Rows 1–17 are the plan's §7; row 10 says «اول» where the plan said «تازه‌تر» (tasks keep the box's order and plays go by name, so "newest" would not be true of every group — D-1175's review); row 18 is added by the build.

| # | key (`client/features/search/locale/`, but 16) | where | English | Farsi |
|---|---|---|---|---|
| **1** | `open` | the magnifier's name and tooltip, first in the top bar's end slot; the page's bar with no account | Search | جست‌وجو |
| **2** | ~~`openHint`~~ → `SEARCH_CHORD_KEYS` (`client/features/cards/keymap.ts`) | the tooltip's second line — approved as «Ctrl+K»; drawn as the key caps in a `<kbd>`, not a word of the pair (`parity.test.ts` refuses an English word in a Farsi file; a key is not one — moved before commit 3 was made, the text unchanged) | Ctrl+K | Ctrl+K |
| **3** | `title(account)` | the page's bar | Search · {account} | جست‌وجو · {account} |
| **4** | `field` | the field's name and placeholder | Words, #tag or a reference | کلمه، #برچسب یا شناسه |
| **5** | `keys` | the faint line under the field | ↑↓ move · Enter open · Esc back | ↑↓ جابه‌جایی · Enter باز کردن · Esc بازگشت |
| **6** | `tooShort` | fewer than 2 letters typed | Type at least 2 letters. | دست‌کم 2 حرف بنویسید. |
| **7** | `count(n)` | the status line (every group's total) | {n} found | {n} نتیجه |
| **8** | `none(q)` | nothing found (UX rule 8: what next) | Nothing found for «{q}». Try fewer words or another spelling. | برای «{q}» چیزی پیدا نشد. کلمه‌های کمتر یا املای دیگری را امتحان کنید. |
| **9** | `group.lesson` / `.review` / `.wait` / `.play` | the group headings beside the card kinds' own names — approved words, copied | Lessons · Day reviews · Waiting list · Plays | درس‌ها · مرور روز · فهرست انتظار · پلی‌ها |
| **10** | `capped(shown, total)` | under a group past 30 | The first {shown} of {total} — add a word to narrow it. | {shown} تای اول از {total} — با یک کلمهٔ دیگر محدودترش کنید. |
| **11** | `retired` | a retired play's row — approved, copied | retired | کنارگذاشته |
| **12** | `states.DRAFT` / `.ARCHIVED` | a lesson's row when not active — approved, copied | draft · archived | پیش‌نویس · بایگانی |
| **13** | `noAccount` | no account known | Choose an account first — the search reads one account's cards. | اول یک حساب را انتخاب کنید — جست‌وجو کارت‌های یک حساب را می‌خواند. |
| **14** | `failed(reason)` | the read failed (inline) | Search failed: {reason} | جست‌وجو انجام نشد: {reason} |
| **15** | `veiled` | in the simulator with the dates hidden, under the field | In the simulator with hidden dates, only the played day is searched. | در شبیه‌ساز با تاریخ‌های پنهان، فقط روزِ بازی جست‌وجو می‌شود. |
| **16** | `cardGone` (`client/features/settled-link/locale/`, commit 4) | the toast when a landed card is no longer on its day | That card is no longer on this day. | آن کارت دیگر در این روز نیست. |
| **17** | `results` | the results' accessible name (read aloud) | Results | نتیجه‌ها |
| **18** | `playedDay` | a row's date under the simulator's veil — the SIM's ruled word, copied (added in the build) | Played day | روز بازی |

## 170. FEED-MOVE-1 — a card moved in its day's list: the mark, the strip, the two presses of «…» and the refusals (D-1184 …) — **APPROVED by the owner, 2026-12-14 19:54, all 11 rows as proposed; row 11 = «بازگردانی»** (the plan's §7, in his chat line that opened the session; commit 5 carries rows 3–11, commit 6 rows 1 and 2)

English is the source (O4). Figures Latin and isolated. Reused, not new: the strip's «بستن» and the generic «ذخیره نشد» (§110, approved) — a refusal with no row here, and a write the server did not answer, say the second.

| # | key (`client/features/feed-move/locale/`, but 11) | where | English | Farsi |
|---|---|---|---|---|
| **1** | `up` | the card's «…», after «زیر کارتی قدیمی‌تر» | One row up | یک ردیف بالاتر |
| **2** | `down` | the same | One row down | یک ردیف پایین‌تر |
| **3** | `mark` | the mark's tooltip and its name, beside the time of a card he moved | Moved by you — not in time order | جابه‌جا کرده‌اید — خارج از ترتیب زمان |
| **4** | `moved(s)` | the strip, fifteen seconds | Moved · {s} s | جابه‌جا شد · {s} ثانیه |
| **5** | `undone` | the toast after the undo | Back where it was | به جای قبلی برگشت |
| **6** | `refused.NESTED` | «…» note; the toast if it was drawn under another meanwhile | Detach it first, then move it. | اول از کارت مادر جدایش کنید، بعد جابه‌جا کنید. |
| **7** | `refused.HOLDS_RECORD` | «…» note, and the toast | A trade or a result hangs under this card — detach it first, then move this one. | زیر این کارت معامله یا نتیجه است — اول آن را جدا کنید، بعد این را جابه‌جا کنید. |
| **8** | `refused.FILTERED` | «…» note | A filter is on — clear it to move a card. | فیلتر روشن است — برای جابه‌جایی پاکش کنید. |
| **9** | `refused.DAY_CHANGED` | the toast: the two cards are not neighbours any more | The day changed meanwhile — look again, then move it. | روز در این فاصله عوض شد — دوباره نگاه کنید و جابه‌جا کنید. |
| **10** | `refused.NO_ROOM` | the toast: some fifty drops into one spot | No room left in this exact spot — drop it one row away first. | در همین نقطه جا نمانده — اول یک ردیف آن‌طرف‌تر بگذارید. |
| **11** | `undo` (`client/features/attach/locale/`, the detach's own) | the strip's button, the same word for both | Undo | بازگردانی |

## 171. SETUP-BULK-1 session 1 — «پلی پس از بستن» on «آمار» (D-1188) — **APPROVED by the owner, 2026-12-15 11:00, rows 23–24 as built, with Q2 = A (the second table)** — PROPOSED before that (the plan's §7 rows 23 and 24, shown to the owner in chat on 2026-12-14 with Q2, the look; no line of his was pasted under the session's prompt, so they are built as proposed and repeated in its report; BATCH 9, session 2)

English is the source (O4). Figures Latin and isolated. «پلی» is his ruled word for a play (§124), «بستن» the close of a trade as the cards say it. The rest of the plan's §7 (rows 1–22b) is the dialog of the bulk change — session 2's, shown to him there.

| # | key (`client/features/stats/locale/`) | where | English | Farsi |
|---|---|---|---|---|
| **23a** | `plays.afterClose.title` | «آمار», under the per-play table, only when a trade's play was named after its close: the second table's heading | Play named after the close | پلی پس از بستن |
| **23b** | `plays.afterClose.hint` | the one line under that heading | These trades got their play after they closed — not evidence the play was chosen before the trade. | پلی این معامله‌ها بعد از بسته شدن تعیین شد — شاهدِ انتخابِ پیش از معامله نیستند. |
| **24a** | `key.AFTER_CLOSE` | the same trades' one cell of the play dimension, in «چه چیزی کار می‌کند», «چه چیزی هزینه داشت» and the small samples | Play named after the close | پلی پس از بستن |
| **24b** | `trades.afterClose` | the trade table, quiet, beside the play of such a trade | after the close | پس از بستن |

## 172. SETUP-BULK-1 session 2 — «تغییر گروهی پلی», the dialog on «آمار» (D-1190) — **PROPOSED** (the plan's §7 rows 1–22b; no line of the owner's was pasted under the session's prompt, so they are built as proposed, with Q1 = the press on «آمار» and row 19 = «واگرد», and repeated in its report; BATCH 9, session 3)

English is the source (O4). Every figure and code Latin and isolated; an account's and a play's name in their own direction. His own words: «پلی» (§124), «تغییر گروهی پلی» (the title), «واگرد» (§154). «پایه» for a leg is §69's, «سطل» the bin's. Reused, not new: «بستن», and row 15 from «تکثیر». The English says one thing in the singular (“1 card moves to …”).

| # | key (`client/features/play-bulk/locale/`) | where | English | Farsi |
|---|---|---|---|---|
| **1** | `open` | «آمار», beside the per-play table’s heading | Change play in bulk… | تغییر گروهی پلی… |
| **2** | `title` | the dialog’s title — his words | Change the play of many cards | تغییر گروهی پلی |
| **3** | `account(name)` | the dialog’s first line | Account: {name} | حساب: {name} |
| **4a** | `refs` | the field | Card codes | کدهای کارت |
| **4b** | `refsNote(n)` | its note | Anything that is not a card code is ignored — {n} codes read. | هر چیزی جز کد کارت نادیده گرفته می‌شود — {n} کد خوانده شد. |
| **5** | `ignored(list)` | under the field, only when something has a code’s shape and is none | Not a card code, ignored: {list} | کد کارت نیست، نادیده گرفته شد: {list} |
| **6a** | `target` | the chips’ label | Move to play | پلی مقصد |
| **6b** | `pickTarget` | beside the press, with no play pressed | Choose the play to move them to | پلی مقصد را انتخاب کنید |
| **7a** | `preview` | the preview’s heading | Preview | پیش‌نمایش |
| **7b** | `summary.codes(read, found)` | its first line | {read} codes · {found} found | {read} کد · {found} پیدا شد |
| **7c** | `summary.moves(n, play, trades, plans)` | the same line, once a play is pressed | {n} cards move to {play} ({trades} trades, {plans} plans) | {n} کارت به {play} می‌رود ({trades} معامله، {plans} پلن) |
| **8** | `afterClose(n)` | a note in the preview | {n} closed trades will read “play named after the close” — counted apart in Statistics. | {n} معاملهٔ بسته «پلی پس از بستن» خوانده می‌شوند — «آمار» آن‌ها را جدا می‌شمارد. |
| **9** | `olderThan(play, day, n)` | a note in the preview | {play} was made on {day}; {n} cards are older than it. | {play} در {day} ساخته شد؛ {n} کارت از آن قدیمی‌ترند. |
| **10** | `offList(play)` | a ⚠ note, only when the account keeps a plays list and the play is not on it | {play} is not on this account’s plays — each moved trade will read “play off the list”. | {play} در فهرست پلی‌های این حساب نیست — هر معاملهٔ منتقل‌شده «پلی خارج از فهرست» خوانده می‌شود. |
| **11** | `head.pulled / unchanged / already / changing` | the lists’ headings | Pulled in ({n}) · Not changed ({n}) · Already on {play} ({n}) · Will change ({n}) | همراه آمده ({n}) · تغییر نمی‌کنند ({n}) · از قبل در {play} ({n}) · تغییر می‌کنند ({n}) |
| **12a** | `why.plan / trade` | under a card that came along | the plan of {ref} · a trade of {ref} | پلن {ref} · معاملهٔ {ref} |
| **12b** | `why.leg / legFollows` | the same, a leg; the second only when it names no play of its own | leg {k} of {ref}’s position · leg {k} of {ref}’s position — follows leg 1 | پایهٔ {k} پوزیشن {ref} · پایهٔ {k} پوزیشن {ref} — از پایهٔ 1 پیروی می‌کند |
| **13a** | `reason.NOT_FOUND` | a card that stays | No card has this code | کارتی با این کد نیست |
| **13b** | `reason.OTHER_ACCOUNT(name)` | the same | A card of {name} — only this account’s cards change | کارتِ حساب {name} — فقط کارت‌های این حساب عوض می‌شوند |
| **13c** | `reason.BINNED` | the same | In the bin | در سطل |
| **13d** | `reason.BINNED_MEMBER(ref)` | the same; reworded in the build: a card in the bin with NO play holds its group too (D-1189), and the plan’s «with a play of its own» would be untrue of it | {ref} is in the bin and would come back without this play — restore it or delete it for good first | {ref} در سطل است و بدون این پلی برمی‌گردد — اول آن را برگردانید یا برای همیشه پاک کنید |
| **13e** | `reason.NO_PLAY(kind)` | the same | {kind} carries no play | {kind} پلی ندارد |
| **13f** | `reason.RETIRED(play)` | beside the press | {play} is retired — choose a play you still trade | {play} کنار گذاشته شده — پلی‌ای را انتخاب کنید که هنوز معامله می‌کنید |
| **14a** | `reason.OPEN` | a card that stays | Still open — change it on its card | هنوز باز است — روی خود کارت عوض کنید |
| **14b** | `reason.NO_TRADE` | the same | A plan with no trade — change it on its card | پلنی بدون معامله — روی خود کارت عوض کنید |
| **14c** | `reason.CHECKLIST(play)` | the same | Holds the answers of {play}’s checklist — change it on its card | پاسخ‌های چک‌لیست {play} را دارد — روی خود کارت عوض کنید |
| **14d** | `reason.GROUP(ref)` | the same | Moves only with {ref}, which does not change | فقط همراه {ref} عوض می‌شود، که عوض نمی‌شود |
| **14e** | `reason.TWIN` | the same | The mechanical player’s card | کارتِ بازیکن مکانیکی |
| **14f** | `reason.TOO_MANY(max)` | beside the press | At most {max} cards in one change | در هر تغییر حداکثر {max} کارت |
| **14g** | `reason.SIM` | beside the press | Not in the simulator — its clock can go back | در شبیه‌ساز نه — ساعتش به عقب برمی‌گردد |
| **15** | `why.orders` of §154 row 11, approved — the same key, not a copy | a card that stays | An order of this plan is in MetaTrader, or may be | سفارشی از این پلن در متاتریدر هست، یا شاید باشد |
| **16** | `confirm(n)` | the one primary | Change the play of {n} cards | تغییر پلی {n} کارت |
| **17** | `stale` | beside the press, after a refusal | Something changed since the preview — look again. | از پیش‌نمایش تا حالا چیزی عوض شد — دوباره ببینید. |
| **18a** | `done(n, play)` | the toast | The play of {n} cards is now {play} | پلی {n} کارت به {play} تغییر کرد |
| **18b** | `saveError` | the toast when it failed; the card’s code after it when one card refused | The plays were not changed | پلی‌ها عوض نشدند |
| **19** | `undo` | the toast’s action and the last change’s press | Undo | واگرد |
| **20** | `last(when, n, play)` | the dialog’s second line | Last bulk change: {when} · {n} cards to {play} | آخرین تغییر گروهی: {when} · {n} کارت به {play} |
| **21a** | `undone(n)` | that line, and the toast, after the undo | The last bulk change was taken back ({n} cards) | آخرین تغییر گروهی برگردانده شد ({n} کارت) |
| **21b** | `undoError` | the toast when it failed | The change was not taken back | تغییر برگردانده نشد |
| **22a** | `held.CHANGED(list)` | in place of «واگرد»; the toast | Cannot be undone — the play of these cards changed since: {list} | واگرد نمی‌شود — پلی این کارت‌ها از آن پس عوض شده: {list} |
| **22b** | `held.BINNED(list)` | the same | Cannot be undone — in the bin: {list} | واگرد نمی‌شود — در سطل‌اند: {list} |
| **22c** | `held.CHECKLIST(list)` | the same | Cannot be undone — these hold checklist answers now; clear them first: {list} | واگرد نمی‌شود — این کارت‌ها حالا پاسخ چک‌لیست دارند؛ اول پاکشان کنید: {list} |
| **22d** | `joined(list)` | the toast after the undo, when a card joined since | These joined the change’s cards afterwards and keep the new play: {list} | این کارت‌ها پس از تغییر به گروه پیوستند و پلی تازه را نگه داشتند: {list} |
| **25a** | `form.newVersionMoved` (`client/features/settings/locale/`) — new in the build | Settings, a play’s form: over the form, when the play’s cards were all taken off it by a bulk change (it stays in use for the undo, D-1189) | A bulk change of plays took its cards off {title}, so it stays as it is. Your change is saved as a new version: give it its own version label. | یک تغییر گروهی پلی، کارت‌ها را از {title} برده است، پس همان‌طور که هست می‌ماند. تغییر شما به‌صورت ورژن تازه ذخیره می‌شود: برای آن ورژنِ خودش را بنویسید. |
| **25b** | `form.renamesMoved` (the same) — new in the build | the same form, when only its name or label was changed | A bulk change of plays took its cards off this version, so its name and its version label cannot be changed. Its description can. | یک تغییر گروهی پلی، کارت‌ها را از این ورژن برده است، پس نام و ورژنش عوض نمی‌شود. توضیحش را می‌توان عوض کرد. |

## 173. SCAN-1 — «تصویر بازار», the market snapshot: its name among «افزونه‌ها», its switch in «حساب» and the consent line (D-1192, D-1195) — **ALL APPROVED by the owner: row 4 on 2026-12-15 12:45; rows 1, 2, 3 (the consent line, version 1) and 5 on 2026-12-15 15:10, as the plan's §11 has them** (shown to him whole in one table; recorded by BATCH 10's second and third sessions). Built: row 4 in commit 2, rows 1–3 and 5 in commit 5 (BATCH 10, session 3)

English is the source (O4). «تصویر بازار» is the plan's word for the snapshot, the same in the area's list and in the switch's block. **Row 1 is built as row 4's key** (`areas.scan.name`, «افزونه‌ها»' words): the same words, one string — Settings' search finds the block by the words it shows, and its registry may not reach the module's own locale (the import ratchet's cap, D-1195). **Row 3 is the consent line, version 1**: its English and its Farsi are pinned by a digest (`client/features/scan/consent-line.test.ts`), compared to this table's text before pinning — a change of either is a new consent version, and every account's switch then shows off until he presses it again. The English takes the house's typographic apostrophes. Row 5 replaces §140's `intro` (APPROVED 2026-11-21).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `areas.scan.name` (`client/features/modules/locale/` — row 4's) | Settings → «حساب», the switch's block: its legend | Market snapshot | تصویر بازار |
| **2** | `switch` (`client/features/scan/locale/`) | the switch's own words, beside the box — its accessible name | Write a market snapshot for this account | نوشتن تصویر بازار برای این حساب |
| **3** | `line(folder)` (`client/features/scan/locale/`) — **the consent line, version 1** | under the switch; the folder isolated left to right | Once a minute while MetaTrader is on this account, writes its login, balance, equity and risk, its open plans and positions with their plays, today’s trades, the day’s levels, signals, calls, stop or pause and news, and M1 bars to {folder}, for any program you choose to read. No card text, picture or key. Off: its files are marked ended, never deleted. | هر دقیقه، تا وقتی متاتریدر روی این حساب است، شمارهٔ حساب، موجودی، اکوئیتی و ریسک، پلن‌ها و پوزیشن‌های باز با پلی‌هایشان، معامله‌های امروز، سطح‌ها، سیگنال‌ها، تشخیص‌های روز، مکث یا پایان روز و اخبار، و کندل‌های M1 را در {folder} می‌نویسد تا هر برنامه‌ای که شما بخواهید بخواند. بدون متن کارت، تصویر یا کلید. خاموش: فایل‌هایش «پایان‌یافته» علامت می‌خورند و پاک نمی‌شوند. |
| **4** | `areas.scan.name` (`client/features/modules/locale/`) | Settings → «افزونه‌ها», the area's row | Market snapshot | تصویر بازار |
| **5** | `intro` (`client/features/modules/locale/` — replaces §140's) | «افزونه‌ها», over the table | Every part of the app: what it contacts outside this computer, the program it needs, and the version the journal sees. Market snapshot is switched on per account in Settings → Account; every other part is part of the core. | همهٔ بخش‌های اپ: با چه چیزی بیرون از این رایانه تماس می‌گیرد، به چه برنامه‌ای نیاز دارد و نسخه‌ای که ژورنال می‌بیند. «تصویر بازار» برای هر حساب در تنظیمات ← حساب روشن می‌شود؛ بقیهٔ بخش‌ها جزء هستهٔ اپ‌اند. |

## 174. SCAN-1 commit 5 — the switch's two refusals (D-1195) — **APPROVED by the owner, 2026-12-15 17:00, both rows as built** (recorded by BATCH 10's fourth session) — PROPOSED before that (no line of the owner's was pasted under the session's prompt to word them; built as proposed and shown to him in the session's report; BATCH 10, session 3)

English is the source (O4). Said under the switch of «تصویر بازار» (`client/features/scan/locale/`, `refused`), `role="alert"`, after an ON press the journal refused; row 2 is also the line's place whenever no folder may be written to (the box then cannot be ticked) — one sentence, never twice. The block's other two sentences are approved ones, reused: the Settings blocks' load error and §150 row 19's save error — which is also what a refused CONSENT_VERSION says (a line on this screen older than the journal's), with the switch read again (scope-warden cut a sentence of its own).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `refused.FOLDER` | an ON press refused because the folder changed since the page read it — the switch is read again, and its line names the new folder | The folder has changed — the line now names the new one. Read it, then switch on again. | پوشه تغییر کرده — متن حالا پوشهٔ تازه را نام می‌برد. آن را بخوانید و دوباره روشن کنید. |
| **2** | `refused.NO_FOLDER` | an ON press refused because no folder may be written to — and, in place of the line, whenever that is so | There is no folder the snapshot may be written to now, so it cannot be switched on. | اکنون پوشه‌ای نیست که تصویر بازار در آن نوشته شود، پس روشن نمی‌شود. |

## 175. UX-14 — the week's small display corrections (D-1198 … D-1200) — **row 1 APPROVED by the owner, 2026-12-07 15:45** (UX-14 item 1, Q2 = A: his own letters, one in Farsi and two in English — final, not asked again); **row 2 APPROVED by the owner** (UX-14 item 4, recorded with its default by the SIZE RULE on 2026-12-14 19:35 — shown to him in BATCH 10's report; approved in GATE 2's brief of 2026-12-16: "FARSI §175 row 2 is approved"); built in BATCH 10, session 4

English is the source (O4). The month strip's cells say their weekday; the date — Gregorian and Jalali — stays in each cell's tooltip and accessible name (§1, §68). The Farsi takes one letter a day, the English two; the keys are `getUTCDay()`'s words, as the simulator's own `weekdays` (§83).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| **1** | `days.weekdays` (`client/features/journal/locale/`) | the month strip, each cell's own text — Sunday to Saturday | Su · Mo · Tu · We · Th · Fr · Sa | ی · د · س · چ · پ · ج · ش |
| 2 | `lessonGone` (`client/features/lessons/locale/`) | «درس‌ها», a toast once, when a search's address names a lesson the library no longer holds — as §169 row 16's card | That lesson is no longer in the list. | آن درس دیگر در فهرست نیست. |

## 176. COL-HIDE-1 — the day page's three columns, hidden and shown (D-1206) — **APPROVED by the owner, 2026-12-17 03:40** (shown to him in GATE 2 session 1's report; recorded in the queue by GATE 2 session 2); built in GATE 2, session 1

English is the source (O4). Each of the day page's three columns — the clock before the day, the day, the side column after it — has one control at its head that hides it; a hidden column leaves a strip with the press that brings it back, named for the column. Rows 1 and 2's sentences are the brief's own (his words of 2026-12-15 17:00 asked for the columns to hide; the brief wrote both lines in both languages). Rows 3–5 are proposed: no word for these areas was approved before — «ساعت» and «روز» are the clock's and the day's plain names; «کناری» names the column by its place, as his screenshot marked it, because its boxes have no one name. They stand inside row 2: «نمایش ستون ساعت», «نمایش ستون روز», «نمایش ستون کناری».

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `hide` (`client/features/side-column/locale/`) | a shown column's control, at its head — its name and tooltip; disabled on the last column he left shown | Hide this column | پنهان کردن این ستون |
| 2 | `show` | a hidden column's strip — its press's name and tooltip, `{name}` one of rows 3–5 | Show the {name} column | نمایش ستون {name} |
| 3 | `names.clock` | the column before the day: the clock, the last read from MetaTrader, the time converter | clock | ساعت |
| 4 | `names.day` | the day: its header and its cards | day | روز |
| 5 | `names.side` | the column after the day: the sessions, the guard, the wait list and the rest | side | کناری |

## 177. RISK-FRAME-1 — his risk frame per symbol (D-1207) — **rows 1–9, 21 and 22 APPROVED by the owner, 2026-12-17 03:40** (the plan's §7 rows, shown to him in one table, approved as proposed; recorded in the queue by GATE 2 session 2); **row 6a APPROVED by the owner, 2026-12-17 22:35, as proposed** (the plan named none; shown in GATE 2 session 2's report; recorded in the queue by GATE 2 session 3); rows 10–20 are §178's; built in GATE 2, session 2

English is the source (O4). Rows 1–6 and 6a are said by Settings → «حساب» → «ریسک هر نماد» (`client/features/settings/symbol-risk/locale/`): a row per instrument of the account, the symbol left to right (`<bdi dir="ltr">`), each over its two boxes. Rows 2 and 3 take the settings' own percent sign, «(%)», as §7's convention asks (the account's «حداکثر ریسک هر معامله (%)»). Every figure is `ltr`-isolated (D-163); numerals stay Latin. The block's load error is the Settings blocks' own, approved; an account with no instrument says the one root-cause line (§99, TERM-1 item 4), no words of its own. Rows 7–9, 21 and 22 are added below as their commits build them.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `title` | the block's title, in «حساب» after the prop rules | Risk per symbol | ریسک هر نماد |
| 2 | `perTrade` | each row's first box; its placeholder is the account's limit, or empty | Risk per trade (%) | ریسک هر معامله (%) |
| 3 | `dayCap` | each row's second box; its placeholder «—» | Daily loss cap (%) | سقف ضرر روزانه (%) |
| 4 | `hint` | the title's (i) | Empty uses the account's limit. Measured to the stop, as a plan's risk %. The plan form starts at it; R4 and the send judge by it; the day cap stops new sends on the symbol. | خالی یعنی سقف حساب. تا حد ضرر سنجیده می‌شود، مثل ٪ ریسک پلن. فرم پلن از آن شروع می‌کند؛ R4 و ارسال با آن می‌سنجند؛ سقف روزانه ارسال تازه روی این نماد را می‌بندد. |
| 5 | `aboveAccount` | under a risk box above the account's limit, a caution (the row still saves), `{cap}` the account's limit with its sign | Above the account's {cap} — the account's applies | بیشتر از سقف حساب ({cap}) — سقف حساب اجرا می‌شود |
| 6 | `aboveCap` | under a risk box above its row's day cap, `role="alert"`; the category's «ذخیره» waits | Risk per trade is above the day cap | ریسک هر معامله از سقف روزانه بیشتر است |
| 6a | `invalid` | under a box that is not a percentage from 0.01 to 100.00, `role="alert"`; the category's «ذخیره» waits — **APPROVED 2026-12-17 22:35** | Enter a percentage from 0.01 to 100.00, like 1.00 — or leave it empty. | درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 1.00 — یا خالی بگذارید. |
| 7 | `fields.symbolDefault` (`client/features/cards/risk/locale/`) | under the plan form's risk row, on the line of the lots' build-source label (and under the calculator's risk %), while the percent is still his frame's default for the symbol — the smaller of the symbol's and the account's; gone once he types a percent or a size, and never shown with no frame (Q1 = A: 1.00 %, under the account's limit, no label) — law P2 | Symbol default | پیش‌فرض نماد |
| 8 | `gates.riskAboveSymbol` (`client/features/plan-executor/locale/`) | S3 ✖ on a framed symbol: its plan's risk to the stop above the symbol's per-trade cap (the smaller of the symbol's and the account's, halved under R8) | ✖ To the stop {distance}, above {symbol}’s cap per trade {cap} | ✖ تا حد ضرر {distance}، بیشتر از سقف هر معاملهٔ {symbol} {cap} |
| 9 | `gates.riskOkSymbol` | S3 ✓ on a framed symbol, naming both figures; **where the account has no limit, its first clause alone** ("✓ To the stop {distance} within {symbol}’s {cap}" / «✓ تا حد ضرر {distance} در سقف {symbol} {cap}») — the clause after «؛» has no limit to name | ✓ To the stop {distance} within {symbol}’s {cap}; with commissions {full} within the account’s {limit} | ✓ تا حد ضرر {distance} در سقف {symbol} {cap}؛ با کمیسیون {full} در سقف حساب {limit} |
| 21 | `rules.R33` (`client/features/settings/telegram-rules/locale/`) | R33's name in Settings → Telegram's list of rules (the one place a rule has a name of its own) | Symbol’s daily loss cap | سقف ضرر روزانهٔ نماد |
| 22 | `rule.R33` (`client/features/live-guard/locale/`) | R33's alert, level 2: the day view, the toast and Telegram (the phone's line is its own short English, D-159); `{loss}` veils with the balance hidden (G8), the cap does not; `{pct}` the cap's percent with its sign. Its last clause is made true by S4's symbol clause, RISK-FRAME-1 session 2 — both land in GATE 2's one release | {symbol}: today’s loss {loss} reached its cap {cap} ({pct}) — no more sends on {symbol} today | {symbol}: ضرر امروز {loss} به سقفش {cap} ({pct}) رسید — امروز ارسال دیگری روی {symbol} نیست |

## 178. RISK-FRAME-1 session 2 — what MetaTrader holds waiting at «ارسال», and one leg at a time (D-1209) — **ALL APPROVED by the owner, 2026-12-17 22:35**: rows 10–20 (the plan's §7 rows, shown to him in one table, approved as proposed) and row 23, the «پنل» rider (proposed and approved in the same line); recorded in the queue by GATE 2 session 3, built there

English is the source (O4). Rows 10–16 and 18–20 are rows of the send dialog (`client/features/plan-executor/locale/gates-*.ts`), silent: no alert, no toast, no Telegram of their own. Every figure, symbol and ticket is `ltr`-isolated (D-163); numerals stay Latin; a ticket is said as MetaTrader shows it (its number), another plan's send not yet answered by the comment the EA gives it (`H#…`, whole). `{side}` is the existing «خرید» / «فروش» (English buy / sell, «Buy» / «Sell» at a sentence's start). The row numbers are the plan's §7's, so 1–9, 21 and 22 are §177's.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 10 | `gates.symbolLow` | S4 ✖ on a symbol with his day cap: the cap less today's realized loss, its positions' risk and its pending orders' (at the send) is below the plan's full risk; «اصلاح» opens the risk % | ✖ {symbol}’s room today {room}, below the plan’s risk {risk} | ✖ جای امروزِ {symbol} {room}، کمتر از ریسک پلن {risk} |
| 11 | `gates.pendingLow` | S5 ✖ at the send when pending orders are counted: positions + orders, the plan, the firm's open-risk limit; English says "1 pending order", "2 pending orders"; «اصلاح» opens the risk % | ✖ Open risk with {n} pending orders: {sum} + this plan {risk} above the limit {limit} | ✖ ریسک باز با {n} سفارش معلق: {sum} + این پلن {risk} بیشتر از سقف {limit} |
| 12 | `gates.pendingUnread` | S4's symbol clause, S5, S10 — MetaTrader not read at the press (no connector, no terminal, not connected, unreadable) | ✖ Unknown — the pending orders were not read from MetaTrader | ✖ نامعلوم — سفارش‌های معلق از متاتریدر خوانده نشد |
| 13 | `gates.pendingNoStop` | an order waiting with no stop: its risk is not known | ✖ Unknown — pending order {ticket} has no stop | ✖ نامعلوم — سفارش معلق {ticket} حد ضرر ندارد |
| 14 | `gates.pendingUnpriced` | an order on a symbol with no instrument row here | ✖ Unknown — {symbol} has no price definition here | ✖ نامعلوم — نماد {symbol} اینجا تعریف قیمت ندارد |
| 15 | `gates.pendingScale` | an order whose price scale is not its symbol's definition's | ✖ Unknown — order {ticket}’s price scale differs from {symbol}’s definition | ✖ نامعلوم — مقیاس قیمت سفارش {ticket} با تعریف {symbol} یکی نیست |
| 16 | `gates.positionsMoved` | S4's symbol clause, S5, S10 — MetaTrader holds a position the guard's last read lacks | ✖ Unknown — a position opened since the guard’s last read; open this again in a few seconds | ✖ نامعلوم — پوزیشنی پس از آخرین خواندن نگهبان باز شده؛ چند ثانیهٔ دیگر دوباره باز کنید |
| 17 | `planGates.positionsOnly` (`locale/en.ts`, `fa.ts`) | the plan form's rows, once under them, only where a clause counts orders at the send (the plan's symbol has a day cap, or the firm's open-risk limit is set) and the guard reads the account — S4 shares it with S5 | Positions only — the send also counts pending orders | فقط پوزیشن‌ها — هنگام ارسال سفارش‌های معلق هم شمرده می‌شوند |
| 18 | `gates.stackOk` | S10 ✓, the tenth row: nothing of the plan's symbol and side before break-even | ✓ No {side} {symbol} leg or order before break-even | ✓ پله یا سفارش {side} {symbol} پیش از سربه‌سر نیست |
| 19 | `gates.legBeforeBe` | S10 ✖: an open position of the symbol and side whose stop is not at its entry or beyond (or has none), by the guard's read or MetaTrader's at the press | ✖ {side} {symbol} leg {ticket} is not at break-even | ✖ پلهٔ {side} {symbol} ({ticket}) هنوز سربه‌سر نشده |
| 20 | `gates.orderLive` | S10 ✖: a live pending order of the symbol and side — MetaTrader's, or another plan's send not yet answered (`H#…`) | ✖ A {side} {symbol} order is live ({ticket}) — one leg at a time until break-even | ✖ سفارش {side} {symbol} زنده است ({ticket}) — تا سربه‌سر، یک پله |
| 23 | `symbolCapFull` (`client/features/sizing/locale/`) | «پنل» — the next add's block on a live trade — when the symbol's own day cap has no room left; beside «سقف ریسک روزانه پر شده است» when R9's budget is used up too, each said when its own room is gone | {symbol}’s daily loss cap is full | سقف ضرر روزانهٔ {symbol} پر شده است |

**Reused, not new** (approved strings, said where these clauses need them): S8's «حساب دیگری» row (`wrongLogin`) for a terminal on another login; S4's «بودجهٔ روز نامعلوم است» (`budgetUnknown`) for a leg of the symbol whose risk is not known; S3's exit-cost row (`exitCostUnknown`) for an order whose commission is not known; «نامعلوم — نگهبان روز را نخوانده» (`noFacts`) for S10 when the guard is not judging; «خرید» / «فروش» for `{side}`.

## 179. FAST-PLAN-1 — «پلن سریع», slides 1–6 and the send (D-1213, D-1214) — **APPROVED by the owner, as proposed** (chat 2026-12-25; proposed 2026-12-18; row 1's «پلن سریع» is the owner's own, his brief of 2026-12-17 14:02; shown to him in GATE 2 session 4's report); built in GATE 2, session 4

English is the source (O4). Everything else a slide says is the main form's, the send dialog's or the pause's approved wording, reused: the fields' names, «خرید» / «فروش», the plays, the rows, the refusal of a figure finer than the symbol, «افزودن پلن».

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `kinds.fast` (`client/features/cards/locale/`) | the icon beside «پلن» in the day's bar — its name and tooltip, with the key F — and the slides' dialog title; `{label}` the kind's name | Fast plan | پلن سریع |
| 2 | `previous` (`client/features/cards/kinds/plan/fast/locale/`) | the step back's icon: its name and tooltip (§14b's approved word) | Previous | قبلی |
| 3 | `next` | the step forward's icon: its name and tooltip (§14b's approved word) | Next | بعدی |
| 4 | `enterPrice` | under a price slide's box, left empty at a forward step, `role="alert"` | Enter the price. | قیمت را وارد کنید. |
| 5 | `stopSide` | under the stop's box, a stop on the entry's wrong side (§82's approved S1 sentence, without its mark) | The stop is on the wrong side of the entry. | حد ضرر سمت اشتباه ورود است. |
| 6 | `send` | the last press, where the account sends from the journal (the card's button's approved name, copied: core may not import the executor; a test holds them equal) | Send to MetaTrader | ارسال به متاتریدر |
| 7 | `checking` | the last press while the plan's checks are read (the send dialog's approved words, held equal the same way) | Checking the gates… | بررسی شرط‌ها… |
| 8 | `notOpened` | a toast: the plan was saved and its send dialog did not open by itself within eight seconds (a filter hides the card) | The plan is saved, but its send dialog did not open — press «MetaTrader» on its card. | پلن ذخیره شد، ولی پنجره‌ی ارسال باز نشد — روی کارت آن «متاتریدر» را بزنید. |
| 9 | `birth.ended` (`client/features/day-pause/locale/`) | the way in's tooltip once his day is over (§156 row 24's sentence) | The day is over — no plan is sent until the trading day ends. | روز تمام شده — تا پایان روز معاملاتی هیچ پلنی فرستاده نمی‌شود. |

## 180. DAY-SYMBOLS-1 — «ساختار روز» per symbol: a row's name, a call from before the symbols, a symbol not defined (D-1218) — **ALL APPROVED by the owner, as proposed** (rulings of 2026-12-24, recorded in the queue 2026-12-25 by GATE 3 session 2; the plan's §7 rows 1, 2 and 4; the plan wrote §178, which RISK-FRAME-1 had taken); built in GATE 3, session 1

English is the source (O4). A symbol stays Latin and `ltr`-isolated, as everywhere (D-163). «ساختار روز», «تعیین نشده» and «پذیرفتن» are reused unchanged. R26's words are unchanged: they already name the symbol («{symbol} {side} بدون تعیین ساختار روز باز شد.»), and now read true for that symbol alone.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `rowName(symbol)` (`client/features/day-context/locale/`) | a symbol's row's accessible name, on a day naming more than one symbol; `{symbol}` Latin | Day structure of {symbol} | ساختار روز {symbol} |
| 2 | `everySymbol` | a call from before the release, which names no symbol and applies to every symbol of its day: «تاریخچهٔ ساختار» on a day naming more than one symbol | All symbols | همهٔ نمادها |
| 4 | `notDefined` | the save's toast when the server refuses a symbol the account does not define (the POST's 400), in place of «ذخیره نشد» | This symbol is not defined on the account. | این نماد روی این حساب تعریف نشده است. |

## 181. FAST-PLAN-1 — «پلن سریع», slides 7–9 (D-1229, D-1230) — **APPROVED by the owner, as proposed** (chat 2026-12-25 19:27); built in GATE 3, session 4

English is the source (O4). The three slides ask the plan form's own «لغو ساختاری» box, so every other word on them is §138's approved one: «لغو با لمس», «چرا», «ساعت انقضا», «ابطال بعد از پر شدن», «نوع ابطال», «سطح ابطال» and each refusal.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `optional` (`client/features/cards/kinds/plan/fast/locale/`) | one quiet line over each of the three slides he may pass empty | Optional | اختیاری |
| 2 | `fromNow` | over the quick times under slide 8's box; each tile says its length in the approved units («30 دقیقه», «1 ساعت») and, at its end, the broker's HH:MM it writes | From now | از الان |

## 182. HEATMAP-1 — «نقشهٔ عملکرد» (D-1233), and the save's words of «سطوح» (D-1234) — **APPROVED by the owner** (chat 2026-12-25), row 9 with his words «موجودی اول روز» for «بالانس شروع»; built in GATE 3, session 5

English is the source (O4). `client/features/journal/heatmap/locale/`. The tooltip's weekdays are the simulator's approved ones in full («دوشنبه» …).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `title` | the icon's tooltip and the dialog's title (his words) | Performance map | نقشهٔ عملکرد |
| 2 | `earlier / later` | the two arrows | Previous 6 months / Next 6 months | 6 ماه قبل / 6 ماه بعد |
| 3 | `trades / wins / losses` | over the grid | Trades / Won / Lost | معامله / برد / باخت |
| 4 | `winRate` | over the grid («آمار»'s word) | Win rate | نرخ برد |
| 5 | `net` | over the grid («کارنامهٔ روز»'s word) | Net | خالص |
| 6 | `best / worst` | over the grid | Best day / Worst day | بهترین روز / بدترین روز |
| 7 | `counts` | a cell's tooltip, second line | 3 trades · 2 won · 1 lost | 3 معامله · 2 برد · 1 باخت |
| 8 | `noTrade` | a cell's tooltip on a day with no trade | No trade | بدون معامله |
| 9 | `noStart` | a cell's tooltip in place of the percent, when the day has no balance to start from | No colour: this day has no balance to start from | بی‌رنگ: این روز موجودی اول روز ندارد |
| 10 | `notRead` | in the dialog, when the read fails; «دوباره امتحان کنید» follows it | The map was not read. | نقشهٔ عملکرد خوانده نشد. |
| 11 | `grid` | the grid's accessible name | Days | روزها |
| 12 | `levels.saved(n, symbol)` (`client/features/plan-lines/locale/`) | «سطوح»: under the box and as a toast, after a paste or a typed level is saved; `{symbol}` Latin | {n} level(s) saved under {symbol} | {n} سطح برای {symbol} ذخیره شد |

## 183. PLAN-PARTS-2 — a plan's second target and its two halves (D-1235, D-1236) — **APPROVED by the owner as proposed, every row** (GATE 4a session 2’s prompt, 2026-12-26); rows 13 and 14 are the plan's own sentences (SCAN-2_PLAN §P6)

English is the source (O4). `client/features/cards/kinds/plan/parts/locale/`, and `shared/card-revisions/labels.ts` for the history's two names, which are rows 3 and 4. «حد سود», «حجم», «R:R» are reused unchanged.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `form.add` | the plan form: the press at the end of the target's label line | + Second target | + هدف دوم |
| 2 | `form.remove` | the × of the second target's row: its name and tooltip | Remove the second target | حذف هدف دوم |
| 3 | `form.target2` | the box; the history's name for the column; the folded card's accessible name | Second target | هدف دوم |
| 4 | `form.part1` | the box; the history's name for the column | First half | حجم نیمهٔ اول |
| 5 | `form.part2` | the figure beside it | Second half | حجم نیمهٔ دوم |
| 6 | `refuse.empty` | under the second target, left empty at a save | Write the second target, or remove it. | هدف دوم را بنویسید یا آن را حذف کنید. |
| 7 | `refuse.needsFirst` | under it, with no side or no first target | Write the side and the first target first. | اول جهت و حد سود را مشخص کنید. |
| 8 | `refuse.notBeyond` | under it, on the wrong side of the first — a buy / a sell | The second target must be above the first. / … below the first. | هدف دوم باید بالاتر از حد سود باشد. / هدف دوم باید پایین‌تر از حد سود باشد. |
| 9 | `refuse.needsTotal` | under the first half, with no volume on the plan | Write the plan’s volume first. | اول حجم پلن را بنویسید. |
| 10 | `refuse.emptyHalf` | under it, emptied | Write the first half’s volume. | حجم نیمهٔ اول را بنویسید. |
| 11 | `refuse.range / tooSmall` | under it: not less than the whole / the whole too small to part | The first half must be less than the whole volume. / This volume is too small to split in two. | حجم نیمهٔ اول باید کمتر از حجم کل باشد. / این حجم برای دو نیمه کم است. |
| 12 | `card.half` | the card: each half's line | First half / Second half | نیمهٔ اول / نیمهٔ دوم |
| 13 | `card.stopByHand` | the card, under the halves, always | After the first target, move the second half’s stop to the entry yourself — the executor does not change an open position. | پس از هدف اول، حد ضرر نیمهٔ دوم را خودتان به نقطهٔ ورود ببرید — اجراکننده پوزیشن باز را تغییر نمی‌دهد. |
| 14 | `card.notDrawn` | the card, under it | The second target is not drawn on MetaTrader’s chart. | هدف دوم روی چارت متاتریدر کشیده نمی‌شود. |
| 15 | `target2` (`client/features/cards/kinds/plan/prices/locale/`) | the folded card's mark, after `TP`; the same in both languages | TP2 | TP2 |

## 184. PLAN-PARTS-2 — a two-target plan at the send gates and in the send dialog (D-1237) — **APPROVED by the owner as proposed, every row** (GATE 4a session 2’s prompt, 2026-12-26); row 6 follows the plan's own sentence (SCAN-2_PLAN §P2)

English is the source (O4). `client/features/plan-executor/locale/` (`gates-*` rows 1–8, `halves` rows 9–10). «حد سود», «حجم», «R:R», «ریسک» and the sources «حساب» / «پلی» are reused unchanged. The gates' rows are read in the plan form too.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `half` | inside rows 3–5 | first half / second half | نیمهٔ اول / نیمهٔ دوم |
| 2 | `target2Side` | S1: the second target at the first, or short of it | ✖ The second target is not beyond the first | ✖ هدف دوم دورتر از حد سود نیست |
| 3 | `halfEmpty` | S1: a half with no lots | ✖ The first half has no volume | ✖ نیمهٔ اول حجم ندارد |
| 4 | `halfBelowMin` | S1: a half under the symbol's minimum lot | ✖ The second half, 0.01 lots, is below the minimum lot 0.02 | ✖ حجم نیمهٔ دوم 0.01 کمتر از حداقل لات 0.02 |
| 5 | `halfOffStep` | S1: a half off the lot step | ✖ The first half, 0.05 lots, is not on the lot step 0.02 | ✖ حجم نیمهٔ اول 0.05 روی گام لات 0.02 نیست |
| 6 | `rrPartsOk` | S2: both halves pass; the average is left out while a half has no lots | ✓ R:R of the first half 1.00, the second 2.00 (average 1.50) — the account’s minimum is 1.00 | ✓ R:R نیمهٔ اول 1.00، دوم 2.00 (میانگین 1.50) — حداقل حساب 1.00 |
| 7 | `rrPartsBelow` | S2: a half does not | ✖ R:R of the first half 1.00, the second 2.00 (average 1.50) — each half must reach the account’s minimum 1.50 | ✖ R:R نیمهٔ اول 1.00، دوم 2.00 (میانگین 1.50) — هر نیمه باید به حداقل 1.50 برسد (حساب) |
| 8 | `rrPartsUnset` | S2: no minimum | ✓ R:R of the first half 1.00, the second 2.00 (average 1.50) — no minimum is set | ✓ R:R نیمهٔ اول 1.00، دوم 2.00 (میانگین 1.50) — حداقل تنظیم نشده |
| 9 | `halves.half` | the send dialog: each half's row | First half / Second half | نیمهٔ اول / نیمهٔ دوم |
| 10 | `halves.sum` | under them: the plan's total | Both halves | مجموع دو نیمه |
| 11 | `halves.held` | **taken away** with the send of both halves (D-1238, GATE 4a session 2), as this row said it would be | — | — |

## 185. PLAN-PARTS-2 — a two-target send on the card (D-1239) — **APPROVED by the owner as proposed, both rows** (GATE 4a session 3’s prompt, 2026-12-26); row 2 is the plan's own sentence (SCAN-2_PLAN §P4)

English is the source (O4). `client/features/plan-executor/locale/` (`halves`). «نیمهٔ اول» / «نیمهٔ دوم» are §184 row 9's, and every status after the colon is the line's own, unchanged.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `halves.line` | the card's status line, one a half; the folded row's ended mark | First half: … / Second half: … | نیمهٔ اول: … / نیمهٔ دوم: … |
| 2 | `halves.noEdit` | the card, under a live two-target order, in place of «تغییر شرط‌های لغو» | To change the conditions, cancel the order and send it again. | برای تغییر شرط‌ها، سفارش را لغو و دوباره ارسال کنید. |

## 186. SIZE-CEIL-1 — the four figures of a new plan's ceiling in «قوانین روز» (D-1251) — **APPROVED** (GATE 4b session 2’s prompt, 2026-12-26), rows 4, 5, 7 and 8 in his wording

English is the source (O4). `client/features/day-rules/locale/` (`ceiling`).

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `plan_min_bp.label` | «قوانین روز»: the box’s label | Least risk for a new plan (%) | کمترین ریسک برای پلن تازه (%) |
| 2 | `plan_min_bp.hint` | its «ⓘ» line | Of the balance at the start of the broker’s day. When the ceiling is below this, there is no new plan. Empty is off. | از موجودی اول روز بروکر. اگر سقف ریسک از این کمتر شود، پلن تازه‌ای در کار نیست. خالی یعنی غیرفعال. |
| 3 | `plan_min_bp.error` | under it, for a figure it refuses | Enter a percentage from 0.01 to 100.00, like 0.10 — or leave it empty to switch it off. | درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 0.10 — یا برای غیرفعال کردن خالی بگذارید. |
| 4 | `day_stop_losses.label` | «قوانین روز»: the box’s label | Losing trades that end the day for new plans | تعداد معامله‌های زیان‌ده که روز را برای پلن تازه تمام می‌کند |
| 5 | `day_stop_losses.hint` | its «ⓘ» line | Counted over the broker’s day, on every symbol. The two halves of one plan that close together count once (the next box). Empty is off. | در روز بروکر و روی همهٔ نمادها شمرده می‌شود. دو نیمهٔ یک پلن که با هم بسته شوند یک بار حساب می‌شوند (کادر بعد). خالی یعنی غیرفعال. |
| 6 | `day_stop_losses.error` | under it, for a figure it refuses | Enter a whole number from 1 to 99, like 2 — or leave it empty to switch it off. | یک عدد صحیح بین 1 و 99 وارد کنید، مثلاً 2 — یا برای غیرفعال کردن خالی بگذارید. |
| 7 | `day_stop_group_seconds.label` | «قوانین روز»: the box’s label | Two losses count as one when they close within (seconds) | دو معاملهٔ زیان‌ده با این فاصله یکی حساب می‌شود (ثانیه) |
| 8 | `day_stop_group_seconds.hint` | its «ⓘ» line | Only for losing trades of one symbol and one direction. 0 counts each one on its own. | فقط برای معامله‌های زیان‌ده یک نماد و یک جهت. 0 یعنی هر کدام جدا شمرده می‌شود. |
| 9 | `day_stop_group_seconds.error` | under it, for a figure it refuses | Enter a whole number from 0 to 3600, like 60. | یک عدد صحیح بین 0 و 3600 وارد کنید، مثلاً 60. |
| 10 | `week_kill_r_hundredths.label` | «قوانین روز»: the box’s label | Weekly loss that stops a symbol (R) | ضرر هفتگی که نماد را متوقف می‌کند (R) |
| 11 | `week_kill_r_hundredths.hint` | its «ⓘ» line | When a symbol’s week reaches minus this many R, it takes no new plan until Monday, 00:00 broker. Empty is off. | وقتی هفتهٔ یک نماد به منفی این مقدار R برسد، تا دوشنبه 00:00 بروکر پلن تازه نمی‌گیرد. خالی یعنی غیرفعال. |
| 12 | `week_kill_r_hundredths.error` | under it, for a figure it refuses | Enter a number from 0.01 to 1000.00, like 4.00 — or leave it empty to switch it off. | عددی بین 0.01 و 1000.00 وارد کنید، مثلاً 4.00 — یا برای غیرفعال کردن خالی بگذارید. |

## 187. SIZE-CEIL-1 — the ceiling under a new plan’s lots, and the day stop’s offer (D-1255, D-1257) — **APPROVED** (GATE 4b session 3’s prompt, 2026-12-27), rows 3, 4, 5, 6, 9 and 13 in his wording; row 9’s English “the weekly stop” in session 4’s prompt

English is the source (O4). `client/features/cards/risk/locale/` (`ceiling`, rows 1–19) and `client/features/day-end/locale/` (`stop`, rows 20–21). «معاملهٔ زیان‌ده» is his word (2026-12-26). The figures in the rows are examples.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `sized` | the plan form, the faint line under the lots | Ceiling: 59.00 USD (1.00%) — the symbol’s frame | سقف: 59.00 USD (1.00%) — قاب نماد |
| 2 | `limit.FRAME` | the limit in rows 1 and 6 | the symbol’s frame | قاب نماد |
| 3 | `limit.SYMBOL_DAY` | the same | the symbol’s room today | باقی‌ماندهٔ سقف روز نماد |
| 4 | `limit.ACCOUNT_DAY` | the same | the account’s room today | باقی‌ماندهٔ سقف روز حساب |
| 5 | `limit.OPEN_RISK` | the same | the open-risk room | باقی‌ماندهٔ ریسک باز |
| 6 | `belowMin` | the line, when the ceiling is under the least per plan | No new plan — the ceiling, 4.00 USD (0.06%), is below your least per plan: the symbol’s room today | پلن تازه نه — سقف 4.00 USD (0.06%) زیر کمترین ریسک پلن است: باقی‌ماندهٔ سقف روز نماد |
| 7 | `belowMinBare` | the same, when its figure is not given | No new plan — the ceiling is below your least per plan | پلن تازه نه — سقف زیر کمترین ریسک پلن است |
| 8 | `dayStop` | the line, after the day’s losing trades | No new plan — the day’s stop (2 losing trades) | پلن تازه نه — توقف روز (2 معاملهٔ زیان‌ده) |
| 9 | `weekKill` | the line, after the symbol’s week | No new plan — the weekly stop of XAUUSD (-4.20R) | پلن تازه نه — توقف هفتگی XAUUSD (-4.20R) |
| 10 | `above` | after row 1, when the lots on screen risk more | above the ceiling | بیشتر از سقف |
| 11 | `unknown` | the line, before rows 12–19 | Ceiling not known — … | سقف معلوم نیست — … |
| 12 | `why.NO_READ` | the reason | today’s trades were not read from MetaTrader | معامله‌های امروز از متاتریدر خوانده نشد |
| 13 | `why.NO_FRAME` | the reason | this symbol has no risk per trade of its own | برای این نماد «ریسک هر نماد» تنظیم نشده است |
| 14 | `why.CLOSE_WITHOUT_CARD` | the reason | a close of today has no card yet | یک معاملهٔ بسته‌شدهٔ امروز هنوز کارت ندارد |
| 15 | `why.OPEN_RISK_UNKNOWN` | the reason | an open position has no stop, or cannot be priced | یک پوزیشن باز حد ضرر ندارد یا قیمت‌گذاری نمی‌شود |
| 16 | `why.NOT_TODAY` | the reason, on another day’s page | it is read on today’s page only | فقط در صفحهٔ امروز خوانده می‌شود |
| 17 | `why.NOT_READ` | the reason | the risk guard has not answered yet | نگهبان ریسک هنوز پاسخ نداده است |
| 18 | `why.NOT_WATCHING` | the reason | the risk guard is not watching this account now | نگهبان ریسک الان این حساب را زیر نظر ندارد |
| 19 | `why.ABSENT` | the reason | the risk guard gave none for this symbol | نگهبان ریسک برای این نماد سقفی نداده است |
| 20 | `stop.reached` | today’s page, when the day’s losing trades reach his number | Day stop: 2 losing trades (XAUUSD 11:20, SPX500 16:05) | توقف روز: 2 معاملهٔ زیان‌ده (XAUUSD 11:20، SPX500 16:05) |
| 21 | `stop.ask` | its press, which opens «پایان روز» | End the day? | پایان روز؟ |

## 188. SCAN-2 — «پلن از چت»: the two switches and their consent lines (D-1263) — **APPROVED** (GATE 4b session 4’s prompt, 2026-12-27), row 5’s third sentence in his wording

English is the source (O4). `client/features/scan/locale/` (`doors`) and `client/features/modules/locale/` (`planDoors`). From SCAN-2_PLAN §10; row 6 is new, and in row 5 the plan's «۵» is the Latin 5 (the figures' rule). **Rows 3 and 5 are consent lines, version 1 each:** a change after he has pressed a switch is a new version, and that switch then reads as off until he presses again. A change of wording now, before the release, is free.

| # | key | where | English | Farsi |
|---|---|---|---|---|
| 1 | `planDoors` | Settings → «حساب», the block's title | Plans from the chat | پلن از چت |
| 2 | `doors.paste` | the first switch | Paste a plan (Ctrl+V) | چسباندن پلن (Ctrl+V) |
| 3 | `doors.pasteLine` | under it: what he consents to | Ctrl+V on today’s page, with a «HAMRAH-PLAN» block copied, opens a new #plan filled from it. Its lots can only lower the journal’s own sizing. It saves nothing and sends nothing — you check every figure, save, and press Send yourself. Text from outside the journal can be wrong. | با Ctrl+V در صفحهٔ امروز، اگر بلوک «HAMRAH-PLAN» کپی شده باشد، یک #plan تازه از روی آن پر می‌شود. حجمِ بلوک فقط می‌تواند حجمِ خودِ ژورنال را کم کند. هیچ چیزی ذخیره یا ارسال نمی‌شود — هر عدد را خودتان می‌بینید، ذخیره می‌کنید و «ارسال» را خودتان می‌زنید. متنی که از بیرون ژورنال می‌آید ممکن است اشتباه باشد. |
| 4 | `doors.files` | the second switch | Plan folder | پوشهٔ پلن آماده |
| 5 | `doors.filesLine` | under it: what he consents to, naming the folder | Every 5 seconds the journal reads plan files a program writes to {folder} for this account’s login, and shows each as a ready row on today’s page. One press saves the plan and opens the send dialog; nothing is sent until you confirm there. The file’s lots can only lower the journal’s own sizing. Files are never changed or deleted. | ژورنال هر 5 ثانیه فایل‌های پلنی را که برنامه‌ای برای لاگین این حساب در {folder} می‌نویسد می‌خواند و هر کدام را در صفحهٔ امروز به‌صورت یک ردیفِ آماده نشان می‌دهد. یک فشار پلن را ذخیره می‌کند و پنجرهٔ ارسال را باز می‌کند؛ تا آن‌جا تأیید نکنید چیزی ارسال نمی‌شود. حجمِ فایل فقط می‌تواند حجمِ خودِ ژورنال را کم کند. فایل‌ها هرگز تغییر نمی‌کنند یا پاک نمی‌شوند. |
| 6 | `doors.refused.NO_FOLDER` | in place of row 5, when there is no folder | There is no folder plan files may be read from now, so it cannot be switched on. | اکنون پوشه‌ای نیست که فایل‌های پلن از آن خوانده شود، پس روشن نمی‌شود. |

`doors.refused.FOLDER`, `loadError` and `saveError` are approved sentences of «تصویر بازار» (§174 row 1, §150 row 19).

## 189. SCAN-2 — «پلن از چت»: the block, the paste and «تمدید…» (D-1264 to D-1268) — **APPROVED** by the owner, 2026-12-27 (GATE 4b session 5's prompt), with A18, B4 and D7 in his own wording

English is the source (O4). The figures, keys and names in the rows are examples; each runs left to right inside its sentence.

**A. Why a block was refused** — `shared/scan/plan-block-refusal.ts`. Before each comes «خط 6: » / “line 6: ”, but for A1.

| # | Code | English | Farsi |
|---|---|---|---|
| A1 | `TOO_LONG` | the text is longer than 8 KB | متن از 8 KB بلندتر است |
| A2 | `SECOND_BLOCK` | a second block starts here — copy one | بلوک دومی از این‌جا شروع می‌شود — فقط یکی را کپی کنید |
| A3 | `NO_END` | the block has no END | بلوک END ندارد |
| A4 | `SECOND_END` | a second END | END دو بار آمده است |
| A5 | `VERSION` | this block is version 3; this journal reads versions 1 and 2 | این بلوک نسخهٔ 3 است؛ این ژورنال نسخه‌های 1 و 2 را می‌خواند |
| A6 | `NOT_A_PAIR` | not a «key: value» line: good luck | این خط به شکل «key: value» نیست: good luck |
| A7 | `UNKNOWN_KEY` | risk_pct is not a key of version 2 | risk_pct از کلیدهای نسخهٔ 2 نیست |
| A8 | `REPEATED` | entry is given twice | entry دو بار آمده است |
| A9 | `EMPTY` | target has no value | target مقدار ندارد |
| A10 | `MISSING` | stop is missing | stop نیامده است |
| A11 | `CHARACTERS` | target holds a character that is not allowed: ۳۶۲۰ | نویسه‌ای در target هست که پذیرفته نیست: ۳۶۲۰ |
| A12 | `FORM` | target cannot be read: 3,620.00 — expected 3611.00 | target خوانده نمی‌شود: 3,620.00 — باید به شکل 3611.00 باشد |
| A13 | `WITHOUT` | target_2 without target | target_2 بدون target |
| A14 | `LOTS_WITH_TWO` | lots with two targets — give lots_1 and lots_2 | lots با دو هدف — lots_1 و lots_2 را بنویسید |
| A15 | `NO_SYMBOL` | this account does not define the symbol US500 | نماد US500 در این حساب تعریف نشده است |
| A16 | `DECIMALS` | target has too many decimals: 6950.65 — this symbol has 1 | رقم‌های اعشار target بیش از اندازه است: 6950.65 — این نماد 1 رقم دارد |
| A17 | `SIZE` | target is not a figure the journal can hold: 0.00 | target عددی نیست که ژورنال بتواند نگه دارد: 0.00 |
| A18 | `OFF_STEP` | lots is not on this symbol’s lot step (0.10): 0.15 | lots روی گام لات این نماد (0.10) نیست: 0.15 |
| A19 | `NO_PLAY` | no play of yours is named Hope | پلی‌ای به نام Hope ندارید |
| A20 | `PLAY_VERSIONS` | SP2L has more than one version — give play_version | SP2L بیش از یک نسخه دارد — play_version را بنویسید |
| A21 | `OTHER_LOGIN` | this block is for account 12345678 | این بلوک برای حساب 12345678 است |
| A22 | `NO_CLOCK` | the broker’s clock is not known now, so its expiry cannot be checked | ساعت بروکر اکنون معلوم نیست، پس انقضای بلوک سنجیده نمی‌شود |
| A23 | `NOT_TODAY` | its expiry is not on the broker’s today: 2026-12-24 00:00:00 | انقضای بلوک در امروزِ بروکر نیست: 2026-12-24 00:00:00 |
| A24 | `PASSED` | its expiry has passed: 2026-12-23 10:00:00 | انقضای بلوک گذشته است: 2026-12-23 10:00:00 |

**B. On the plan form a block opened** — `client/features/cards/kinds/plan/outside/locale/`.

| # | Key | Where | English | Farsi |
|---|---|---|---|---|
| B1 | `from` | the form's top | These figures came from the chat’s block — check each one before you save. | این عددها از بلوکِ چت آمده‌اند — پیش از ذخیره یکی‌یکی ببینید. |
| B2 | `age.fresh` | under it | Built from a market read 3 min ago. | از خواندنِ بازارِ 3 دقیقه پیش ساخته شده. |
| B3 | `age.stale` | in its place, amber, over 5 minutes | Built from a market read 12 min ago — older than 5 min. Check the price against the market before you save. | از خواندنِ بازارِ 12 دقیقه پیش ساخته شده — از 5 دقیقه کهنه‌تر است. پیش از ذخیره قیمت را با بازار بسنجید. |
| B4 | `age.unknown` | in its place | The read’s age is not known. | زمان خواندن بازار معلوم نیست. |
| B5 | `lots.line` | under the ceiling's line | Block 0.10 + 0.10 · journal 0.14 · applied: the journal’s (lower) | بلوک 0.10 + 0.10 · ژورنال 0.14 · اعمال‌شده: ژورنال (کمتر) |
| B6 | `lots.applied` | B5's last word | the block’s · the journal’s (lower) · yours · none | بلوک · ژورنال (کمتر) · عدد خودتان · هیچ‌کدام |
| B7 | `lots.oneTarget` | after B5 | Too small for two halves — one target (3602.20 not used) | حجم برای دو نیمه کم است — یک هدف (3602.20 به کار نرفت) |
| B8 | `expiryMoved` | under «ساعت انقضا», at a save after the broker's midnight | The block’s expiry was for the broker’s day before — write a new time, or empty it. | انقضای بلوک برای روزِ قبلِ بروکر بود — زمان تازه بنویسید یا آن را خالی کنید. |

**C. A paste that opens no form** — a toast; `client/features/scan/locale/` (`paste`). A paused day says its own approved line.

| # | Key | English | Farsi |
|---|---|---|---|
| C1 | `said.NONE` | There is no «HAMRAH-PLAN» block on the clipboard | در کلیپ‌بورد بلوک «HAMRAH-PLAN» نیست |
| C2 | `said.NOT_TODAY` | A pasted plan is today’s — open today’s page. | پلن چسبانده‌شده مال امروز است — صفحهٔ امروز را باز کنید. |
| C3 | `said.NOT_READY` | The page has not read the account’s balance and symbols yet — paste again in a moment. | صفحه هنوز موجودی و نمادهای حساب را نخوانده است — چند لحظهٔ دیگر دوباره بچسبانید. |
| C4 | `refused` | The block was not read — line 6: stop is missing | بلوک خوانده نشد — خط 6: stop نیامده است |
| C5 | `said.OPENED` | The block is read — its plan form is open; nothing is saved. | بلوک خوانده شد — فرم پلنش باز است؛ چیزی ذخیره نشده. |

C5 is said only after a paste that opened nothing, in place of its line.

**D. «تمدید…»** — `client/features/plan-executor/locale/extend-*.ts` and `shared/card-revisions/labels.ts`.

| # | Key | Where | English | Farsi |
|---|---|---|---|---|
| D1 | `press` | the ended order’s line | Extend… | تمدید… |
| D2 | `title` | its box | Extend the plan | تمدید پلن |
| D3 | `until` | the box’s one field | Send again until (broker) | ارسال دوباره تا (بروکر) |
| D4 | `untilError` | under it | HH:MM on the broker’s clock | ساعت بروکر به شکل HH:MM |
| D5 | `confirm` | the box’s press | Extend and open the send | تمدید و باز کردن ارسال |
| D6 | `lapses` | under the field | Closes 15 minutes from now unless it is sent. | اگر ارسال نشود، 15 دقیقه بعد بسته می‌شود. |
| D7 | `noRoom` | under the field, near the broker’s midnight | The broker’s day has no room left for an order. | از روز بروکر دیگر زمانی برای سفارش نمانده است. |
| D8 | `refused` | in the box | This plan can no longer be extended. | این پلن دیگر تمدید نمی‌شود. |
| D9 | `dealsUnread` | in the box | Today’s deals have not been read since the order ended. Try again in a moment. | معامله‌های امروز بعد از پایان سفارش هنوز خوانده نشده‌اند. چند لحظه بعد دوباره بزنید. |
| D10 | `sendByHand` | a toast, when the send dialog did not open | The plan is open again. Send it from its own button on the card. | پلن دوباره باز شد. از دکمهٔ ارسال روی کارت بفرستید. |
| D11 | `plan_extended` | the card's history | Extended (broker): 12:45 | تمدید (بروکر): 12:45 |

## 190. SCAN-2 — «پلن آماده از چت»: the plan folder’s row, its lines and its refusals (D-1270, D-1271) — **APPROVED** by the owner, 2026-12-28 (GATE 4c part A’s prompt), with D3 in his own wording

**A. Three more refusals of a block** — `shared/scan/plan-block-refusal.ts`, said as §189 A’s; written on the folder’s last-refused line.

| # | English | Farsi |
|---|---|---|
| A1 | not UTF-8 text | فایل متنِ UTF-8 نیست |
| A2 | holds no HAMRAH-PLAN block | در فایل بلوک «HAMRAH-PLAN» نیست |
| A3 | left half written (it has no END) | فایل نیمه‌کاره ماند (END ندارد) |

**B. On the plan form and at its save** — `client/features/cards/kinds/plan/outside/locale/`.

| # | English | Farsi |
|---|---|---|
| B1 | The block’s expiry has passed. The plan can still be saved — write a new time before you send it. | زمان انقضای بلوک گذشته است. پلن هنوز ذخیره می‌شود — پیش از ارسال زمان تازه بنویسید. |
| B2 | A plan of this file is already saved, so nothing more was saved — look for its card on the day’s page. | پلنِ این فایل قبلاً ذخیره شده و چیز دیگری ذخیره نشد — کارتش را در صفحهٔ روز ببینید. |
| B3 | This plan file is no longer ready on this account — nothing was saved. | این فایل پلن دیگر روی این حساب آماده نیست — چیزی ذخیره نشد. |

**C. The ready row on today’s page** — `client/features/scan/locale/` (`inbox`) and `client/features/cards/kinds/plan/ready/locale/`.

| # | English | Farsi |
|---|---|---|
| C1 | Plan ready from the chat | پلن آماده از چت |
| C2 | Save and send… | ذخیره و ارسال… |
| C3 | Save (where the account does not send from the journal) | ذخیره |
| C4 | Open in the form | باز کردن در فرم |
| C5 | Set aside | کنار گذاشتن |
| C6 | This plan’s expiry has passed. | زمان انقضای این پلن گذشته است. |
| C7 | It was not set aside — press again. | کنار گذاشته نشد — دوباره بزنید. |
| C8 | and 2 more | و 2 پلن دیگر |
| C9 | SP2L · expires 11:30 broker | SP2L · انقضا 11:30 بروکر |
| C10 | SP2L · no expiry | SP2L · بدون انقضا |

**D. Settings → «حساب», under the folder’s switch** — `client/features/scan/locale/` (`inbox`).

| # | English | Farsi |
|---|---|---|
| D1 | Folder: C:\…\plan-inbox · today: 2 ready, 1 taken, 3 refused | پوشه: C:\…\plan-inbox · امروز: 2 آماده، 1 گرفته‌شده، 3 ردشده |
| D2 | Last refused: plan-20261227-101500-XAUUSD.txt — line 6: stop is missing | آخرین ردشده: plan-20261227-101500-XAUUSD.txt — خط 6: stop نیامده است |
| D3 | The plan folder holds more than 500 files, so none is read — move the old ones. | پوشهٔ پلن آماده بیش از 500 فایل دارد، پس هیچ فایلی خوانده نمی‌شود — فایل‌های قدیمی را جابه‌جا کنید. |
| D4 | The broker’s clock has not been measured today, so no plan file is read yet. | ساعت بروکر امروز هنوز سنجیده نشده، پس هنوز هیچ فایل پلنی خوانده نمی‌شود. |
| D5 | This account has no MetaTrader login yet, so no plan file can be its own. | این حساب هنوز لاگین متاتریدر ندارد، پس هیچ فایل پلنی مال آن نیست. |

## 191. GATE 4c part A — the send’s refusals (D-1273, D-1274), and the ready row’s two figures — **A1–A3 and B1 APPROVED by the owner 2026-12-28; A4, A5, C1 and C2 PROPOSED**, awaiting the owner

**A. S7’s row in the send dialog** — `client/features/plan-executor/locale/`.

| # | English | Farsi |
|---|---|---|
| A1 | ✖ The other alternative of this scenario has filled | ✖ گزینهٔ دیگر این سناریو پر شده است |
| A2 | ✖ The other alternative’s order has ended, and MetaTrader’s deals have not been read since — wait a few seconds | ✖ سفارش گزینهٔ دیگر این سناریو تمام شده و معامله‌های متاتریدر هنوز پس از آن خوانده نشده — چند ثانیه صبر کنید |
| A3 | ✖ This plan is marked «Placed by hand» — an order of your own may be in MetaTrader | ✖ این پلن «دستی گذاشتم» دارد — شاید سفارش خودتان در متاتریدر باشد |
| A4 | ✖ This plan holds a MetaTrader ticket — an order or a position of its own is there, or was | ✖ این پلن تیکت متاتریدر دارد — سفارش یا پوزیشن خودش آنجا هست یا بوده است |
| A5 | ✖ The other alternative is marked «Placed by hand» — an order of your own may be in MetaTrader | ✖ گزینهٔ دیگر این سناریو «دستی گذاشتم» دارد — شاید سفارش خودتان در متاتریدر باشد |

**B. The ready row on today’s page** — `client/features/cards/kinds/plan/ready/ReadyPlan.tsx`; two approved words of the plan form and its read-out (§100 and the risk read-out’s), put on one line.

| # | English | Farsi |
|---|---|---|
| B1 | Plan grade: B · Risk 0.22% | درجهٔ پلن: B · ریسک 0.22% |

**C. «دستی گذاشتم» on a plan that is linked or has ended** (D-1276) — `client/features/plan-lapse/locale/`; C1 is §136's line without «kept open», C2 is the name of its «برداشتن».

| # | English | Farsi |
|---|---|---|
| C1 | Placed in MetaTrader by hand · 10:42 | دستی در متاتریدر گذاشته شد · 10:42 |
| C2 | Take this mark off — my own order is no longer in MetaTrader | این نشان برداشته شود — سفارش خودم دیگر در متاتریدر نیست |
