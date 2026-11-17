//+------------------------------------------------------------------+
//| HamrahExecutorCore.mqh - what HamrahExecutor and its self-test   |
//| share (EXEC-2): the request reader, the checks of spec 4.2 in    |
//| their order, the order-type choice, and the answer and heartbeat |
//| writers. The contract is the journal's shared/executor/          |
//| protocol.ts and protocol-read.ts; this file follows them, never  |
//| the other way round.                                             |
//|                                                                  |
//| Files are plain key=value lines, each ended by a line feed, the  |
//| first v=1 and the last end=1 (D-704). They are read and written  |
//| as bytes (FILE_BIN, UTF-8), so no text-mode conversion ever adds |
//| a carriage return the journal would refuse (D-715).              |
//|                                                                  |
//| Prices and lots are doubles here only because the terminal's     |
//| functions take doubles; every file carries them as text at the   |
//| symbol's own digits (D-720).                                     |
//+------------------------------------------------------------------+
#define EXEC_DIR        "HamrahJournal\\exec\\"
#define EXEC_VERSION    "1.02"
#define STALE_SECONDS   30
// 1.02 (UX-10C): the most symbols expiry-<login>.txt lists, the chart's first (expiry-report.ts).
#define EXEC_MAX_EXPIRY_SYMBOLS 64

enum ExecMode
  {
   DRY_RUN = 0,   // DRY_RUN: checks with OrderCheck, places nothing
   LIVE = 1       // LIVE: places the pending order
  };

// The EA's inputs, as one value the self-test can build for itself.
struct ExecConfig
  {
   ExecMode          mode;
   bool              enabled;
   long              magic;
   double            max_lots;
   double            max_risk_pct;
   int               max_pendings;
   string            token;
   long              login;
  };

// What the checks need to know about the terminal at this moment.
struct ExecState
  {
   int               own_pendings;
   bool              killed;
   datetime          now;
  };

// A request as its file holds it: every value still text, as the journal wrote it.
struct ExecRequest
  {
   string            op;
   string            id;
   string            plan;
   string            login;
   string            symbol;
   string            side;
   string            entry;
   string            sl;
   string            tp;
   string            lots;
   string            expires_broker;
   string            cancel_price;     // 1.02: his Bid level, or "" - with cancel_when, or neither
   string            cancel_when;      // 1.02: GE or LE, fixed by the journal at the send
   string            created_broker;
   string            token;
   string            target;
   string            reason;
  };

// The order a PLACE request becomes, after normalising: what is checked, sent and answered.
struct ExecOrder
  {
   string            type_name;
   ENUM_ORDER_TYPE   type;
   double            price;
   double            sl;
   double            tp;
   double            lots;
   datetime          expiry;
   int               digits;
   int               lots_digits;
   uint              code;
  };

// One answer. An empty value is a key the answer does not carry.
struct ExecAck
  {
   string            id;
   string            status;
   string            order;
   string            position;
   string            type;
   string            price;
   string            sl;
   string            tp;
   string            lots;
   string            code;
   string            reason;
   string            cause;            // 1.02: PRICE on a REMOVED this EA made for his level; else ""
   string            at_broker;
  };

//+------------------------------------------------------------------+
//| The alphabets of protocol.ts, character by character.           |
//+------------------------------------------------------------------+
bool ExecIsDigit(const ushort c) { return(c >= '0' && c <= '9'); }
bool ExecIsLower(const ushort c) { return(c >= 'a' && c <= 'z'); }
bool ExecIsUpper(const ushort c) { return(c >= 'A' && c <= 'Z'); }

// ID: eight of 0-9 a-z.
bool ExecMatchId(const string s)
  {
   if(StringLen(s) != 8)
      return(false);
   for(int i = 0; i < 8; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(!ExecIsDigit(c) && !ExecIsLower(c))
         return(false);
     }
   return(true);
  }

// LOGIN and TICKET: digits, no leading zero, up to max_len.
bool ExecMatchNumber(const string s, const int max_len)
  {
   int n = StringLen(s);
   if(n < 1 || n > max_len || StringGetCharacter(s, 0) == '0')
      return(false);
   for(int i = 0; i < n; i++)
      if(!ExecIsDigit(StringGetCharacter(s, i)))
         return(false);
   return(true);
  }

