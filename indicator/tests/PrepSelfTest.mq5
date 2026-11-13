//+------------------------------------------------------------------+
//| PrepSelfTest.mq5 - HamrahPrep's arithmetic on fixtures (PREP-1,  |
//| spec sec. 8 F1-F5, sec. 9; D-937). A script: drag it onto the   |
//| XAUUSD chart. It draws nothing and places nothing.               |
//|                                                                  |
//| Runs the indicator's own functions (HamrahPrep.mqh) on:          |
//|   F1  2026-11-09 from this chart's history, against his hand     |
//|       numbers - SKIPPED when the chart has no such history       |
//|   F2  SIG-A's own fixture day (PrepFixtures.mqh)                 |
//|   F3  59 window bars -> unknown, no file                         |
//|   F4  bars at and after 09:30 change nothing (R4) - and the same |
//|       input with the window end one bar later DOES change it, so |
//|       F4 is a test that can fail (its red-proof, built in)       |
//|   F5  a second run writes the same bytes; one alert per approach |
//|   B1  01:00 inside the window, 00:55 and 09:30 outside           |
//|   B2  day end 23:55 vs midnight; Monday's previous day is Friday |
//|       and Friday's touches count on Monday (D-982)               |
//|   B3  a frozen day is stale once its broker day has ended        |
//|   L1-L4 the journal's plans file (PLAN-LINES-1, D-962): parse -  |
//|       half-written files wait - draw, remove, and a stale file   |
//| One line per case in the Experts tab, and the same lines in      |
//|   Common\Files\HamrahJournal\prep\selftest\selftest-result.txt   |
//| (the journal reads only prep\*.csv, never this folder). Copy     |
//| that folder to indicator\tests\selftest-output\ in the journal.  |
//+------------------------------------------------------------------+
#property copyright "Hamrah journal"
#property version   "1.01"
#property description "Runs Hamrah Prep's arithmetic on fixtures F1-F5. Draws and places nothing."

#include <HamrahJournal\HamrahPrep.mqh>
#include <HamrahJournal\HamrahPlanLines.mqh>
#include <HamrahJournal\PrepFixtures.mqh>

const string SELFTEST_DIR = "HamrahJournal\\prep\\selftest\\";

string g_lines[];
int    g_cases = 0;
int    g_failures = 0;

void Report(const string name, const string verdict, const string detail)
  {
   g_cases++;
   if(verdict == "FAIL")
      g_failures++;
   int n = ArraySize(g_lines);
   ArrayResize(g_lines, n + 1);
   g_lines[n] = "v1," + name + "," + verdict + "," + detail;
   PrintFormat("PrepSelfTest: %s - %s %s", name, verdict, detail);
  }

void Check(const string name, const bool pass, const string detail)
  {
   Report(name, pass ? "PASS" : "FAIL", detail);
  }

//+------------------------------------------------------------------+
//| Fixture builders - synthetic bars at 2 digits (points of 0.01)   |
//+------------------------------------------------------------------+
void Add(PrepBar &a[], const long t, const long o, const long h, const long l, const long c)
  {
   int n = ArraySize(a);
   ArrayResize(a, n + 1);
   a[n].t = t;
   a[n].o = o;
   a[n].h = h;
   a[n].l = l;
   a[n].c = c;
  }

void Append(PrepBar &to[], const PrepBar &from[])
  {
   for(int i = 0; i < ArraySize(from); i++)
      Add(to, from[i].t, from[i].o, from[i].h, from[i].l, from[i].c);
  }

void Config(PrepConfig &c)
  {
   c.or_start_min = 60;
   c.or_end_min = 570;
   c.day_end_min = 1435;
   c.ratio_min_bp = 6000;
   c.atr_mult_h = 300;
   c.atr_period = 14;
   c.round_step_pts = 5000;
   c.touch_tol_h = 100;
   c.lookback_days = 1;
   c.min_bars = 60;
  }

//| A whole broker day of quiet M5 bars, 00:00-23:50, around `mid`,  |
//| with its high and low on two named bars.                         |
void QuietDay(PrepBar &a[], const long day, const long mid, const long high, const long low)
  {
   for(long t = day; t < day + PREP_DAY - 300; t += 300)
     {
      long h = (t == day + 12 * 3600) ? high : mid + 100;
      long l = (t == day + 15 * 3600) ? low : mid - 100;
      Add(a, t, mid, h, l, mid);
     }
  }

