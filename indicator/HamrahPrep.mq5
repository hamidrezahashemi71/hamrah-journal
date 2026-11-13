//+------------------------------------------------------------------+
//| HamrahPrep.mq5 - the 09:30 prep, computed once per broker day    |
//| (PREP-1; specs\HAMRAH_PREP_INDICATOR_SPEC.md; D-937).            |
//|                                                                  |
//| A READ-ONLY indicator: it reads closed M5 and M1 bars, draws     |
//| HP_* lines and a corner label, sounds a terminal Alert when the  |
//| price comes near one of the four tradable levels, and writes one |
//| file for the journal:                                            |
//|   Common\Files\HamrahJournal\prep\<login>_<SYMBOL>_<YYYYMMDD>.csv|
//| It places, changes and removes nothing, and sends nothing over   |
//| the network: shared/indicator-guard.ts reads this source in      |
//| every pnpm verify and fails on any name that could do more.      |
//|                                                                  |
//| Every 5 s it also reads one file the journal writes -            |
//|   Common\Files\HamrahJournal\prep\plans_<login>_<SYMBOL>.csv -   |
//| and draws his open #plans marked show-on-chart as HP_PLAN_<id>_E |
//| S and T lines (PLAN-LINES-1, D-962; HamrahPlanLines.mqh).        |
//|                                                                  |
//| When: the first look after the M5 bar opening at OrEnd exists -  |
//| so every window bar has closed (R4, no clock trusted). Frozen    |
//| until the broker day ends; then cleared, and it waits again.     |
//+------------------------------------------------------------------+
#property copyright "Hamrah journal"
#property version   "1.02"
#property description "Hamrah Prep: the 09:30 structure and levels, read-only. Writes the journal's prep file."
#property indicator_chart_window
#property indicator_buffers 0
#property indicator_plots   0

#include <HamrahJournal\HamrahPrep.mqh>
#include <HamrahJournal\HamrahPlanLines.mqh>

input string OrStart           = "01:00";        // Window start (broker HH:MM)
input string OrEnd              = "09:30";        // Window end, exclusive (broker HH:MM)
input double RatioMin           = 0.60;           // |move| / range for a trend
input double AtrMult            = 3.0;            // |move| / ATR(14,M5) for a trend
input int    AtrPeriod          = 14;             // ATR period (M5 and M1)
input string BrokerDayEnd       = "23:55";        // The account's broker day end (Settings' rollover minute)
input double RoundStep          = 50;             // Round-number grid, price units (display only)
input double TouchTolAtr1       = 1.0;            // Touch tolerance, x ATR(14,M1)
input int    TouchLookbackDays  = 1;              // Touches counted over the previous 1-2 trading days + today to OrEnd
input bool   AlertNearLevel     = true;           // Alert when price nears PDH/PDL/OR-H/OR-L
input double AlertDistanceAtr5  = 1.0;            // Alert distance, x ATR(14,M5)
input bool   WriteCsv           = true;           // Write the journal's prep file
input color  ColorTradable      = C'140,150,170'; // PDH, PDL, OR-H, OR-L
input color  ColorMagnet        = C'105,110,120'; // MM, RN
input string ObjPrefix          = "HP_";          // Object name prefix
input bool   ShowPlans          = true;           // Draw the journal's #plans marked show-on-chart
input color  PlanEntryColor     = clrGold;        // Plan entry (E)
input color  PlanStopColor      = clrRed;         // Plan stop (S)
input color  PlanTargetColor    = clrLimeGreen;   // Plan target (T)

const string PREP_DIR = "HamrahJournal\\prep\\";

PrepConfig g_cfg;
PrepResult g_result;
PrepAlerts g_alerts;
long       g_day = 0;          // the broker day frozen or judged unknown; 0 = none yet
bool       g_frozen = false;   // a known prep is drawn for g_day
long       g_levels[4];
string     g_kinds[4] = {"PDH", "PDL", "OR-H", "OR-L"};
int        g_touches[4];
long       g_alert_dist = 0;
string     g_plans_drawn = "";  // what the plan lines last drawn said - redrawn only on a change
int        g_plans_bad = 0;     // rows of the plans file last refused - said once