// DECIMAL: digits, then optionally a dot and digits.
bool ExecMatchDecimal(const string s)
  {
   int n = StringLen(s);
   int dot = StringFind(s, ".");
   if(n == 0 || dot == 0 || dot == n - 1)
      return(false);
   for(int i = 0; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(!ExecIsDigit(c) && !(c == '.' && i == dot))
         return(false);
     }
   return(true);
  }

// BROKER_TIME: 2026-10-22T12:52:00.
bool ExecMatchBrokerTime(const string s)
  {
   if(StringLen(s) != 19)
      return(false);
   for(int i = 0; i < 19; i++)
     {
      ushort c = StringGetCharacter(s, i);
      bool ok;
      if(i == 4 || i == 7)
         ok = c == '-';
      else
         if(i == 10)
            ok = c == 'T';
         else
            if(i == 13 || i == 16)
               ok = c == ':';
            else
               ok = ExecIsDigit(c);
      if(!ok)
         return(false);
     }
   return(true);
  }

// UUID: 8-4-4-4-12 of 0-9 a-f.
bool ExecMatchUuid(const string s)
  {
   if(StringLen(s) != 36)
      return(false);
   for(int i = 0; i < 36; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(i == 8 || i == 13 || i == 18 || i == 23)
        {
         if(c != '-')
            return(false);
        }
      else
         if(!ExecIsDigit(c) && !(c >= 'a' && c <= 'f'))
            return(false);
     }
   return(true);
  }

// SYMBOL (1-31 of A-Z a-z 0-9 . _ # + -) and TOKEN (16-64 of A-Z a-z 0-9 _ -).
bool ExecMatchWord(const string s, const int min_len, const int max_len, const string marks)
  {
   int n = StringLen(s);
   if(n < min_len || n > max_len)
      return(false);
   for(int i = 0; i < n; i++)
     {
      ushort c = StringGetCharacter(s, i);
      if(!ExecIsDigit(c) && !ExecIsLower(c) && !ExecIsUpper(c) && StringFind(marks, ShortToString(c)) < 0)
         return(false);
     }
   return(true);
  }

// One of a comma-separated list, whole.
bool ExecIsOneOf(const string s, const string list)
  {
   string items[];
   int n = StringSplit(list, ',', items);
   for(int i = 0; i < n; i++)
      if(items[i] == s)
         return(true);
   return(false);
  }

//+------------------------------------------------------------------+
//| Broker wall-clock text <-> datetime.                             |
//+------------------------------------------------------------------+
datetime ExecTimeOf(const string text)
  {
   string t = text;
   StringReplace(t, "-", ".");
   StringReplace(t, "T", " ");
   return(StringToTime(t));
  }

string ExecTimeText(const datetime when)
  {
   MqlDateTime t;
   TimeToStruct(when, t);
   return(StringFormat("%04d-%02d-%02dT%02d:%02d:%02d", t.year, t.mon, t.day, t.hour, t.min, t.sec));
  }

// Every field of a request empty - a struct is reused by reference, and a string never set may be NULL, not "".
void ExecRequestClear(ExecRequest &r)
  {
   r.op = "";
   r.id = "";
   r.plan = "";
   r.login = "";
   r.symbol = "";
   r.side = "";
   r.entry = "";
   r.sl = "";
   r.tp = "";
   r.lots = "";
   r.expires_broker = "";
   r.cancel_price = "";
   r.cancel_when = "";
   r.created_broker = "";
   r.token = "";
   r.target = "";
   r.reason = "";
  }

