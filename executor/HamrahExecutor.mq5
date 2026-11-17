//+------------------------------------------------------------------+
//| HamrahExecutor.mq5 - one pending order per saved #plan, on the   |
//| owner's press in the journal (EXEC-2; HAMRAH_PLAN_EXECUTOR_SPEC). |
//|                                                                  |
//| It does two things to the account and nothing else (E-2, E-3):   |
//|   - places ONE PENDING order (a buy or sell limit or stop) for a |
//|     request file the journal wrote, after checking it again;     |
//|   - removes a pending order it placed itself (its magic AND its  |
//|     H#<id> comment) - on a cancel, at expiry, or on KILL.        |
//| Never a market order, never a change to an order's prices, and   |
//| never a touch on a position. The journal's guard                 |
//| (shared/executor-guard.ts) holds that in pnpm verify.            |
//|                                                                  |
//| Mode DRY_RUN (the default) places nothing: OrderCheck only, and  |
//| the answer WOULD_PLACE says what would have gone out.            |
//|                                                                  |
//| Folder: Common\Files\HamrahJournal\exec\                         |
//|   req-<login>-<id>.txt        the journal writes, this EA reads  |
//|   ack-<login>-<id>-<n>.txt    this EA writes, one per change     |
//|   heartbeat-<login>.txt       this EA rewrites every 10 s        |
//|   expiry-<login>.txt          1.02: each symbol's time cancel,   |
//|                               rewritten with the heartbeat       |
//|   executor-processed-<login>.txt  this EA appends: every id it   |
//|                               took, BEFORE acting on it          |
//|   KILL                        the owner creates: remove all own  |
//|                               pendings, refuse everything        |
//| The file formats are the journal's shared/executor/protocol.ts.  |
//|                                                                  |
//| Past the repository's ~250-line rule on purpose, like the        |
//| recorder (D-320): one EA, one file the guard reads whole (D-721).|
//+------------------------------------------------------------------+
#property copyright "Hamrah journal"
#property version   "1.02"
#property description "Places one pending order per journal request, on the owner's press, and removes its own pending orders. Never a market order, never a position."

#include <HamrahJournal\HamrahExecutorCore.mqh>

input ExecMode Mode        = DRY_RUN;    // Mode: DRY_RUN checks only; LIVE places
input bool     Enabled     = true;       // Enabled: false refuses every request
input long     Magic       = 26102201;   // Magic: this EA's orders, distinct from every other EA
input double   MaxLots     = 0.20;       // MaxLots: a request above it is refused (0 refuses all)
input double   MaxRiskPct  = 1.00;       // MaxRiskPct: loss to stop, % of equity
input int      MaxPendings = 2;          // MaxPendings: own pending orders at once
input string   Token       = "";         // Token: the same as the journal, Settings -> account (hesab)

#define HEARTBEAT_SECONDS 10
#define RETRIES 2
#define RETRY_PAUSE_MS 500

// The login this EA has read its files for; a terminal switched to another login starts over.
long     g_login = 0;
bool     g_ready = false;
// Every id this EA ever took, read from the processed file and kept here.
string   g_processed[];
// Own orders answered PLACED and not yet ended: their id, ticket and expiry.
string   g_live_id[];
ulong    g_live_ticket[];
datetime g_live_expiry[];
// 1.02 (UX-10C): its symbol, his price condition (level 0 and when "" for none), a hit latched, when its removal
// was last tried (GetTickCount64), and whether this EA removed it for the price - all beside the three above.
string   g_live_symbol[];
double   g_live_level[];
string   g_live_when[];
bool     g_live_hit[];
ulong    g_live_tried[];
bool     g_live_price_done[];
// Answers not yet on disk, oldest first: kept and tried again, never dropped.
string   g_ack_leaf[];
string   g_ack_text[];
int      g_heartbeat_in = 0;
// Request files that cannot be answered (no valid id in the name), said once each.
string   g_said[];

