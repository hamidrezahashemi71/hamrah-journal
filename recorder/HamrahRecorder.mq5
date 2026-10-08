//+------------------------------------------------------------------+
//| HamrahRecorder.mq5 - the journal's recorder (day 23A, Addendum A) |
//|                                                                  |
//| It WATCHES and WRITES A FILE. It never acts on the account: the  |
//| repository's guard (shared/recorder-guard.ts) refuses every name |
//| that could, and it is attached with algo trading OFF (V1).       |
//|                                                                  |
//| Event file, one per login and broker day, in the terminals'      |
//| Common folder:  Common\Files\HamrahJournal\                      |
//|                 events-<login>-<YYYYMMDD>.csv                    |
//| First line:     #hamrah-events v1                                |
//| Every line:     v1,<KIND>,<broker_time_msc>,<login>,<fields...>  |
//|                                                                  |
//| v1 kinds and their fields (9 fields per line):                   |
//|   POSITION  v1,POSITION,msc,login,position,0,symbol,sl,tp        |
//|             a stop or target as the position now holds it; the   |
//|             first non-zero sl for a position is "stop when set"  |
//|   EXIT      v1,EXIT,msc,login,position,deal,symbol,sl,tp         |
//|             DEAL_SL / DEAL_TP of a closing deal: "at close"      |
//|   STARTUP   v1,STARTUP,msc,login,position,0,symbol,sl,tp         |
//|             an open position's sl/tp when this EA started: "seen |
//|             at startup", never "when set"                        |
//| Reserved for the live assistant: DEAL, ACCOUNT, SHOT, NEWS.      |
//| A reader ignores a kind it does not know, and treats a line      |
//| without its end-of-line or with the wrong field count as absent. |
//|                                                                  |
//| Times are the broker's clock: a deal's own DEAL_TIME_MSC, and    |
//| TimeTradeServer() (whole seconds, so msc ends in 000) for a      |
//| position change.                                                 |
//|                                                                  |
//| One file, past the repository's ~250-line rule on purpose: the   |
//| guard refuses every include, so the EA cannot be split (D-320).  |
//+------------------------------------------------------------------+
#property copyright "Hamrah journal"
#property version   "1.00"
#property description "Records stop and target changes and closing deals to a file for the journal. Watches only."

#define EVENTS_HEADER "#hamrah-events v1"
#define BACKFILL_DAYS 7
// A line that cannot be written is KEPT and retried (owner's requirement, 2026-10-08): on his
// first re-attach the day file was open in Notepad, the write failed with 5004, and the first
// version of this EA threw both lines away. 10000 lines is weeks of his events; past it a new
// line is refused with its own log line, never silently.
#define RETRY_SECONDS 5
#define MAX_WAITING 10000

const string RECORDER_DIR = "HamrahJournal\\";

// Keys already IN each day's file, so a restart or a backfill adds nothing twice. A file is
// listed in g_loaded_files only once its keys were actually read (or it does not exist yet).
string g_loaded_files[];
string g_keys[];

// Lines waiting to be written, oldest first: the file, the line, and its dedupe key.
string g_waiting_leaf[];
string g_waiting_line[];
string g_waiting_key[];
bool   g_retrying = false;

//+------------------------------------------------------------------+
int OnInit()
  {
   PrintFormat("HamrahRecorder: started. Algo trading allowed for this EA = %s (V1: record this, it should be false).",
               MQLInfoInteger(MQL_TRADE_ALLOWED) ? "true" : "false");
   EventSetTimer(RETRY_SECONDS);
   BackfillExits();
   RecordStartupPositions();
   return(INIT_SUCCEEDED);
  }

//+------------------------------------------------------------------+
//| Removed from the chart: one last attempt, then every line still  |
//| waiting is printed whole, so nothing is lost without a trace.    |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
   Flush();
   int left = ArraySize(g_waiting_line);
   if(left == 0)
      return;
   PrintFormat("HamrahRecorder: removed with %d lines still unwritten; they are printed below.", left);
   for(int i = 0; i < left; i++)
      PrintFormat("HamrahRecorder: unwritten %s %s", g_waiting_leaf[i], g_waiting_line[i]);
  }

//+------------------------------------------------------------------+
void OnTimer()
  {
   if(ArraySize(g_waiting_line) > 0)
      Flush();
  }

//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans,
                        const MqlTradeRequest &request,
                        const MqlTradeResult &result)
  {
   if(trans.type == TRADE_TRANSACTION_POSITION)
     {
      long msc = (long)TimeTradeServer() * 1000;
      WriteEvent("POSITION", msc, (long)trans.position, 0, trans.symbol, trans.price_sl, trans.price_tp, "");
      return;
     }
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD)
      RecordExitDeal(trans.deal);
  }

