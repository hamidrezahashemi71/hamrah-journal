"""Every SP2L hit the reference rules find in an M1 file - the oracle of `shared/sp2l/fixture.test.ts` (SIG-A, D-854).

`sp2l_mini_backtest.py` (the owner's, unchanged) finds hits and TRADES them in one loop: a hit becomes a row of its
`_sp2l_trades.csv` only when its limit fills within 6 bars, no trade is already open and the -2 % day stop has not been
hit. The journal's detector stores every hit (SIG-A §2), so its oracle is the same loop stopped before the fill:
`P`, `atr` and `load` are imported from the script itself, and the lines below are `run()`'s own detector lines, word
for word, with the daily-budget skip, the fill, the walk and the money left out. Nothing else differs.

Self-check: every row of the script's own trades file must be among the hits, with the same E1 and SL.

Usage (from any folder):
  python reference_hits.py <sp2l_mini_backtest.py> <bars.csv> <trades.csv> <out.csv>
"""

import csv
import importlib.util
import math
import sys


def main(script, bars, trades, out):
    spec = importlib.util.spec_from_file_location("bt", script)
    bt = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bt)
    p = bt.P
    df = bt.load(bars)
    df["atr"] = bt.atr(df, p["atr_n"])
    df["rng"] = df.high - df.low
    df["rng_avg"] = df.rng.shift(1).rolling(p["vol_lookback"]).mean()
    df["hm"] = df.t.dt.strftime("%H:%M")

    hits = []
    for i in range(2, len(df) - 1):
        pre, sig, key = df.iloc[i - 1], df.iloc[i], df.iloc[i + 1]
        if not (p["win_from"] <= sig.hm <= p["win_to"]) or math.isnan(sig.rng_avg) or math.isnan(sig.atr):
            continue
        for side in ("LONG", "SHORT"):
            s = 1 if side == "LONG" else -1
            body = (sig.close - sig.open) * s
            if sig.rng < p["vol_mult"] * sig.rng_avg or body < p["body_min"] * sig.rng:
                continue
            gap = (key.low - pre.high) if s == 1 else (pre.low - key.high)
            if gap < p["gap_min_pct"] * sig.rng:
                continue
            e1 = key.low if s == 1 else key.high
            sl = (pre.low - p["atr_k"] * sig.atr) if s == 1 else (pre.high + p["atr_k"] * sig.atr)
            hits.append((str(sig.t), side, e1, sl))

    found = {(t, side): (e1, sl) for t, side, e1, sl in hits}
    with open(trades, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            got = found.get((row["signal_t"], row["side"]))
            if got is None or abs(got[0] - float(row["e1"])) > 1e-9 or abs(got[1] - float(row["sl"])) > 1e-9:
                raise SystemExit(f"trade {row['signal_t']} {row['side']} is not among the hits with its E1/SL")

    with open(out, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["signal_t", "side", "e1", "sl"])
        for t, side, e1, sl in hits:
            writer.writerow([t, side, repr(float(e1)), repr(float(sl))])
    print(f"{len(hits)} hits written to {out}")


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