//+------------------------------------------------------------------+
int OnInit()
  {
   PrintFormat("HamrahExecutor %s: started in %s. Enabled = %s, Magic = %I64d, MaxLots = %.2f, MaxRiskPct = %.2f, MaxPendings = %d, Token set = %s. Algo trading allowed for this EA = %s.",
               EXEC_VERSION, Mode == LIVE ? "LIVE" : "DRY_RUN", Enabled ? "true" : "false", Magic, MaxLots, MaxRiskPct, MaxPendings,
               Token == "" ? "no (every request is refused BAD_TOKEN)" : "yes",
               MQLInfoInteger(MQL_TRADE_ALLOWED) ? "true" : "false");
   PrintFormat("HamrahExecutor %s: %s time cancel - %s.", EXEC_VERSION, _Symbol, ExecExpiryText(ExecExpiryKind(_Symbol)));
   FolderCreate("HamrahJournal", FILE_COMMON);
   FolderCreate("HamrahJournal\\exec", FILE_COMMON);
   EventSetTimer(1);
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   FlushAcks();
   for(int i = 0; i < ArraySize(g_ack_leaf); i++)
      PrintFormat("HamrahExecutor: removed with answer %s unwritten: %s", g_ack_leaf[i], g_ack_text[i]);
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   if(login == 0 || !Prepare(login))
      return;
   FlushAcks();
   bool killed = FileIsExist(EXEC_DIR + "KILL", FILE_COMMON);
   if(killed)
      RemoveAllOwn("KILL");
   Reconcile();
   CheckPrices();   // 1.02: with Enabled=false and KILL too, as expiry - removing adds no risk
   HandleRequests(killed);
   if(--g_heartbeat_in <= 0)
     {
      Heartbeat(killed);
      g_heartbeat_in = HEARTBEAT_SECONDS;
     }
  }

// A fill, a removal or an expiry: the same reconcile the timer runs, at once.
void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request, const MqlTradeResult &result)
  {
   if(g_ready && AccountInfoInteger(ACCOUNT_LOGIN) == g_login)
      Reconcile();
  }

// 1.02: every tick of this chart's symbol checks his price conditions at once; another symbol's orders are checked
// by the 1-s timer only, so a touch shorter than a second on another symbol can be missed (README).
void OnTick()
  {
   if(g_ready && AccountInfoInteger(ACCOUNT_LOGIN) == g_login)
      CheckPrices();
  }

void ConfigNow(ExecConfig &cfg)
  {
   cfg.mode = Mode;
   cfg.enabled = Enabled;
   cfg.magic = Magic;
   cfg.max_lots = MaxLots;
   cfg.max_risk_pct = MaxRiskPct;
   cfg.max_pendings = MaxPendings;
   cfg.token = Token;
   cfg.login = g_login;
  }

//+------------------------------------------------------------------+
//| The login's processed ids, read once, and the live set rebuilt   |
//| from them: an id whose last answer is PLACED. False when the     |
//| processed file is there and cannot be read - nothing is done.    |
//+------------------------------------------------------------------+
bool Prepare(const long login)
  {
   if(g_ready && g_login == login)
      return(true);
   g_ready = false;
   g_login = login;
   ArrayResize(g_processed, 0);
   ArrayResize(g_live_id, 0);
   ArrayResize(g_live_ticket, 0);
   ArrayResize(g_live_expiry, 0);
   ArrayResize(g_live_symbol, 0);
   ArrayResize(g_live_level, 0);
   ArrayResize(g_live_when, 0);
   ArrayResize(g_live_hit, 0);
   ArrayResize(g_live_tried, 0);
   ArrayResize(g_live_price_done, 0);
   string path = EXEC_DIR + ProcessedLeaf();
   if(FileIsExist(path, FILE_COMMON))
     {
      string text;
      if(!ExecReadText(path, text))
        {
         PrintFormat("HamrahExecutor: %s cannot be read (error %d); nothing is done until it can.", ProcessedLeaf(), GetLastError());
         return(false);
        }
      string lines[];
      int count = StringSplit(text, '\n', lines);
      for(int i = 0; i < count; i++)
         if(ExecMatchId(lines[i]))
            Remember(lines[i]);
     }
   for(int i = 0; i < ArraySize(g_processed); i++)
     {
      string id = g_processed[i];
      int last = LastAckN(id);
      string answer;
      if(last == 0 || !ExecReadText(EXEC_DIR + AckLeaf(id, last), answer) || ValueOf(answer, "status") != "PLACED")
         continue;
      string request;
      ExecRequest r;
      ulong ticket = (ulong)StringToInteger(ValueOf(answer, "order"));
      // A request file that is there but cannot be read this second (held by another reader) is waited for, as the
      // processed file is: one locked pass must never end a live order (data-integrity-reviewer's minor 3).
      bool there = FileIsExist(EXEC_DIR + RequestLeaf(id), FILE_COMMON);
      if(there && !ExecReadText(EXEC_DIR + RequestLeaf(id), request))
        {
         PrintFormat("HamrahExecutor: %s cannot be read (error %d); nothing is done until it can.", RequestLeaf(id), GetLastError());
         return(false);
        }
      // 1.02 (M3): an order answered PLACED is tracked even when its request is gone or is not one - its expiry then
      // the order's own, or now: it fails toward removal, never toward an order nobody watches.
      if(!there || ExecParseRequest(request, r) != 1)
         TrackUnreadable(id, ticket);
      else
         Track(id, ticket, r);
     }
   g_ready = true;
   PrintFormat("HamrahExecutor: login %I64d - %d ids already taken, %d own orders still pending.", login, ArraySize(g_processed), ArraySize(g_live_id));
   return(true);
  }

