# SP2L fixture — the October file (SIG-A, D-854)

The law of `shared/sp2l/fixture.test.ts`: the journal's detector and context proposal must reproduce the owner's
reference scripts in `C:\Forex Trading\sp2l_v2_mini\` on this data. A difference is a defect in the detector, never a
tuning of these files. Each file's sha256 is pinned in the test.

| file | what | where it came from | sha256 |
|---|---|---|---|
| `XAUUSD_M1_202610050105_202610211918.csv` | FeneFX XAUUSD M1, MetaTrader "Export Bars", broker time, 17 534 bars, 13 days | verbatim copy of `sp2l_v2_mini\XAUUSD_M1_202610050105_202610211918.csv` | `8003fdec7af9e110bd901eec77f9082ad07c66811e893412bb679abe2366d23c` |
| `XAUUSD_M1_202610050105_202610211918_sp2l_trades.csv` | the 60 trades `sp2l_mini_backtest.py` took on it (rr 1.0, no context) | verbatim copy of `sp2l_v2_mini\…_sp2l_trades.csv` | `ba6b6a8983d39b663c1dd0c82ef79cb301eac0f85954174b6a1943fb9b0c981a` |
| `sp2l_hits_reference.csv` | every hit of the reference rules: 201 | made by `reference_hits.py` (below) | `7a39a8e1fd6392a9c9c4aee22d8f0c59d1e28b62c1cc9a6099ea5769dc182832` |
| `day_context_at_0930_2026-10.csv` | the 09:30 context of the 13 days | `pyramid_run.py`'s own `day_context_at_0930.csv`, run on this file alone (`FILES=<this file> python pyramid_run.py <out> 2.0`); identical to the October rows of `pyr_rr2.0\` and `win_1030_1510\` | `828a119f1f6af5d5a2e92a8719dd4baf9e79d23d0b8b737152301b31491bdaef` |

The scripts, as they stood when the files were made (2026-10-31): `sp2l_mini_backtest.py`
`6209e091b85b58d2ba67c9776a02483bc2f0b7efe1d745ee3d6237918e6cac25`, `pyramid_run.py`
`3952cf771e2a400052f4250dab00dbe9921e3cd3098c1347c0bb8d25a5f37370`.

## Why 201 hits and not 60 (the owner's plan-mode ruling, 2026-10-31)

`sp2l_mini_backtest.py` finds hits and trades them in one loop. Of its 201 hits on this file, 60 became trades; the
other 141 met a trade already open (75), a limit not filled within 6 bars (28) or the −2 % day stop (38) — trade
management and money, not the bar pattern. The journal stores every hit (SIG-A §2), so the fixture holds all 201 and
holds the 60 as a subset, each with its E1 and SL. `reference_hits.py` imports `P`, `atr` and `load` from the script
unchanged and repeats `run()`'s detector lines word for word, stopped before the fill; it refuses to write unless all
60 trades are among its hits.

    python -I reference_hits.py "C:\Forex Trading\sp2l_v2_mini\sp2l_mini_backtest.py" ^
      XAUUSD_M1_202610050105_202610211918.csv XAUUSD_M1_202610050105_202610211918_sp2l_trades.csv sp2l_hits_reference.csv

## Rulings the files embody

- The 3-bar gap is ≥ 10 % of the **signal bar's range** (§2 and the script), not of ATR — owner, 2026-10-31.
- The reference compares floats; the journal compares whole numbers at the instrument's scale. On this file they agree
  on every bar. The file never sits exactly on a threshold, so `detect.test.ts` and `context-proposal.test.ts` hold
  `≥` with hand-built bars.
- E1 is compared exactly; the SL (a fourteenth of a sum) within one tick, never inside the rule's stop.
