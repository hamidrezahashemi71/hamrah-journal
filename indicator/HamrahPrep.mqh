//+------------------------------------------------------------------+
//| HamrahPrep.mqh - the 09:30 prep's arithmetic, pure functions on  |
//| arrays (PREP-1; specs\HAMRAH_PREP_INDICATOR_SPEC.md sec. 3-6).   |
//|                                                                  |
//| No terminal call lives here: every bar, the clock and the point  |
//| arrive as arguments, so tests\PrepSelfTest.mq5 runs F1-F5 on the |
//| same functions the indicator runs. Prices are whole POINTS       |
//| (price / _Point), so every figure and every threshold compare is |
//| integer arithmetic - the journal's SIG-A rule, bit for bit       |
//| (shared/sp2l/context-proposal.ts): ratio in ten-thousandths      |
//| truncated toward zero, move in hundredths of ATR floored, ATR =  |
//| the mean of 14 true ranges (D-937).                              |
//|                                                                  |
//| Closed bars only (R4): the window is the M5 bars opening in      |
//| [OrStart, OrEnd) of the broker day; the caller computes only once|
//| a bar opening at or after OrEnd exists.                          |
//+------------------------------------------------------------------+
#define PREP_DAY 86400

struct PrepBar
  {
   long              t;      // the bar's opening time, broker clock, seconds
   long              o;
   long              h;
   long              l;
   long              c;
  };

struct PrepConfig
  {
   int               or_start_min;    // 60   = 01:00
   int               or_end_min;      // 570  = 09:30
   int               day_end_min;     // 1435 = 23:55; 0 = midnight
   long              ratio_min_bp;    // 6000 = 0.60
   long              atr_mult_h;      // 300  = 3.0 x ATR
   int               atr_period;      // 14
   long              round_step_pts;  // the round-number grid, in points
   long              touch_tol_h;     // 100  = 1.0 x ATR1
   int               lookback_days;   // 1 = the previous trading day + today (D-982)
   int               min_bars;        // 60
  };

struct PrepResult
  {
   bool              known;
   string            why;            // when not known: what was missing
   long              day;            // the broker day, as its midnight
   int               m5_bars;
   string            label;          // TREND_UP | TREND_DOWN | RANGE
   long              ratio_bp;
   long              move_h;
   long              atr5_sum;       // ATR(14, M5) x 14, at the window's last bar
   long              atr1_sum;       // ATR(14, M1) x 14, at the last M1 bar before OrEnd
   long              open_first;
   long              close_last;
   long              or_h;
   long              or_l;
   long              pdh;
   long              pdl;
   bool              has_mm;
   long              mm;
   long              rn_above;
   long              rn_below;
   int               t_pdh;
   int               t_pdl;
   int               t_orh;
   int               t_orl;
  };

//+------------------------------------------------------------------+
//| Small arithmetic                                                 |
//+------------------------------------------------------------------+
long PrepAbs(const long v) { return(v < 0 ? -v : v); }
long PrepMax(const long a, const long b) { return(a > b ? a : b); }
long PrepMin(const long a, const long b) { return(a < b ? a : b); }

long PrepPow10(const int n)
  {
   long p = 1;
   for(int i = 0; i < n; i++)
      p *= 10;
   return(p);
  }

//| A whole number of hundredths, ten-thousandths or points as text: |
//| 4257 at 4 -> "0.4257", -8200 at 4 -> "-0.8200", 410705 at 2.     |
string PrepFixed(const long v, const int decimals)
  {
   long a = PrepAbs(v);
   long p = PrepPow10(decimals);
   string whole = IntegerToString(a / p);
   string text = whole;
   if(decimals > 0)
     {
      string frac = IntegerToString(a % p);
      while(StringLen(frac) < decimals)
         frac = "0" + frac;
      text = whole + "." + frac;
     }
   return(v < 0 ? "-" + text : text);
  }

//| "01:00" -> 60; -1 when it is no HH:MM of a day.                 |
int PrepMinuteOf(const string hhmm)
  {
   if(StringLen(hhmm) != 5 || StringGetCharacter(hhmm, 2) != ':')
      return(-1);
   for(int i = 0; i < 5; i++)
      if(i != 2 && (StringGetCharacter(hhmm, i) < '0' || StringGetCharacter(hhmm, i) > '9'))
         return(-1);
   int hh = (int)StringToInteger(StringSubstr(hhmm, 0, 2));
   int mm = (int)StringToInteger(StringSubstr(hhmm, 3, 2));
   if(hh > 23 || mm > 59)
      return(-1);
   return(hh * 60 + mm);
  }