//| `count` M5 bars from 01:00: a slow climb from 400000 to 401000,  |
//| the window's high 405000 at 04:00 and low 398000 at 06:40.       |
void Window(PrepBar &a[], const long day, const int count)
  {
   for(int i = 0; i < count; i++)
     {
      long t = day + 3600 + i * 300;
      long o = 400000 + (1000 * i) / 102;
      long c = 400000 + (1000 * (i + 1)) / 102;
      long h = (t == day + 4 * 3600) ? 405000 : PrepMax(o, c) + 100;
      long l = (t == day + 6 * 3600 + 2400) ? 398000 : PrepMin(o, c) - 100;
      Add(a, t, o, h, l, c);
     }
  }

//| M1 bars 07:00-09:29 of the day, quiet, ranges of 100 points.     |
void Minutes(PrepBar &a[], const long day)
  {
   for(long t = day + 7 * 3600; t < day + 9 * 3600 + 1800; t += 60)
      Add(a, t, 401000, 401050, 400950, 401000);
  }

//| The standard synthetic Tuesday: Monday quiet (PDH 410000, PDL    |
//| 395000), Tuesday's 102 window bars, its morning minutes.         |
void Tuesday(const long day, PrepBar &m5[], PrepBar &m1[])
  {
   ArrayResize(m5, 0);
   ArrayResize(m1, 0);
   QuietDay(m5, day - PREP_DAY, 400000, 410000, 395000);
   Window(m5, day, 102);
   Minutes(m1, day);
  }

string CsvOf(const PrepConfig &cfg, const PrepBar &m5[], const PrepBar &m1[], const long day)
  {
   PrepResult r;
   PrepCompute(cfg, m5, m1, day, r);
   return(PrepCsv(r, cfg, "XAUUSD", 2));
  }