string ProcessedLeaf() { return(StringFormat("executor-processed-%I64d.txt", g_login)); }
string RequestLeaf(const string id) { return(StringFormat("req-%I64d-%s.txt", g_login, id)); }
string AckLeaf(const string id, const int n) { return(StringFormat("ack-%I64d-%s-%d.txt", g_login, id, n)); }

bool Processed(const string id)
  {
   for(int i = 0; i < ArraySize(g_processed); i++)
      if(g_processed[i] == id)
         return(true);
   return(false);
  }

void Remember(const string id)
  {
   int n = ArraySize(g_processed);
   ArrayResize(g_processed, n + 1);
   g_processed[n] = id;
  }

// A value of a key=value file, or "".
string ValueOf(const string text, const string key)
  {
   string lines[];
   int count = StringSplit(text, '\n', lines);
   for(int i = 0; i < count; i++)
      if(StringFind(lines[i], key + "=") == 0)
         return(StringSubstr(lines[i], StringLen(key) + 1));
   return("");
  }

//+------------------------------------------------------------------+
//| Answers. n is the next number not on disk and not waiting.       |
//+------------------------------------------------------------------+
bool AckWaiting(const string leaf)
  {
   for(int i = 0; i < ArraySize(g_ack_leaf); i++)
      if(g_ack_leaf[i] == leaf)
         return(true);
   return(false);
  }

int LastAckN(const string id)
  {
   int n = 0;
   while(FileIsExist(EXEC_DIR + AckLeaf(id, n + 1), FILE_COMMON) || AckWaiting(AckLeaf(id, n + 1)))
      n++;
   return(n);
  }

void Answer(ExecAck &a)
  {
   string leaf = AckLeaf(a.id, LastAckN(a.id) + 1);
   int n = ArraySize(g_ack_leaf);
   ArrayResize(g_ack_leaf, n + 1);
   ArrayResize(g_ack_text, n + 1);
   g_ack_leaf[n] = leaf;
   g_ack_text[n] = ExecFormatAck(a);
   PrintFormat("HamrahExecutor: %s %s%s", a.id, a.status, a.reason == "" ? "" : " " + a.reason + (a.code == "" ? "" : " (retcode " + a.code + ")"));
   FlushAcks();
  }

void Refuse(const string id, const string code, const uint retcode)
  {
   ExecAck a;
   ExecAckStart(a, id, "REFUSED", TimeTradeServer());
   a.reason = code;
   if(retcode != 0)
      a.code = IntegerToString((long)retcode);
   Answer(a);
  }

void AnswerPlain(const string id, const string status, const uint retcode)
  {
   ExecAck a;
   ExecAckStart(a, id, status, TimeTradeServer());
   if(retcode != 0)
      a.code = IntegerToString((long)retcode);
   Answer(a);
  }

// Oldest first; the first that fails stays, with everything after it, for the next pass.
void FlushAcks()
  {
   int done = 0;
   while(done < ArraySize(g_ack_leaf) && ExecWriteFile(EXEC_DIR, g_ack_leaf[done], g_ack_text[done], false))
      done++;
   if(done > 0)
     {
      ArrayRemove(g_ack_leaf, 0, done);
      ArrayRemove(g_ack_text, 0, done);
     }
   if(ArraySize(g_ack_leaf) > 0)
      PrintFormat("HamrahExecutor: %d answers waiting for %s (error %d); tried again in 1 s.", ArraySize(g_ack_leaf), g_ack_leaf[0], GetLastError());
  }

void Heartbeat(const bool killed)
  {
   ExecConfig cfg;
   ConfigNow(cfg);
   const bool trade_allowed = TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) != 0 && MQLInfoInteger(MQL_TRADE_ALLOWED) != 0;
   if(!ExecWriteFile(EXEC_DIR, StringFormat("heartbeat-%I64d.txt", g_login), ExecFormatHeartbeat(cfg, Enabled && !killed, trade_allowed, TimeTradeServer()), true))
      PrintFormat("HamrahExecutor: the heartbeat could not be written (error %d); tried again in %d s.", GetLastError(), HEARTBEAT_SECONDS);
   // 1.02 (his Q2): how each symbol's time cancel is kept, beside the heartbeat - never in it (an older journal reads
   // a key it does not know as no heartbeat).
   string expiry = ExecFormatExpiry(g_login, _Symbol, TimeTradeServer());
   if(expiry != "" && !ExecWriteFile(EXEC_DIR, StringFormat("expiry-%I64d.txt", g_login), expiry, true))
      PrintFormat("HamrahExecutor: expiry-%I64d.txt could not be written (error %d); tried again in %d s.", g_login, GetLastError(), HEARTBEAT_SECONDS);
  }

