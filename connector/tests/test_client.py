import pytest

from fake_mt5 import consistent, gold, TerminalInfo, TradeOrder, TradePosition
from hamrah_journal_connector.mt5_client import Mt5Client, Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import NormalizeError
from hamrah_journal_connector.terminal_process import ProcessCheckFailed


def running_client():
    return Mt5Client(is_terminal_running=lambda: True)


def initialize_calls(fake):
    return [call for call in fake.calls if isinstance(call, tuple) and call[0] == "initialize"]


class TestAttach:
    def test_initialize_takes_no_arguments(self, fresh_fake):
        running_client().snapshot()
        assert initialize_calls(fresh_fake) == [("initialize", (), {})]

    def test_attaches_once(self, fresh_fake):
        client = running_client()
        client.snapshot()
        client.snapshot()
        assert len(initialize_calls(fresh_fake)) == 1

    def test_never_initializes_without_a_running_terminal(self, fresh_fake):
        # initialize() with no arguments would START a terminal (D-239).
        with pytest.raises(TerminalAbsent, match="not running"):
            Mt5Client(is_terminal_running=lambda: False).snapshot()
        assert initialize_calls(fresh_fake) == []

    def test_an_unreadable_process_list_is_an_error_not_absence(self, fresh_fake):
        def failing():
            raise ProcessCheckFailed("the process list could not be read")

        with pytest.raises(Mt5Error, match="process list"):
            Mt5Client(is_terminal_running=failing).snapshot()
        assert initialize_calls(fresh_fake) == []

    def test_refused_connection_is_absence(self, fresh_fake):
        fresh_fake.initialize_result = False
        with pytest.raises(TerminalAbsent):
            running_client().snapshot()

    def test_not_logged_in_is_absence_and_detaches(self, fresh_fake):
        client = running_client()
        client.snapshot()
        fresh_fake.account_result = None
        with pytest.raises(TerminalAbsent, match="not logged in"):
            client.snapshot()
        assert "shutdown" in fresh_fake.calls

    def test_reattaches_after_a_detach(self, fresh_fake):
        client = running_client()
        client.snapshot()
        good_account = fresh_fake.account_result
        fresh_fake.account_result = None
        with pytest.raises(TerminalAbsent):
            client.snapshot()
        fresh_fake.account_result = good_account
        client.snapshot()
        assert len(initialize_calls(fresh_fake)) == 2

    def test_disconnected_terminal_is_absence(self, fresh_fake):
        fresh_fake.terminal_result = TerminalInfo("MetaTrader 5", 6182, False)
        with pytest.raises(TerminalAbsent, match="not connected"):
            running_client().snapshot()

    def test_closed_terminal_after_attach_detaches(self, fresh_fake):
        state = {"running": True}
        client = Mt5Client(is_terminal_running=lambda: state["running"])
        client.snapshot()
        state["running"] = False
        with pytest.raises(TerminalAbsent):
            client.snapshot()
        assert "shutdown" in fresh_fake.calls


