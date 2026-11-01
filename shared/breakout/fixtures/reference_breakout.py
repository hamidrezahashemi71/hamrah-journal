"""BRK-1's figures, computed a second way (D-867, D-868) -- the oracle of `snapshot.fixture.test.ts`.

Standard library only, exact rationals (`fractions.Fraction`), written apart from the TypeScript from the definitions in
ARCHITECTURE.md D-867/D-868: M5 resampled from M1 by the broker's midnight, a bucket used once a later M1 bar was read
and once it ended by the moment, true-range ATR(14), and the rest. A difference between the two is a defect in one of
them -- never a tuning of this file. BRK-STUDY-1 ports the same definitions.

    python -I reference_breakout.py <M1 csv> breakout_cases.csv breakout_reference.csv
"""
import calendar
import csv
import sys
from fractions import Fraction
from math import floor

SCALE = 1000


def price(text):
    whole, _, fraction = text.partition('.')
    return int(whole) * SCALE + int((fraction + '000')[:3])


def load(path):
    bars = []
    with open(path, newline='', encoding='utf-8') as handle:
        for row in list(csv.reader(handle, delimiter='\t'))[1:]:
            year, month, day = (int(part) for part in row[0].split('.'))
            hours, minutes, seconds = (int(part) for part in row[1].split(':'))
            unix = calendar.timegm((year, month, day, hours, minutes, seconds, 0, 0, 0))
            bars.append((unix, price(row[2]), price(row[3]), price(row[4]), price(row[5])))
    return bars


def m5_rows(m1, as_of, read_to):
    raw = [bar for bar in m1 if bar[0] <= read_to]
    buckets = {}
    for t, o, h, l, c in raw:
        key = t - t % 300
        if key in buckets:
            bo, bh, bl, _ = buckets[key]
            buckets[key] = (bo, max(bh, h), min(bl, l), c)
        else:
            buckets[key] = (o, h, l, c)
    last_read = raw[-1][0]
    rows = [(key,) + buckets[key] for key in sorted(buckets) if key + 300 <= last_read and key + 300 <= as_of]
    if not rows or rows[-1][0] + 300 < as_of - 900:
        return None
    return rows


def true_range(rows, i):
    _, _, h, l, _ = rows[i]
    if i == 0:
        return h - l
    previous_close = rows[i - 1][4]
    return max(h - l, abs(h - previous_close), abs(l - previous_close))


def trunc(fraction):
    return floor(fraction) if fraction >= 0 else -floor(-fraction)


