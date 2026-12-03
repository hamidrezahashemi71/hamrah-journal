//+------------------------------------------------------------------+
//| HamrahChartDraw.mqh - what HamrahPrep draws on the chart: a line, |
//| the corner's label, the journal's plan lines (CHART-1 commit 7,   |
//| a pure move out of HamrahPrep.mq5), and since 1.03 his levels,    |
//| today's high and low, the journal's switches and the status file  |
//| it says what it drew in (CHART-1 commit 8, D-1131). It reads the  |
//| indicator's inputs and globals, so HamrahPrep.mq5 includes it     |
//| after them. Objects only under ObjPrefix; nothing of his own is   |
//| ever touched; no file is ever removed (it writes its status).     |
//+------------------------------------------------------------------+
ChartItem  g_items[];              // each display input: the journal's value, or the input's
ChartDrawn g_drawn[];              // what the last read of the plans, levels and settings files drew
string     g_levels_drawn = "";    // what the level objects last drawn said - redrawn only on a change
string     g_settings_said = "";   // the switches' values last applied
int        g_levels_bad = 0;       // rows of the levels file last refused - said once
int        g_status_beat = 0;      // seconds since the status file was last written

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
   g_corner[0] = first;
   g_corner[1] = second;
   if(!ChartOn(g_items, "corner"))
     {
      Unline("CORNER1");
      Unline("CORNER2");
      ChartRedraw(0);
      return;
     }
   Label("CORNER1", first, 20);
   Label("CORNER2", second == "" ? " " : second, 36);
   ChartRedraw(0);
  }

//| The wanted lines drawn, the others of HP_PLAN_ deleted - and the |
//| chart redrawn only when something changed. True when it was.    |
bool DrawPlans(const PlanLine &want[])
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
      return(false);
   for(int i = 0; i < ArraySize(want); i++)
      Line(want[i].name, want[i].points, want[i].text, PlanColorOf(want[i].kind, PlanEntryColor, PlanStopColor, PlanTargetColor, ChartColor(g_items, "color_plan_c"),
           ChartColor(g_items, "color_plan_i")), PlanStyleOf(want[i].kind, want[i].approx));
   for(int i = 0; i < n; i++)
      ObjectDelete(0, gone[i]);
   g_plans_drawn = said;
   ChartRedraw(0);
   return(true);
  }

//+------------------------------------------------------------------+
//| 1.03 - his levels, today's high and low, the journal's switches   |
//+------------------------------------------------------------------+
//| The display inputs, at their inputs' values (until a settings     |
//| file of this login says otherwise), and nothing read yet.         |
void ItemsInit()
  {
   ChartItemsOf(g_items, ShowDayHighLow, ShowPrepPdhPdl, ShowPrepOr, ShowPrepRn, ShowPrepMm, ShowCorner, ShowPlans, ShowLevels, LevelText, AlertNearLevel,
                (long)MathRound(AlertDistanceAtr5 * 100), LevelColor, LevelResColor, LevelSupColor, LevelZoneColor, LevelNoteColor, DayHlColor, PlanCancelColor,
                PlanInvalColor);
   string files[3] = {"plans", "levels", "settings"};
   ArrayResize(g_drawn, 3);
   for(int i = 0; i < 3; i++)
     {
      g_drawn[i].file = files[i];
      g_drawn[i].day = "-";
      g_drawn[i].rows = 0;
      g_drawn[i].refused = 0;
     }
  }

void Said(const int at, const string day, const int rows, const int refused)
  {
   g_drawn[at].day = day;
   g_drawn[at].rows = rows;
   g_drawn[at].refused = refused;
  }

//| True with the file's text ("" = no file); false when it could    |
//| not be read whole just now - tried again on the next second.      |
bool ReadJournal(const string name, string &text)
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
   text = ChartTextOf(bytes, size);
   return(true);
  }

//| The journal's settings applied: true when a value in force moved. |
bool ApplySettings(const long login)
  {
   string text = "";
   if(!ReadJournal(SettingsFileName(login), text))
      return(false);
   int unknown = 0;
   int bad = 0;
   if(SettingsParse(text, login, g_items, unknown, bad) == PLAN_WAIT)
      return(false);
   int applied = 0;
   string said = "";
   for(int i = 0; i < ArraySize(g_items); i++)
     {
      said += g_items[i].key + "=" + g_items[i].value + ";";
      applied += g_items[i].from_file ? 1 : 0;
     }
   Said(2, "-", applied, unknown + bad);
   if(said == g_settings_said)
      return(false);
   g_settings_said = said;
   return(true);
  }

