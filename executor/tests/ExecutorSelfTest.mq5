//+------------------------------------------------------------------+
//| ExecutorSelfTest.mq5 - HamrahExecutor's checks, run on fixtures  |
//| (EXEC-2 item 3). A script: drag it onto an XAUUSD chart of the   |
//| demo. It places nothing - DRY_RUN, OrderCheck at most.           |
//|                                                                  |
//| For each case it writes a request file into                      |
//|   Common\Files\HamrahJournal\exec\selftest\                      |
//| reads it back through the EA's own reader, judges it with the    |
//| EA's own checks, and writes the answer the EA would write. Then  |
//| selftest-result.txt: one line per case,                          |
//|   v1,<case>,<id>,<expected>,<got>,<PASS|FAIL>                    |
//| Every refusal code of spec 4.2 is expected once, but SEND_FAILED:|
//| that is the trade server refusing a checked order, which no      |
//| fixture can cause on purpose. And one WOULD_PLACE per order type.|
//|                                                                  |
//| 1.02 (UX-10C): a PLACE with his price cancel (15 keys) accepted, |
//| one of its keys alone (14) and an unknown side BAD_FILE, a       |
//| REMOVED cause=PRICE answer written as the EA writes it, and      |
//| ExecPriceReached's own cases - expected TRUE or FALSE, id "-",   |
//| no file. Past the ~250-line rule like the EA (D-320, D-721).     |
//|                                                                  |
//| The EA never reads selftest\ - it reads only exec\req-*.txt.    |
//| Copy the selftest folder to executor\tests\selftest-output\ in   |
//| the journal, and pnpm verify reads it (selftest-output test).    |
//+------------------------------------------------------------------+
#property copyright "Hamrah journal"
#property version   "1.02"
#property description "Runs HamrahExecutor's checks on fixture requests, in DRY_RUN. Places nothing."

#include <HamrahJournal\HamrahExecutorCore.mqh>

const string SELFTEST_DIR = "HamrahJournal\\exec\\selftest\\";
const string SELFTEST_TOKEN = "selftest-token-0123456789";

long   g_login = 0;
string g_symbol = "";
double g_point = 0;
double g_tick_size = 0;
int    g_digits = 0;
double g_min_lots = 0;
int    g_lots_digits = 2;
double g_gap = 0;
double g_risk = 0;
string g_lines[];
int    g_cases = 0;
int    g_failures = 0;