def figures(rows, direction, entry, stop, barrier):
    sign = 1 if direction == 'LONG' else -1
    out = {}
    atr_sum = sum(true_range(rows, i) for i in range(len(rows) - 14, len(rows))) if len(rows) >= 14 else None
    atr = Fraction(atr_sum, 14) if atr_sum else None
    sig = rows[-1]
    rng = sig[2] - sig[3]
    out['atr'] = floor(atr + Fraction(1, 2)) if atr else None
    out['compression'] = floor(Fraction(sum(r[2] - r[3] for r in rows[-6:]), 6) / atr * 10000) if atr and len(rows) >= 6 else None
    out['size'] = floor(Fraction(rng) / atr * 10000) if atr else None
    out['body'] = trunc(Fraction(sign * (sig[4] - sig[1]), rng) * 10000) if rng else None
    pairs = []
    for a, b in zip(rows[-6:-1], rows[-5:]):
        a_lo, a_hi = sorted((a[1], a[4]))
        b_lo, b_hi = sorted((b[1], b[4]))
        smaller = min(a_hi - a_lo, b_hi - b_lo)
        if smaller == 0:
            point, lo, hi = (a_lo, b_lo, b_hi) if a_hi == a_lo else (b_lo, a_lo, a_hi)
            pairs.append(10000 if lo <= point <= hi else 0)
        else:
            pairs.append(floor(Fraction(max(0, min(a_hi, b_hi) - max(a_lo, b_lo)), smaller) * 10000))
    out['overlap'] = floor(Fraction(sum(pairs), 5)) if len(rows) >= 6 else None
    if len(rows) >= 11:
        mean10 = Fraction(sum(r[2] - r[3] for r in rows[-11:-1]), 10)
        spike = rng >= Fraction(3, 2) * mean10 and sign * (sig[4] - sig[1]) >= Fraction(3, 5) * rng
        drift = sig[4] - rows[-6][1]
        out['approach'] = 'SPIKE' if spike else ('CHANNEL' if sign * drift > 0 else 'NONE')
    else:
        out['approach'] = None
    window = rows[-120:] if len(rows) >= 120 else None
    swings = []
    if window is not None:
        for i in range(2, len(window) - 2):
            others = window[i - 2:i] + window[i + 1:i + 3]
            if all(window[i][2] > o[2] for o in others):
                swings.append(('HIGH', window[i][2], i))
            if all(window[i][3] < o[3] for o in others):
                swings.append(('LOW', window[i][3], i))
    tol = atr / 4 if atr else None
    if barrier == 'PLAN_ENTRY':
        source, level = ('PLAN_ENTRY', entry) if entry else ('NONE', None)
    elif entry is None:
        source, level = 'NONE', None
    elif window is None or tol is None:
        source, level = None, None
    else:
        near = sorted((s for s in swings if abs(s[1] - entry) <= tol), key=lambda s: (abs(s[1] - entry), -s[2]))
        source, level = ('SWING', near[0][1]) if near else ('NONE', None)
    out['source'], out['level'] = source, level
    if window is not None and tol is not None and level is not None:
        visits, inside = 0, False
        for r in window:
            now = r[3] <= level + tol and r[2] >= level - tol
            visits += 1 if now and not inside else 0
            inside = now
        out['touches'] = visits
    else:
        out['touches'] = None
    if window is not None and stop and stop != entry:
        if sign == 1:
            beyond = [s[1] for s in swings if s[0] == 'HIGH' and s[1] > entry]
        else:
            beyond = [s[1] for s in swings if s[0] == 'LOW' and s[1] < entry]
        out['room'] = floor(Fraction(abs((min(beyond) if sign == 1 else max(beyond)) - entry), abs(entry - stop)) * 100) if beyond else None
    else:
        out['room'] = None
    return out


def session(as_of):
    minute = (as_of % 86400) // 60
    if 180 <= minute < 600:
        return 'ASIA'
    if 600 <= minute < 990:
        return 'LONDON_OPEN' if minute < 660 else 'LONDON'
    if 990 <= minute < 1440:
        return 'NY_OPEN' if minute < 1050 else 'NY'
    return 'OTHER'


COLUMNS = ['case', 'source', 'level', 'touches', 'compression', 'overlap', 'approach', 'body', 'size', 'room', 'session', 'atr']


def main(m1_path, cases_path, out_path):
    m1 = load(m1_path)
    with open(cases_path, newline='', encoding='utf-8') as handle:
        cases = list(csv.DictReader(handle))
    with open(out_path, 'w', newline='', encoding='utf-8') as handle:
        writer = csv.writer(handle, lineterminator='\n')
        writer.writerow(COLUMNS)
        for case in cases:
            year, month, day, hours, minutes, seconds = (int(x) for x in case['as_of'].replace('T', '-').replace(':', '-').split('-'))
            as_of = calendar.timegm((year, month, day, hours, minutes, seconds, 0, 0, 0))
            rows = m5_rows(m1, as_of, as_of + int(case['read_ahead_seconds']))
            entry = price(case['entry']) if case['entry'] else None
            stop = price(case['stop']) if case['stop'] else None
            if rows is not None:
                out = figures(rows, case['direction'], entry, stop, case['barrier'])
            elif case['barrier'] == 'PLAN_ENTRY' or entry is None:
                out = {'source': 'PLAN_ENTRY' if case['barrier'] == 'PLAN_ENTRY' and entry else 'NONE', 'level': entry if case['barrier'] == 'PLAN_ENTRY' else None}
            else:
                out = {}
            out['session'] = session(as_of)
            writer.writerow([case['case']] + ['' if out.get(c) is None else out[c] for c in COLUMNS[1:]])


if __name__ == '__main__':
    main(*sys.argv[1:4])
