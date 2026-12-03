//+------------------------------------------------------------------+
//| HamrahChartFiles.mqh - the journal's levels and settings files,  |
//| the status file this indicator writes back, and today's high and |
//| low (CHART-1; D-1130). Pure functions on text and arrays: the    |
//| file's text, the login, the symbol, the chart's digits and the   |
//| broker clock all arrive as arguments, so tests\PrepSelfTest.mq5  |
//| runs them on the journal's own byte fixtures. No terminal call.  |
//| Needs HamrahPrep.mqh and HamrahPlanLines.mqh included before it. |
//|                                                                  |
//| levels_<login>_<SYMBOL>.csv (UTF-8, CRLF, written whole):        |
//|   #hamrah-levels v1,<login>,<SYMBOL>,<broker day YYYY-MM-DD>     |
//|   level_id,kind,price,upper,label                                |
//|   <id>,Z,3625.00,3628.90,<his meaning - may hold commas>         |
//|   #end,<rows>                                                    |
//| kind: - none, R resistance, S support, Z zone, N note. upper is  |
//| empty for a line. The label is last: the rest of the row.        |
//|                                                                  |
//| settings_<login>.csv (ASCII): #hamrah-indicator v1,<login> /     |
//| key,value / <key>,<value> rows / #end,<rows>. An absent key is   |
//| the input's value; a key not declared below is passed by; a      |
//| value this indicator cannot use is the input's.                  |
//|                                                                  |
//| status_<login>_<SYMBOL>_<TF>.txt (ASCII), written by StatusText: |
//|   #hamrah-prep-status v1,<login>,<SYMBOL>,<TF>,<ver>,<state>     |
//|   item,<key>,<type>,<value>,<source>,<min>,<max>,<step>,         |
//|        <choices>,<label>                                         |
//|   drawn,<plans|levels|settings>,<day or ->,<rows>,<refused>      |
//|   #end,<rows>                                                    |
//| The journal's shared\chart-indicator\status.ts reads exactly     |
//| these bytes (indicator\tests\fixtures\status_*.txt, self-test).  |
//+------------------------------------------------------------------+
#define LEVELS_HEAD      "#hamrah-levels v1"
#define LEVELS_COLUMNS   "level_id,kind,price,upper,label"
#define SETTINGS_HEAD    "#hamrah-indicator v1"
#define SETTINGS_COLUMNS "key,value"
#define STATUS_HEAD      "#hamrah-prep-status v1"
#define LEVELS_MAX       64     // more than the journal ever writes (40): rows past it are refused

#define ITEM_FLAG        0
#define ITEM_HUNDREDTHS  1
#define ITEM_COLOR       2
#define ITEM_CHOICE      3

struct LevelLine
  {
   string            name;     // LVL_<id> - the objects are ObjPrefix + name, + "_U" and "_B" for a zone
   string            kind;     // - R S Z N
   long              lo;       // the price, or a zone's lower edge, in whole points of this chart
   long              hi;       // a zone's upper edge; 0 for a line
   string            label;    // his meaning as typed
   string            price;    // "3640.50", or "3625.00-3628.90" for a zone, as the journal wrote it
  };

//| One display input the journal may set from its indicator tab.    |
struct ChartItem
  {
   string            key;
   int               type;      // ITEM_*
   string            label;     // English, ASCII - the panel's words come from the journal's locale
   string            input_text; // the input's value, as the files write it
   string            value;     // the value in force
   bool              from_file; // the value is the journal's, not the input's
   long              min;       // hundredths only
   long              max;
   long              step;
   string            choices;   // a choice only: "typed|price"
  };

//| What this indicator last read of one journal file.               |
struct ChartDrawn
  {
   string            file;     // plans | levels | settings
   string            day;      // the file's day, "-" for the settings file or none read
   int               rows;     // rows drawn (or applied)
   int               refused;  // rows refused
  };

string LevelsFileName(const long login, const string symbol) { return(StringFormat("levels_%I64d_%s.csv", login, symbol)); }
string SettingsFileName(const long login) { return(StringFormat("settings_%I64d.csv", login)); }
string StatusFileName(const long login, const string symbol, const string tf) { return(StringFormat("status_%I64d_%s_%s.txt", login, symbol, tf)); }