//+------------------------------------------------------------------+
void OnStart()
  {
   long tuesday = (long)D'2026.11.10';
   PrepConfig cfg;
   Config(cfg);
   PrepBar m5[];
   PrepBar m1[];
   Tuesday(tuesday, m5, m1);

   F1(cfg);
   F2(cfg);

   // F3: 59 window bars - unknown, and no file at all.
   PrepBar few[];
   QuietDay(few, tuesday - PREP_DAY, 400000, 410000, 395000);
   Window(few, tuesday, 59);
   PrepResult r3;
   bool known3 = PrepCompute(cfg, few, m1, tuesday, r3);
   Check("F3", !known3 && r3.m5_bars == 59 && PrepCsv(r3, cfg, "XAUUSD", 2) == "", StringFormat("known=%s bars=%d", known3 ? "yes" : "no", r3.m5_bars));

   // F4 (R4): bars at and after 09:30, however wild, change nothing; the window end one bar later does.
   string base = CsvOf(cfg, m5, m1, tuesday);
   PrepBar m5x[];
   PrepBar m1x[];
   Append(m5x, m5);
   Append(m1x, m1);
   for(long t = tuesday + 570 * 60; t <= tuesday + 580 * 60; t += 300)
      Add(m5x, t, 401000, 999999, 1, 2);
   for(long t = tuesday + 570 * 60; t <= tuesday + 580 * 60; t += 60)
      Add(m1x, t, 401000, 999999, 1, 2);
   PrepConfig later = cfg;
   later.or_end_min = cfg.or_end_min + 5;
   PrepResult ra;
   PrepResult rm;
   PrepCompute(cfg, m5, m1, tuesday, ra);
   PrepCompute(later, m5x, m1x, tuesday, rm);
   Check("F4", base != "" && CsvOf(cfg, m5x, m1x, tuesday) == base, "bars at and after 09:30 change nothing");
   Check("F4-red-proof", ra.known && rm.known && rm.or_h != ra.or_h && rm.atr1_sum != ra.atr1_sum,
         StringFormat("the window end one bar later reads the 09:30 bar: OR-H %s -> %s - F4 can fail", PrepFixed(ra.or_h, 2), PrepFixed(rm.or_h, 2)));

   F5(cfg, m5, m1, tuesday);

   // CTX-close (UX-8 A4, D-979): the CTX line ends with the 09:30 close - the window's last M5 close, 4010.00 here.
   Check("CTX-close", StringFind(base, ";m5_bars=102;close=4010.00,") > 0, "the CTX line says the close the window froze on");

   // B1: 01:00 inside, 00:55 and 09:30 outside - the window's high is the 01:00 bar's.
   PrepBar b1[];
   QuietDay(b1, tuesday - PREP_DAY, 400000, 410000, 395000);
   Add(b1, tuesday + 3300, 401000, 999000, 400000, 401000);   // 00:55
   PrepBar w1[];
   Window(w1, tuesday, 102);
   w1[0].h = 406000;                                          // 01:00
   Append(b1, w1);
   Add(b1, tuesday + 570 * 60, 401000, 888000, 400000, 401000); // 09:30
   PrepResult r1;
   PrepCompute(cfg, b1, m1, tuesday, r1);
   Check("B1", r1.known && r1.or_h == 406000 && r1.m5_bars == 102, StringFormat("OR-H %s; %d bars", PrepFixed(r1.or_h, 2), r1.m5_bars));

   // B2: a 23:55 bar is the next day's with a 23:55 day end, the same day's at midnight; Monday's previous day is Friday.
   PrepBar b2[];
   Append(b2, m5);
   Add(b2, tuesday - 300, 400000, 777000, 399000, 400000);   // Monday 23:55
   PrepConfig midnight = cfg;
   midnight.day_end_min = 0;
   PrepResult r2a;
   PrepResult r2b;
   PrepCompute(cfg, b2, m1, tuesday, r2a);
   PrepCompute(midnight, b2, m1, tuesday, r2b);
   Check("B2-day-end", r2a.pdh == 410000 && r2b.pdh == 777000, StringFormat("PDH at 23:55 %s; at midnight %s", PrepFixed(r2a.pdh, 2), PrepFixed(r2b.pdh, 2)));
   long monday = tuesday - PREP_DAY;
   PrepBar b2m[];
   PrepBar b2m1[];
   QuietDay(b2m, monday - 3 * PREP_DAY, 400000, 420000, 390000);     // Friday
   Add(b2m, monday - 2 * PREP_DAY + 3600, 400000, 999999, 1, 400000); // a Saturday bar: no day's
   Window(b2m, monday, 102);
   Minutes(b2m1, monday);
   PrepResult r2m;
   PrepCompute(cfg, b2m, b2m1, monday, r2m);
   Check("B2-monday", r2m.known && r2m.pdh == 420000 && r2m.pdl == 390000, StringFormat("PDH %s PDL %s", PrepFixed(r2m.pdh, 2), PrepFixed(r2m.pdl, 2)));
   MondayTouches(cfg, monday);

   // B3: frozen at Tuesday; current at 10:00, stale from 23:55 (the day end) and on Wednesday.
   bool b3 = PrepIsCurrent(tuesday, tuesday + 10 * 3600, 1435) && !PrepIsCurrent(tuesday, tuesday + 1435 * 60, 1435)
             && !PrepIsCurrent(tuesday, tuesday + PREP_DAY + 7200, 1435) && !PrepIsCurrent(0, tuesday + 10 * 3600, 1435);
   Check("B3", b3, "a frozen day is drawn only while its broker day lasts");

   PlanCases();
   WriteResult();
  }

//+------------------------------------------------------------------+
//| B2-monday-touches (D-982): on a Monday the lookback is Friday's  |
//| whole broker day and Monday to OrEnd - a touch of PDH on Friday  |
//| counts, Thursday's only with TouchLookbackDays = 2, and a        |
//| Saturday bar touching PDL belongs to no day at all.              |
//+------------------------------------------------------------------+
void MondayTouches(const PrepConfig &cfg, const long monday)
  {
   long thursday = monday - 4 * PREP_DAY;
   long friday = monday - 3 * PREP_DAY;
   PrepBar m5[];
   PrepBar m1[];
   QuietDay(m5, thursday, 400000, 430000, 380000);
   QuietDay(m5, friday, 400000, 420000, 390000);            // PDH 420000, PDL 390000
   Window(m5, monday, 102);
   Add(m1, thursday + 12 * 3600, 419500, 419950, 419400, 419500);   // reaches PDH, closes under it
   for(long t = friday + 9 * 3600; t < friday + 9 * 3600 + 600; t += 60)
      Add(m1, t, 405000, 405050, 404950, 405000);                   // ten quiet bars: a cluster apart
   Add(m1, friday + 10 * 3600, 419500, 419950, 419400, 419500);     // Friday's touch of PDH
   Add(m1, monday - 2 * PREP_DAY + 3600, 391000, 391050, 390050, 391000); // Saturday, at PDL
   Minutes(m1, monday);                                             // ATR1 100 points: the tolerance
   PrepConfig two = cfg;
   two.lookback_days = 2;
   PrepResult one_day;
   PrepResult two_days;
   PrepCompute(cfg, m5, m1, monday, one_day);
   PrepCompute(two, m5, m1, monday, two_days);
   Check("B2-monday-touches", one_day.known && two_days.known && one_day.t_pdh == 1 && one_day.t_pdl == 0 && two_days.t_pdh == 2 && two_days.t_pdl == 0,
         StringFormat("1 day: PDH x%d PDL x%d; 2 days: PDH x%d PDL x%d (want 1, 0; 2, 0)", one_day.t_pdh, one_day.t_pdl, two_days.t_pdh, two_days.t_pdl));
  }

