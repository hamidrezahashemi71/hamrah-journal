//+------------------------------------------------------------------+
//| HamrahChartDraw.mqh - what HamrahPrep draws on the chart: a line, |
//| the corner's label, and the journal's plan lines (CHART-1 commit  |
//| 7, a pure move out of HamrahPrep.mq5, D-1130). It reads the       |
//| indicator's inputs and globals, so HamrahPrep.mq5 includes it     |
//| after them. Objects only under ObjPrefix; nothing of his own.     |
//+------------------------------------------------------------------+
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
