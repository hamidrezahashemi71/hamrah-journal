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
//|                                                                  |
//| v1.10 (5L-A-2) - it also CARRIES the journal's alerts. The       |
//| journal decides everything; this EA only sends what it is given. |
//| Three more files in the same folder:                             |
//|   notify-queue.csv           the journal appends, this EA reads: |
//|     v1,<line_id>,<login>,<level>,<not_after_gmt>,<text>,end      |
//|   notify-sent-<login>.csv    this EA appends: first a claim,     |
//|     v1,<line_id>,claim   - written BEFORE the push goes out -    |
//|     then what became of it:                                      |
//|     v1,<line_id>,<pushed 1|0>,<error>,<alerted 1|0>              |
//|   notify-reader-<login>.csv  this EA rewrites on every timer     |
//|     pass:  v1,<gmt_seconds>   - "I am reading the queue"         |
//| A queue line is sent ONCE: only for this terminal's login, only  |
//| while GMT <= not_after, and never if its id is in the sent file. |
//| One push per timer pass. Level 3 also raises the terminal's      |
//| alert and its sound, once. A line whose last field is not the    |
//| word "end" is still being written, and is left for the next pass.|
//|                                                                  |
//| v1.20 (5L-C) - a CHART PICTURE at every live fill, for the card. |
//| The first open chart of the deal's symbol at M1, and at M5, is   |
//| shot at 1280x720 into this terminal's own Files folder (the only |
//| place a chart picture can be written), then moved into           |
//|   Common\Files\HamrahJournal\shots\                              |
//|     <login>-<deal>-<M1|M5>-<entry|exit>.png                      |
//| where the journal takes it onto the #trade or #result card. A    |
//| move that fails is retried every 5 s for a minute. No chart of   |
//| that timeframe open, or a picture that failed, leaves a note of  |
//| one line beside it instead, <same name>.txt:                     |
//|   v1,<no-chart|failed>,<error>,<broker time, unix>,<symbol>,end  |
//| Live fills only - never in the backfill: a picture taken now of  |
//| a fill that happened while the EA was off would show the wrong   |
//| moment. No chart is ever opened, changed or closed.              |
//|                                                                  |
//| v1.30 (5L-D) - the NEWS CALENDAR, for the journal's R22 and R23. |
//| At start and every hour: the high-impact releases with an exact  |
//| time over the next 7 days, read with the calendar functions      |
//| (they only read), rewritten whole into                           |
//|   calendar-<login>.csv                                           |
//|     #hamrah-calendar v1,<written, broker time>                   |
//|     v1,<value_id>,<event_id>,<broker time>,<currency>,<code>,    |
//|        <name>,end                       one per release          |
//|     #end,<count of the lines above>                              |
//| Times are the trade server's. A file without its #end line is    |
//| being written, and the journal keeps the last whole one. A read  |
//| or a write that fails is tried again a minute later.             |
//|                                                                  |
//| v1.40 (WRAP-2) - the calendar reaches back 35 days as well, so   |
//| the journal can mark a news day after its release and on the    |
//| month's past days. The header says the range it covers:          |
//|     #hamrah-calendar v2,<written>,<from>,<to>   broker times     |
//| Same three calendar functions, still read only.                  |
//|                                                                  |
//| v1.50 (GREEN-4) - medium-impact releases too, each line naming   |
//| its importance, under a new header so an older journal reads the |
//| file as not whole rather than as a day with no news:             |
//|     #hamrah-calendar v3,<written>,<from>,<to>                    |
//|     v2,<value_id>,<event_id>,<broker time>,<currency>,<code>,    |
//|        <name>,<HIGH|MEDIUM>,end         one per release          |
//| MetaTrader's MODERATE is MEDIUM. Only HIGH acts in the journal;  |
//| MEDIUM is shown on the day's news line. Still read only.         |
//+------------------------------------------------------------------+
#property copyright "Hamrah journal"
#property version   "1.50"
#property description "Records stop and target changes and closing deals to a file for the journal, sends the journal's alerts to the phone, takes a chart picture at every fill, and exports the high- and medium-impact news calendar. Watches and warns only."