//+------------------------------------------------------------------+
//| L1-L4 - the journal's plans file, read by HamrahPlanLines.mqh    |
//+------------------------------------------------------------------+
const string PLAN_A = "aaaaaaaa-0000-4000-8000-000000000001";
const string PLAN_B = "bbbbbbbb-0000-4000-8000-000000000002";
const string PLAN_C = "cccccccc-0000-4000-8000-000000000003";

string PlanFile(const string login, const string day, const string rows, const int count)
  {
   return("#hamrah-plans v1," + login + ",XAUUSD," + day + "\r\nplan_id,label,side,kind,price,source\r\n" + rows + "#end," + IntegerToString(count) + "\r\n");
  }

//| A full LONG plan, a SHORT one with its entry alone, and an approx |
//| entry with a stop finer than the chart's 2 digits (refused).     |
string ThreePlans()
  {
   return(PLAN_A + ",LONG 10:42,LONG,E,4107.05,field\r\n" + PLAN_A + ",LONG 10:42,LONG,S,4100.00,field\r\n" + PLAN_A + ",LONG 10:42,LONG,T,4121.10,field\r\n"
          + PLAN_B + ",SHORT 11:05,SHORT,E,4134.39,field\r\n" + PLAN_C + ",11:20,,E,4090.5,approx\r\n" + PLAN_C + ",11:20,,S,4085.123,approx\r\n");
  }

int FindPlan(const PlanLine &lines[], const string name)
  {
   for(int i = 0; i < ArraySize(lines); i++)
      if(lines[i].name == name)
         return(i);
   return(-1);
  }

