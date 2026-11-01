"""The minutes three #plans' if-then rules fire on 2026-10-06 - the oracle of `shared/plan-conditions/fixture.test.ts`
(SIG-A engine, D-860). Written apart from the journal's code: pandas, the reference scripts' own way of building M5
(`pyramid_run.py`'s `resample("5min")`) and the detector lines of `sp2l_mini_backtest.py` (via `reference_hits.py`'s
import of `P`, `atr` and `load`, unchanged), applied to the M5 frame for leg 2.

The day is replayed as the journal's pass sees it: one look a minute, at :05; at each look the quote is the open of the
minute then forming; a position is open from the first look at or after its open time. An M5 close counts once its bar
closes after the plan was written; an M1 bar's extreme only from a bar opening at or after it. Every time is the broker's clock (FeneFX, UTC+3 in October); his exit times are his Tehran
clock, half an hour ahead of it, and are given here already turned into the broker's.

Usage (from any folder):
  python -I reference_triggers.py <sp2l_mini_backtest.py> <bars.csv> <out.csv>
"""

import csv
import importlib.util
import math
import sys

import pandas as pd

DAY = "2026-10-06"
MIN1 = pd.Timedelta(minutes=1)
MIN5 = pd.Timedelta(minutes=5)

# The three plans of `fixture.test.ts`, as the journal stores them; prices at the file's three decimals.
PLANS = [
    # A BLSH buy at the morning's level: an M5 close below 4151.000 invalidates it. No position: nothing else is watched.
    dict(name="P1", side="LONG", written="2026-10-06 11:46:00", invalidation=("M5_CLOSE_BEYOND", 4151.000),
         one_r=None, leg2=False, exit=None, opened=None),
    # A TREND buy that filled at 12:02:30: entry 4153.000, stop 4148.000, so 1R is 4158.000; leg 2 on a fresh M5
    # signal; out by 19:30 Tehran (19:00 broker). Its invalidation, an M5 close below 4145.000, never comes: it held.
    dict(name="P2", side="LONG", written="2026-10-06 11:50:00", invalidation=("M5_CLOSE_BEYOND", 4145.000),
         one_r=4158.000, leg2=True, exit="2026-10-06 19:00:00", opened="2026-10-06 12:02:30"),
    # An SP2L sell: any trade above 4157.000 invalidates it; out by 17:00 Tehran (16:30 broker). No position.
    dict(name="P3", side="SHORT", written="2026-10-06 12:22:30", invalidation=("TRADES_BEYOND", 4157.000),
         one_r=None, leg2=False, exit="2026-10-06 16:30:00", opened=None),
]


def losing(price, level, side):
    return price < level if side == "LONG" else price > level


def main(script, bars, out):
    spec = importlib.util.spec_from_file_location("bt", script)
    bt = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bt)
    p = bt.P
    m1 = bt.load(bars)
    m1 = m1[m1.t.dt.strftime("%Y-%m-%d") == DAY].reset_index(drop=True)
    agg = dict(open=("open", "first"), high=("high", "max"), low=("low", "min"), close=("close", "last"))
    m5 = m1.set_index("t").resample("5min").agg(**agg).dropna().reset_index()

    rows = []
    for plan in PLANS:
        written = pd.Timestamp(plan["written"])
        side = plan["side"]
        kind, level = plan["invalidation"]
        frame, size, price_of = (m5, MIN5, "close") if kind == "M5_CLOSE_BEYOND" else (m1, MIN1, "low" if side == "LONG" else "high")
        # An M5 close counts when the bar closes after the save; an M1 extreme only from a bar opening at or after it
        # (it may have printed before the save inside the save's own minute).
        counts = (lambda bar: bar.t + size > written) if kind == "M5_CLOSE_BEYOND" else (lambda bar: bar.t >= written)
        for bar in frame.itertuples():
            if counts(bar) and losing(getattr(bar, price_of), level, side):
                rows.append((plan["name"], "INVALIDATION", kind, bar.t + size, bar.t, getattr(bar, price_of)))
                break

        if plan["opened"] is not None and plan["one_r"] is not None:
            opened = pd.Timestamp(plan["opened"])
            for bar in m1.itertuples():
                look = bar.t + pd.Timedelta(seconds=5)
                reached = bar.open >= plan["one_r"] if side == "LONG" else bar.open <= plan["one_r"]
                if look >= opened and bar.t + MIN1 > written and reached:
                    rows.append((plan["name"], "ONE_R", "", bar.t, "", bar.open))
                    break

        if plan["opened"] is not None and plan["leg2"]:
            opened = pd.Timestamp(plan["opened"])
            df = m5.copy()
            df["atr"] = bt.atr(df, p["atr_n"])
            df["rng"] = df.high - df.low
            df["rng_avg"] = df.rng.shift(1).rolling(p["vol_lookback"]).mean()
            df["hm"] = df.t.dt.strftime("%H:%M")
            s = 1 if side == "LONG" else -1
            for i in range(2, len(df) - 1):
                pre, sig, key = df.iloc[i - 1], df.iloc[i], df.iloc[i + 1]
                if not (p["win_from"] <= sig.hm <= p["win_to"]) or math.isnan(sig.rng_avg) or math.isnan(sig.atr):
                    continue
                if sig.t < opened:
                    continue
                body = (sig.close - sig.open) * s
                if sig.rng < p["vol_mult"] * sig.rng_avg or body < p["body_min"] * sig.rng:
                    continue
                gap = (key.low - pre.high) if s == 1 else (pre.low - key.high)
                if gap < p["gap_min_pct"] * sig.rng:
                    continue
                rows.append((plan["name"], "LEG2", "", key.t + MIN5, sig.t, key.low if s == 1 else key.high))
                break

        if plan["exit"] is not None:
            rows.append((plan["name"], "EXIT_BY_TIME", "", pd.Timestamp(plan["exit"]), "", ""))

    with open(out, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["plan", "condition", "invalidation_kind", "fired_t", "bar_t", "price"])
        for name, condition, kind, fired, bar, price in rows:
            writer.writerow([name, condition, kind, str(fired), str(bar), "" if price == "" else f"{price:.3f}"])
    print(f"{len(rows)} triggers written to {out}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