//+------------------------------------------------------------------+
//| A request read back - parseRequest's rules. 1: read. 0: no end=1 |
//| yet, so not a file at all (skipped, read again on the next pass).|
//| -1: a whole file that is not a request (BAD_FILE).               |
//+------------------------------------------------------------------+
int ExecParseRequest(const string text, ExecRequest &r)
  {
   ExecRequestClear(r);   // 1.02: nothing of a struct read before survives into this one
   int n = StringLen(text);
   if(n < 6 || StringSubstr(text, n - 6) != "end=1\n")
      return(0);
   string lines[];
   int count = StringSplit(StringSubstr(text, 0, n - 1), '\n', lines);
   if(count < 2 || lines[0] != "v=1" || lines[count - 1] != "end=1")
      return(-1);
   string allowed = "op,id,plan,login,symbol,side,entry,sl,tp,lots,expires_broker,cancel_price,cancel_when,created_broker,token,target,reason";
   string seen = ",";
   int keys = 0;
   for(int i = 1; i < count - 1; i++)
     {
      int at = StringFind(lines[i], "=");
      if(at <= 0)
         return(-1);
      string key = StringSubstr(lines[i], 0, at);
      string value = StringSubstr(lines[i], at + 1);
      if(!ExecIsOneOf(key, allowed) || StringFind(seen, "," + key + ",") >= 0 || value == "")
         return(-1);
      if(StringFind(value, "\r") >= 0)
         return(-1);
      seen += key + ",";
      keys++;
      if(key == "op") r.op = value;
      else if(key == "id") r.id = value;
      else if(key == "plan") r.plan = value;
      else if(key == "login") r.login = value;
      else if(key == "symbol") r.symbol = value;
      else if(key == "side") r.side = value;
      else if(key == "entry") r.entry = value;
      else if(key == "sl") r.sl = value;
      else if(key == "tp") r.tp = value;
      else if(key == "lots") r.lots = value;
      else if(key == "expires_broker") r.expires_broker = value;
      else if(key == "cancel_price") r.cancel_price = value;
      else if(key == "cancel_when") r.cancel_when = value;
      else if(key == "created_broker") r.created_broker = value;
      else if(key == "token") r.token = value;
      else if(key == "target") r.target = value;
      else if(key == "reason") r.reason = value;
     }
   if(!ExecIsOneOf(r.op, "PLACE,CANCEL,CANCEL_ALL") || !ExecMatchId(r.id) || !ExecMatchNumber(r.login, 18)
      || !ExecMatchBrokerTime(r.created_broker) || !ExecMatchWord(r.token, 16, 64, "_-"))
      return(-1);
   if(r.op == "PLACE")
     {
      // 13 keys, or 15 with both of the price cancel's (1.02, UX-10C); one of them alone (14) is BAD_FILE (M2).
      bool priced = StringLen(r.cancel_price) > 0 || StringLen(r.cancel_when) > 0;
      if(keys != (priced ? 15 : 13) || !ExecMatchUuid(r.plan) || !ExecMatchWord(r.symbol, 1, 31, "._#+-") || !ExecIsOneOf(r.side, "BUY,SELL")
         || !ExecMatchDecimal(r.entry) || !ExecMatchDecimal(r.sl) || !ExecMatchDecimal(r.tp) || !ExecMatchDecimal(r.lots)
         || !ExecMatchBrokerTime(r.expires_broker))
         return(-1);
      if(priced && (!ExecMatchDecimal(r.cancel_price) || !ExecIsOneOf(r.cancel_when, "GE,LE")))
         return(-1);
      return(1);
     }
   if(!ExecIsOneOf(r.reason, "OWNER,PLAN_CLOSED,GATE_R1,GATE_R6,GATE_R29,GATE_R9,DAY_END"))
      return(-1);
   if(r.op == "CANCEL")
      return(keys == 7 && ExecMatchId(r.target) ? 1 : -1);
   return(keys == 6 ? 1 : -1);
  }

//+------------------------------------------------------------------+
//| formatRequest's key order - for the self-test's fixtures only.   |
//+------------------------------------------------------------------+
string ExecFormatRequest(const ExecRequest &r)
  {
   string s = "v=1\nop=" + r.op + "\nid=" + r.id + "\n";
   if(r.op == "PLACE")
     {
      s += "plan=" + r.plan + "\nlogin=" + r.login + "\nsymbol=" + r.symbol + "\nside=" + r.side + "\nentry=" + r.entry
           + "\nsl=" + r.sl + "\ntp=" + r.tp + "\nlots=" + r.lots + "\nexpires_broker=" + r.expires_broker + "\n";
      if(StringLen(r.cancel_price) > 0)
         s += "cancel_price=" + r.cancel_price + "\ncancel_when=" + r.cancel_when + "\n";
      s += "created_broker=" + r.created_broker + "\ntoken=" + r.token + "\n";
     }
   else
     {
      if(r.op == "CANCEL")
         s += "target=" + r.target + "\n";
      s += "login=" + r.login + "\ncreated_broker=" + r.created_broker + "\ntoken=" + r.token + "\nreason=" + r.reason + "\n";
     }
   return(s + "end=1\n");
  }