//+------------------------------------------------------------------+
//| Own orders: this magic AND an H#<id> comment whose id this EA    |
//| took. Anything else is never touched.                           |
//+------------------------------------------------------------------+
string OwnId(const ulong ticket)
  {
   if(!OrderSelect(ticket) || OrderGetInteger(ORDER_MAGIC) != Magic)
      return("");
   string comment = OrderGetString(ORDER_COMMENT);
   string id = StringSubstr(comment, 2);
   if(StringSubstr(comment, 0, 2) != "H#" || !ExecMatchId(id) || !Processed(id))
      return("");
   return(id);
  }

int OwnPendings()
  {
   int count = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
      if(OwnId(OrderGetTicket(i)) != "")
         count++;
   return(count);
  }

// 1.02 (M2): every order is tracked from its parsed request - its expiry, its symbol and his price condition with it.
void Track(const string id, const ulong ticket, const ExecRequest &r)
  {
   bool priced = StringLen(r.cancel_when) > 0;
   TrackAs(id, ticket, ExecTimeOf(r.expires_broker), r.symbol, priced ? StringToDouble(r.cancel_price) : 0.0, priced ? r.cancel_when : "");
  }

// 1.02 (M3): a PLACED order whose request cannot be read - its own expiry, or now. No price condition can be read.
void TrackUnreadable(const string id, const ulong ticket)
  {
   datetime expiry = TimeTradeServer();
   string symbol = "";
   if(OrderSelect(ticket))
     {
      symbol = OrderGetString(ORDER_SYMBOL);
      datetime own = (datetime)OrderGetInteger(ORDER_TIME_EXPIRATION);
      if(own > 0)
         expiry = own;
     }
   PrintFormat("HamrahExecutor: %s - its request cannot be read; order %I64u is removed at %s.", id, ticket, ExecTimeText(expiry));
   TrackAs(id, ticket, expiry, symbol, 0.0, "");
  }

void TrackAs(const string id, const ulong ticket, const datetime expiry, const string symbol, const double level, const string when)
  {
   int n = ArraySize(g_live_id);
   ArrayResize(g_live_id, n + 1);
   ArrayResize(g_live_ticket, n + 1);
   ArrayResize(g_live_expiry, n + 1);
   ArrayResize(g_live_symbol, n + 1);
   ArrayResize(g_live_level, n + 1);
   ArrayResize(g_live_when, n + 1);
   ArrayResize(g_live_hit, n + 1);
   ArrayResize(g_live_tried, n + 1);
   ArrayResize(g_live_price_done, n + 1);
   g_live_id[n] = id;
   g_live_ticket[n] = ticket;
   g_live_expiry[n] = expiry;
   g_live_symbol[n] = symbol;
   g_live_level[n] = level;
   g_live_when[n] = when;
   g_live_hit[n] = false;
   g_live_tried[n] = 0;
   g_live_price_done[n] = false;
  }

void Untrack(const int i)
  {
   ArrayRemove(g_live_id, i, 1);
   ArrayRemove(g_live_ticket, i, 1);
   ArrayRemove(g_live_expiry, i, 1);
   ArrayRemove(g_live_symbol, i, 1);
   ArrayRemove(g_live_level, i, 1);
   ArrayRemove(g_live_when, i, 1);
   ArrayRemove(g_live_hit, i, 1);
   ArrayRemove(g_live_tried, i, 1);
   ArrayRemove(g_live_price_done, i, 1);
  }

int TrackedIndex(const string id)
  {
   for(int i = 0; i < ArraySize(g_live_id); i++)
      if(g_live_id[i] == id)
         return(i);
   return(-1);
  }

//+------------------------------------------------------------------+
//| One own pending order removed. Retried at most twice on a        |
//| passing failure; every retcode printed.                          |
//+------------------------------------------------------------------+
bool RemoveOrder(const ulong ticket, uint &code)
  {
   for(int attempt = 0; attempt <= RETRIES; attempt++)
     {
      if(attempt > 0)
         Sleep(RETRY_PAUSE_MS);
      MqlTradeRequest request;
      MqlTradeResult result;
      ZeroMemory(request);
      ZeroMemory(result);
      request.order = ticket;
      request.action = TRADE_ACTION_REMOVE;
      bool sent = OrderSend(request, result);
      code = result.retcode;
      PrintFormat("HamrahExecutor: remove order %I64u - retcode %u (%s).", ticket, code, sent ? "sent" : "refused");
      if(sent && code == TRADE_RETCODE_DONE)
         return(true);
      if(!Passing(code))
         return(false);
     }
   return(false);
  }

