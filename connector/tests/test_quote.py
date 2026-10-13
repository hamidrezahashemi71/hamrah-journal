import pytest

from hamrah_journal_connector.mt5_client import Mt5Client, Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import NormalizeError
from hamrah_journal_connector.quote import normalize_quote

from fake_mt5 import QUOTE_TIME, gold

# Gold as two brokers quote it. The prices are made up for the test - no quote has
# been read off his terminal through this route yet, and nothing here pretends one
# has. What is his is the SHAPE: Alpari prices XAUUSD at two decimals and FeneFX at
# three, and the same market is a different integer on each.
ALPARI = {"symbol": "XAUUSD", "digits": 2, "bid": 4150.12, "ask": 4150.37, "time": QUOTE_TIME}
FENEFX = {"symbol": "XAUUSD", "digits": 3, "bid": 4150.125, "ask": 4150.371, "time": QUOTE_TIME}


def reading_client():
    return Mt5Client(is_terminal_running=lambda: True, sleep=lambda _seconds: None)


class TestNormalizeQuote:
    def test_a_two_decimal_quote_is_its_two_prices_at_a_scale_of_a_hundred(self):
        assert normalize_quote(ALPARI, 53196379, "Alpari-MT5-Demo") == {
            "symbol": "XAUUSD", "price_scale": 100, "bid_scaled": 415012, "ask_scaled": 415037,
            "quote_time": QUOTE_TIME, "account_login": 53196379, "server": "Alpari-MT5-Demo",
        }

    def test_a_three_decimal_quote_keeps_its_third_decimal(self):
        wire = normalize_quote(FENEFX, 96938, "FeneFX-Server")
        assert (wire["price_scale"], wire["bid_scaled"], wire["ask_scaled"]) == (1000, 4150125, 4150371)

    def test_the_time_of_the_quote_goes_out_verbatim(self):
        # The broker's wall clock as if it were UTC: no zone is named and no stamp converted (D-275).
        assert normalize_quote({**ALPARI, "time": 1791311253}, 1, "S")["quote_time"] == 1791311253

    def test_a_side_with_no_price_is_null_and_never_zero(self):
        wire = normalize_quote({**ALPARI, "bid": 0.0, "ask": 0.0}, 1, "S")
        assert (wire["bid_scaled"], wire["ask_scaled"]) == (None, None)
        assert normalize_quote({**ALPARI, "ask": 0.0}, 1, "S")["bid_scaled"] == 415012

    def test_a_price_off_the_symbols_grid_is_refused_not_rounded(self):
        with pytest.raises(NormalizeError, match="does not fit"):
            normalize_quote({**ALPARI, "bid": 4150.125}, 1, "S")

    def test_a_float_one_step_off_its_decimal_is_that_decimal(self):
        # 4150.37 as the double a terminal may send for it (D-517): still 415037, not a refusal.
        assert normalize_quote({**ALPARI, "ask": 4150.369999999999}, 1, "S")["ask_scaled"] == 415037

    def test_an_ask_below_its_bid_is_refused(self):
        with pytest.raises(NormalizeError, match="below bid"):
            normalize_quote({**ALPARI, "bid": 4150.40}, 1, "S")

    def test_an_empty_server_name_is_refused(self):
        with pytest.raises(NormalizeError, match="server name"):
            normalize_quote(ALPARI, 1, "")

    def test_nothing_else_of_the_symbol_crosses(self):
        assert set(normalize_quote(ALPARI, 1, "S")) == {
            "symbol", "price_scale", "bid_scaled", "ask_scaled", "quote_time", "account_login", "server",
        }


class TestQuoteRead:
    def test_reads_the_last_quote_beside_the_login_that_answered(self, fresh_fake):
        fresh_fake.symbols["XAUUSD"] = gold(bid=4150.12, ask=4150.37)
        wire = reading_client().quote("XAUUSD")
        assert (wire["bid_scaled"], wire["ask_scaled"], wire["quote_time"]) == (415012, 415037, QUOTE_TIME)
        assert wire["account_login"] == fresh_fake.account_result.login
        assert wire["server"] == fresh_fake.account_result.server

    def test_calls_nothing_the_specification_does_not_already_call(self, fresh_fake):
        fresh_fake.symbols["XAUUSD"] = gold(bid=4150.12, ask=4150.37)
        reading_client().quote("XAUUSD")
        names = {call if isinstance(call, str) else call[0] for call in fresh_fake.calls}
        assert names <= {"initialize", "terminal_info", "account_info", "symbol_info"}
        assert "symbol_info" in names

    def test_a_symbol_the_terminal_does_not_have_is_a_fault_not_a_quote(self, fresh_fake):
        with pytest.raises(Mt5Error, match="symbol_info"):
            reading_client().quote("NOSUCH")

    def test_never_initializes_without_a_running_terminal(self, fresh_fake):
        with pytest.raises(TerminalAbsent):
            Mt5Client(is_terminal_running=lambda: False).quote("XAUUSD")
        assert fresh_fake.calls == []