//+------------------------------------------------------------------+
//| formatAck's key order: id, status, then what the answer carries, |
//| at_broker last, end=1.                                           |
//+------------------------------------------------------------------+
string ExecFormatAck(const ExecAck &a)
  {
   string s = "v=1\nid=" + a.id + "\nstatus=" + a.status + "\n";
   if(a.order != "") s += "order=" + a.order + "\n";
   if(a.position != "") s += "position=" + a.position + "\n";
   if(a.type != "") s += "type=" + a.type + "\n";
   if(a.price != "") s += "price=" + a.price + "\n";
   if(a.sl != "") s += "sl=" + a.sl + "\n";
   if(a.tp != "") s += "tp=" + a.tp + "\n";
   if(a.lots != "") s += "lots=" + a.lots + "\n";
   if(a.code != "") s += "code=" + a.code + "\n";
   if(a.reason != "") s += "reason=" + a.reason + "\n";
   if(StringLen(a.cause) > 0) s += "cause=" + a.cause + "\n";
   return(s + "at_broker=" + a.at_broker + "\nend=1\n");
  }

// `trade_allowed` (1.01, WRAP-3-LIVE item 1, D-761): the terminal's «Algo Trading» button AND this EA's own permission,
// so the journal's send dialog says it is off BEFORE the press — 10027 was the first live send's refusal.
string ExecFormatHeartbeat(const ExecConfig &cfg, const bool enabled, const bool trade_allowed, const datetime now)
  {
   return(StringFormat("v=1\nlogin=%I64d\nmode=%s\nenabled=%s\ntrade_allowed=%s\nmagic=%I64d\nversion=%s\nat_broker=%s\nend=1\n",
                       cfg.login, cfg.mode == LIVE ? "LIVE" : "DRY_RUN", enabled ? "1" : "0", trade_allowed ? "1" : "0", cfg.magic, EXEC_VERSION,
                       ExecTimeText(now)));
  }

// An answer with nothing in it but who it is for.
void ExecAckStart(ExecAck &a, const string id, const string status, const datetime now)
  {
   a.id = id;
   a.status = status;
   a.order = "";
   a.position = "";
   a.type = "";
   a.price = "";
   a.sl = "";
   a.tp = "";
   a.lots = "";
   a.code = "";
   a.reason = "";
   a.cause = "";
   a.at_broker = ExecTimeText(now);
  }

// The order as the answer carries it: WOULD_PLACE and PLACED.
void ExecAckOrder(ExecAck &a, const ExecOrder &o)
  {
   a.type = o.type_name;
   a.price = DoubleToString(o.price, o.digits);
   a.sl = DoubleToString(o.sl, o.digits);
   a.tp = DoubleToString(o.tp, o.digits);
   a.lots = DoubleToString(o.lots, o.lots_digits);
   a.code = IntegerToString((long)o.code);
  }

//+------------------------------------------------------------------+
//| Files under Common\Files, read and written as bytes.            |
//+------------------------------------------------------------------+
bool ExecReadText(const string path, string &text)
  {
   ResetLastError();
   int handle = FileOpen(path, FILE_READ | FILE_BIN | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_COMMON);
   if(handle == INVALID_HANDLE)
      return(false);
   int size = (int)FileSize(handle);
   uchar bytes[];
   int got = 0;
   if(size > 0)
     {
      ArrayResize(bytes, size);
      got = (int)FileReadArray(handle, bytes, 0, size);
     }
   FileClose(handle);
   if(got != size)
      return(false);
   text = size == 0 ? "" : CharArrayToString(bytes, 0, size, CP_UTF8);
   return(true);
  }