//| A file's bytes as text: the levels file is UTF-8, the others     |
//| ASCII, which UTF-8 reads the same.                               |
string ChartTextOf(const uchar &bytes[], const int size) { return(size > 0 ? CharArrayToString(bytes, 0, size, CP_UTF8) : ""); }

//| The envelope every journal file shares: the lines (no CR, none   |
//| empty) and the head's fields. PLAN_NONE: no file. PLAN_WAIT: not |
//| whole yet (no #end, or a count that does not match).             |
int ChartEnvelope(const string text, string &lines[], string &head[])
  {
   ArrayResize(head, 0);
   if(text == "")
      return(PLAN_NONE);
   int m = PlanLinesOf(text, lines);
   if(m == 0)
      return(PLAN_WAIT);
   string last[];
   if(StringSplit(lines[m - 1], ',', last) != 2 || last[0] != "#end")
      return(PLAN_WAIT);
   if(m < 3 || last[1] != IntegerToString(m - 3))
      return(PLAN_WAIT);
   StringSplit(lines[0], ',', head);
   return(PLAN_OK);
  }

//| One row: level_id,kind,price,upper,label - the label the rest.   |
bool LevelRowOf(const string row, const int digits, LevelLine &line)
  {
   string f[];
   int n = StringSplit(row, ',', f);
   if(n < 5 || !PlanIdOk(f[0]) || StringLen(f[1]) != 1 || StringFind("-RSZN", f[1]) < 0)
      return(false);
   long lo = 0;
   long hi = 0;
   if(!PlanPointsOf(f[2], digits, lo))
      return(false);
   if(f[3] != "" && (!PlanPointsOf(f[3], digits, hi) || hi <= lo))
      return(false);
   string label = f[4];
   for(int i = 5; i < n; i++)
      label += "," + f[i];
   if(label == "")
      return(false);
   line.name = "LVL_" + f[0];
   line.kind = f[1];
   line.lo = lo;
   line.hi = hi;
   line.label = label;
   line.price = f[3] == "" ? f[2] : f[2] + "-" + f[3];
   return(true);
  }

//| The whole reading, as PlanParse: PLAN_OK with the levels to draw |
//| (a file of this login, symbol and broker day), PLAN_NONE, or     |
//| PLAN_WAIT (keep what is drawn). `bad` counts refused rows.       |
int LevelsParse(const string text, const long login, const string symbol, const int digits, const long now_broker, LevelLine &out[], int &bad)
  {
   ArrayResize(out, 0);
   bad = 0;
   string lines[];
   string head[];
   int envelope = ChartEnvelope(text, lines, head);
   if(envelope != PLAN_OK)
      return(envelope);
   if(ArraySize(head) != 4 || head[0] != LEVELS_HEAD || lines[1] != LEVELS_COLUMNS)
      return(PLAN_NONE);
   if(head[1] != IntegerToString(login) || head[2] != symbol || head[3] != PlanDayText(now_broker))
      return(PLAN_NONE);
   for(int i = 2; i < ArraySize(lines) - 1; i++)
     {
      LevelLine line;
      if(ArraySize(out) >= LEVELS_MAX || !LevelRowOf(lines[i], digits, line))
        {
         bad++;
         continue;
        }
      int k = ArraySize(out);
      ArrayResize(out, k + 1);
      out[k] = line;
     }
   return(PLAN_OK);
  }

//| The objects a level is drawn as: a line one, a zone its two      |
//| edges and the band between them.                                 |
int LevelNames(const LevelLine &line, string &names[])
  {
   ArrayResize(names, line.hi > 0 ? 3 : 1);
   names[0] = line.name;
   if(line.hi > 0)
     {
      names[1] = line.name + "_U";
      names[2] = line.name + "_B";
     }
   return(ArraySize(names));
  }

//| Its text on the chart: his meaning as typed, or its price alone  |
//| (`level_text` = price - if the chart cannot shape his Farsi).     |
string LevelTextOf(const LevelLine &line, const bool typed) { return(typed ? line.label : line.price); }

//| Colour by meaning (his Q2 = A); each the journal's or the input's.|
color LevelColorOf(const string kind, const color none, const color r, const color s, const color z, const color n)
  {
   if(kind == "R")
      return(r);
   if(kind == "S")
      return(s);
   if(kind == "Z")
      return(z);
   if(kind == "N")
      return(n);
   return(none);
  }