//+------------------------------------------------------------------+
//| The broker day                                                   |
//+------------------------------------------------------------------+
//| The broker day a time belongs to, as that day's midnight. With a |
//| day end of 23:55, 23:55-23:59 already belong to the next day.   |
long PrepDayOf(const long t, const int day_end_min)
  {
   long midnight = t - (t % PREP_DAY);
   int minute = (int)((t % PREP_DAY) / 60);
   if(day_end_min > 0 && day_end_min < 1440 && minute >= day_end_min)
      return(midnight + PREP_DAY);
   return(midnight);
  }

long PrepDayStart(const long day, const int day_end_min)
  {
   return(day_end_min > 0 && day_end_min < 1440 ? day - PREP_DAY + day_end_min * 60 : day);
  }

long PrepDayEnd(const long day, const int day_end_min)
  {
   return(day_end_min > 0 && day_end_min < 1440 ? day + day_end_min * 60 : day + PREP_DAY);
  }

//| Saturday and Sunday belong to no trading day.                    |
bool PrepIsWeekday(const long day)
  {
   MqlDateTime d;
   TimeToStruct((datetime)day, d);
   return(d.day_of_week >= 1 && d.day_of_week <= 5);
  }

//| The frozen day is still the day of the newest bar - else it is   |
//| stale, and nothing of it is drawn or alerted (spec sec. 3).      |
bool PrepIsCurrent(const long frozen_day, const long newest_bar_time, const int day_end_min)
  {
   return(frozen_day != 0 && PrepDayOf(newest_bar_time, day_end_min) == frozen_day);
  }

string PrepDayText(const long day)
  {
   MqlDateTime d;
   TimeToStruct((datetime)day, d);
   return(StringFormat("%04d-%02d-%02d", d.year, d.mon, d.day));
  }

//| The bars opening in [from, to), in their order.                  |
int PrepSlice(const PrepBar &bars[], const long from, const long to, PrepBar &out[])
  {
   ArrayResize(out, 0);
   for(int i = 0; i < ArraySize(bars); i++)
     {
      if(bars[i].t < from || bars[i].t >= to)
         continue;
      int n = ArraySize(out);
      ArrayResize(out, n + 1);
      out[n] = bars[i];
     }
   return(ArraySize(out));
  }

//| The previous trading day: the nearest earlier weekday with bars  |
//| (Monday -> Friday; a holiday is passed over), at most 7 back.    |
long PrepPreviousDay(const PrepBar &m5[], const long day, const int day_end_min, PrepBar &out[])
  {
   for(int back = 1; back <= 7; back++)
     {
      long prev = day - back * PREP_DAY;
      if(!PrepIsWeekday(prev))
         continue;
      if(PrepSlice(m5, PrepDayStart(prev, day_end_min), PrepDayEnd(prev, day_end_min), out) > 0)
         return(prev);
     }
   ArrayResize(out, 0);
   return(0);
  }

//+------------------------------------------------------------------+
//| The touch lookback (D-982): the previous `lookback_days` trading |
//| days, each whole by BrokerDayEnd (Monday -> Friday), and today   |
//| up to OrEnd. Weekend bars belong to no day, so they never count. |
//| Clock hours did not: 48 h back from a Monday 09:30 is Saturday.  |
//+------------------------------------------------------------------+
//| The previous trading days, newest first; fewer when the M5 bars  |
//| hold fewer (PrepCompute already refuses a day with none).        |
int PrepLookbackDays(const PrepConfig &cfg, const PrepBar &m5[], const long day, long &days[])
  {
   ArrayResize(days, 0);
   PrepBar unused[];
   long from = day;
   for(int n = 0; n < cfg.lookback_days; n++)
     {
      long prev = PrepPreviousDay(m5, from, cfg.day_end_min, unused);
      if(prev == 0)
         break;
      ArrayResize(days, n + 1);
      days[n] = prev;
      from = prev;
     }
   return(ArraySize(days));
  }