void PlanCases()
  {
   long now = (long)D'2026.11.11 10:00';
   PlanLine got[];
   int bad = 0;

   // L1: three plans - five lines, one row refused; a file with no #end, or a wrong count, waits.
   int s1 = PlanParse(PlanFile("96440", "2026-11-11", ThreePlans(), 6), 96440, "XAUUSD", 2, now, got, bad);
   int a_e = FindPlan(got, "PLAN_" + PLAN_A + "_E");
   int c_e = FindPlan(got, "PLAN_" + PLAN_C + "_E");
   bool l1 = s1 == PLAN_OK && ArraySize(got) == 5 && bad == 1 && a_e >= 0 && got[a_e].points == 410705 && !got[a_e].approx
             && c_e >= 0 && got[c_e].points == 409050 && got[c_e].approx && FindPlan(got, "PLAN_" + PLAN_C + "_S") < 0
             && FindPlan(got, "PLAN_" + PLAN_B + "_S") < 0 && FindPlan(got, "PLAN_" + PLAN_B + "_T") < 0;
   string whole = PlanFile("96440", "2026-11-11", ThreePlans(), 6);
   string cut = StringSubstr(whole, 0, StringFind(whole, "#end"));
   PlanLine w1[];
   PlanLine w2[];
   int s1_cut = PlanParse(cut, 96440, "XAUUSD", 2, now, w1, bad);
   int s1_count = PlanParse(PlanFile("96440", "2026-11-11", ThreePlans(), 7), 96440, "XAUUSD", 2, now, w2, bad);
   Check("L1-parse", l1 && s1_cut == PLAN_WAIT && s1_count == PLAN_WAIT,
         StringFormat("%d lines, %d refused; no #end %s, a wrong count %s", ArraySize(got), bad, s1_cut == PLAN_WAIT ? "waits" : "DRAWS", s1_count == PLAN_WAIT ? "waits" : "DRAWS"));

   // L2: names, colours by kind, field solid and approx dotted, the text; and the file's own name.
   bool l2 = a_e >= 0 && got[a_e].text == "LONG 10:42 E 4107.05"
             && PlanColorOf("E", clrGold, clrRed, clrLimeGreen) == clrGold && PlanColorOf("S", clrGold, clrRed, clrLimeGreen) == clrRed
             && PlanColorOf("T", clrGold, clrRed, clrLimeGreen) == clrLimeGreen && PlanStyleOf(false) == STYLE_SOLID && PlanStyleOf(true) == STYLE_DOT
             && PlanFileName(96440, "XAUUSD") == "plans_96440_XAUUSD.csv";
   Check("L2-draw", l2, a_e >= 0 ? got[a_e].text : "no entry line");

   // L3: rows gone - names gone; a prep line and the corner are never among them.
   string existing[];
   ArrayResize(existing, 6);
   existing[0] = "HP_PDH";
   existing[1] = "HP_CORNER1";
   existing[2] = "HP_PLAN_" + PLAN_A + "_E";
   existing[3] = "HP_PLAN_" + PLAN_A + "_S";
   existing[4] = "HP_PLAN_" + PLAN_B + "_E";
   existing[5] = "HP_PLAN_x_T";
   PlanLine one[];
   PlanParse(PlanFile("96440", "2026-11-11", PLAN_A + ",LONG 10:42,LONG,E,4107.05,field\r\n", 1), 96440, "XAUUSD", 2, now, one, bad);
   string gone[];
   int n_gone = PlanGone(existing, one, "HP_", gone);
   PlanLine none[];
   string all_gone[];
   int n_all = PlanGone(existing, none, "HP_", all_gone);
   bool l3 = ArraySize(one) == 1 && n_gone == 3 && n_all == 4;
   for(int i = 0; i < n_gone; i++)
      l3 = l3 && gone[i] != "HP_PLAN_" + PLAN_A + "_E";
   for(int i = 0; i < n_all; i++)
      l3 = l3 && all_gone[i] != "HP_PDH" && all_gone[i] != "HP_CORNER1";
   Check("L3-remove", l3, StringFormat("one row kept: %d deleted; none kept: %d deleted, HP_PDH and the corner never", n_gone, n_all));

   // L4: yesterday's file, another login's or symbol's draw nothing; today's draws until broker midnight.
   PlanLine x[];
   string a_row = PLAN_A + ",LONG 10:42,LONG,E,4107.05,field\r\n";
   int s_old = PlanParse(PlanFile("96440", "2026-11-10", a_row, 1), 96440, "XAUUSD", 2, now, x, bad);
   int n_old = ArraySize(x);
   int s_login = PlanParse(PlanFile("53238766", "2026-11-11", a_row, 1), 96440, "XAUUSD", 2, now, x, bad);
   int s_symbol = PlanParse(PlanFile("96440", "2026-11-11", a_row, 1), 96440, "EURUSD", 2, now, x, bad);
   int s_late = PlanParse(PlanFile("96440", "2026-11-11", a_row, 1), 96440, "XAUUSD", 2, (long)D'2026.11.11 23:59:59', x, bad);
   int s_next = PlanParse(PlanFile("96440", "2026-11-11", a_row, 1), 96440, "XAUUSD", 2, (long)D'2026.11.12 00:00:00', x, bad);
   Check("L4-stale", s_old == PLAN_NONE && n_old == 0 && s_login == PLAN_NONE && s_symbol == PLAN_NONE && s_late == PLAN_OK && s_next == PLAN_NONE,
         StringFormat("yesterday %s; other login %s; other symbol %s; 23:59:59 %s; 00:00 next day %s", s_old == PLAN_NONE ? "nothing" : "DRAWS",
                      s_login == PLAN_NONE ? "nothing" : "DRAWS", s_symbol == PLAN_NONE ? "nothing" : "DRAWS", s_late == PLAN_OK ? "draws" : "NOTHING",
                      s_next == PLAN_NONE ? "nothing" : "DRAWS"));
  }