int OnInit()
  {
   g_cfg.or_start_min = PrepMinuteOf(OrStart);
   g_cfg.or_end_min = PrepMinuteOf(OrEnd);
   g_cfg.day_end_min = PrepMinuteOf(BrokerDayEnd);
   g_cfg.ratio_min_bp = (long)MathRound(RatioMin * 10000);
   g_cfg.atr_mult_h = (long)MathRound(AtrMult * 100);
   g_cfg.atr_period = AtrPeriod;
   g_cfg.round_step_pts = (long)MathRound(RoundStep / _Point);
   g_cfg.touch_tol_h = (long)MathRound(TouchTolAtr1 * 100);
   g_cfg.lookback_days = TouchLookbackDays;
   g_cfg.min_bars = 60;
   if(g_cfg.or_start_min < 0 || g_cfg.or_end_min <= g_cfg.or_start_min || g_cfg.day_end_min < 0 || AtrPeriod < 1 || g_cfg.round_step_pts <= 0
      || TouchLookbackDays < 1 || TouchLookbackDays > 2)
     {
      Print("HamrahPrep: an input is not usable - OrStart before OrEnd, both HH:MM; BrokerDayEnd HH:MM; AtrPeriod and RoundStep above 0; TouchLookbackDays 1 or 2.");
      return(INIT_PARAMETERS_INCORRECT);
     }
   ObjectsDeleteAll(0, ObjPrefix);   // a previous day's objects never survive
   ChartSetInteger(0, CHART_SHOW_OBJECT_DESCR, true);
   g_day = 0;
   g_frozen = false;
   g_plans_drawn = "";
   g_plans_bad = 0;
   Corner("PREP: waiting for " + OrEnd + " close", "");
   if(ShowPlans && !EventSetTimer(5))
      Print("HamrahPrep: the 5-second timer did not start - no plan lines on this chart until it is attached again.");
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   ObjectsDeleteAll(0, ObjPrefix);
   ChartRedraw(0);
  }

int OnCalculate(const int rates_total, const int prev_calculated, const datetime &time[], const double &open[], const double &high[],
                const double &low[], const double &close[], const long &tick_volume[], const long &volume[], const int &spread[])
  {
   long newest = (long)iTime(_Symbol, PERIOD_M5, 0);
   if(newest <= 0)
      return(rates_total);
   long day = PrepDayOf(newest, g_cfg.day_end_min);
   if(g_day != 0 && !PrepIsCurrent(g_day, newest, g_cfg.day_end_min))
      Clear();   // the broker day ended: nothing of it is drawn or alerted
   if(g_day == day)
     {
      if(g_frozen)
         WatchPrice();
      return(rates_total);
     }
   if(!PrepIsWeekday(day))
      return(rates_total);
   if(newest < day + g_cfg.or_end_min * 60)
     {
      Corner("PREP: waiting for " + OrEnd + " close", "");
      return(rates_total);
     }
   Freeze(day);
   return(rates_total);
  }

//+------------------------------------------------------------------+
//| The day's prep: read, compute, draw, write - once.               |
//+------------------------------------------------------------------+
void Freeze(const long day)
  {
   long or_end = day + g_cfg.or_end_min * 60;
   MqlRates m5r[];
   MqlRates m1r[];
   PrepBar m5[];
   PrepBar m1[];
   if(!SeriesInfoInteger(_Symbol, PERIOD_M5, SERIES_SYNCHRONIZED) || !SeriesInfoInteger(_Symbol, PERIOD_M1, SERIES_SYNCHRONIZED)
      || CopyRates(_Symbol, PERIOD_M5, (datetime)(day - 9 * PREP_DAY), (datetime)(or_end - 1), m5r) < 0)
     {
      Corner("PREP: loading history", "");
      return;   // tried again on the next tick
     }
   PrepBarsOf(m5r, _Point, m5);
   // The M1 read starts where the lookback does - the previous trading day's start, Friday's on a Monday (D-982).
   long m1_from = PrepLookbackFrom(g_cfg, m5, day) - 60 * (g_cfg.atr_period + 1);
   if(CopyRates(_Symbol, PERIOD_M1, (datetime)m1_from, (datetime)(or_end - 1), m1r) < 0)
     {
      Corner("PREP: loading history", "");
      return;
     }
   PrepBarsOf(m1r, _Point, m1);
   g_day = day;
   if(!PrepCompute(g_cfg, m5, m1, day, g_result))
     {
      Corner("PREP: unknown - " + g_result.why, "");
      return;   // no lines, no file, no alerts (spec sec. 3)
     }
   g_frozen = true;
   g_levels[0] = g_result.pdh;
   g_levels[1] = g_result.pdl;
   g_levels[2] = g_result.or_h;
   g_levels[3] = g_result.or_l;
   g_touches[0] = g_result.t_pdh;
   g_touches[1] = g_result.t_pdl;
   g_touches[2] = g_result.t_orh;
   g_touches[3] = g_result.t_orl;
   Draw();
   if(WriteCsv)
      WriteFile();
   g_alert_dist = (long)MathRound(AlertDistanceAtr5 * g_result.atr5_sum / g_cfg.atr_period);
   MqlTick tick;
   long bid = SymbolInfoTick(_Symbol, tick) ? (long)MathRound(tick.bid / _Point) : g_result.close_last;
   PrepAlertsInit(g_alerts, g_levels, bid, g_alert_dist);
  }

