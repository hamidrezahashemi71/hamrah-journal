import pytest

from hamrah_journal_connector.bars import M1, normalize_bar, normalize_bars
from hamrah_journal_connector.mt5_client import Mt5Client, Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import NormalizeError

# Four minutes of gold on the broker's clock, 2026-10-06 11:36 to 11:39. The prices
# are made up for the test: no bar has been read off his terminal yet, and nothing
# here pretends one has (the first real read is his dry run - D-474).
MINUTE = 1791286560


def bar(minute, high, low, **more):
    return {"time": MINUTE + 60 * minute, "high": high, "low": low, **more}


BARS = [bar(0, 4161.20, 4159.85), bar(1, 4163.05, 4160.10), bar(2, 4162.40, 4158.30), bar(3, 4160.00, 4157.75)]
WINDOW = (MINUTE, MINUTE + 180)


def reading_client():
    return Mt5Client(is_terminal_running=lambda: True, sleep=lambda _seconds: None)


class TestNormalizeBar:
    def test_a_bar_is_its_time_and_its_two_extremes_as_integers(self):
        assert normalize_bar(bar(1, 4163.05, 4160.10), 2) == {
            "time": MINUTE + 60, "high_scaled": 416305, "low_scaled": 416010,
        }

    def test_nothing_else_of_the_bar_crosses(self):
        # The spread and the volumes are on the row and are not read (owner's ruling).
        row = bar(0, 4161.20, 4159.85, spread=25, tick_volume=310, real_volume=0)
        assert set(normalize_bar(row, 2)) == {"time", "high_scaled", "low_scaled"}

    def test_a_flat_bar_is_a_bar(self):
        assert normalize_bar(bar(0, 4160.00, 4160.00), 2)["high_scaled"] == 416000

    def test_a_price_off_the_symbols_grid_is_refused_not_rounded(self):
        with pytest.raises(NormalizeError, match="does not fit"):
            normalize_bar(bar(0, 4161.205, 4159.85), 2)

    def test_a_high_below_its_low_is_refused(self):
        with pytest.raises(NormalizeError, match="below low"):
            normalize_bar(bar(0, 4159.00, 4160.00), 2)

    def test_a_numpy_record_reads_the_same(self):
        # What the real package answers with: a record array, read by key.
        numpy = pytest.importorskip("numpy")
        rows = numpy.array(
            [(MINUTE, 4160.5, 4161.20, 4159.85, 4160.9, 310, 25, 0)],
            dtype=[("time", "<i8"), ("first", "<f8"), ("high", "<f8"), ("low", "<f8"), ("close", "<f8"),
                   ("tick_volume", "<u8"), ("spread", "<i4"), ("real_volume", "<u8")],
        )
        assert normalize_bars("XAUUSD", rows, 2)["bars"] == [
            {"time": MINUTE, "high_scaled": 416120, "low_scaled": 415985},
        ]

    def test_the_answer_names_its_symbol_its_timeframe_and_its_scale(self):
        answer = normalize_bars("XAUUSD", reversed(BARS), 2)
        assert (answer["symbol"], answer["timeframe"], answer["price_scale"]) == ("XAUUSD", "M1", 100)
        # In time order, whatever order they arrived in.
        assert [row["time"] for row in answer["bars"]] == [MINUTE, MINUTE + 60, MINUTE + 120, MINUTE + 180]


