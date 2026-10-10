"""GET /live: the account's balance and equity and its open positions (5L-A).

What the journal's live risk guard polls. The properties that matter here are the
connector's own: every figure exact or the read refused, the same attach rule as
every other read, and no MetaTrader function the snapshot does not already call.
"""

import pytest

from fake_mt5 import AccountInfo, TerminalInfo, TradePosition

from hamrah_journal_connector.mt5_client import MT5_CALLS, Mt5Client, Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import NormalizeError

from test_server import request, serve  # noqa: F401 - `serve` is the fixture


def running_client():
    return Mt5Client(is_terminal_running=lambda: True)


# His 0.15 lot of 2026-10-06 while it was open: bought at 4173.53, no stop yet,
# 12.55 under water, opened at broker 1791297973.
STOPLESS = TradePosition(385816903, "XAUUSD", 0, 0.15, 4173.53, 0.0, 0.0, -188.25, -0.4, 1791297973)
# A short with its stop and target set, in profit.
SHORT = TradePosition(385900001, "XAUUSD", 1, 0.05, 4150.0, 4160.0, 4130.0, 12.5, 0.0, 1791298000)


class TestLive:
    def test_reads_balance_equity_and_each_position_exactly(self, fresh_fake):
        fresh_fake.account_result = AccountInfo(53196379, 0, "Alpari", "Alpari-MT5-Demo", "USD", 9908.87, 9720.22)
        fresh_fake.positions_result = (SHORT, STOPLESS)
        assert running_client().live() == {
            "account": {"number": 53196379, "currency": "USD", "balance_minor": 990887, "equity_minor": 972022},
            "positions": [
                {
                    "ticket": "POSITION:385816903", "symbol": "XAUUSD", "direction": "LONG",
                    "volume_lots_hundredths": 15, "price_scale": 100, "entry_scaled": 417353,
                    # 0.0 is "not set", and absent is what that means - never a stop at zero.
                    "stop_scaled": None, "target_scaled": None,
                    "profit_minor": -18825, "swap_minor": -40, "opened_broker_time_unix": 1791297973,
                },
                {
                    "ticket": "POSITION:385900001", "symbol": "XAUUSD", "direction": "SHORT",
                    "volume_lots_hundredths": 5, "price_scale": 100, "entry_scaled": 415000,
                    "stop_scaled": 416000, "target_scaled": 413000,
                    "profit_minor": 1250, "swap_minor": 0, "opened_broker_time_unix": 1791298000,
                },
            ],
        }

    def test_an_account_with_nothing_open(self, fresh_fake):
        fresh_fake.account_result = AccountInfo(53196379, 0, "Alpari", "Alpari-MT5-Demo", "USD", 10000.0, 10000.0)
        live = running_client().live()
        assert live["positions"] == [] and live["account"]["equity_minor"] == 1000000
        assert "symbol_info" not in fresh_fake.calls

    def test_calls_nothing_the_snapshot_does_not(self, fresh_fake):
        fresh_fake.account_result = AccountInfo(53196379, 0, "Alpari", "Alpari-MT5-Demo", "USD", 10000.0, 10000.0)
        fresh_fake.positions_result = (SHORT,)
        running_client().live()
        names = {call[0] if isinstance(call, tuple) else call for call in fresh_fake.calls}
        assert names == {"initialize", "terminal_info", "account_info", "positions_get", "symbol_info"}
        assert names <= set(MT5_CALLS)

    @pytest.mark.parametrize("account, position", [
        (AccountInfo(1, 0, "B", "S", "USD", 10000.0, 9720.225), SHORT),
        (AccountInfo(1, 0, "B", "S", "USD", 10000.0, 10000.0), SHORT._replace(profit=12.505)),
        (AccountInfo(1, 0, "B", "S", "USD", 10000.0, 10000.0), SHORT._replace(swap=-0.001)),
        (AccountInfo(1, 0, "B", "S", "USD", 10000.0, 10000.0), SHORT._replace(time=0)),
    ])
    def test_refuses_a_figure_it_cannot_carry_exactly_rather_than_round_it(self, fresh_fake, account, position):
        fresh_fake.account_result = account
        fresh_fake.positions_result = (position,)
        with pytest.raises(NormalizeError):
            running_client().live()

    def test_does_not_initialize_when_no_terminal_is_running(self, fresh_fake):
        with pytest.raises(TerminalAbsent):
            Mt5Client(is_terminal_running=lambda: False).live()
        assert fresh_fake.calls == []

    def test_a_disconnected_terminal_is_absent_not_a_frozen_equity(self, fresh_fake):
        fresh_fake.terminal_result = TerminalInfo("MetaTrader 5", 6182, False)
        with pytest.raises(TerminalAbsent):
            running_client().live()

    def test_positions_that_cannot_be_read_are_an_error_not_an_empty_account(self, fresh_fake):
        fresh_fake.positions_result = None
        with pytest.raises(Mt5Error):
            running_client().live()


class TestLiveRoute:
    def test_answers_what_the_client_read(self, serve):  # noqa: F811
        wire = {"account": {"number": 1, "currency": "USD", "balance_minor": 1, "equity_minor": 1}, "positions": []}
        assert request(serve(wire) + "/live") == (200, wire)

    def test_absent_terminal_is_503_and_a_refused_figure_is_a_conversion(self, serve):  # noqa: F811
        status, body = request(serve(TerminalAbsent("not running")) + "/live")
        assert (status, body["reason"]) == (503, "terminal")
        status, body = request(serve(NormalizeError("equity")) + "/live")
        assert (status, body["reason"]) == (502, "conversion")

    def test_is_get_only(self, serve):  # noqa: F811
        status, _ = request(serve({}) + "/live", method="POST")
        assert status == 501