//+------------------------------------------------------------------+
//| A closing deal (OUT, OUT_BY, INOUT): its own SL/TP at close.     |
//+------------------------------------------------------------------+
void RecordExitDeal(const ulong deal)
  {
   if(!HistoryDealSelect(deal))
      return;
   long entry = HistoryDealGetInteger(deal, DEAL_ENTRY);
   if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY && entry != DEAL_ENTRY_INOUT)
      return;
   long msc = HistoryDealGetInteger(deal, DEAL_TIME_MSC);
   long position = HistoryDealGetInteger(deal, DEAL_POSITION_ID);
   string symbol = HistoryDealGetString(deal, DEAL_SYMBOL);
   double sl = HistoryDealGetDouble(deal, DEAL_SL);
   double tp = HistoryDealGetDouble(deal, DEAL_TP);
   WriteEvent("EXIT", msc, position, (long)deal, symbol, sl, tp, "EXIT:" + IntegerToString((long)deal));
  }

//+------------------------------------------------------------------+
//| Positions closed while the EA was not running.                   |
//+------------------------------------------------------------------+
void BackfillExits()
  {
   datetime to = TimeTradeServer() + 86400;
   datetime from = to - (BACKFILL_DAYS + 1) * 86400;
   if(!HistorySelect(from, to))
     {
      Print("HamrahRecorder: the deal history could not be selected; nothing backfilled.");
      return;
     }
   // Every ticket first: RecordExitDeal calls HistoryDealSelect, which replaces the
   // selection HistorySelect made, so reading tickets by index after the first call
   // would find one deal and silently skip the rest (data-integrity-reviewer, 23A-1).
   int total = HistoryDealsTotal();
   ulong deals[];
   ArrayResize(deals, total);
   int found = 0;
   for(int i = 0; i < total; i++)
     {
      ulong deal = HistoryDealGetTicket(i);
      if(deal > 0)
         deals[found++] = deal;
     }
   for(int i = 0; i < found; i++)
      RecordExitDeal(deals[i]);
  }

//+------------------------------------------------------------------+
//| Open positions at start: "seen at startup", never "when set".   |
//+------------------------------------------------------------------+
void RecordStartupPositions()
  {
   long msc = (long)TimeTradeServer() * 1000;
   int total = PositionsTotal();
   for(int i = 0; i < total; i++)
     {
      ulong position = PositionGetTicket(i);
      if(position == 0)
         continue;
      string symbol = PositionGetString(POSITION_SYMBOL);
      double sl = PositionGetDouble(POSITION_SL);
      double tp = PositionGetDouble(POSITION_TP);
      WriteEvent("STARTUP", msc, (long)position, 0, symbol, sl, tp, "STARTUP:" + IntegerToString((long)position));
     }
  }

//+------------------------------------------------------------------+
//| One event: its line joins the queue, and the queue is written.   |
//| `key` empty = no dedupe (POSITION lines: every move is a line).  |
//+------------------------------------------------------------------+
void WriteEvent(const string kind, const long msc, const long position, const long deal,
                const string symbol, const double sl, const double tp, const string key)
  {
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   string leaf = EventFileLeaf(login, msc);
   if(key != "" && (KeyInFile(leaf, key) || KeyWaiting(leaf, key)))
      return;

   // A symbol the terminal cannot describe (not in Market Watch) would read 0 digits
   // and round 4141.49 to 4141 - a wrong stop. Eight digits then: exact for any price
   // MetaTrader quotes, and the journal reads it with its own scale.
   long symbol_digits = 0;
   int digits = SymbolInfoInteger(symbol, SYMBOL_DIGITS, symbol_digits) ? (int)symbol_digits : 8;
   string line = StringFormat("v1,%s,%I64d,%I64d,%I64d,%I64d,%s,%s,%s",
                              kind, msc, login, position, deal, symbol,
                              DoubleToString(sl, digits), DoubleToString(tp, digits));

   int n = ArraySize(g_waiting_line);
   if(n >= MAX_WAITING)
     {
      PrintFormat("HamrahRecorder: %d lines are already waiting for a file that cannot be written; this line is refused: %s %s",
                  n, leaf, line);
      return;
     }
   ArrayResize(g_waiting_leaf, n + 1);
   ArrayResize(g_waiting_line, n + 1);
   ArrayResize(g_waiting_key, n + 1);
   g_waiting_leaf[n] = leaf;
   g_waiting_line[n] = line;
   g_waiting_key[n] = key;
   Flush();
  }