// Whole or not at all: written beside as .tmp-<leaf>, then moved onto <leaf>. A reader never sees half a file.
bool ExecWriteFile(const string folder, const string leaf, const string text, const bool replace)
  {
   uchar bytes[];
   int n = StringToCharArray(text, bytes, 0, WHOLE_ARRAY, CP_UTF8) - 1;   // without the terminating zero
   string temporary = folder + ".tmp-" + leaf;
   ResetLastError();
   int handle = FileOpen(temporary, FILE_WRITE | FILE_BIN | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_COMMON);
   if(handle == INVALID_HANDLE)
      return(false);
   bool ok = n > 0 && FileWriteArray(handle, bytes, 0, n) == (uint)n;
   FileClose(handle);
   if(!ok)
      return(false);
   return(FileMove(temporary, FILE_COMMON, folder + leaf, FILE_COMMON | (replace ? FILE_REWRITE : 0)));
  }

//+------------------------------------------------------------------+
//| The order type the entry calls for, or "" when it is too close   |
//| to the price to be a pending order. Never a market order.        |
//+------------------------------------------------------------------+
string ExecChooseType(const string symbol, const string side, const double entry, ENUM_ORDER_TYPE &type)
  {
   MqlTick tick;
   if(!SymbolInfoTick(symbol, tick))
      return("");
   double point = SymbolInfoDouble(symbol, SYMBOL_POINT);
   long stops = SymbolInfoInteger(symbol, SYMBOL_TRADE_STOPS_LEVEL);
   long freeze = SymbolInfoInteger(symbol, SYMBOL_TRADE_FREEZE_LEVEL);
   double gap = (double)MathMax(stops, freeze) * point;
   if(side == "BUY")
     {
      if(entry < tick.ask - gap) { type = ORDER_TYPE_BUY_LIMIT; return("BUY_LIMIT"); }
      if(entry > tick.ask + gap) { type = ORDER_TYPE_BUY_STOP; return("BUY_STOP"); }
      return("");
     }
   if(entry > tick.bid + gap) { type = ORDER_TYPE_SELL_LIMIT; return("SELL_LIMIT"); }
   if(entry < tick.bid - gap) { type = ORDER_TYPE_SELL_STOP; return("SELL_STOP"); }
   return("");
  }

// Digits a volume step needs: 0.01 -> 2.
int ExecStepDigits(const double step)
  {
   for(int d = 0; d < 8; d++)
     {
      double scaled = step * MathPow(10, d);
      if(MathAbs(scaled - MathRound(scaled)) < 1e-7)
         return(d);
     }
   return(8);
  }

// A price on the symbol's tick grid, at its digits.
double ExecOnTick(const double price, const double tick_size, const int digits)
  {
   if(tick_size <= 0)
      return(NormalizeDouble(price, digits));
   return(NormalizeDouble(MathRound(price / tick_size) * tick_size, digits));
  }

//+------------------------------------------------------------------+
//| 1.02 (UX-10C): has the Bid reached his level? GE: at or above    |
//| it; LE: at or below. Compared as whole points at the symbol's    |
//| digits, so no float noise decides it. A Bid of 0 or less, or a   |
//| level of 0 or less, is never reached: a zero or failed tick      |
//| never removes an order (data-integrity-reviewer, M1).            |
//+------------------------------------------------------------------+
bool ExecPriceReached(const string when, const double level, const double bid, const int digits)
  {
   if(bid <= 0 || level <= 0 || digits < 0 || digits > 8)
      return(false);
   double scale = MathPow(10, digits);
   long b = (long)MathRound(bid * scale);
   long x = (long)MathRound(level * scale);
   if(when == "GE")
      return(b >= x);
   if(when == "LE")
      return(b <= x);
   return(false);
  }

//+------------------------------------------------------------------+
//| 1.02 (UX-10C, his Q2): how a pending order of this symbol is     |
//| cancelled at its time, read from this terminal for the account   |
//| it is on - nothing assumed per broker. SPECIFIED: the broker     |
//| removes it at that time. DAY: this EA at that time, the broker   |
//| at the trading day's end. GTC: this EA alone.                    |
//+------------------------------------------------------------------+
string ExecExpiryKind(const string symbol)
  {
   long modes = SymbolInfoInteger(symbol, SYMBOL_EXPIRATION_MODE);
   if((modes & SYMBOL_EXPIRATION_SPECIFIED) != 0)
      return("SPECIFIED");
   if((modes & SYMBOL_EXPIRATION_DAY) != 0)
      return("DAY");
   return("GTC");
  }