class TestSnapshot:
    def test_reads_orders_and_positions_with_namespaced_tickets(self, fresh_fake):
        fresh_fake.orders_result = (
            TradeOrder(20, "XAUUSD", 3, 0.1, 0.1, 4400.5, 0.0, 4410.5, 4380.5),
            TradeOrder(10, "EURUSD", 2, 0.04, 0.04, 1.16, 0.0, 1.155, 0.0),
        )
        fresh_fake.positions_result = (TradePosition(10, "EURUSD", 0, 0.04, 1.16, 1.155, 1.17, 2.0),)
        snap = running_client().snapshot()
        assert [o["ticket"] for o in snap["orders"]] == ["ORDER:10", "ORDER:20"]
        assert [p["ticket"] for p in snap["positions"]] == ["POSITION:10"]
        assert snap["orders"][1]["entry_scaled"] == 440050
        assert snap["positions"][0]["entry_scaled"] == 116000
        assert snap["account"]["trade_mode"] == "DEMO"
        assert snap["terminal"] == {"name": "MetaTrader 5", "build": 6182, "connected": True}

    def test_reads_only_allowed_calls(self, fresh_fake):
        fresh_fake.orders_result = (TradeOrder(1, "XAUUSD", 2, 0.1, 0.1, 4400.0, 0.0, 0.0, 0.0),)
        running_client().snapshot()
        names = {call[0] if isinstance(call, tuple) else call for call in fresh_fake.calls}
        assert names <= {"initialize", "terminal_info", "account_info", "orders_get", "positions_get", "symbol_info"}

    def test_empty_terminal(self, fresh_fake):
        snap = running_client().snapshot()
        assert (snap["orders"], snap["positions"]) == ([], [])
        assert "symbol_info" not in fresh_fake.calls

    def test_digits_read_once_per_symbol_per_snapshot(self, fresh_fake):
        fresh_fake.orders_result = (
            TradeOrder(1, "XAUUSD", 2, 0.1, 0.1, 4400.0, 0.0, 0.0, 0.0),
            TradeOrder(2, "XAUUSD", 2, 0.1, 0.1, 4401.0, 0.0, 0.0, 0.0),
        )
        running_client().snapshot()
        assert fresh_fake.calls.count("symbol_info") == 1

    def test_unknown_symbol_is_an_error_not_absence(self, fresh_fake):
        fresh_fake.orders_result = (TradeOrder(1, "XAGUSD", 2, 0.1, 0.1, 25.0, 0.0, 0.0, 0.0),)
        with pytest.raises(Mt5Error, match="symbol_info"):
            running_client().snapshot()

    def test_unreadable_orders_is_an_error(self, fresh_fake):
        fresh_fake.orders_result = None
        with pytest.raises(Mt5Error):
            running_client().snapshot()

    def test_specification_reads_his_brokers_numbers(self, fresh_fake):
        wire = running_client().specification("XAUUSD")
        assert (wire["value_per_unit_minor"], wire["contract_value_per_unit_minor"]) == (1000, 10000)
        assert (wire["price_scale"], wire["lot_step"], wire["min_lot"]) == (100, 1, 1)
        assert wire["account_currency"] == "USD"

    def test_specification_names_the_login_that_answered(self, fresh_fake):
        """From the same `account_info()` call as the currency, under the same
        lock as the symbol - so it cannot name a login other than the one these
        figures came from. He switches logins between sessions (D-256)."""
        assert running_client().specification("XAUUSD")["account_login"] == fresh_fake.account_result.login

    def test_specification_names_the_server_that_answered(self, fresh_fake):
        """The same call again (INSTR-1): a definition is per journal account,
        and the server is half of which account that is."""
        fresh_fake.account_result = fresh_fake.account_result._replace(server="Alpari-MT5")
        assert running_client().specification("XAUUSD")["server"] == "Alpari-MT5"
        assert fresh_fake.calls.count("account_info") == 1

    def test_specification_refuses_an_empty_server_name(self, fresh_fake):
        fresh_fake.account_result = fresh_fake.account_result._replace(server="")
        with pytest.raises(NormalizeError, match="server name"):
            running_client().specification("XAUUSD")

    def test_specification_carries_the_brokers_largest_volume(self, fresh_fake):
        """Read from the symbol since INSTR-1, in hundredths of a lot: shown by
        the sizing panel, enforced by nothing."""
        assert running_client().specification("XAUUSD")["max_lot"] == 10000
        fresh_fake.symbols["XAUUSD"] = gold(volume_max=50.0)
        assert running_client().specification("XAUUSD")["max_lot"] == 5000

    def test_specification_refuses_a_largest_volume_off_the_grid(self, fresh_fake):
        fresh_fake.symbols["XAUUSD"] = gold(volume_max=100.005)
        with pytest.raises(NormalizeError, match="whole hundredth"):
            running_client().specification("XAUUSD")

    def test_specification_of_a_three_decimal_gold(self, fresh_fake):
        fresh_fake.symbols["XAUUSD"] = gold(digits=3, trade_tick_size=0.001)
        wire = running_client().specification("XAUUSD")
        assert (wire["price_scale"], wire["max_lot"], wire["server"]) == (1000, 10000, "Alpari-MT5-Demo")

    def test_specification_agrees_when_the_broker_does(self, fresh_fake):
        fresh_fake.symbols["XAUUSD"] = consistent()
        wire = running_client().specification("XAUUSD")
        assert wire["value_per_unit_minor"] == wire["contract_value_per_unit_minor"] == 10000

    def test_specification_never_initializes_without_a_running_terminal(self, fresh_fake):
        """A page reading a specification must no more be able to start a
        trading terminal than one reading orders (D-239)."""
        with pytest.raises(TerminalAbsent, match="not running"):
            Mt5Client(is_terminal_running=lambda: False).specification("XAUUSD")
        assert initialize_calls(fresh_fake) == []

    def test_specification_of_an_unknown_symbol_is_an_error(self, fresh_fake):
        with pytest.raises(Mt5Error, match="symbol_info"):
            running_client().specification("NOSUCH")

    def test_scale_follows_the_symbol(self, fresh_fake):
        fresh_fake.symbols["XAUUSD"] = gold(digits=3)
        fresh_fake.orders_result = (TradeOrder(1, "XAUUSD", 2, 0.1, 0.1, 4400.125, 0.0, 0.0, 0.0),)
        order = running_client().snapshot()["orders"][0]
        assert (order["price_scale"], order["entry_scaled"]) == (1000, 4400125)