#define EVENTS_HEADER "#hamrah-events v1"
#define NOTIFY_HEADER "#hamrah-notify-sent v1"
#define NOTIFY_QUEUE  "notify-queue.csv"
#define PUSH_TEXT_MAX 255
#define BACKFILL_DAYS 7
// A line that cannot be written is KEPT and retried (owner's requirement, 2026-10-08): on his
// first re-attach the day file was open in Notepad, the write failed with 5004, and the first
// version of this EA threw both lines away. 10000 lines is weeks of his events; past it a new
// line is refused with its own log line, never silently.
#define RETRY_SECONDS 5
#define MAX_WAITING 10000
// The chart pictures (5L-C): one fixed size, owner's ruling 2026-10-14, and a minute of
// moves before a picture that will not reach the Common folder becomes a note.
#define SHOT_WIDTH 1280
#define SHOT_HEIGHT 720
#define SHOT_ATTEMPTS 12
// The news calendar (5L-D): a week ahead and (1.40) five weeks back, rewritten every hour, a failure tried again in a minute.
#define CALENDAR_DAYS 7
#define CALENDAR_PAST_DAYS 35
#define CALENDAR_EVERY_SECONDS 3600
#define CALENDAR_RETRY_SECONDS 60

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

// Queue lines this EA already dealt with, for g_sent_login: read from the sent file once,
// then kept here. A line id in this list is never sent again - not after a restart of the
// EA, of the journal, or a reconnect.
string g_sent_ids[];
long   g_sent_login = 0;
bool   g_sent_loaded = false;
// The level-3 line whose terminal alert was already raised while its push is being retried.
string g_alerted_id = "";
// The line this run has claimed in the sent file and is still trying to push.
string g_claimed_id = "";

// Pictures taken and not yet in the Common folder: the name (no extension), the moves
// tried, and what a note would need if the move never succeeds.
string g_shot_names[];
int    g_shot_tries[];
long   g_shot_times[];
string g_shot_symbols[];

// When the calendar is next written, and for which login: a new login writes its own at once.
datetime g_calendar_next = 0;
long     g_calendar_login = 0;

//+------------------------------------------------------------------+
int OnInit()
  {
   PrintFormat("HamrahRecorder 1.50: started. Algo trading allowed for this EA = %s (V1: record this, it should be false). Phone notifications enabled in the terminal = %s.",
               MQLInfoInteger(MQL_TRADE_ALLOWED) ? "true" : "false",
               TerminalInfoInteger(TERMINAL_NOTIFICATIONS_ENABLED) ? "true" : "false");
   EventSetTimer(RETRY_SECONDS);
   BackfillExits();
   RecordStartupPositions();
   Heartbeat();
   ExportCalendar();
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
   MoveShots();
   for(int i = 0; i < ArraySize(g_shot_names); i++)
      PrintFormat("HamrahRecorder: removed before picture %s.png reached the Common folder; it is still in this terminal's MQL5 Files folder, under HamrahJournal, shots.", g_shot_names[i]);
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
   if(ArraySize(g_shot_names) > 0)
      MoveShots();
   Heartbeat();
   SendOne();
   ExportCalendar();
  }