ENUM_LINE_STYLE LevelStyleOf(const string kind)
  {
   if(kind == "R" || kind == "S")
      return(STYLE_DASH);
   if(kind == "Z")
      return(STYLE_SOLID);
   if(kind == "N")
      return(STYLE_DOT);
   return(STYLE_DASHDOT);
  }

//| The level objects on the chart the file no longer holds. Only    |
//| names under <prefix>LVL_ - a plan line, a prep line, the corner  |
//| or today's high and low never; nothing of his own ever.          |
int LevelGone(const string &existing[], const LevelLine &want[], const string prefix, string &gone[])
  {
   ArrayResize(gone, 0);
   string own = prefix + "LVL_";
   for(int i = 0; i < ArraySize(existing); i++)
     {
      if(StringFind(existing[i], own) != 0)
         continue;
      bool kept = false;
      for(int j = 0; j < ArraySize(want) && !kept; j++)
        {
         string names[];
         int n = LevelNames(want[j], names);
         for(int k = 0; k < n && !kept; k++)
            kept = existing[i] == prefix + names[k];
        }
      if(kept)
         continue;
      int g = ArraySize(gone);
      ArrayResize(gone, g + 1);
      gone[g] = existing[i];
     }
   return(ArraySize(gone));
  }

//+------------------------------------------------------------------+
//| The indicator tab: the display inputs the journal may set        |
//+------------------------------------------------------------------+
void ChartItemAdd(ChartItem &items[], const string key, const int type, const string label, const string input_value, const long min, const long max, const long step, const string choices)
  {
   int k = ArraySize(items);
   ArrayResize(items, k + 1);
   items[k].key = key;
   items[k].type = type;
   items[k].label = label;
   items[k].input_text = input_value;
   items[k].value = input_value;
   items[k].from_file = false;
   items[k].min = min;
   items[k].max = max;
   items[k].step = step;
   items[k].choices = choices;
  }

int ChartItemAt(const ChartItem &items[], const string key)
  {
   for(int i = 0; i < ArraySize(items); i++)
      if(items[i].key == key)
         return(i);
   return(-1);
  }

int ChartHexOf(const int ch)
  {
   if(ch >= '0' && ch <= '9')
      return(ch - '0');
   if(ch >= 'a' && ch <= 'f')
      return(ch - 'a' + 10);
   if(ch >= 'A' && ch <= 'F')
      return(ch - 'A' + 10);
   return(-1);
  }

//| "#rrggbb" -> a colour; false when it is not one.                 |
bool ChartColorOf(const string text, color &c)
  {
   if(StringLen(text) != 7 || StringGetCharacter(text, 0) != '#')
      return(false);
   long rgb[3];
   for(int i = 0; i < 3; i++)
     {
      int high = ChartHexOf((int)StringGetCharacter(text, 1 + 2 * i));
      int low = ChartHexOf((int)StringGetCharacter(text, 2 + 2 * i));
      if(high < 0 || low < 0)
         return(false);
      rgb[i] = high * 16 + low;
     }
   c = (color)(rgb[0] + rgb[1] * 256 + rgb[2] * 65536);   // MetaTrader holds a colour as 0x00BBGGRR
   return(true);
  }

//| A colour as the files write it: "#rrggbb", lower case.           |
string ChartColorText(const color c)
  {
   long v = (long)c;
   long parts[3];
   parts[0] = v % 256;
   parts[1] = (v / 256) % 256;
   parts[2] = (v / 65536) % 256;
   string digits = "0123456789abcdef";
   string text = "#";
   for(int i = 0; i < 3; i++)
      text += StringSubstr(digits, (int)(parts[i] / 16), 1) + StringSubstr(digits, (int)(parts[i] % 16), 1);
   return(text);
  }

//| A whole number written plainly: "150", "-25"; false otherwise.   |
bool ChartLongOf(const string text, long &v)
  {
   int n = StringLen(text);
   int start = n > 0 && StringGetCharacter(text, 0) == '-' ? 1 : 0;
   if(n - start < 1 || n - start > 9)
      return(false);
   v = 0;
   for(int i = start; i < n; i++)
     {
      int ch = (int)StringGetCharacter(text, i);
      if(ch < '0' || ch > '9')
         return(false);
      v = v * 10 + (ch - '0');
     }
   v = start == 1 ? -v : v;
   return(true);
  }