//| A zone: its two edges as lines, and the band between them, drawn  |
//| behind the candles so a prep line inside it stays visible (H14).  |
void Band(const LevelLine &lv, const string text, const color edge)
  {
   Line(lv.name, lv.lo, text, edge, LevelStyleOf(lv.kind));
   Line(lv.name + "_U", lv.hi, text, edge, LevelStyleOf(lv.kind));
   string name = ObjPrefix + lv.name + "_B";
   long day = PrepDayOf((long)TimeTradeServer(), 0);
   datetime from = (datetime)(day - 400 * PREP_DAY);
   datetime until = (datetime)(day + 3650 * PREP_DAY);
   if(ObjectFind(0, name) < 0)
      ObjectCreate(0, name, OBJ_RECTANGLE, 0, from, lv.lo * _Point, until, lv.hi * _Point);
   ObjectSetInteger(0, name, OBJPROP_TIME, 0, (long)from);
   ObjectSetInteger(0, name, OBJPROP_TIME, 1, (long)until);
   ObjectSetDouble(0, name, OBJPROP_PRICE, 0, lv.lo * _Point);
   ObjectSetDouble(0, name, OBJPROP_PRICE, 1, lv.hi * _Point);
   ObjectSetInteger(0, name, OBJPROP_COLOR, LevelBandColor);
   ObjectSetInteger(0, name, OBJPROP_FILL, true);
   ObjectSetInteger(0, name, OBJPROP_BACK, true);
   ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, name, OBJPROP_TOOLTIP, text);
  }

//| The names of this chart's objects of one type.                    |
void NamesOf(const ENUM_OBJECT type, string &names[])
  {
   int total = ObjectsTotal(0, 0, type);
   int from = ArraySize(names);
   ArrayResize(names, from + total);
   for(int i = 0; i < total; i++)
      names[from + i] = ObjectName(0, i, 0, type);
  }

//| His levels: the journal's file read and drawn, the others of      |
//| <prefix>LVL_ deleted (LevelGone) - nothing else, ever. True when  |
//| the chart changed.                                                |
bool DrawLevels(const long login, const bool force)
  {
   string name = LevelsFileName(login, _Symbol);
   string text = "";
   if(!ReadJournal(name, text))
      return(false);
   LevelLine want[];
   int bad = 0;
   int state = ChartOn(g_items, "levels") ? LevelsParse(text, login, _Symbol, _Digits, (long)TimeTradeServer(), want, bad) : PLAN_NONE;
   if(state == PLAN_WAIT)
      return(false);
   if(bad != g_levels_bad && bad > 0)
      PrintFormat("HamrahPrep: %d row(s) of %s not drawn - a row this indicator cannot read, or a price finer than the chart.", bad, name);
   g_levels_bad = bad;
   Said(1, state == PLAN_OK ? PlanDayText((long)TimeTradeServer()) : "-", ArraySize(want), bad);
   bool typed = ChartWord(g_items, "level_text") != "price";
   string said = typed ? "typed;" : "price;";
   for(int i = 0; i < ArraySize(want); i++)
      said += want[i].name + want[i].kind + IntegerToString(want[i].lo) + "-" + IntegerToString(want[i].hi) + want[i].label + ";";
   string existing[];
   NamesOf(OBJ_HLINE, existing);
   NamesOf(OBJ_RECTANGLE, existing);
   string gone[];
   int n = LevelGone(existing, want, ObjPrefix, gone);
   if(!force && said == g_levels_drawn && n == 0)
      return(false);
   for(int i = 0; i < ArraySize(want); i++)
     {
      color c = LevelColorOf(want[i].kind, ChartColor(g_items, "color_level_none"), ChartColor(g_items, "color_level_r"), ChartColor(g_items, "color_level_s"),
                             ChartColor(g_items, "color_level_z"), ChartColor(g_items, "color_level_n"));
      string label = LevelTextOf(want[i], typed);
      if(want[i].hi > 0)
         Band(want[i], label, c);
      else
         Line(want[i].name, want[i].lo, label, c, LevelStyleOf(want[i].kind));
     }
   for(int i = 0; i < n; i++)
      ObjectDelete(0, gone[i]);
   g_levels_drawn = said;
   ChartRedraw(0);
   return(true);
  }