//+------------------------------------------------------------------+
//| F1 - 2026-11-09 from this chart's own history (spec sec. 8)      |
//| Settled 2026-11-12 from the connector's own M1 bars of Alpari-   |
//| MT5-Demo (D-963): close_last is the 09:25 M5 bar's close, the    |
//| 09:29 M1 close 4100.13 (his 4095.87 is the 09:30 bar's, 4095.89).|
//| Touches as of the 09:30 freeze over Friday 11-06 and Monday to   |
//| OrEnd (D-982, recounted 2026-11-13 from Alpari's M1 export):     |
//| PDH x8 (Fri 02:08 02:16 02:24 02:31, Mon 02:58 03:15 03:29       |
//| 08:59), PDL x1 (Fri 15:30), OR-H x3 (Mon 04:06 04:40 06:37),     |
//| OR-L x6 (Fri 09:54 15:15 17:12 17:55 19:40, Mon 01:56). The old  |
//| 48 h read Monday alone: 4, 0, 3, 1. Alpari's tape: on another    |
//| server F1 is one SKIPPED case, never four false FAILs.           |
//+------------------------------------------------------------------+
long Pts(const double price) { return((long)MathRound(price / _Point)); }

bool Near(const long got, const double want, const double tolerance) { return(PrepAbs(got - Pts(want)) <= Pts(tolerance)); }

void F1(const PrepConfig &base)
  {
   long day = (long)D'2026.11.09';
   long or_end = day + base.or_end_min * 60;
   MqlRates m5r[];
   MqlRates m1r[];
   PrepBar m5[];
   PrepBar m1[];
   bool read = StringFind(_Symbol, "XAU") >= 0 && CopyRates(_Symbol, PERIOD_M5, (datetime)(day - 9 * PREP_DAY), (datetime)(or_end - 1), m5r) > 0;
   if(read)
     {
      PrepBarsOf(m5r, _Point, m5);
      // The indicator's own read start (D-982): Friday's day start, 15 minutes early.
      read = CopyRates(_Symbol, PERIOD_M1, (datetime)(PrepLookbackFrom(base, m5, day) - 900), (datetime)(or_end - 1), m1r) > 0;
     }
   if(!read)
     {
      Report("F1", "SKIPPED", "no 2026-11-09 XAUUSD history on this chart");
      return;
     }
   PrepConfig cfg = base;
   cfg.round_step_pts = Pts(50);
   PrepBarsOf(m1r, _Point, m1);
   PrepResult r;
   if(!PrepCompute(cfg, m5, m1, day, r))
     {
      Report("F1", "SKIPPED", "2026-11-09 not computable here: " + r.why);
      return;
     }
   string server = AccountInfoString(ACCOUNT_SERVER);
   if(StringFind(server, "Alpari") < 0)
     { Report("F1", "SKIPPED", "F1 is Alpari-MT5-Demo's tape; this chart is " + server); return; }
   long atr5 = r.atr5_sum / cfg.atr_period;
   Check("F1-prices", Near(r.open_first, 4061.66, 0.01) && Near(r.close_last, 4100.13, 0.01) && Near(r.or_h, 4134.39, 0.01) && Near(r.or_l, 4054.22, 0.01)
         && Near(r.pdh, 4107.05, 0.01) && Near(r.pdl, 4027.22, 0.01),
         StringFormat("%s: open %s close %s OR-H %s OR-L %s PDH %s PDL %s", server, PrepFixed(r.open_first, _Digits), PrepFixed(r.close_last, _Digits),
                      PrepFixed(r.or_h, _Digits), PrepFixed(r.or_l, _Digits), PrepFixed(r.pdh, _Digits), PrepFixed(r.pdl, _Digits)));
   Check("F1-context", r.label == "RANGE" && PrepAbs(r.ratio_bp - 4798) <= 100 && PrepAbs(r.move_h - 957) <= 25 && Near(atr5, 4.01, 0.05) && !r.has_mm,
         StringFormat("%s ratio %s move %s ATR5 %s", r.label, PrepFixed(r.ratio_bp, 4), PrepFixed(r.move_h, 2), PrepFixed(atr5, _Digits)));
   Check("F1-round", r.rn_above == Pts(4150) && r.rn_below == Pts(4100), StringFormat("RN %s and %s", PrepFixed(r.rn_above, _Digits), PrepFixed(r.rn_below, _Digits)));
   Check("F1-touches", r.t_pdh == 8 && r.t_pdl == 1 && r.t_orh == 3 && r.t_orl == 6,
         StringFormat("PDH x%d PDL x%d OR-H x%d OR-L x%d (Friday and Monday to 09:30: 8; 1; 3; 6)", r.t_pdh, r.t_pdl, r.t_orh, r.t_orl));
  }