// A failure that may pass on its own: tried again, never as anything else.
bool Passing(const uint code)
  {
   return(code == TRADE_RETCODE_REQUOTE || code == TRADE_RETCODE_PRICE_CHANGED || code == TRADE_RETCODE_TIMEOUT
          || code == TRADE_RETCODE_CONNECTION || code == TRADE_RETCODE_TOO_MANY_REQUESTS || code == TRADE_RETCODE_PRICE_OFF);
  }

// Every own pending removed, each answered REMOVED on its own id. False when one could not be removed.
bool RemoveAllOwn(const string why, uint &code)
  {
   ulong tickets[];
   int total = OrdersTotal();
   ArrayResize(tickets, total);
   int found = 0;
   for(int i = 0; i < total; i++)
     {
      ulong ticket = OrderGetTicket(i);
      if(ticket > 0)
         tickets[found++] = ticket;
     }
   bool all = true;
   code = 0;
   for(int i = 0; i < found; i++)
     {
      string id = OwnId(tickets[i]);
      if(id == "")
         continue;
      uint one = 0;
      if(!RemoveOrder(tickets[i], one))
        {
         all = false;
         code = one;
         PrintFormat("HamrahExecutor: %s - order %I64u (%s) could not be removed, retcode %u.", why, tickets[i], id, one);
         continue;
        }
      int tracked = TrackedIndex(id);
      if(tracked >= 0)
         Untrack(tracked);
      AnswerPlain(id, "REMOVED", one);
     }
   return(all);
  }

bool RemoveAllOwn(const string why)
  {
   uint code = 0;
   return(RemoveAllOwn(why, code));
  }

//+------------------------------------------------------------------+
//| What became of each own order answered PLACED - the one place    |
//| that says so; OnTradeTransaction only calls it sooner. A fill is |
//| answered with the order and the position it opened, and the      |
//| position is never looked at again.                               |
//+------------------------------------------------------------------+
void Reconcile()
  {
   datetime now = TimeTradeServer();
   for(int i = ArraySize(g_live_id) - 1; i >= 0; i--)
     {
      string id = g_live_id[i];
      ulong ticket = g_live_ticket[i];
      if(OrderSelect(ticket))
        {
         if(OrderGetDouble(ORDER_VOLUME_CURRENT) < OrderGetDouble(ORDER_VOLUME_INITIAL) && OrderGetInteger(ORDER_POSITION_ID) > 0)
           {
            Filled(i, ticket, OrderGetInteger(ORDER_POSITION_ID), TimeTradeServer());   // part filled: FILLED at its first deal (D-718)
            continue;
           }
         if(now < g_live_expiry[i])
            continue;
         uint code = 0;
         if(RemoveOrder(ticket, code))
           {
            Untrack(i);
            AnswerPlain(id, "EXPIRED", code);
           }
         continue;
        }
      if(!HistoryOrderSelect(ticket))
         continue;   // not in the history yet: the next pass looks again
      long state = HistoryOrderGetInteger(ticket, ORDER_STATE);
      long position = HistoryOrderGetInteger(ticket, ORDER_POSITION_ID);
      if(state == ORDER_STATE_FILLED || state == ORDER_STATE_PARTIAL)
        {
         if(position > 0)
            Filled(i, ticket, position, DoneTime(ticket));
         continue;
        }
      // 1.02 (M5, fill-first): a removal for his price that a fill reached first is that fill.
      bool dealt = position > 0 || HistoryOrderGetDouble(ticket, ORDER_VOLUME_CURRENT) < HistoryOrderGetDouble(ticket, ORDER_VOLUME_INITIAL);
      if(g_live_price_done[i] && position > 0)
        {
         Filled(i, ticket, position, DoneTime(ticket));
         continue;
        }
      string status = "";
      if(state == ORDER_STATE_EXPIRED)
         status = "EXPIRED";
      else
         if(state == ORDER_STATE_CANCELED || state == ORDER_STATE_REJECTED)
            status = "REMOVED";
      if(status == "")
         continue;
      // 1.02 (M6): the order's own end time, from its history - not the moment this pass happened to look.
      ExecAck a;
      ExecAckStart(a, id, status, DoneTime(ticket));
      if(status == "REMOVED" && g_live_price_done[i] && !dealt)
         a.cause = "PRICE";
      Untrack(i);
      Answer(a);
     }
  }