void Clear()
  {
   ObjectsDeleteAll(0, ObjPrefix);
   g_day = 0;
   g_frozen = false;
   ChartRedraw(0);
  }

string Price(const long points) { return(PrepFixed(points, _Digits)); }

//| Ten-thousandths to hundredths, a half away from zero - as the   |
//| journal writes SIG-A's ratio (shared/sp2l/context-text.ts).      |
long Hundredths(const long bp) { return(bp < 0 ? -((-bp + 50) / 100) : (bp + 50) / 100); }

void Line(const string kind, const long points, const string text, const color c, const ENUM_LINE_STYLE style)
  {
   string name = ObjPrefix + kind;
   double price = points * _Point;
   if(ObjectFind(0, name) < 0)
      ObjectCreate(0, name, OBJ_HLINE, 0, 0, price);
   ObjectSetDouble(0, name, OBJPROP_PRICE, price);
   ObjectSetInteger(0, name, OBJPROP_COLOR, c);
   ObjectSetInteger(0, name, OBJPROP_STYLE, style);
   ObjectSetInteger(0, name, OBJPROP_WIDTH, 1);
   ObjectSetInteger(0, name, OBJPROP_BACK, true);
   ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, name, OBJPROP_TEXT, text);
   ObjectSetString(0, name, OBJPROP_TOOLTIP, text);
  }

void Label(const string name, const string text, const int y)
  {
   string full = ObjPrefix + name;
   if(ObjectFind(0, full) < 0)
      ObjectCreate(0, full, OBJ_LABEL, 0, 0, 0);
   ObjectSetInteger(0, full, OBJPROP_CORNER, CORNER_RIGHT_UPPER);
   ObjectSetInteger(0, full, OBJPROP_ANCHOR, ANCHOR_RIGHT_UPPER);
   ObjectSetInteger(0, full, OBJPROP_XDISTANCE, 10);
   ObjectSetInteger(0, full, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, full, OBJPROP_COLOR, ColorTradable);
   ObjectSetInteger(0, full, OBJPROP_FONTSIZE, 9);
   ObjectSetString(0, full, OBJPROP_FONT, "Consolas");
   ObjectSetInteger(0, full, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, full, OBJPROP_TEXT, text);
  }

void Corner(const string first, const string second)
  {
   Label("CORNER1", first, 20);
   Label("CORNER2", second == "" ? " " : second, 36);
   ChartRedraw(0);
  }

void Draw()
  {
   for(int i = 0; i < 4; i++)
      Line(g_kinds[i], g_levels[i], g_kinds[i] + " " + Price(g_levels[i]) + " x" + IntegerToString(g_touches[i]), ColorTradable, STYLE_SOLID);
   if(g_result.has_mm)
      Line("MM", g_result.mm, "MM " + Price(g_result.mm), ColorMagnet, STYLE_DOT);
   Line("RN_UP", g_result.rn_above, "RN " + Price(g_result.rn_above), ColorMagnet, STYLE_DOT);
   Line("RN_DN", g_result.rn_below, "RN " + Price(g_result.rn_below), ColorMagnet, STYLE_DOT);
   long move = g_result.close_last - g_result.open_first;
   Corner(g_result.label + " | move " + Price(move) + " | range " + Price(g_result.or_h - g_result.or_l)
          + " | ratio " + PrepFixed(Hundredths(g_result.ratio_bp), 2) + " | " + PrepFixed(g_result.move_h, 2) + " ATR",
          "ATR5 " + Price(g_result.atr5_sum / g_cfg.atr_period) + " | ATR1 " + Price(g_result.atr1_sum / g_cfg.atr_period) + " | frozen " + OrEnd);
  }