void OnStart()
  {
   g_login = AccountInfoInteger(ACCOUNT_LOGIN);
   g_symbol = _Symbol;
   MqlTick tick;
   if(g_login == 0 || !SymbolInfoTick(g_symbol, tick) || tick.bid <= 0)
     {
      Print("ExecutorSelfTest: no login or no price on this chart; connect, open the XAUUSD chart and run it again.");
      return;
     }
   FolderCreate("HamrahJournal", FILE_COMMON);
   FolderCreate("HamrahJournal\\exec", FILE_COMMON);
   FolderCreate("HamrahJournal\\exec\\selftest", FILE_COMMON);
   g_point = SymbolInfoDouble(g_symbol, SYMBOL_POINT);
   g_tick_size = SymbolInfoDouble(g_symbol, SYMBOL_TRADE_TICK_SIZE);
   g_digits = (int)SymbolInfoInteger(g_symbol, SYMBOL_DIGITS);
   g_min_lots = SymbolInfoDouble(g_symbol, SYMBOL_VOLUME_MIN);
   g_lots_digits = ExecStepDigits(SymbolInfoDouble(g_symbol, SYMBOL_VOLUME_STEP));
   long level = MathMax(SymbolInfoInteger(g_symbol, SYMBOL_TRADE_STOPS_LEVEL), SymbolInfoInteger(g_symbol, SYMBOL_TRADE_FREEZE_LEVEL));
   g_gap = (double)level * g_point + 300 * g_point;   // well outside the stops level
   g_risk = 200 * g_point;
   datetime now = TimeTradeServer();
   double buy_limit = tick.ask - g_gap;

   ExecRequest r;
   ExecConfig cfg;
   ExecState st;

   Fresh(r, cfg, st, 1, "BUY", buy_limit);
   string whole = ExecFormatRequest(r);
   string no_side = whole;
   StringReplace(no_side, "side=BUY\n", "");
   Run("bad-file", r, no_side, cfg, st, false, "BAD_FILE");
   Fresh(r, cfg, st, 2, "BUY", buy_limit);
   whole = ExecFormatRequest(r);
   Run("incomplete", r, StringSubstr(whole, 0, StringLen(whole) - 6), cfg, st, false, "ABSENT");

   Fresh(r, cfg, st, 3, "BUY", buy_limit);
   r.token = "wrong-token-000000000";
   Run("bad-token", r, "", cfg, st, false, "BAD_TOKEN");
   Fresh(r, cfg, st, 4, "BUY", buy_limit);
   r.login = IntegerToString(g_login + 1);
   Run("wrong-login", r, "", cfg, st, false, "WRONG_LOGIN");
   Fresh(r, cfg, st, 5, "BUY", buy_limit);
   r.created_broker = ExecTimeText(now - 120);
   Run("stale", r, "", cfg, st, false, "STALE");
   Fresh(r, cfg, st, 6, "BUY", buy_limit);
   Run("duplicate-id", r, "", cfg, st, true, "DUPLICATE_ID");
   Fresh(r, cfg, st, 7, "BUY", buy_limit);
   r.symbol = "NOSUCHSYMBOL1";
   Run("unknown-symbol", r, "", cfg, st, false, "UNKNOWN_SYMBOL");
   Fresh(r, cfg, st, 8, "BUY", buy_limit);
   r.sl = "0";
   Run("no-sl", r, "", cfg, st, false, "NO_SL");
   Fresh(r, cfg, st, 9, "BUY", buy_limit);
   r.tp = "0";
   Run("no-tp", r, "", cfg, st, false, "NO_TP");
   Fresh(r, cfg, st, 10, "BUY", buy_limit);
   r.sl = Price(buy_limit + g_risk);
   Run("sl-wrong-side", r, "", cfg, st, false, "SL_WRONG_SIDE");
   Fresh(r, cfg, st, 11, "BUY", buy_limit);
   r.tp = Price(buy_limit - g_risk / 2);
   Run("tp-wrong-side", r, "", cfg, st, false, "TP_WRONG_SIDE");
   Fresh(r, cfg, st, 12, "BUY", tick.ask);
   Run("too-close", r, "", cfg, st, false, "TOO_CLOSE");
   Fresh(r, cfg, st, 13, "BUY", buy_limit);
   r.lots = DoubleToString(g_min_lots / 10, g_lots_digits + 1);
   Run("lots-invalid", r, "", cfg, st, false, "LOTS_INVALID");
   Fresh(r, cfg, st, 14, "BUY", buy_limit);
   cfg.max_lots = g_min_lots;
   r.lots = DoubleToString(g_min_lots * 2, g_lots_digits);
   Run("lots-above-max", r, "", cfg, st, false, "LOTS_ABOVE_MAX");
   Fresh(r, cfg, st, 15, "BUY", buy_limit);
   cfg.max_risk_pct = 0.000001;
   Run("risk-above-max", r, "", cfg, st, false, "RISK_ABOVE_MAX");
   Fresh(r, cfg, st, 16, "BUY", buy_limit);
   st.own_pendings = cfg.max_pendings;
   Run("max-pendings", r, "", cfg, st, false, "MAX_PENDINGS");
   Fresh(r, cfg, st, 17, "BUY", buy_limit);
   r.expires_broker = ExecTimeText(now - 60);
   Run("expiry-invalid", r, "", cfg, st, false, "EXPIRY_INVALID");
   Fresh(r, cfg, st, 18, "BUY", buy_limit);
   cfg.enabled = false;
   Run("disabled", r, "", cfg, st, false, "DISABLED");
   Fresh(r, cfg, st, 19, "BUY", buy_limit);
   st.killed = true;
   Run("disabled-by-kill", r, "", cfg, st, false, "DISABLED");

   Fresh(r, cfg, st, 20, "BUY", buy_limit);
   Run("buy-limit", r, "", cfg, st, false, "WOULD_PLACE:BUY_LIMIT");
   Fresh(r, cfg, st, 21, "BUY", tick.ask + g_gap);
   Run("buy-stop", r, "", cfg, st, false, "WOULD_PLACE:BUY_STOP");
   Fresh(r, cfg, st, 22, "SELL", tick.bid + g_gap);
   Run("sell-limit", r, "", cfg, st, false, "WOULD_PLACE:SELL_LIMIT");
   Fresh(r, cfg, st, 23, "SELL", tick.bid - g_gap);
   Run("sell-stop", r, "", cfg, st, false, "WOULD_PLACE:SELL_STOP");

   // 1.02 (UX-10C): his price cancel. The EA reads it and keeps it; the journal judged its side and its level.
   Fresh(r, cfg, st, 24, "BUY", buy_limit);
   r.cancel_price = Price(tick.bid + g_gap);
   r.cancel_when = "GE";
   Run("price-cancel", r, "", cfg, st, false, "WOULD_PLACE:BUY_LIMIT");
   Fresh(r, cfg, st, 25, "BUY", buy_limit);
   r.cancel_price = Price(tick.bid + g_gap);
   r.cancel_when = "GE";
   string half = ExecFormatRequest(r);
   StringReplace(half, "cancel_when=GE\n", "");
   Run("price-cancel-half", r, half, cfg, st, false, "BAD_FILE");
   Fresh(r, cfg, st, 26, "BUY", buy_limit);
   r.cancel_price = Price(tick.bid + g_gap);
   r.cancel_when = "EQ";
   Run("price-cancel-unknown-side", r, "", cfg, st, false, "BAD_FILE");
   Fresh(r, cfg, st, 27, "BUY", buy_limit);
   r.cancel_price = Price(tick.bid + g_gap);
   r.cancel_when = "GE";
   RunRemovedForPrice("removed-for-price", r);

   // ExecPriceReached (M1): a zero Bid or level is never reached, each way; equality at the digits is reached.
   double at_bid = tick.bid;
   double one_point = MathPow(10, -g_digits);
   Check("reached-bid-zero-ge", false, ExecPriceReached("GE", at_bid, 0, g_digits));
   Check("reached-bid-zero-le", false, ExecPriceReached("LE", at_bid, 0, g_digits));
   Check("reached-level-zero-le", false, ExecPriceReached("LE", 0, at_bid, g_digits));
   Check("reached-equal-ge", true, ExecPriceReached("GE", at_bid, at_bid, g_digits));
   Check("reached-equal-le", true, ExecPriceReached("LE", at_bid, at_bid, g_digits));
   Check("reached-equal-float-noise", true, ExecPriceReached("GE", at_bid, at_bid - one_point / 10, g_digits));
   Check("reached-point-below-ge", false, ExecPriceReached("GE", at_bid, at_bid - one_point, g_digits));
   Check("reached-point-above-le", false, ExecPriceReached("LE", at_bid, at_bid + one_point, g_digits));
   Check("reached-unknown-side", false, ExecPriceReached("EQ", at_bid, at_bid, g_digits));
   PrintFormat("ExecutorSelfTest: %s time cancel - %s.", g_symbol, ExecExpiryText(ExecExpiryKind(g_symbol)));

   string text = StringFormat("#hamrah-executor-selftest v1,%I64d,%s,%s,%s\n", g_login, g_symbol, EXEC_VERSION, ExecTimeText(now));
   for(int i = 0; i < ArraySize(g_lines); i++)
      text += g_lines[i] + "\n";
   text += StringFormat("#end,%d,%d\n", g_cases, g_failures);
   if(!ExecWriteFile(SELFTEST_DIR, "selftest-result.txt", text, true))
      PrintFormat("ExecutorSelfTest: selftest-result.txt could not be written (error %d).", GetLastError());
   PrintFormat("ExecutorSelfTest: %d cases, %d failed. Results in Common\\Files\\HamrahJournal\\exec\\selftest\\selftest-result.txt", g_cases, g_failures);
  }