//| Where the M1 read has to start: the oldest lookback day's start. |
long PrepLookbackFrom(const PrepConfig &cfg, const PrepBar &m5[], const long day)
  {
   long days[];
   int n = PrepLookbackDays(cfg, m5, day, days);
   long oldest = day;
   if(n > 0)
      oldest = days[n - 1];
   return(PrepDayStart(oldest, cfg.day_end_min));
  }

//| The bars opening in [from, to), added after those already there. |
void PrepAppendSlice(const PrepBar &bars[], const long from, const long to, PrepBar &out[])
  {
   PrepBar part[];
   PrepSlice(bars, from, to, part);
   int at = ArraySize(out);
   ArrayResize(out, at + ArraySize(part));
   for(int j = 0; j < ArraySize(part); j++)
      out[at + j] = part[j];
  }

//| The lookback's M1 bars, oldest day first, today's last.          |
int PrepLookback(const PrepConfig &cfg, const PrepBar &m5[], const PrepBar &m1[], const long day, PrepBar &back[])
  {
   ArrayResize(back, 0);
   long days[];
   int n = PrepLookbackDays(cfg, m5, day, days);
   for(int i = n - 1; i >= 0; i--)
      PrepAppendSlice(m1, PrepDayStart(days[i], cfg.day_end_min), PrepDayEnd(days[i], cfg.day_end_min), back);
   PrepAppendSlice(m1, PrepDayStart(day, cfg.day_end_min), day + cfg.or_end_min * 60, back);
   return(ArraySize(back));
  }

//+------------------------------------------------------------------+
//| ATR: the mean of n true ranges, kept as their sum                |
//+------------------------------------------------------------------+
long PrepTrueRange(const PrepBar &bars[], const int i)
  {
   long range = bars[i].h - bars[i].l;
   if(i == 0)
      return(range);
   long up = PrepAbs(bars[i].h - bars[i - 1].c);
   long down = PrepAbs(bars[i].l - bars[i - 1].c);
   return(PrepMax(range, PrepMax(up, down)));
  }

//| Sum of the n true ranges ending at `last`; -1 with fewer.        |
long PrepTrueRangeSum(const PrepBar &bars[], const int last, const int n)
  {
   if(last - n + 1 < 0 || last >= ArraySize(bars))
      return(-1);
   long sum = 0;
   for(int i = last - n + 1; i <= last; i++)
      sum += PrepTrueRange(bars, i);
   return(sum);
  }

//+------------------------------------------------------------------+
//| Touches: clusters of M1 bars that reach the level without        |
//| closing beyond it; >= 5 bars between two touches start another.  |
//+------------------------------------------------------------------+
int PrepTouches(const PrepBar &m1[], const long level, const bool above, const long tol)
  {
   int clusters = 0;
   int last = -1000000;
   for(int i = 0; i < ArraySize(m1); i++)
     {
      bool touch = above ? (m1[i].h >= level - tol && m1[i].c < level) : (m1[i].l <= level + tol && m1[i].c > level);
      if(!touch)
         continue;
      if(i - last - 1 >= 5)
         clusters++;
      last = i;
     }
   return(clusters);
  }

//+------------------------------------------------------------------+
//| The window's reading - SIG-A item 1, the same integers (D-855):  |
//| ratio = move / range in ten-thousandths, truncated toward zero;  |
//| move = |move| / ATR(14, M5) in hundredths, floored; a trend when |
//| ratio >= RatioMin and move >= AtrMult x ATR. < 60 bars: unknown. |
//+------------------------------------------------------------------+
bool PrepContextOf(const PrepConfig &cfg, const PrepBar &w[], PrepResult &r)
  {
   r.m5_bars = ArraySize(w);
   if(r.m5_bars < cfg.min_bars)
     {
      r.why = StringFormat("%d M5 bars in the window", r.m5_bars);
      return(false);
     }
   int n = r.m5_bars;
   r.open_first = w[0].o;
   r.close_last = w[n - 1].c;
   r.or_h = w[0].h;
   r.or_l = w[0].l;
   for(int i = 1; i < n; i++)
     {
      r.or_h = PrepMax(r.or_h, w[i].h);
      r.or_l = PrepMin(r.or_l, w[i].l);
     }
   long move = r.close_last - r.open_first;
   long range = r.or_h - r.or_l;
   r.atr5_sum = PrepTrueRangeSum(w, n - 1, cfg.atr_period);
   r.ratio_bp = range > 0 ? (move * 10000) / range : 0;
   r.move_h = r.atr5_sum > 0 ? (PrepAbs(move) * cfg.atr_period * 100) / r.atr5_sum : 0;
   bool moved = r.atr5_sum > 0 && PrepAbs(move) * cfg.atr_period * 100 >= cfg.atr_mult_h * r.atr5_sum;
   r.label = "RANGE";
   if(moved && range > 0 && move * 10000 >= cfg.ratio_min_bp * range)
      r.label = "TREND_UP";
   if(moved && range > 0 && move * 10000 <= -cfg.ratio_min_bp * range)
      r.label = "TREND_DOWN";
   return(true);
  }