//| The journal's file, written whole: the same bytes on every       |
//| re-init. ASCII, CRLF, `#end,<n>` last.                           |
void WriteFile()
  {
   string text = PrepCsv(g_result, g_cfg, _Symbol, _Digits);
   string name = PrepFileName(AccountInfoInteger(ACCOUNT_LOGIN), _Symbol, g_day);
   FolderCreate("HamrahJournal", FILE_COMMON);
   FolderCreate("HamrahJournal\\prep", FILE_COMMON);
   int handle = FileOpen(PREP_DIR + name, FILE_WRITE | FILE_BIN | FILE_COMMON | FILE_SHARE_READ | FILE_SHARE_WRITE);
   if(handle == INVALID_HANDLE)
     {
      PrintFormat("HamrahPrep: %s could not be written (error %d); it is tried again at the next attach.", name, GetLastError());
      return;
     }
   uchar bytes[];
   int n = StringToCharArray(text, bytes, 0, StringLen(text), CP_UTF8);
   uint written = FileWriteArray(handle, bytes, 0, n);
   FileClose(handle);
   if((int)written != n)
      PrintFormat("HamrahPrep: %s written short (%d of %d bytes, error %d); it is tried again at the next attach.", name, written, n, GetLastError());
   else
      PrintFormat("HamrahPrep: %s written - %s, %d M5 bars.", name, g_result.label, g_result.m5_bars);
  }

//| Each tick after the freeze: an Alert once per level and side.    |
void WatchPrice()
  {
   if(!AlertNearLevel || g_alert_dist <= 0)
      return;
   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick) || tick.bid <= 0)
      return;
   int fired[];
   long bid = (long)MathRound(tick.bid / _Point);
   if(PrepAlertsStep(g_alerts, g_levels, bid, g_alert_dist, fired) == 0)
      return;
   for(int i = 0; i < ArraySize(fired); i++)
     {
      int k = fired[i];
      Alert(StringFormat("HP: price near %s %s (x%d) - plan card first", g_kinds[k], Price(g_levels[k]), g_touches[k]));
     }
  }

//+------------------------------------------------------------------+
//| Every 5 s: the journal's plans file, read and drawn (D-962).     |
//| Half-written, or held by the journal this instant: what is drawn |
//| stays. No file, a stale one, another login's: no plan lines.     |
//+------------------------------------------------------------------+
void OnTimer()
  {
   string name = PlanFileName(AccountInfoInteger(ACCOUNT_LOGIN), _Symbol);
   string text = "";
   if(!ReadPlans(name, text))
      return;
   PlanLine want[];
   int bad = 0;
   if(PlanParse(text, AccountInfoInteger(ACCOUNT_LOGIN), _Symbol, _Digits, (long)TimeTradeServer(), want, bad) == PLAN_WAIT)
      return;
   if(bad != g_plans_bad && bad > 0)
      PrintFormat("HamrahPrep: %d row(s) of %s not drawn - a row this indicator cannot read, or a price finer than the chart.", bad, name);
   g_plans_bad = bad;
   DrawPlans(want);
  }

//| True with the file's text ("" = no file); false when it could    |
//| not be read whole just now - tried again on the next timer.      |
bool ReadPlans(const string name, string &text)
  {
   text = "";
   if(!FileIsExist(PREP_DIR + name, FILE_COMMON))
      return(true);
   int handle = FileOpen(PREP_DIR + name, FILE_READ | FILE_BIN | FILE_COMMON | FILE_SHARE_READ | FILE_SHARE_WRITE);
   if(handle == INVALID_HANDLE)
      return(false);
   int size = (int)FileSize(handle);
   uchar bytes[];
   ArrayResize(bytes, size);
   int got = size > 0 ? (int)FileReadArray(handle, bytes, 0, size) : 0;
   FileClose(handle);
   if(got != size)
      return(false);
   text = size > 0 ? CharArrayToString(bytes, 0, size, CP_UTF8) : "";
   return(true);
  }

//| The wanted lines drawn, the others of HP_PLAN_ deleted - and the |
//| chart redrawn only when something changed.                       |
void DrawPlans(const PlanLine &want[])
  {
   string said = "";
   bool missing = false;
   for(int i = 0; i < ArraySize(want); i++)
     {
      said += want[i].name + "=" + IntegerToString(want[i].points) + (want[i].approx ? "~" : "") + want[i].text + ";";
      missing = missing || ObjectFind(0, ObjPrefix + want[i].name) < 0;
     }
   int total = ObjectsTotal(0, 0, OBJ_HLINE);
   string existing[];
   ArrayResize(existing, total);
   for(int i = 0; i < total; i++)
      existing[i] = ObjectName(0, i, 0, OBJ_HLINE);
   string gone[];
   int n = PlanGone(existing, want, ObjPrefix, gone);
   if(said == g_plans_drawn && !missing && n == 0)
      return;
   for(int i = 0; i < ArraySize(want); i++)
      Line(want[i].name, want[i].points, want[i].text, PlanColorOf(want[i].kind, PlanEntryColor, PlanStopColor, PlanTargetColor), PlanStyleOf(want[i].approx));
   for(int i = 0; i < n; i++)
      ObjectDelete(0, gone[i]);
   g_plans_drawn = said;
   ChartRedraw(0);
  }
//+------------------------------------------------------------------+
