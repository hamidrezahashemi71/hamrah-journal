//+------------------------------------------------------------------+
//| HamrahPlanLines.mqh - the journal's open #plans as chart lines   |
//| (PLAN-LINES-1; D-962). Pure functions on text and arrays: the    |
//| file's text, the login, the symbol, the chart's digits and the   |
//| broker clock all arrive as arguments, so tests\PrepSelfTest.mq5  |
//| runs the indicator's own reading on fixtures. No terminal call.  |
//|                                                                  |
//| The file, written whole by the journal (ASCII, CRLF), in         |
//|   Common\Files\HamrahJournal\prep\plans_<login>_<SYMBOL>.csv:    |
//|   #hamrah-plans v1,<login>,<SYMBOL>,<broker day YYYY-MM-DD>      |
//|   plan_id,label,side,kind,price,source                           |
//|   <id>,LONG 10:42,LONG,E,4107.05,field                           |
//|   #end,<rows>                                                    |
//| kind: E entry, S stop, T target. source: field (a price he       |
//| typed - drawn solid) or approx (a figure read from the plan's    |
//| text - drawn dotted). A plan with no stop has no S row.          |
//| Since 1.03 (CHART-1, PLAN-CANCEL-1B items 1-4): C the order's    |
//| cancel level, I the plan's invalidation - always dotted, each    |
//| its own colour, labelled CANCEL and INVAL. 1.02 refuses those    |
//| two rows as rows it cannot read and draws the rest.             |
//|                                                                  |
//| Stale: the header's day is not the broker's calendar day now     |
//| (the journal re-stamps the file at broker midnight while it      |
//| runs) - nothing is drawn. Not whole yet (no #end, or a count     |
//| that does not match): what is drawn stays until it is whole.     |
//+------------------------------------------------------------------+
#define PLAN_OK   0   // a whole file of this login, symbol and day: draw its rows
#define PLAN_NONE 1   // no file, a stale one, or another login's or symbol's: draw nothing
#define PLAN_WAIT 2   // not whole yet: keep what is drawn

#define PLAN_HEAD    "#hamrah-plans v1"
#define PLAN_COLUMNS "plan_id,label,side,kind,price,source"

struct PlanLine
  {
   string            name;     // PLAN_<id>_<kind> - the object is ObjPrefix + name
   string            kind;     // E | S | T
   long              points;   // the price in whole points of this chart
   bool              approx;   // source approx: dotted
   string            text;     // <label> <kind> <price as the journal wrote it>
  };

long PlanPow10(const int n)
  {
   long p = 1;
   for(int i = 0; i < n; i++)
      p *= 10;
   return(p);
  }

//| plans_<login>_<SYMBOL>.csv - one file per terminal and symbol.   |
string PlanFileName(const long login, const string symbol)
  {
   return(StringFormat("plans_%I64d_%s.csv", login, symbol));
  }

//| The broker's calendar day of a broker time, as the journal names |
//| it (D-389: the day turns at broker midnight).                    |
string PlanDayText(const long broker_time)
  {
   MqlDateTime d;
   TimeToStruct((datetime)broker_time, d);
   return(StringFormat("%04d-%02d-%02d", d.year, d.mon, d.day));
  }

//| "4107.05" at 2 digits -> 410705; "4090.5" -> 409050. A figure    |
//| finer than the chart's digits is refused, never rounded.         |
bool PlanPointsOf(const string text, const int digits, long &points)
  {
   points = 0;
   int n = StringLen(text);
   if(n == 0 || n > 20)
      return(false);
   long whole = 0;
   long frac = 0;
   int frac_digits = 0;
   bool dot = false;
   for(int i = 0; i < n; i++)
     {
      int ch = (int)StringGetCharacter(text, i);
      if(ch == '.')
        {
         if(dot || i == 0 || i == n - 1)
            return(false);
         dot = true;
         continue;
        }
      if(ch < '0' || ch > '9')
         return(false);
      if(!dot)
        {
         whole = whole * 10 + (ch - '0');
         continue;
        }
      frac_digits++;
      if(frac_digits > digits)
         return(false);
      frac = frac * 10 + (ch - '0');
     }
   points = whole * PlanPow10(digits) + frac * PlanPow10(digits - frac_digits);
   return(points > 0);
  }