//+------------------------------------------------------------------+
//| The whole prep of one broker day                                 |
//| m5: M5 bars covering the previous trading day and the window;    |
//| m1: M1 bars of the lookback before OrEnd. Bars at or after OrEnd |
//| may be in either array: they are never read (R4).                |
//+------------------------------------------------------------------+
bool PrepCompute(const PrepConfig &cfg, const PrepBar &m5[], const PrepBar &m1[], const long day, PrepResult &r)
  {
   ZeroMemory(r);
   r.day = day;
   r.known = false;
   long or_end = day + cfg.or_end_min * 60;
   PrepBar w[];
   PrepSlice(m5, day + cfg.or_start_min * 60, or_end, w);
   if(!PrepContextOf(cfg, w, r))
      return(false);

   PrepBar prev[];
   if(PrepPreviousDay(m5, day, cfg.day_end_min, prev) == 0)
     {
      r.why = "no previous trading day";
      return(false);
     }
   r.pdh = prev[0].h;
   r.pdl = prev[0].l;
   for(int i = 1; i < ArraySize(prev); i++)
     {
      r.pdh = PrepMax(r.pdh, prev[i].h);
      r.pdl = PrepMin(r.pdl, prev[i].l);
     }
   r.has_mm = r.label != "RANGE";
   if(r.label == "TREND_UP")
      r.mm = r.or_l + (r.pdh - r.pdl);
   if(r.label == "TREND_DOWN")
      r.mm = r.or_h - (r.pdh - r.pdl);
   if(cfg.round_step_pts <= 0)
     {
      r.why = "no round-number step";
      return(false);
     }
   r.rn_below = (r.close_last / cfg.round_step_pts) * cfg.round_step_pts;
   r.rn_above = r.rn_below + cfg.round_step_pts;

   PrepBar back[];
   int k = PrepLookback(cfg, m5, m1, day, back);
   r.atr1_sum = PrepTrueRangeSum(back, k - 1, cfg.atr_period);
   if(k < cfg.atr_period + 1 || r.atr1_sum <= 0 || r.atr5_sum <= 0)
     {
      r.why = "too few M1 bars for ATR1";
      return(false);
     }
   long tol = (cfg.touch_tol_h * r.atr1_sum) / (100 * cfg.atr_period);
   r.t_pdh = PrepTouches(back, r.pdh, true, tol);
   r.t_pdl = PrepTouches(back, r.pdl, false, tol);
   r.t_orh = PrepTouches(back, r.or_h, true, tol);
   r.t_orl = PrepTouches(back, r.or_l, false, tol);
   r.known = true;
   r.why = "";
   return(true);
  }