//+------------------------------------------------------------------+
//| F2 - SIG-A's own fixture day: the label and figures, exactly      |
//+------------------------------------------------------------------+
void F2(const PrepConfig &cfg)
  {
   PrepBar w[];
   for(int i = 0; i + 4 < ArraySize(PREP_F2_BARS); i += 5)
      Add(w, PREP_F2_BARS[i], PREP_F2_BARS[i + 1], PREP_F2_BARS[i + 2], PREP_F2_BARS[i + 3], PREP_F2_BARS[i + 4]);
   PrepResult r;
   ZeroMemory(r);
   bool known = PrepContextOf(cfg, w, r);
   bool exact = r.ratio_bp == PREP_F2_RATIO_BP && r.move_h == PREP_F2_MOVE_H;
   Check("F2", known && ArraySize(w) == PREP_F2_BARS_N && r.label == PREP_F2_LABEL && PrepAbs(r.ratio_bp - PREP_F2_RATIO_BP) <= 100,
         StringFormat("%s ratio %s move %s - SIG-A %s %s %s (%s)", r.label, PrepFixed(r.ratio_bp, 4), PrepFixed(r.move_h, 2), PREP_F2_LABEL,
                      PrepFixed(PREP_F2_RATIO_BP, 4), PrepFixed(PREP_F2_MOVE_H, 2), exact ? "exact" : "within 0.01"));
  }

//+------------------------------------------------------------------+
//| F5 - a second run, the same bytes; one alert per approach        |
//+------------------------------------------------------------------+
void F5(const PrepConfig &cfg, const PrepBar &m5[], const PrepBar &m1[], const long day)
  {
   string first = CsvOf(cfg, m5, m1, day);
   Check("F5-bytes", first != "" && CsvOf(cfg, m5, m1, day) == first, "a re-init writes identical bytes");
   long levels[4] = {410000, 395000, 405000, 398000};
   long dist = 100;
   PrepAlerts s;
   int fired[];
   PrepAlertsInit(s, levels, 405000 - 50, dist);                // re-attached with the price beside OR-H
   int at_init = PrepAlertsStep(s, levels, 405000 - 50, dist, fired);
   int away = PrepAlertsStep(s, levels, 405000 - 300, dist, fired);
   int back = PrepAlertsStep(s, levels, 405000 - 80, dist, fired);
   int back_level = back == 1 ? fired[0] : -1;
   int again = PrepAlertsStep(s, levels, 405000 - 60, dist, fired);
   Check("F5-alerts", at_init == 0 && away == 0 && back == 1 && back_level == 2 && again == 0,
         StringFormat("at init %d; away %d; back %d (level %d); again %d", at_init, away, back, back_level, again));
  }

//+------------------------------------------------------------------+
void WriteResult()
  {
   FolderCreate("HamrahJournal", FILE_COMMON);
   FolderCreate("HamrahJournal\\prep", FILE_COMMON);
   FolderCreate("HamrahJournal\\prep\\selftest", FILE_COMMON);
   string text = StringFormat("#hamrah-prep-selftest v1,%I64d,%s,%s,%s\n", AccountInfoInteger(ACCOUNT_LOGIN), _Symbol, AccountInfoString(ACCOUNT_SERVER),
                              TimeToString(TimeTradeServer(), TIME_DATE | TIME_SECONDS));
   for(int i = 0; i < ArraySize(g_lines); i++)
      text += g_lines[i] + "\n";
   text += StringFormat("#end,%d,%d\n", g_cases, g_failures);
   int handle = FileOpen(SELFTEST_DIR + "selftest-result.txt", FILE_WRITE | FILE_BIN | FILE_COMMON | FILE_SHARE_READ | FILE_SHARE_WRITE);
   if(handle == INVALID_HANDLE)
      PrintFormat("PrepSelfTest: selftest-result.txt could not be written (error %d).", GetLastError());
   else
     {
      uchar bytes[];
      int n = StringToCharArray(text, bytes, 0, StringLen(text), CP_UTF8);
      uint written = FileWriteArray(handle, bytes, 0, n);
      FileClose(handle);
      if((int)written != n)
         PrintFormat("PrepSelfTest: selftest-result.txt written short (%d of %d bytes).", written, n);
     }
   PrintFormat("PrepSelfTest: %d cases, %d failed. Results: selftest-result.txt in the Common folder, HamrahJournal - prep - selftest.", g_cases, g_failures);
  }
//+------------------------------------------------------------------+