// 1.02 (M6): when an order ended, from its history (ORDER_TIME_DONE) - now when the history gives none.
datetime DoneTime(const ulong ticket)
  {
   datetime done = (datetime)HistoryOrderGetInteger(ticket, ORDER_TIME_DONE);
   return(done > 0 ? done : TimeTradeServer());
  }

void Filled(const int i, const ulong ticket, const long position, const datetime at)
  {
   ExecAck a;
   ExecAckStart(a, g_live_id[i], "FILLED", at);
   a.order = StringFormat("%I64u", ticket);
   a.position = StringFormat("%I64d", position);
   Untrack(i);
   Answer(a);
  }

//+------------------------------------------------------------------+
//| 1.02 (UX-10C): his price condition. An own pending order whose   |
//| Bid reached its level is removed - only while nothing of it has  |
//| filled (fill-first, M5): a part-filled order keeps its rest      |
//| until its time. Reconcile answers the removal from the order's   |
//| history: REMOVED cause=PRICE, or FILLED when a fill came first.  |
//| A hit is latched and its removal tried again once a second until |
//| it goes; a restart forgets the latch, and the next tick finds    |
//| the hit again while the Bid is still there. A zero or failed     |
//| tick is never a hit (M1). It reads the order's own symbol's tick.|
//+------------------------------------------------------------------+
void CheckPrices()
  {
   bool removed = false;
   for(int i = ArraySize(g_live_id) - 1; i >= 0; i--)
     {
      if(g_live_when[i] == "" || g_live_price_done[i] || !OrderSelect(g_live_ticket[i]))
         continue;
      if(OrderGetDouble(ORDER_VOLUME_CURRENT) < OrderGetDouble(ORDER_VOLUME_INITIAL))
         continue;   // part filled: never removed for its price
      if(!g_live_hit[i])
        {
         MqlTick tick;
         if(!SymbolInfoTick(g_live_symbol[i], tick))
            continue;
         int digits = (int)SymbolInfoInteger(g_live_symbol[i], SYMBOL_DIGITS);
         if(!ExecPriceReached(g_live_when[i], g_live_level[i], tick.bid, digits))
            continue;
         g_live_hit[i] = true;
         PrintFormat("HamrahExecutor: %s - Bid %s reached %s %s; removing order %I64u.", g_live_id[i], DoubleToString(tick.bid, digits),
                     g_live_when[i] == "GE" ? ">=" : "<=", DoubleToString(g_live_level[i], digits), g_live_ticket[i]);
        }
      else
         if(GetTickCount64() - g_live_tried[i] < 1000)
            continue;   // latched: tried again once a second
      g_live_tried[i] = GetTickCount64();
      uint code = 0;
      if(RemoveOrder(g_live_ticket[i], code))
        {
         g_live_price_done[i] = true;
         removed = true;
        }
     }
   if(removed)
      Reconcile();   // answered from the history now, or on the next pass when it is not there yet
  }

//+------------------------------------------------------------------+
//| The requests of this login not yet taken, in created_broker      |
//| order (D-704). Each id is written to the processed file BEFORE   |
//| anything is done for it; a claim that cannot be written stops    |
//| the pass, and nothing is sent (D-716).                           |
//+------------------------------------------------------------------+
void HandleRequests(const bool killed)
  {
   string ids[];
   string texts[];
   long   created[];
   int    parsed[];
   int    count = 0;
   string prefix = StringFormat("req-%I64d-", g_login);
   string name;
   long search = FileFindFirst(EXEC_DIR + prefix + "*.txt", name, FILE_COMMON);
   if(search == INVALID_HANDLE)
      return;
   do
     {
      string id = StringSubstr(name, StringLen(prefix), StringLen(name) - StringLen(prefix) - 4);
      if(StringSubstr(name, StringLen(name) - 4) != ".txt" || !ExecMatchId(id))
        {
         SayOnce(name);
         continue;
        }
      if(Processed(id))
        {
         if(LastAckN(id) == 0)
            Recover(id, killed);
         continue;
        }
      string text;
      if(!ExecReadText(EXEC_DIR + name, text))
         continue;   // locked: the next pass reads it
      ExecRequest r;
      int read = ExecParseRequest(text, r);
      if(read == 0)
         continue;   // no end=1 yet: not a file until it has one
      ArrayResize(ids, count + 1);
      ArrayResize(texts, count + 1);
      ArrayResize(created, count + 1);
      ArrayResize(parsed, count + 1);
      ids[count] = id;
      texts[count] = text;
      created[count] = read == 1 ? (long)ExecTimeOf(r.created_broker) : 0;
      parsed[count] = read;
      count++;
     }
   while(FileFindNext(search, name));
   FileFindClose(search);

   // Oldest created_broker first, then by id; an unreadable file (0) goes first and is answered at once.
   for(int i = 1; i < count; i++)
      for(int j = i; j > 0 && (created[j] < created[j - 1] || (created[j] == created[j - 1] && ids[j] < ids[j - 1])); j--)
        {
         string id = ids[j]; ids[j] = ids[j - 1]; ids[j - 1] = id;
         string text = texts[j]; texts[j] = texts[j - 1]; texts[j - 1] = text;
         long when = created[j]; created[j] = created[j - 1]; created[j - 1] = when;
         int read = parsed[j]; parsed[j] = parsed[j - 1]; parsed[j - 1] = read;
        }

   for(int i = 0; i < count; i++)
     {
      if(!Claim(ids[i]))
         return;
      Handle(ids[i], texts[i], killed);
     }
  }