//+------------------------------------------------------------------+
//| The journal's file (spec sec. 6, as amended by D-937): a header, |
//| the CTX line, the levels, `#end,<n>`. Empty for an unknown day - |
//| no file at all. The freeze instant, not the wall clock, so a     |
//| re-init writes the same bytes (F5).                              |
//+------------------------------------------------------------------+
string PrepCsv(const PrepResult &r, const PrepConfig &cfg, const string symbol, const int digits)
  {
   if(!r.known)
      return("");
   string day = PrepDayText(r.day);
   string at = day + StringFormat("T%02d:%02d:00", cfg.or_end_min / 60, cfg.or_end_min % 60);
   string head = day + "," + symbol + ",";
   string lines[];
   int n = 0;
   ArrayResize(lines, 8);
   lines[n++] = head + "CTX,,," + r.label + ";ratio=" + PrepFixed(r.ratio_bp, 4) + ";move_atr=" + PrepFixed(r.move_h, 2)
                + ";atr5=" + PrepFixed(r.atr5_sum / cfg.atr_period, digits) + ";atr1=" + PrepFixed(r.atr1_sum / cfg.atr_period, digits)
                + ";m5_bars=" + IntegerToString(r.m5_bars) + ";close=" + PrepFixed(r.close_last, digits) + "," + at; // close: UX-8 A4 (D-979)
   lines[n++] = head + "PDH," + PrepFixed(r.pdh, digits) + "," + IntegerToString(r.t_pdh) + ",," + at;
   lines[n++] = head + "PDL," + PrepFixed(r.pdl, digits) + "," + IntegerToString(r.t_pdl) + ",," + at;
   lines[n++] = head + "OR-H," + PrepFixed(r.or_h, digits) + "," + IntegerToString(r.t_orh) + ",," + at;
   lines[n++] = head + "OR-L," + PrepFixed(r.or_l, digits) + "," + IntegerToString(r.t_orl) + ",," + at;
   if(r.has_mm)
      lines[n++] = head + "MM," + PrepFixed(r.mm, digits) + ",,," + at;
   lines[n++] = head + "RN," + PrepFixed(r.rn_above, digits) + ",,above," + at;
   lines[n++] = head + "RN," + PrepFixed(r.rn_below, digits) + ",,below," + at;
   string text = "broker_day,symbol,kind,price,touches_48h,label,computed_at\r\n";
   for(int i = 0; i < n; i++)
      text += lines[i] + "\r\n";
   return(text + "#end," + IntegerToString(n) + "\r\n");
  }

//| The file's name: the login first - Alpari's and FeneFX's XAUUSD  |
//| of one day are two files in the one Common folder (D-937).       |
string PrepFileName(const long login, const string symbol, const long day)
  {
   MqlDateTime d;
   TimeToStruct((datetime)day, d);
   return(StringFormat("%I64d_%s_%04d%02d%02d.csv", login, symbol, d.year, d.mon, d.day));
  }

//+------------------------------------------------------------------+
//| Alerts near the four tradable levels (spec sec. 5): once per     |
//| level per approach side per day; a side re-arms only once price  |
//| has left by >= 2 x the distance. A level price is already inside |
//| that band of when the day's state starts (a re-init) starts with |
//| both sides disarmed - no second alert for one approach (F5).     |
//+------------------------------------------------------------------+
struct PrepAlerts
  {
   bool              from_below[4];
   bool              from_above[4];
  };

void PrepAlertsInit(PrepAlerts &s, const long &levels[], const long bid, const long dist)
  {
   for(int i = 0; i < 4; i++)
     {
      bool inside = PrepAbs(bid - levels[i]) < 2 * dist;
      s.from_below[i] = !inside;
      s.from_above[i] = !inside;
     }
  }

//| One look at the price: which levels alert now. Returns how many. |
int PrepAlertsStep(PrepAlerts &s, const long &levels[], const long bid, const long dist, int &fired[])
  {
   ArrayResize(fired, 0);
   for(int i = 0; i < 4; i++)
     {
      long d = PrepAbs(bid - levels[i]);
      bool below = bid < levels[i];
      if(d >= 2 * dist)
        {
         if(below)
            s.from_below[i] = true;
         else
            s.from_above[i] = true;
         continue;
        }
      if(d > dist)
         continue;
      if(below && s.from_below[i])
        {
         s.from_below[i] = false;
        }
      else
         if(!below && s.from_above[i])
           {
            s.from_above[i] = false;
           }
         else
            continue;
      int n = ArraySize(fired);
      ArrayResize(fired, n + 1);
      fired[n] = i;
     }
   return(ArraySize(fired));
  }

//| MetaTrader's bars as points.                                     |
int PrepBarsOf(const MqlRates &rates[], const double point, PrepBar &out[])
  {
   int n = ArraySize(rates);
   ArrayResize(out, n);
   for(int i = 0; i < n; i++)
     {
      out[i].t = (long)rates[i].time;
      out[i].o = (long)MathRound(rates[i].open / point);
      out[i].h = (long)MathRound(rates[i].high / point);
      out[i].l = (long)MathRound(rates[i].low / point);
      out[i].c = (long)MathRound(rates[i].close / point);
     }
   return(n);
  }
//+------------------------------------------------------------------+
