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
//+------------------------------------------------------------------+
#property copyright "Hamrah journal"
#property version   "1.00"
#property description "Records stop and target changes and closing deals to a file for the journal. Watches only."

#define EVENTS_HEADER "#hamrah-events v1"
#define BACKFILL_DAYS 7

const string RECORDER_DIR = "HamrahJournal\\";

// Keys already in each day's file, so a restart or a backfill adds nothing twice.
string g_loaded_files[];
string g_keys[];

//+------------------------------------------------------------------+
int OnInit()
  {
   PrintFormat("HamrahRecorder: started. Algo trading allowed for this EA = %s (V1: record this, it should be false).",
               MQLInfoInteger(MQL_TRADE_ALLOWED) ? "true" : "false");
   BackfillExits();
   RecordStartupPositions();
   return(INIT_SUCCEEDED);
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
//| One line, appended; the file is closed again at once so the     |
//| journal can read it (FILE_SHARE_READ). `key` empty = no dedupe.  |
//+------------------------------------------------------------------+
void WriteEvent(const string kind, const long msc, const long position, const long deal,
                const string symbol, const double sl, const double tp, const string key)
  {
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   string leaf = EventFileLeaf(login, msc);
   if(key != "" && KeyKnown(leaf, key))
      return;

   // A symbol the terminal cannot describe (not in Market Watch) would read 0 digits
   // and round 4141.49 to 4141 - a wrong stop. Eight digits then: exact for any price
   // MetaTrader quotes, and the journal reads it with its own scale.
   long symbol_digits = 0;
   int digits = SymbolInfoInteger(symbol, SYMBOL_DIGITS, symbol_digits) ? (int)symbol_digits : 8;
   string line = StringFormat("v1,%s,%I64d,%I64d,%I64d,%I64d,%s,%s,%s",
                              kind, msc, login, position, deal, symbol,
                              DoubleToString(sl, digits), DoubleToString(tp, digits));

   int handle = FileOpen(RECORDER_DIR + leaf, FILE_READ | FILE_WRITE | FILE_SHARE_READ | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
     {
      PrintFormat("HamrahRecorder: could not open %s (error %d); this event is not recorded.", leaf, GetLastError());
      return;
     }
   if(FileSize(handle) == 0)
      FileWriteString(handle, EVENTS_HEADER + "\n");
   FileSeek(handle, 0, SEEK_END);
   FileWriteString(handle, line + "\n");
   FileClose(handle);

   if(key != "")
      RememberKey(leaf, key);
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
//| The dedupe keys of a file are read once, then kept in memory.   |
//+------------------------------------------------------------------+
bool KeyKnown(const string name, const string key)
  {
   LoadKeys(name);
   string wanted = name + "|" + key;
   for(int i = 0; i < ArraySize(g_keys); i++)
      if(g_keys[i] == wanted)
         return(true);
   return(false);
  }

void RememberKey(const string name, const string key)
  {
   int n = ArraySize(g_keys);
   ArrayResize(g_keys, n + 1);
   g_keys[n] = name + "|" + key;
  }

void LoadKeys(const string name)
  {
   for(int i = 0; i < ArraySize(g_loaded_files); i++)
      if(g_loaded_files[i] == name)
         return;
   int n = ArraySize(g_loaded_files);
   ArrayResize(g_loaded_files, n + 1);
   g_loaded_files[n] = name;

   if(!FileIsExist(RECORDER_DIR + name, FILE_COMMON))
      return;
   int handle = FileOpen(RECORDER_DIR + name, FILE_READ | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
      return;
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
//+------------------------------------------------------------------+