void SayOnce(const string name)
  {
   for(int i = 0; i < ArraySize(g_said); i++)
      if(g_said[i] == name)
         return;
   int n = ArraySize(g_said);
   ArrayResize(g_said, n + 1);
   g_said[n] = name;
   PrintFormat("HamrahExecutor: %s has no request id in its name; it cannot be answered and is left alone.", name);
  }

bool Claim(const string id)
  {
   ResetLastError();
   int handle = FileOpen(EXEC_DIR + ProcessedLeaf(), FILE_READ | FILE_WRITE | FILE_BIN | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_COMMON);
   if(handle == INVALID_HANDLE)
     {
      PrintFormat("HamrahExecutor: %s cannot be opened (error %d); request %s waits, nothing is sent.", ProcessedLeaf(), GetLastError(), id);
      return(false);
     }
   uchar bytes[];
   int n = StringToCharArray(id + "\n", bytes, 0, WHOLE_ARRAY, CP_UTF8) - 1;
   FileSeek(handle, 0, SEEK_END);
   bool ok = FileWriteArray(handle, bytes, 0, n) == (uint)n;
   FileClose(handle);
   if(!ok)
     {
      PrintFormat("HamrahExecutor: the claim of %s could not be written; it waits, nothing is sent.", id);
      return(false);
     }
   Remember(id);
   return(true);
  }

//+------------------------------------------------------------------+
//| One request, taken. Spec 4.2's checks in their order, then the   |
//| order (LIVE), the answer WOULD_PLACE (DRY_RUN), or the removal.  |
//+------------------------------------------------------------------+
void Handle(const string id, const string text, const bool killed)
  {
   ExecRequest r;
   if(ExecParseRequest(text, r) != 1 || r.id != id)
     {
      Refuse(id, "BAD_FILE", 0);
      return;
     }
   ExecConfig cfg;
   ConfigNow(cfg);
   ExecState st;
   st.own_pendings = OwnPendings();
   st.killed = killed;
   st.now = TimeTradeServer();
   if(r.op != "PLACE")
     {
      string refusal = ExecCheckCancel(r, cfg, st, false);
      if(refusal != "")
         Refuse(id, refusal, 0);
      else
         Cancel(r);
      return;
     }
   ExecOrder o;
   string code = ExecCheckPlace(r, cfg, st, false, o);
   if(code != "")
     {
      Refuse(id, code, o.code);
      return;
     }
   if(Mode != LIVE)
     {
      ExecAck a;
      ExecAckStart(a, id, "WOULD_PLACE", TimeTradeServer());
      ExecAckOrder(a, o);
      Answer(a);
      return;
     }
   SendPending(r, cfg, o);
  }