//| Whether `value` is one this item can take.                       |
bool ChartValueOk(const ChartItem &item, const string value)
  {
   if(item.type == ITEM_FLAG)
      return(value == "0" || value == "1");
   if(item.type == ITEM_COLOR)
     {
      color c;
      return(ChartColorOf(value, c));
     }
   if(item.type == ITEM_HUNDREDTHS)
     {
      long v = 0;
      return(ChartLongOf(value, v) && v >= item.min && v <= item.max && item.step > 0 && (v - item.min) % item.step == 0);
     }
   string options[];
   int n = StringSplit(item.choices, '|', options);
   for(int i = 0; i < n; i++)
      if(options[i] == value)
         return(true);
   return(false);
  }

//| The journal's settings applied to the items: PLAN_OK (each item  |
//| the file's value where it holds a usable one, else the input's), |
//| PLAN_NONE (no file, another login's: every item the input's) or  |
//| PLAN_WAIT (not whole yet: nothing changes). `unknown` counts the |
//| keys not declared here, `bad` the values that could not be used. |
int SettingsParse(const string text, const long login, ChartItem &items[], int &unknown, int &bad)
  {
   unknown = 0;
   bad = 0;
   string lines[];
   string head[];
   int envelope = ChartEnvelope(text, lines, head);
   if(envelope == PLAN_WAIT)
      return(PLAN_WAIT);
   bool own = envelope == PLAN_OK && ArraySize(head) == 2 && head[0] == SETTINGS_HEAD && head[1] == IntegerToString(login) && lines[1] == SETTINGS_COLUMNS;
   for(int i = 0; i < ArraySize(items); i++)
     {
      items[i].value = items[i].input_text;
      items[i].from_file = false;
     }
   if(!own)
      return(PLAN_NONE);
   for(int i = 2; i < ArraySize(lines) - 1; i++)
     {
      string f[];
      int at = StringSplit(lines[i], ',', f) == 2 ? ChartItemAt(items, f[0]) : -1;
      if(at < 0)
        {
         unknown++;
         continue;
        }
      if(!ChartValueOk(items[at], f[1]))
        {
         bad++;
         continue;
        }
      items[at].value = f[1];
      items[at].from_file = true;
     }
   return(PLAN_OK);
  }

//| The display inputs 1.03 lets the journal set, in the order its  |
//| status file declares them, each at its input's value.            |
void ChartItemsOf(ChartItem &items[], const bool day_hl, const bool pdh_pdl, const bool opening_range, const bool rn, const bool mm, const bool corner,
                  const bool plans, const bool levels, const string level_text, const bool alert_near, const long alert_h, const color c_none,
                  const color c_r, const color c_s, const color c_z, const color c_n, const color c_day, const color c_cancel, const color c_inval)
  {
   ArrayResize(items, 0);
   ChartItemAdd(items, "day_hl", ITEM_FLAG, "Today's high and low (live)", day_hl ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "prep_pdh_pdl", ITEM_FLAG, "PDH and PDL", pdh_pdl ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "prep_or", ITEM_FLAG, "OR-H and OR-L", opening_range ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "prep_rn", ITEM_FLAG, "RN", rn ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "prep_mm", ITEM_FLAG, "MM", mm ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "corner", ITEM_FLAG, "Corner label", corner ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "plans", ITEM_FLAG, "Plans' lines", plans ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "levels", ITEM_FLAG, "My levels", levels ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "level_text", ITEM_CHOICE, "Level text on the chart", level_text, 0, 0, 0, "typed|price");
   ChartItemAdd(items, "alert_near", ITEM_FLAG, "Alert near a prep level", alert_near ? "1" : "0", 0, 0, 0, "");
   ChartItemAdd(items, "alert_atr5_h", ITEM_HUNDREDTHS, "Distance x ATR(14, M5)", IntegerToString(alert_h), 25, 300, 25, "");
   ChartItemAdd(items, "color_level_none", ITEM_COLOR, "Level colour", ChartColorText(c_none), 0, 0, 0, "");
   ChartItemAdd(items, "color_level_r", ITEM_COLOR, "Resistance colour", ChartColorText(c_r), 0, 0, 0, "");
   ChartItemAdd(items, "color_level_s", ITEM_COLOR, "Support colour", ChartColorText(c_s), 0, 0, 0, "");
   ChartItemAdd(items, "color_level_z", ITEM_COLOR, "Zone colour", ChartColorText(c_z), 0, 0, 0, "");
   ChartItemAdd(items, "color_level_n", ITEM_COLOR, "Note colour", ChartColorText(c_n), 0, 0, 0, "");
   ChartItemAdd(items, "color_day_hl", ITEM_COLOR, "Today's high and low colour", ChartColorText(c_day), 0, 0, 0, "");
   ChartItemAdd(items, "color_plan_c", ITEM_COLOR, "Cancel line colour", ChartColorText(c_cancel), 0, 0, 0, "");
   ChartItemAdd(items, "color_plan_i", ITEM_COLOR, "Invalidation line colour", ChartColorText(c_inval), 0, 0, 0, "");
  }