//+------------------------------------------------------------------+
//| "I am reading the queue": one line, rewritten on every pass. The |
//| journal queues a push only while this is fresh, and says on the  |
//| day view when it is not. No login (terminal not connected yet):  |
//| nothing is written.                                              |
//+------------------------------------------------------------------+
void Heartbeat()
  {
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   if(login == 0)
      return;
   string name = StringFormat("notify-reader-%I64d.csv", login);
   int handle = FileOpen(RECORDER_DIR + name,
                         FILE_WRITE | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
      return;
   FileWriteString(handle, StringFormat("v1,%I64d\n", (long)TimeGMT()));
   FileClose(handle);
  }

//+------------------------------------------------------------------+
//| The journal's next alert for this login, sent once. At most one  |
//| push per pass: MetaTrader allows 2 a second and 10 a minute, and |
//| the journal already writes no more than 8 lines a minute.        |
//+------------------------------------------------------------------+
void SendOne()
  {
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   if(login == 0)
      return;
   // The sent file must be READ before anything is sent: if it is there and cannot be
   // opened, a line it holds would go out a second time. Nothing is sent this pass.
   if(!LoadSent(login))
      return;
   if(!FileIsExist(RECORDER_DIR + NOTIFY_QUEUE, FILE_COMMON))
      return;
   int handle = FileOpen(RECORDER_DIR + NOTIFY_QUEUE, FILE_READ | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
      return;

   string id = "";
   string text = "";
   int level = 0;
   long now = (long)TimeGMT();
   while(!FileIsEnding(handle))
     {
      string line = FileReadString(handle);
      // The journal ends its lines CR LF; whatever the reader leaves of that is trimmed here.
      StringTrimRight(line);
      string parts[];
      if(StringSplit(line, ',', parts) != 7)
         continue;
      if(parts[0] != "v1" || parts[6] != "end")
         continue;
      if(StringToInteger(parts[2]) != login)
         continue;
      if(now > StringToInteger(parts[4]))
         continue;
      if(WasSent(parts[1]))
         continue;
      id = parts[1];
      level = (int)StringToInteger(parts[3]);
      text = parts[5];
      break;
     }
   FileClose(handle);
   if(id == "")
      return;
   if(StringLen(text) > PUSH_TEXT_MAX)
      text = StringSubstr(text, 0, PUSH_TEXT_MAX);

   // The claim, on disk BEFORE anything goes out: "this line is mine to send". If the terminal
   // closes between the push and its acknowledgement, the next start finds the claim and does
   // not push the line a second time - the journal then shows it as unsent, which is the safe
   // side. A claim that cannot be written means nothing is sent this pass.
   if(g_claimed_id != id)
     {
      if(AppendLine(SentFileLeaf(login), "v1," + id + ",claim") != 0)
         return;
      g_claimed_id = id;
     }

   // Level 3: the terminal's own alert and its sound, once per line - also while the
   // push below is still being retried.
   bool alerted = false;
   if(level == 3)
     {
      if(g_alerted_id != id)
        {
         Alert(text);
         PlaySound("alert.wav");
         g_alerted_id = id;
        }
      alerted = true;
     }

   int error = 0;
   bool pushed = false;
   if(!TerminalInfoInteger(TERMINAL_NOTIFICATIONS_ENABLED))
      error = ERR_NOTIFICATION_WRONG_SETTINGS;
   else
     {
      ResetLastError();
      pushed = SendNotification(text);
      if(!pushed)
         error = GetLastError();
     }
   // Sent too often, or lost on the way: the line stays in the queue and is tried on a
   // later pass, until its time is up. Nothing is acknowledged yet.
   if(!pushed && (error == ERR_NOTIFICATION_SEND_FAILED || error == ERR_NOTIFICATION_TOO_FREQUENT))
     {
      PrintFormat("HamrahRecorder: push for line %s refused for now (error %d); it is tried again in %d s.", id, error, RETRY_SECONDS);
      return;
     }
   if(!pushed)
      PrintFormat("HamrahRecorder: push for line %s refused (error %d). Check Tools, Options, Notifications.", id, error);

   // Remembered here first, so a sent file that cannot be written this second can never
   // cause a second push; its line waits in the same queue as every other unwritten line.
   RememberSent(id);
   string ack = StringFormat("v1,%s,%d,%d,%d", id, pushed ? 1 : 0, error, alerted ? 1 : 0);
   int n = ArraySize(g_waiting_line);
   ArrayResize(g_waiting_leaf, n + 1);
   ArrayResize(g_waiting_line, n + 1);
   ArrayResize(g_waiting_key, n + 1);
   g_waiting_leaf[n] = SentFileLeaf(login);
   g_waiting_line[n] = ack;
   g_waiting_key[n] = "";
   Flush();
  }

string SentFileLeaf(const long login)
  {
   return(StringFormat("notify-sent-%I64d.csv", login));
  }

bool WasSent(const string id)
  {
   for(int i = 0; i < ArraySize(g_sent_ids); i++)
      if(g_sent_ids[i] == id)
         return(true);
   return(false);
  }

void RememberSent(const string id)
  {
   int n = ArraySize(g_sent_ids);
   ArrayResize(g_sent_ids, n + 1);
   g_sent_ids[n] = id;
  }

//+------------------------------------------------------------------+
//| Reads the sent file of this login once. True when its ids are    |
//| known - read, or no file yet. False when the file exists and     |
//| could not be read: nothing is marked, and the next pass tries    |
//| again. A terminal switched to another login starts over.         |
//+------------------------------------------------------------------+
bool LoadSent(const long login)
  {
   if(g_sent_loaded && g_sent_login == login)
      return(true);
   ArrayResize(g_sent_ids, 0);
   g_sent_loaded = false;
   g_sent_login = login;
   string name = SentFileLeaf(login);
   if(FileIsExist(RECORDER_DIR + name, FILE_COMMON))
     {
      int handle = FileOpen(RECORDER_DIR + name, FILE_READ | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
      if(handle == INVALID_HANDLE)
         return(false);
      while(!FileIsEnding(handle))
        {
         string line = FileReadString(handle);
         StringTrimRight(line);
         string parts[];
         int fields = StringSplit(line, ',', parts);
         // An acknowledgement (5 fields), or a claim an earlier run left with no acknowledgement
         // after it (3 fields): either way the line was this EA's, and is never sent again.
         if(fields == 5 && parts[0] == "v1")
            RememberSent(parts[1]);
         else if(fields == 3 && parts[0] == "v1" && parts[2] == "claim")
            RememberSent(parts[1]);
        }
      FileClose(handle);
     }
   // An acknowledgement still waiting to be written is not in the file yet: its id counts.
   for(int i = 0; i < ArraySize(g_waiting_line); i++)
     {
      string parts[];
      if(g_waiting_leaf[i] == name && StringSplit(g_waiting_line[i], ',', parts) == 5)
         RememberSent(parts[1]);
     }
   g_sent_loaded = true;
   return(true);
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
     {
      RecordExitDeal(trans.deal);
      ShootDeal(trans.deal);
     }
  }

//+------------------------------------------------------------------+
//| A fill, live: the M1 and the M5 picture of its symbol. A balance |
//| row or a correction is not a fill, and has none.                 |
//+------------------------------------------------------------------+
void ShootDeal(const ulong deal)
  {
   if(!HistoryDealSelect(deal))
      return;
   long entry = HistoryDealGetInteger(deal, DEAL_ENTRY);
   long type = HistoryDealGetInteger(deal, DEAL_TYPE);
   if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
      return;
   string side = "";
   if(entry == DEAL_ENTRY_IN)
      side = "entry";
   else
      if(entry == DEAL_ENTRY_OUT || entry == DEAL_ENTRY_OUT_BY || entry == DEAL_ENTRY_INOUT)
         side = "exit";
   if(side == "")
      return;
   string symbol = HistoryDealGetString(deal, DEAL_SYMBOL);
   long when = HistoryDealGetInteger(deal, DEAL_TIME);
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   Shoot(symbol, PERIOD_M1, "M1", login, deal, side, when);
   Shoot(symbol, PERIOD_M5, "M5", login, deal, side, when);
   MoveShots();
  }

//+------------------------------------------------------------------+
//| The first open chart of this symbol at this timeframe, or -1.    |
//+------------------------------------------------------------------+
long ChartOf(const string symbol, const ENUM_TIMEFRAMES period)
  {
   for(long chart = ChartFirst(); chart >= 0; chart = ChartNext(chart))
      if(ChartSymbol(chart) == symbol && ChartPeriod(chart) == period)
         return(chart);
   return(-1);
  }

//+------------------------------------------------------------------+
//| One picture into this terminal's own folder, queued for the move |
//| - or, when there is no such chart or the picture failed, a note. |
//+------------------------------------------------------------------+
void Shoot(const string symbol, const ENUM_TIMEFRAMES period, const string frame,
           const long login, const ulong deal, const string side, const long when)
  {
   string name = StringFormat("%I64d-%I64u-%s-%s", login, deal, frame, side);
   long chart = ChartOf(symbol, period);
   if(chart < 0)
     {
      PrintFormat("HamrahRecorder: no %s chart of %s is open, so deal %I64u has no %s picture.", frame, symbol, deal, frame);
      WriteShotNote(name, "no-chart", 0, when, symbol);
      return;
     }
   ResetLastError();
   if(!ChartScreenShot(chart, "HamrahJournal\\shots\\" + name + ".png", SHOT_WIDTH, SHOT_HEIGHT, ALIGN_RIGHT))
     {
      int error = GetLastError();
      PrintFormat("HamrahRecorder: the %s picture of deal %I64u failed (error %d).", frame, deal, error);
      WriteShotNote(name, "failed", error, when, symbol);
      return;
     }
   int n = ArraySize(g_shot_names);
   ArrayResize(g_shot_names, n + 1);
   ArrayResize(g_shot_tries, n + 1);
   ArrayResize(g_shot_times, n + 1);
   ArrayResize(g_shot_symbols, n + 1);
   g_shot_names[n] = name;
   g_shot_tries[n] = 0;
   g_shot_times[n] = when;
   g_shot_symbols[n] = symbol;
  }

//+------------------------------------------------------------------+
//| Each picture taken, moved into the Common folder - the journal's |
//| side of it. Until the terminal has written the file the move     |
//| fails; it is tried again on the timer, and after a minute of     |
//| failures the picture becomes a note with the last error.         |
//+------------------------------------------------------------------+
void MoveShots()
  {
   for(int i = ArraySize(g_shot_names) - 1; i >= 0; i--)
     {
      string leaf = g_shot_names[i] + ".png";
      ResetLastError();
      bool moved = FileMove("HamrahJournal\\shots\\" + leaf, 0, "HamrahJournal\\shots\\" + leaf, FILE_COMMON | FILE_REWRITE);
      int error = GetLastError();
      if(!moved)
        {
         g_shot_tries[i]++;
         if(g_shot_tries[i] < SHOT_ATTEMPTS)
            continue;
         PrintFormat("HamrahRecorder: picture %s did not reach the Common folder in %d attempts (error %d).", leaf, SHOT_ATTEMPTS, error);
         WriteShotNote(g_shot_names[i], "failed", error, g_shot_times[i], g_shot_symbols[i]);
        }
      ArrayRemove(g_shot_names, i, 1);
      ArrayRemove(g_shot_tries, i, 1);
      ArrayRemove(g_shot_times, i, 1);
      ArrayRemove(g_shot_symbols, i, 1);
     }
  }

//+------------------------------------------------------------------+
//| Why a picture is missing, beside where it would have been. A     |
//| note that cannot be written is printed whole instead.            |
//+------------------------------------------------------------------+
void WriteShotNote(const string name, const string reason, const int error, const long when, const string symbol)
  {
   string line = StringFormat("v1,%s,%d,%I64d,%s,end", reason, error, when, symbol);
   ResetLastError();
   int handle = FileOpen("HamrahJournal\\shots\\" + name + ".txt",
                         FILE_WRITE | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
     {
      PrintFormat("HamrahRecorder: the note %s.txt could not be written (error %d): %s", name, GetLastError(), line);
      return;
     }
   FileWriteString(handle, line + "\n");
   FileClose(handle);
  }

//+------------------------------------------------------------------+
//| The releases of high and (1.50) medium impact, for the journal:  |
//| its alerts act on high ones only, its news line shows both.      |
//| Only read here: the calendar functions change nothing. The file  |
//| is rewritten whole, its #end line last, so the journal never     |
//| takes a file cut short for a calendar with fewer releases in it. |
//+------------------------------------------------------------------+
void ExportCalendar()
  {
   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   if(login == 0)
      return;
   datetime now = TimeTradeServer();
   if(login == g_calendar_login && now < g_calendar_next)
      return;
   g_calendar_login = login;
   g_calendar_next = now + CALENDAR_RETRY_SECONDS;
   MqlCalendarValue values[];
   ResetLastError();
   datetime range_from = now - CALENDAR_PAST_DAYS * 86400;
   datetime range_to = now + CALENDAR_DAYS * 86400;
   CalendarValueHistory(values, range_from, range_to);
   int error = GetLastError();
   if(error != 0)
     {
      PrintFormat("HamrahRecorder: the news calendar could not be read (error %d); it is tried again in a minute.", error);
      return;
     }
   string lines[];
   int count = 0;
   for(int i = 0; i < ArraySize(values); i++)
     {
      MqlCalendarEvent event;
      MqlCalendarCountry country;
      if(!CalendarEventById(values[i].event_id, event))
         continue;
      // 1.50 (GREEN-4): medium (MetaTrader's MODERATE) as well as high, each line naming which.
      if((event.importance != CALENDAR_IMPORTANCE_HIGH && event.importance != CALENDAR_IMPORTANCE_MODERATE) || event.time_mode != CALENDAR_TIMEMODE_DATETIME)
         continue;
      if(!CalendarCountryById(event.country_id, country) || StringLen(country.currency) != 3)
         continue;
      ArrayResize(lines, count + 1);
      lines[count] = StringFormat("v2,%I64u,%I64u,%I64d,%s,%s,%s,%s,end", values[i].id, values[i].event_id, (long)values[i].time,
                                  country.currency, CalendarText(event.event_code, 64, true), CalendarText(event.name, 120, false),
                                  event.importance == CALENDAR_IMPORTANCE_HIGH ? "HIGH" : "MEDIUM");
      count++;
     }
   string name = StringFormat("calendar-%I64d.csv", login);
   int handle = FileOpen(RECORDER_DIR + name, FILE_WRITE | FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
     {
      PrintFormat("HamrahRecorder: %s could not be written (error %d); it is tried again in a minute.", name, GetLastError());
      return;
     }
   FileWriteString(handle, StringFormat("#hamrah-calendar v3,%I64d,%I64d,%I64d\n", (long)now, (long)range_from, (long)range_to));
   for(int i = 0; i < count; i++)
      FileWriteString(handle, lines[i] + "\n");
   FileWriteString(handle, StringFormat("#end,%d\n", count));
   FileClose(handle);
   g_calendar_next = now + CALENDAR_EVERY_SECONDS;
  }

//+------------------------------------------------------------------+
//| A calendar text the journal can read: ASCII only, no comma. A    |
//| code keeps letters, digits, dot, dash and underscore; a name     |
//| keeps what prints, a comma becomes a space, the rest is dropped  |
//| (a terminal in another language names releases in it; the code  |
//| then names it in the journal).                                   |
//+------------------------------------------------------------------+
string CalendarText(const string text, const int max, const bool code)
  {
   string kept = "";
   for(int i = 0; i < StringLen(text) && StringLen(kept) < max; i++)
     {
      ushort c = StringGetCharacter(text, i);
      bool plain = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == '_';
      if(code && !plain)
         continue;
      if(!code && (c < 32 || c > 126))
         continue;
      kept += (c == ',') ? " " : ShortToString(c);
     }
   StringTrimLeft(kept);
   StringTrimRight(kept);
   return(kept);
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
      ok = FileWriteString(handle, (StringFind(leaf, "notify-") == 0 ? NOTIFY_HEADER : EVENTS_HEADER) + "\n") > 0;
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