// The Experts tab's words for an expiry kind.
string ExecExpiryText(const string kind)
  {
   if(kind == "SPECIFIED")
      return("by the broker at the order's own time - with MetaTrader closed too (SPECIFIED)");
   if(kind == "DAY")
      return("by this EA at the order's time while MetaTrader is open; by the broker at the trading day's end (DAY)");
   return("by this EA only, at the order's time - MetaTrader must stay open (GTC)");
  }

//+------------------------------------------------------------------+
//| 1.02: expiry-<login>.txt - each symbol's kind, the chart's first,|
//| then the Market Watch's, at most EXEC_MAX_EXPIRY_SYMBOLS. A name |
//| out of the journal's SYMBOL alphabet is left out (it would make  |
//| the whole file unreadable there). "" when nothing can be listed. |
//+------------------------------------------------------------------+
string ExecFormatExpiry(const long login, const string first, const datetime now)
  {
   string modes = "";
   int listed = 0;
   if(ExecMatchWord(first, 1, 31, "._#+-"))
     {
      modes = first + ":" + ExecExpiryKind(first);
      listed = 1;
     }
   int total = SymbolsTotal(true);
   for(int i = 0; i < total && listed < EXEC_MAX_EXPIRY_SYMBOLS; i++)
     {
      string symbol = SymbolName(i, true);
      if(symbol == first || !ExecMatchWord(symbol, 1, 31, "._#+-"))
         continue;
      modes += (listed == 0 ? "" : ",") + symbol + ":" + ExecExpiryKind(symbol);
      listed++;
     }
   if(listed == 0)
      return("");
   return(StringFormat("v=1\nlogin=%I64d\nmodes=%s\nat_broker=%s\nend=1\n", login, modes, ExecTimeText(now)));
  }

//+------------------------------------------------------------------+
//| Everything about the order except its action - the caller sets   |
//| that last, on its own line, just before the order is sent or     |
//| checked (the guard's X3).                                        |
//+------------------------------------------------------------------+
void ExecFillPending(MqlTradeRequest &request, const ExecRequest &r, const ExecConfig &cfg, const ExecOrder &o)
  {
   request.symbol = r.symbol;
   request.volume = o.lots;
   request.type = o.type;
   request.price = o.price;
   request.sl = o.sl;
   request.tp = o.tp;
   request.deviation = 0;
   request.magic = (ulong)cfg.magic;
   request.comment = "H#" + r.id;
   // 1.02 (M7, his Q2): the broker's own time when the symbol allows it; else the trading day's end as the backstop;
   // else GTC. In every case but SPECIFIED this EA removes it at expires_broker itself (Reconcile).
   string kind = ExecExpiryKind(r.symbol);
   if(kind == "SPECIFIED")
     {
      request.type_time = ORDER_TIME_SPECIFIED;
      request.expiration = o.expiry;
     }
   else
      if(kind == "DAY")
         request.type_time = ORDER_TIME_DAY;
      else
         request.type_time = ORDER_TIME_GTC;
   long filling = SymbolInfoInteger(r.symbol, SYMBOL_FILLING_MODE);
   if((filling & SYMBOL_FILLING_FOK) != 0)
      request.type_filling = ORDER_FILLING_FOK;
   else
      if((filling & SYMBOL_FILLING_IOC) != 0)
         request.type_filling = ORDER_FILLING_IOC;
      else
         request.type_filling = ORDER_FILLING_RETURN;
  }