//| An item's value in force: on, a whole number, a colour, a word.  |
bool ChartOn(const ChartItem &items[], const string key) { int at = ChartItemAt(items, key); return(at >= 0 && items[at].value == "1"); }

long ChartLong(const ChartItem &items[], const string key)
  {
   long v = 0;
   int at = ChartItemAt(items, key);
   return(at >= 0 && ChartLongOf(items[at].value, v) ? v : 0);
  }

color ChartColor(const ChartItem &items[], const string key)
  {
   color c = clrNONE;
   int at = ChartItemAt(items, key);
   if(at < 0 || !ChartColorOf(items[at].value, c))
      return(clrNONE);
   return(c);
  }

string ChartWord(const ChartItem &items[], const string key) { int at = ChartItemAt(items, key); return(at >= 0 ? items[at].value : ""); }

string ChartTypeName(const int type)
  {
   if(type == ITEM_HUNDREDTHS)
      return("hundredths");
   if(type == ITEM_COLOR)
      return("color");
   if(type == ITEM_CHOICE)
      return("choice");
   return("flag");
  }

//| The status file, whole: what this chart is, every item with its  |
//| source, what it last drew of each journal file. ASCII, CRLF.     |
string StatusText(const long login, const string symbol, const string tf, const string version, const bool running, const ChartItem &items[], const ChartDrawn &drawn[])
  {
   string eol = "\r\n";
   string text = STATUS_HEAD + "," + IntegerToString(login) + "," + symbol + "," + tf + "," + version + "," + (running ? "running" : "stopped") + eol;
   int rows = 0;
   for(int i = 0; i < ArraySize(items); i++)
     {
      bool h = items[i].type == ITEM_HUNDREDTHS;
      text += "item," + items[i].key + "," + ChartTypeName(items[i].type) + "," + items[i].value + "," + (items[i].from_file ? "file" : "input") + ","
              + (h ? IntegerToString(items[i].min) : "") + "," + (h ? IntegerToString(items[i].max) : "") + "," + (h ? IntegerToString(items[i].step) : "") + ","
              + (items[i].type == ITEM_CHOICE ? items[i].choices : "") + "," + items[i].label + eol;
      rows++;
     }
   for(int i = 0; i < ArraySize(drawn); i++)
     {
      text += "drawn," + drawn[i].file + "," + drawn[i].day + "," + IntegerToString(drawn[i].rows) + "," + IntegerToString(drawn[i].refused) + eol;
      rows++;
     }
   return(text + "#end," + IntegerToString(rows) + eol);
  }

//+------------------------------------------------------------------+
//| Today's high and low: the highest high and lowest low of the     |
//| bars of the prep's own day `day` (PrepDayOf with BrokerDayEnd) - |
//| the day PDH and PDL are the previous day of, so the two pairs    |
//| never disagree. The forming bar included. False with no bar.     |
//+------------------------------------------------------------------+
bool DayHlFold(const PrepBar &bars[], const long day, const int day_end_min, long &hi, long &lo)
  {
   hi = 0;
   lo = 0;
   bool any = false;
   for(int i = 0; i < ArraySize(bars); i++)
     {
      if(PrepDayOf(bars[i].t, day_end_min) != day)
         continue;
      hi = any ? PrepMax(hi, bars[i].h) : bars[i].h;
      lo = any ? PrepMin(lo, bars[i].l) : bars[i].l;
      any = true;
     }
   return(any);
  }
//+------------------------------------------------------------------+