string Price(const double price)
  {
   return(DoubleToString(ExecOnTick(price, g_tick_size, g_digits), g_digits));
  }

//+------------------------------------------------------------------+
//| A request that would pass every check, and the config and state  |
//| it passes under: each case then changes one thing.               |
//+------------------------------------------------------------------+
void Fresh(ExecRequest &r, ExecConfig &cfg, ExecState &st, const int n, const string side, const double entry)
  {
   datetime now = TimeTradeServer();
   double stop = side == "BUY" ? entry - g_risk : entry + g_risk;
   double target = side == "BUY" ? entry + 2 * g_risk : entry - 2 * g_risk;
   r.op = "PLACE";
   r.id = StringFormat("selft%03d", n);
   r.plan = "00000000-0000-4000-8000-000000000001";
   r.login = IntegerToString(g_login);
   r.symbol = g_symbol;
   r.side = side;
   r.entry = Price(entry);
   r.sl = Price(stop);
   r.tp = Price(target);
   r.lots = DoubleToString(g_min_lots, g_lots_digits);
   r.expires_broker = ExecTimeText(now + 3600);
   r.cancel_price = "";
   r.cancel_when = "";
   r.created_broker = ExecTimeText(now);
   r.token = SELFTEST_TOKEN;
   r.target = "";
   r.reason = "";
   cfg.mode = DRY_RUN;
   cfg.enabled = true;
   cfg.magic = 26102201;
   cfg.max_lots = MathMax(1.0, g_min_lots);
   cfg.max_risk_pct = 5.0;
   cfg.max_pendings = 2;
   cfg.token = SELFTEST_TOKEN;
   cfg.login = g_login;
   st.own_pendings = 0;
   st.killed = false;
   st.now = now;
  }