//+------------------------------------------------------------------+
//| Writes the waiting lines oldest first, and stops at the first    |
//| that fails: it stays, with everything after it, for OnTimer. One |
//| path for live and backfilled lines, so the file keeps their order|
//+------------------------------------------------------------------+
void Flush()
  {
   int total = ArraySize(g_waiting_line);
   int done = 0;
   int error = 0;
   while(done < total)
     {
      string leaf = g_waiting_leaf[done];
      string key = g_waiting_key[done];
      if(key != "")
        {
         // The file's keys must be READ before a keyed line goes in: a file that was
         // locked when this line was queued may already hold it (the restart's lines,
         // written by an earlier run), and writing it again would be a duplicate.
         if(!LoadKeys(leaf))
           {
            error = GetLastError();
            break;
           }
         if(KeyInFile(leaf, key))
           {
            done++;
            continue;
           }
        }
      error = AppendLine(leaf, g_waiting_line[done]);
      if(error != 0)
         break;
      if(key != "")
         RememberKey(leaf, key);
      done++;
     }

   if(done > 0)
     {
      ArrayRemove(g_waiting_leaf, 0, done);
      ArrayRemove(g_waiting_line, 0, done);
      ArrayRemove(g_waiting_key, 0, done);
     }
   int left = ArraySize(g_waiting_line);
   if(left > 0)
     {
      PrintFormat("HamrahRecorder: %d lines waiting for %s (error %d); the next attempt is in %d s.",
                  left, g_waiting_leaf[0], error, RETRY_SECONDS);
      g_retrying = true;
      return;
     }
   if(g_retrying)
      PrintFormat("HamrahRecorder: every waiting line is written (%d in this attempt).", done);
   g_retrying = false;
  }

//+------------------------------------------------------------------+
//| One line appended, the file closed again at once. Shares reads   |
//| AND writes, so a reader holding it open does not refuse us.      |
//| Returns 0, or the error that kept the line out.                  |
//+------------------------------------------------------------------+
int AppendLine(const string leaf, const string line)
  {
   ResetLastError();
   int handle = FileOpen(RECORDER_DIR + leaf,
                         FILE_READ | FILE_WRITE | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
     {
      int error = GetLastError();
      return(error == 0 ? -1 : error);
     }
   bool ok = true;
   if(FileSize(handle) == 0)
      ok = FileWriteString(handle, EVENTS_HEADER + "\n") > 0;
   FileSeek(handle, 0, SEEK_END);
   if(ok)
      ok = FileWriteString(handle, line + "\n") > 0;
   int error = ok ? 0 : GetLastError();
   FileClose(handle);
   return(ok ? 0 : (error == 0 ? -1 : error));
  }

//+------------------------------------------------------------------+
//| The file's name inside RECORDER_DIR - a leaf, never a path: the  |
//| folder is added where the file is opened, which the guard checks|
string EventFileLeaf(const long login, const long msc)
  {
   MqlDateTime t;
   TimeToStruct((datetime)(msc / 1000), t);
   return(StringFormat("events-%I64d-%04d%02d%02d.csv", login, t.year, t.mon, t.day));
  }

//+------------------------------------------------------------------+
//| Whether the file already holds the key. A file whose keys could  |
//| not be read answers false here, and Flush reads it again before  |
//| writing, so a false here never becomes a duplicate.              |
//+------------------------------------------------------------------+
bool KeyInFile(const string name, const string key)
  {
   LoadKeys(name);
   string wanted = name + "|" + key;
   for(int i = 0; i < ArraySize(g_keys); i++)
      if(g_keys[i] == wanted)
         return(true);
   return(false);
  }

bool KeyWaiting(const string name, const string key)
  {
   for(int i = 0; i < ArraySize(g_waiting_key); i++)
      if(g_waiting_key[i] == key && g_waiting_leaf[i] == name)
         return(true);
   return(false);
  }

void RememberKey(const string name, const string key)
  {
   int n = ArraySize(g_keys);
   ArrayResize(g_keys, n + 1);
   g_keys[n] = name + "|" + key;
  }

//+------------------------------------------------------------------+
//| Reads a file's keys once. True when they are known - read, or no |
//| file yet. False when the file exists and could not be read: it   |
//| is NOT marked loaded then, so the next call tries again.         |
//+------------------------------------------------------------------+
bool LoadKeys(const string name)
  {
   for(int i = 0; i < ArraySize(g_loaded_files); i++)
      if(g_loaded_files[i] == name)
         return(true);

   if(FileIsExist(RECORDER_DIR + name, FILE_COMMON))
     {
      ResetLastError();
      int handle = FileOpen(RECORDER_DIR + name, FILE_READ | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
      if(handle == INVALID_HANDLE)
         return(false);
      while(!FileIsEnding(handle))
        {
         string line = FileReadString(handle);
         string parts[];
         if(StringSplit(line, ',', parts) != 9)
            continue;
         if(parts[1] == "EXIT")
            RememberKey(name, "EXIT:" + parts[5]);
         else if(parts[1] == "STARTUP")
            RememberKey(name, "STARTUP:" + parts[4]);
        }
      FileClose(handle);
     }

   int n = ArraySize(g_loaded_files);
   ArrayResize(g_loaded_files, n + 1);
   g_loaded_files[n] = name;
   return(true);
  }
//+------------------------------------------------------------------+