//+------------------------------------------------------------------+
//| A PLACE request judged, spec 4.2 in its order. "" = it may go;   |
//| the order is then filled in, normalised, and OrderCheck passed.  |
//| Otherwise the refusal code; o.code holds a retcode when one      |
//| explains it. BAD_FILE is the caller's: it is a request that      |
//| could not be read. already_processed: its id was seen before.   |
//+------------------------------------------------------------------+
string ExecCheckPlace(const ExecRequest &r, const ExecConfig &cfg, const ExecState &st, const bool already_processed, ExecOrder &o)
  {
   o.code = 0;
   if(cfg.token == "" || r.token != cfg.token)
      return("BAD_TOKEN");
   if(StringToInteger(r.login) != cfg.login)
      return("WRONG_LOGIN");
   if(st.now - ExecTimeOf(r.created_broker) > STALE_SECONDS)
      return("STALE");
   if(already_processed)
      return("DUPLICATE_ID");
   bool custom = false;
   if(!SymbolExist(r.symbol, custom) || !SymbolSelect(r.symbol, true))
      return("UNKNOWN_SYMBOL");
   MqlTick tick;
   if(!SymbolInfoTick(r.symbol, tick) || tick.bid <= 0 || tick.ask <= 0)
      return("UNKNOWN_SYMBOL");
   o.digits = (int)SymbolInfoInteger(r.symbol, SYMBOL_DIGITS);
   double tick_size = SymbolInfoDouble(r.symbol, SYMBOL_TRADE_TICK_SIZE);
   o.price = ExecOnTick(StringToDouble(r.entry), tick_size, o.digits);
   o.sl = ExecOnTick(StringToDouble(r.sl), tick_size, o.digits);
   o.tp = ExecOnTick(StringToDouble(r.tp), tick_size, o.digits);
   bool buy = r.side == "BUY";
   if(o.sl <= 0)
      return("NO_SL");
   if(o.tp <= 0)
      return("NO_TP");
   if(buy ? o.sl >= o.price : o.sl <= o.price)
      return("SL_WRONG_SIDE");
   if(buy ? o.tp <= o.price : o.tp >= o.price)
      return("TP_WRONG_SIDE");
   o.type_name = ExecChooseType(r.symbol, r.side, o.price, o.type);
   if(o.type_name == "")
      return("TOO_CLOSE");
   double asked = StringToDouble(r.lots);
   double step = SymbolInfoDouble(r.symbol, SYMBOL_VOLUME_STEP);
   double min_lots = SymbolInfoDouble(r.symbol, SYMBOL_VOLUME_MIN);
   double max_lots = SymbolInfoDouble(r.symbol, SYMBOL_VOLUME_MAX);
   o.lots_digits = ExecStepDigits(step);
   o.lots = step > 0 ? NormalizeDouble(MathFloor(asked / step + 1e-7) * step, o.lots_digits) : 0;
   if(o.lots < min_lots - 1e-9 || o.lots > max_lots + 1e-9 || o.lots <= 0)
      return("LOTS_INVALID");
   if(cfg.max_lots <= 0 || o.lots > cfg.max_lots + 1e-9 || o.lots > asked + 1e-9)
      return("LOTS_ABOVE_MAX");
   double profit = 0;
   if(!OrderCalcProfit(buy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL, r.symbol, o.lots, o.price, o.sl, profit))
     {
      o.code = (uint)GetLastError();
      return("RISK_ABOVE_MAX");
     }
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   if(equity <= 0 || -profit > equity * cfg.max_risk_pct / 100.0)
      return("RISK_ABOVE_MAX");
   if(st.own_pendings >= cfg.max_pendings)
      return("MAX_PENDINGS");
   o.expiry = ExecTimeOf(r.expires_broker);
   if(o.expiry <= st.now)
      return("EXPIRY_INVALID");
   if(!cfg.enabled || st.killed)
      return("DISABLED");
   MqlTradeRequest check_request;
   MqlTradeCheckResult check;
   ZeroMemory(check_request);
   ZeroMemory(check);
   ExecFillPending(check_request, r, cfg, o);
   check_request.action = TRADE_ACTION_PENDING;
   bool passed = OrderCheck(check_request, check);
   o.code = check.retcode;
   if(!passed)
      return("SEND_FAILED");
   return("");
  }

//+------------------------------------------------------------------+
//| A CANCEL or CANCEL_ALL judged: the codes a cancel can have       |
//| (CANCEL_REFUSAL_CODES), in the same order. "" = carry it out.    |
//+------------------------------------------------------------------+
string ExecCheckCancel(const ExecRequest &r, const ExecConfig &cfg, const ExecState &st, const bool already_processed)
  {
   if(cfg.token == "" || r.token != cfg.token)
      return("BAD_TOKEN");
   if(StringToInteger(r.login) != cfg.login)
      return("WRONG_LOGIN");
   if(st.now - ExecTimeOf(r.created_broker) > STALE_SECONDS)
      return("STALE");
   if(already_processed)
      return("DUPLICATE_ID");
   if(!cfg.enabled || st.killed)
      return("DISABLED");
   return("");
  }
//+------------------------------------------------------------------+