class TestOhlc:
    """SIG-A (owner's ruling 2026-10-31, D-852): with `ohlc`, a bar's open and close cross too - read by key, at the
    symbol's scale, and refused when outside the bar's own range. Without it, nothing changes (the class above)."""

    def test_a_bar_carries_its_open_and_close_when_asked(self):
        assert normalize_bar(bar(1, 4163.05, 4160.10, open=4160.50, close=4162.95), 2, ohlc=True) == {
            "time": MINUTE + 60, "open_scaled": 416050, "high_scaled": 416305, "low_scaled": 416010, "close_scaled": 416295,
        }

    def test_without_the_flag_the_open_and_close_stay_on_the_row(self):
        row = bar(0, 4161.20, 4159.85, open=4160.00, close=4161.00)
        assert set(normalize_bar(row, 2)) == {"time", "high_scaled", "low_scaled"}

    @pytest.mark.parametrize("field, price", [("open", 4163.10), ("open", 4160.05), ("close", 4163.10), ("close", 4160.05)])
    def test_an_open_or_close_outside_the_bar_is_refused(self, field, price):
        prices = {"open": 4161.00, "close": 4161.00, field: price}
        with pytest.raises(NormalizeError, match=f"{field} .* is outside"):
            normalize_bar(bar(0, 4163.05, 4160.10, **prices), 2, ohlc=True)

    def test_a_numpy_record_reads_the_same(self):
        numpy = pytest.importorskip("numpy")
        rows = numpy.array(
            [(MINUTE, 4160.5, 4161.20, 4159.85, 4160.9, 310, 25, 0)],
            dtype=[("time", "<i8"), ("open", "<f8"), ("high", "<f8"), ("low", "<f8"), ("close", "<f8"),
                   ("tick_volume", "<u8"), ("spread", "<i4"), ("real_volume", "<u8")],
        )
        assert normalize_bars("XAUUSD", rows, 2, ohlc=True)["bars"] == [
            {"time": MINUTE, "open_scaled": 416050, "high_scaled": 416120, "low_scaled": 415985, "close_scaled": 416090},
        ]

    def test_the_client_reads_them_through_the_same_call(self, fresh_fake):
        fresh_fake.rates_result = {"XAUUSD": [bar(0, 4161.20, 4159.85, open=4160.00, close=4161.00)]}
        answer = reading_client().bars("XAUUSD", MINUTE, MINUTE, ohlc=True)
        assert answer["bars"] == [{"time": MINUTE, "open_scaled": 416000, "high_scaled": 416120, "low_scaled": 415985, "close_scaled": 416100}]
        assert fresh_fake.rates_asked == [("XAUUSD", 1, MINUTE, MINUTE)]


class TestBarsRead:
    def test_reads_the_bars_of_the_window(self, fresh_fake):
        fresh_fake.rates_result = {"XAUUSD": BARS}
        answer = reading_client().bars("XAUUSD", MINUTE + 60, MINUTE + 120)
        assert answer["bars"] == [
            {"time": MINUTE + 60, "high_scaled": 416305, "low_scaled": 416010},
            {"time": MINUTE + 120, "high_scaled": 416240, "low_scaled": 415830},
        ]

    def test_asks_for_m1_with_integer_bounds(self, fresh_fake):
        fresh_fake.rates_result = {"XAUUSD": BARS}
        reading_client().bars("XAUUSD", *WINDOW)
        assert fresh_fake.rates_asked == [("XAUUSD", 1, MINUTE, MINUTE + 180)]
        assert M1 == 1 and all(type(bound) is int for bound in fresh_fake.rates_asked[0][2:])

    def test_the_scale_is_the_symbols(self, fresh_fake):
        fresh_fake.rates_result = {"US30": [bar(0, 46710.5, 46698.2)]}
        answer = reading_client().bars("US30", *WINDOW)
        assert (answer["price_scale"], answer["bars"][0]["high_scaled"]) == (10, 467105)

    def test_reads_only_allowed_calls(self, fresh_fake):
        fresh_fake.rates_result = {"XAUUSD": BARS}
        reading_client().bars("XAUUSD", *WINDOW)
        names = {call[0] if isinstance(call, tuple) else call for call in fresh_fake.calls}
        assert names == {"initialize", "account_info", "symbol_info", "copy_rates_range"}

    def test_a_window_with_no_bars_is_an_empty_answer(self, fresh_fake):
        # A weekend, or history the broker no longer keeps: not an error here.
        assert reading_client().bars("XAUUSD", *WINDOW)["bars"] == []

    def test_unreadable_bars_are_an_error(self, fresh_fake):
        fresh_fake.rates_result = None
        with pytest.raises(Mt5Error, match="bars of 'XAUUSD'"):
            reading_client().bars("XAUUSD", *WINDOW)

    def test_a_symbol_the_terminal_cannot_describe_is_an_error(self, fresh_fake):
        with pytest.raises(Mt5Error, match="symbol_info"):
            reading_client().bars("NOSUCH", *WINDOW)
        assert "copy_rates_range" not in fresh_fake.calls

    def test_never_initializes_without_a_running_terminal(self, fresh_fake):
        with pytest.raises(TerminalAbsent, match="not running"):
            Mt5Client(is_terminal_running=lambda: False, sleep=lambda _s: None).bars("XAUUSD", *WINDOW)
        assert not any(isinstance(call, tuple) and call[0] == "initialize" for call in fresh_fake.calls)

    def test_not_logged_in_is_absence(self, fresh_fake):
        fresh_fake.account_result = None
        with pytest.raises(TerminalAbsent, match="not logged in"):
            reading_client().bars("XAUUSD", *WINDOW)