//| Today's high and low, live: the M1 bars of the prep's own day     |
//| folded (DayHlFold) every second - the forming bar included.       |
void DrawDayHl(const int day_end_min)
  {
   if(!ChartOn(g_items, "day_hl"))
     {
      ObjectDelete(0, ObjPrefix + "DAY_H");
      ObjectDelete(0, ObjPrefix + "DAY_L");
      return;
     }
   long newest = (long)iTime(_Symbol, PERIOD_M1, 0);
   if(newest <= 0)
      return;
   long day = PrepDayOf(newest, day_end_min);
   MqlRates rates[];
   PrepBar bars[];
   if(CopyRates(_Symbol, PERIOD_M1, (datetime)PrepDayStart(day, day_end_min), (datetime)(PrepDayEnd(day, day_end_min) - 1), rates) <= 0)
      return;
   PrepBarsOf(rates, _Point, bars);
   long hi = 0;
   long lo = 0;
   if(!DayHlFold(bars, day, day_end_min, hi, lo))
      return;
   color c = ChartColor(g_items, "color_day_hl");
   Line("DAY_H", hi, "DH " + PrepFixed(hi, _Digits), c, STYLE_SOLID);
   Line("DAY_L", lo, "DL " + PrepFixed(lo, _Digits), c, STYLE_SOLID);
  }

//| This chart's timeframe as the status file names it: M5, H1 ...    |
string TfName()
  {
   if(_Period == PERIOD_M1)
      return("M1");
   if(_Period == PERIOD_M5)
      return("M5");
   if(_Period == PERIOD_M15)
      return("M15");
   if(_Period == PERIOD_M30)
      return("M30");
   if(_Period == PERIOD_H1)
      return("H1");
   if(_Period == PERIOD_H4)
      return("H4");
   if(_Period == PERIOD_D1)
      return("D1");
   return("T" + IntegerToString(PeriodSeconds(_Period) / 60));
  }

//| The status file, written whole: what this chart is and what it    |
//| drew, for the journal's indicator tab. ASCII; the journal reads   |
//| it and never writes it, and nothing here ever removes it.        |
void WriteStatus(const bool running)
  {
   g_status_beat = 0;
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   string text = StatusText(login, _Symbol, TfName(), PREP_VERSION, running, g_items, g_drawn);
   string name = StatusFileName(login, _Symbol, TfName());
   FolderCreate("HamrahJournal", FILE_COMMON);
   FolderCreate("HamrahJournal\\prep", FILE_COMMON);
   int handle = FileOpen(PREP_DIR + name, FILE_WRITE | FILE_BIN | FILE_COMMON | FILE_SHARE_READ | FILE_SHARE_WRITE);
   if(handle == INVALID_HANDLE)
      return;   // tried again in five seconds
   uchar bytes[];
   int n = StringToCharArray(text, bytes, 0, StringLen(text), CP_UTF8);
   FileWriteArray(handle, bytes, 0, n);
   FileClose(handle);
  }

//| The journal's plans file, read and drawn (D-962; C and I since    |
//| 1.03). True when the chart changed.                               |
bool DrawPlansFile(const long login)
  {
   string name = PlanFileName(login, _Symbol);
   string text = "";
   if(!ReadJournal(name, text))
      return(false);
   PlanLine want[];
   int bad = 0;
   int state = ChartOn(g_items, "plans") ? PlanParse(text, login, _Symbol, _Digits, (long)TimeTradeServer(), want, bad) : PLAN_NONE;
   if(state == PLAN_WAIT)
      return(false);
   if(bad != g_plans_bad && bad > 0)
      PrintFormat("HamrahPrep: %d row(s) of %s not drawn - a row this indicator cannot read, or a price finer than the chart.", bad, name);
   g_plans_bad = bad;
   Said(0, state == PLAN_OK ? PlanDayText((long)TimeTradeServer()) : "-", ArraySize(want), bad);
   return(DrawPlans(want));
  }

//| One of its own lines taken off by name - a switch turned off.     |
void Unline(const string kind) { ObjectDelete(0, ObjPrefix + kind); }
//+------------------------------------------------------------------+