//| A card id: 1-40 letters, digits and hyphens - safe in a name.    |
bool PlanIdOk(const string id)
  {
   int n = StringLen(id);
   if(n < 1 || n > 40)
      return(false);
   for(int i = 0; i < n; i++)
     {
      int ch = (int)StringGetCharacter(id, i);
      bool ok = (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == '-';
      if(!ok)
         return(false);
     }
   return(true);
  }

//| A line's word on the chart: E S T as they are, C and I spelled.  |
string PlanKindWord(const string kind)
  {
   if(kind == "C")
      return("CANCEL");
   if(kind == "I")
      return("INVAL");
   return(kind);
  }

//| One row: plan_id,label,side,kind,price,source.                   |
bool PlanRowOf(const string row, const int digits, PlanLine &line)
  {
   string f[];
   if(StringSplit(row, ',', f) != 6)
      return(false);
   string kind = f[3];
   string source = f[5];
   if(!PlanIdOk(f[0]) || f[1] == "")
      return(false);
   if(kind != "E" && kind != "S" && kind != "T" && kind != "C" && kind != "I")
      return(false);
   if(source != "field" && source != "approx")
      return(false);
   long points = 0;
   if(!PlanPointsOf(f[4], digits, points))
      return(false);
   line.name = "PLAN_" + f[0] + "_" + kind;
   line.kind = kind;
   line.points = points;
   line.approx = source == "approx";
   line.text = f[1] + " " + PlanKindWord(kind) + " " + f[4];
   return(true);
  }

//| The file's lines without their CR and without empty ones.        |
int PlanLinesOf(const string text, string &out[])
  {
   ArrayResize(out, 0);
   string parts[];
   int n = StringSplit(text, '\n', parts);
   for(int i = 0; i < n; i++)
     {
      string line = parts[i];
      StringReplace(line, "\r", "");
      if(line == "")
         continue;
      int k = ArraySize(out);
      ArrayResize(out, k + 1);
      out[k] = line;
     }
   return(ArraySize(out));
  }

//| The whole reading: PLAN_OK with `out` the lines to draw, else    |
//| PLAN_NONE (draw nothing) or PLAN_WAIT (keep what is drawn).      |
//| `bad` counts rows this reading refused; the others are drawn.    |
int PlanParse(const string text, const long login, const string symbol, const int digits, const long now_broker, PlanLine &out[], int &bad)
  {
   ArrayResize(out, 0);
   bad = 0;
   if(text == "")
      return(PLAN_NONE);
   string lines[];
   int m = PlanLinesOf(text, lines);
   if(m == 0)
      return(PLAN_WAIT);
   string last[];
   if(StringSplit(lines[m - 1], ',', last) != 2 || last[0] != "#end")
      return(PLAN_WAIT);
   if(m < 3 || last[1] != IntegerToString(m - 3))
      return(PLAN_WAIT);
   string head[];
   if(StringSplit(lines[0], ',', head) != 4 || head[0] != PLAN_HEAD || lines[1] != PLAN_COLUMNS)
      return(PLAN_NONE);
   if(head[1] != IntegerToString(login) || head[2] != symbol || head[3] != PlanDayText(now_broker))
      return(PLAN_NONE);
   for(int i = 2; i < m - 1; i++)
     {
      PlanLine line;
      if(!PlanRowOf(lines[i], digits, line))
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

//| The owner's convention, from the inputs: entry, stop, target.    |
color PlanColorOf(const string kind, const color entry, const color stop, const color target)
  {
   if(kind == "S")
      return(stop);
   if(kind == "T")
      return(target);
   return(entry);
  }

ENUM_LINE_STYLE PlanStyleOf(const bool approx) { return(approx ? STYLE_DOT : STYLE_SOLID); }

//| 1.03: the cancel and invalidation lines in their own colours, and |
//| always dotted - they are levels, never a price he typed.         |
color PlanColorOf(const string kind, const color entry, const color stop, const color target, const color cancel, const color inval)
  {
   if(kind == "C")
      return(cancel);
   if(kind == "I")
      return(inval);
   return(PlanColorOf(kind, entry, stop, target));
  }

ENUM_LINE_STYLE PlanStyleOf(const string kind, const bool approx) { return(approx || kind == "C" || kind == "I" ? STYLE_DOT : STYLE_SOLID); }

//| The plan lines on the chart that the file no longer holds. Only  |
//| names under <prefix>PLAN_ - a prep line or the corner never.     |
int PlanGone(const string &existing[], const PlanLine &want[], const string prefix, string &gone[])
  {
   ArrayResize(gone, 0);
   string own = prefix + "PLAN_";
   for(int i = 0; i < ArraySize(existing); i++)
     {
      if(StringFind(existing[i], own) != 0)
         continue;
      bool kept = false;
      for(int j = 0; j < ArraySize(want) && !kept; j++)
         kept = existing[i] == prefix + want[j].name;
      if(kept)
         continue;
      int k = ArraySize(gone);
      ArrayResize(gone, k + 1);
      gone[k] = existing[i];
     }
   return(ArraySize(gone));
  }
//+------------------------------------------------------------------+