//+------------------------------------------------------------------+
//| One case: the file written, read back, judged and answered as    |
//| the EA does it. raw, when given, is the file's text instead.     |
//+------------------------------------------------------------------+
void Run(const string name, const ExecRequest &r, const string raw, const ExecConfig &cfg, const ExecState &st,
         const bool already_processed, const string expected)
  {
   string leaf = StringFormat("req-%I64d-%s.txt", g_login, r.id);
   string got = "";
   string text;
   if(!ExecWriteFile(SELFTEST_DIR, leaf, raw != "" ? raw : ExecFormatRequest(r), true) || !ExecReadText(SELFTEST_DIR + leaf, text))
      got = StringFormat("FILE_ERROR_%d", GetLastError());
   else
     {
      ExecRequest back;
      int read = ExecParseRequest(text, back);
      ExecAck a;
      if(read == 0)
         got = "ABSENT";
      else
         if(read < 0 || back.id != r.id)
           {
            got = "BAD_FILE";
            ExecAckStart(a, r.id, "REFUSED", TimeTradeServer());
            a.reason = got;
           }
         else
           {
            ExecOrder o;
            string code = ExecCheckPlace(back, cfg, st, already_processed, o);
            if(code == "")
              {
               got = "WOULD_PLACE:" + o.type_name;
               ExecAckStart(a, r.id, "WOULD_PLACE", TimeTradeServer());
               ExecAckOrder(a, o);
              }
            else
              {
               got = code;
               ExecAckStart(a, r.id, "REFUSED", TimeTradeServer());
               a.reason = code;
               if(o.code != 0)
                  a.code = IntegerToString((long)o.code);
              }
           }
      if(got != "ABSENT" && !ExecWriteFile(SELFTEST_DIR, StringFormat("ack-%I64d-%s-1.txt", g_login, r.id), ExecFormatAck(a), true))
         got = StringFormat("ACK_ERROR_%d", GetLastError());
     }
   Line(name, r.id, expected, got);
  }

void Line(const string name, const string id, const string expected, const string got)
  {
   bool pass = got == expected;
   g_cases++;
   if(!pass)
      g_failures++;
   int n = ArraySize(g_lines);
   ArrayResize(g_lines, n + 1);
   g_lines[n] = StringFormat("v1,%s,%s,%s,%s,%s", name, id, expected, got, pass ? "PASS" : "FAIL");
   PrintFormat("ExecutorSelfTest: %s - expected %s, got %s: %s", name, expected, got, pass ? "PASS" : "FAIL");
  }

// 1.02: one of the EA's pure checks, with no file - id "-", expected TRUE or FALSE.
void Check(const string name, const bool expected, const bool got)
  {
   Line(name, "-", expected ? "TRUE" : "FALSE", got ? "TRUE" : "FALSE");
  }

//+------------------------------------------------------------------+
//| 1.02: a PLACE with a price cancel, read back as the EA reads it, |
//| and the answer the EA writes when it removed that order for its  |
//| price - REMOVED, cause=PRICE - so the journal reads the EA's own |
//| bytes of it. Nothing is removed: the answer is only written.     |
//+------------------------------------------------------------------+
void RunRemovedForPrice(const string name, const ExecRequest &r)
  {
   string leaf = StringFormat("req-%I64d-%s.txt", g_login, r.id);
   string got = "";
   string text;
   ExecRequest back;
   if(!ExecWriteFile(SELFTEST_DIR, leaf, ExecFormatRequest(r), true) || !ExecReadText(SELFTEST_DIR + leaf, text))
      got = StringFormat("FILE_ERROR_%d", GetLastError());
   else
      if(ExecParseRequest(text, back) != 1 || back.cancel_when != r.cancel_when || back.cancel_price != r.cancel_price)
         got = "BAD_FILE";
      else
        {
         ExecAck a;
         ExecAckStart(a, r.id, "REMOVED", TimeTradeServer());
         a.code = IntegerToString((long)TRADE_RETCODE_DONE);
         a.cause = "PRICE";
         got = ExecWriteFile(SELFTEST_DIR, StringFormat("ack-%I64d-%s-1.txt", g_login, r.id), ExecFormatAck(a), true)
               ? "REMOVED:" + a.cause : StringFormat("ACK_ERROR_%d", GetLastError());
        }
   Line(name, r.id, "REMOVED:PRICE", got);
  }
//+------------------------------------------------------------------+