//+------------------------------------------------------------------+
//| LIVE: the pending order. At most two retries on a passing        |
//| failure, each with the type chosen again - a retry that would be |
//| another type is refused, never sent as it (spec 4.2).           |
//+------------------------------------------------------------------+
void SendPending(const ExecRequest &r, const ExecConfig &cfg, ExecOrder &o)
  {
   uint code = 0;
   for(int attempt = 0; attempt <= RETRIES; attempt++)
     {
      if(attempt > 0)
        {
         Sleep(RETRY_PAUSE_MS);
         ENUM_ORDER_TYPE again = o.type;
         if(ExecChooseType(r.symbol, r.side, o.price, again) != o.type_name)
           {
            PrintFormat("HamrahExecutor: %s - the price moved; a retry would be another order type, so it is not sent.", r.id);
            break;
           }
        }
      MqlTradeRequest request;
      MqlTradeResult result;
      ZeroMemory(request);
      ZeroMemory(result);
      ExecFillPending(request, r, cfg, o);
      request.action = TRADE_ACTION_PENDING;
      bool sent = OrderSend(request, result);
      code = result.retcode;
      PrintFormat("HamrahExecutor: %s %s %s %.2f at %s - retcode %u, order %I64u.", r.id, o.type_name, r.symbol, o.lots,
                  DoubleToString(o.price, o.digits), code, result.order);
      if(sent && (code == TRADE_RETCODE_DONE || code == TRADE_RETCODE_PLACED) && result.order > 0)
        {
         o.code = code;
         Track(r.id, result.order, r);
         PrintFormat("HamrahExecutor: %s time cancel at %s - %s.", r.id, r.expires_broker, ExecExpiryText(ExecExpiryKind(r.symbol)));
         if(StringLen(r.cancel_when) > 0)
            PrintFormat("HamrahExecutor: %s price cancel - Bid %s %s, watched on every tick of this chart's symbol and once a second.", r.id,
                        r.cancel_when == "GE" ? ">=" : "<=", r.cancel_price);
         ExecAck a;
         ExecAckStart(a, r.id, "PLACED", TimeTradeServer());
         ExecAckOrder(a, o);
         a.order = StringFormat("%I64u", result.order);
         Answer(a);
         return;
        }
      if(!Passing(code))
         break;
     }
   Refuse(r.id, "SEND_FAILED", code);
  }

//+------------------------------------------------------------------+
//| CANCEL removes its target, CANCEL_ALL every own pending. Each    |
//| removed order is answered REMOVED on its own id; the cancel is   |
//| answered on its id - REMOVED when nothing of it is left, REFUSED |
//| SEND_FAILED when an order could not be removed.                  |
//+------------------------------------------------------------------+
void Cancel(const ExecRequest &r)
  {
   uint code = 0;
   bool done = true;
   if(r.op == "CANCEL_ALL")
      done = RemoveAllOwn("CANCEL_ALL " + r.reason, code);
   else
      for(int i = OrdersTotal() - 1; i >= 0; i--)
        {
         ulong ticket = OrderGetTicket(i);
         if(OwnId(ticket) != r.target)
            continue;
         done = RemoveOrder(ticket, code);
         if(done)
           {
            int tracked = TrackedIndex(r.target);
            if(tracked >= 0)
               Untrack(tracked);
            AnswerPlain(r.target, "REMOVED", code);
           }
         break;
        }
   if(done)
      AnswerPlain(r.id, "REMOVED", code);
   else
      Refuse(r.id, "SEND_FAILED", code);
  }

//+------------------------------------------------------------------+
//| An id taken and never answered: the EA stopped between the two.  |
//| A PLACE is never sent again - answered PLACED when its own order |
//| is there, else DUPLICATE_ID. A cancel is carried out again:      |
//| removing adds no risk (D-716).                                   |
//+------------------------------------------------------------------+
void Recover(const string id, const bool killed)
  {
   string text;
   ExecRequest r;
   if(!ExecReadText(EXEC_DIR + RequestLeaf(id), text))
      return;
   int read = ExecParseRequest(text, r);
   if(read == 0)
      return;
   if(read == 1 && r.op != "PLACE")
     {
      Handle(id, text, killed);
      return;
     }
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      ulong ticket = OrderGetTicket(i);
      if(read != 1 || OwnId(ticket) != id)
         continue;
      int digits = (int)SymbolInfoInteger(OrderGetString(ORDER_SYMBOL), SYMBOL_DIGITS);
      ENUM_ORDER_TYPE type = (ENUM_ORDER_TYPE)OrderGetInteger(ORDER_TYPE);
      ExecAck a;
      ExecAckStart(a, id, "PLACED", TimeTradeServer());
      a.order = StringFormat("%I64u", ticket);
      a.type = type == ORDER_TYPE_BUY_LIMIT ? "BUY_LIMIT" : type == ORDER_TYPE_BUY_STOP ? "BUY_STOP" : type == ORDER_TYPE_SELL_LIMIT ? "SELL_LIMIT" : "SELL_STOP";
      a.price = DoubleToString(OrderGetDouble(ORDER_PRICE_OPEN), digits);
      a.sl = DoubleToString(OrderGetDouble(ORDER_SL), digits);
      a.tp = DoubleToString(OrderGetDouble(ORDER_TP), digits);
      a.lots = DoubleToString(OrderGetDouble(ORDER_VOLUME_INITIAL), ExecStepDigits(SymbolInfoDouble(OrderGetString(ORDER_SYMBOL), SYMBOL_VOLUME_STEP)));
      Track(id, ticket, r);
      Answer(a);
      return;
     }
   Refuse(id, read == 1 ? "DUPLICATE_ID" : "BAD_FILE", 0);
  }
//+------------------------------------------------------------------+
