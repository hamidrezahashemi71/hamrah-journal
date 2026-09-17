import pytest

from fake_mt5 import AccountInfo

from hamrah_journal_connector.normalize import (
    NormalizeError,
    normalize_account,
    normalize_order,
    normalize_position,
    price_scale,
    price_scaled,
    volume_hundredths,
)


def order(**overrides):
    row = {
        "ticket": 375371967, "symbol": "XAUUSD", "type": 2,
        "volume_initial": 0.2, "volume_current": 0.2,
        "price_open": 4394.12, "price_stoplimit": 0.0, "sl": 4384.12, "tp": 4414.12,
    }
    row.update(overrides)
    return row


def position(**overrides):
    row = {"ticket": 375371968, "symbol": "EURUSD", "type": 1, "volume": 0.04,
           "price_open": 1.16752, "sl": 0.0, "tp": 1.16252, "profit": -3.5}
    row.update(overrides)
    return row


class TestPrices:
    @pytest.mark.parametrize("value, digits, expected", [
        (4394.12, 2, 439412),
        (4394.1, 2, 439410),
        (1.16752, 5, 116752),
        (0.1, 5, 10000),
        (157.0, 3, 157000),
        (1.005, 3, 1005),
    ])
    def test_exact(self, value, digits, expected):
        assert price_scaled(value, digits) == expected

    @pytest.mark.parametrize("value, digits", [(4394.125, 2), (1.167525, 5), (0.0, 2), (-1.0, 2)])
    def test_refused_never_rounded(self, value, digits):
        with pytest.raises(NormalizeError):
            price_scaled(value, digits)

    def test_scale_is_a_power_of_ten(self):
        assert [price_scale(d) for d in (0, 2, 5)] == [1, 100, 100000]


class TestVolume:
    @pytest.mark.parametrize("lots, expected", [(0.01, 1), (0.2, 20), (1.0, 100), (0.07, 7), (12.34, 1234)])
    def test_exact(self, lots, expected):
        assert volume_hundredths(lots) == expected

    @pytest.mark.parametrize("lots", [0.015, 0.001, 0.0, -0.01])
    def test_refused(self, lots):
        with pytest.raises(NormalizeError):
            volume_hundredths(lots)


class TestOrder:
    def test_pending_limit(self):
        assert normalize_order(order(), digits=2) == {
            "ticket": "ORDER:375371967",
            "symbol": "XAUUSD",
            "direction": "LONG",
            "pending_type": "BUY_LIMIT",
            "volume_lots_hundredths": 20,
            "price_scale": 100,
            "entry_scaled": 439412,
            "trigger_scaled": None,
            "stop_scaled": 438412,
            "target_scaled": 441412,
        }

    def test_unset_stop_and_target_are_null(self):
        wire = normalize_order(order(sl=0.0, tp=0.0), digits=2)
        assert (wire["stop_scaled"], wire["target_scaled"]) == (None, None)

    def test_volume_is_what_still_waits_to_fill(self):
        assert normalize_order(order(volume_current=0.05), digits=2)["volume_lots_hundredths"] == 5

    def test_stop_limit_enters_at_its_limit(self):
        wire = normalize_order(order(type=7, price_open=4390.0, price_stoplimit=4392.5), digits=2)
        assert (wire["direction"], wire["pending_type"]) == ("SHORT", "SELL_STOP_LIMIT")
        assert (wire["entry_scaled"], wire["trigger_scaled"]) == (439250, 439000)

    @pytest.mark.parametrize("raw_type", [0, 1, 8, 99])
    def test_non_pending_types_refused(self, raw_type):
        with pytest.raises(NormalizeError, match="not a pending order"):
            normalize_order(order(type=raw_type), digits=2)

    @pytest.mark.parametrize("direction_type, direction", [(2, "LONG"), (3, "SHORT"), (4, "LONG"), (5, "SHORT")])
    def test_direction_from_type(self, direction_type, direction):
        assert normalize_order(order(type=direction_type), digits=2)["direction"] == direction


class TestPosition:
    def test_open_position(self):
        assert normalize_position(position(), digits=5) == {
            "ticket": "POSITION:375371968",
            "symbol": "EURUSD",
            "direction": "SHORT",
            "volume_lots_hundredths": 4,
            "price_scale": 100000,
            "entry_scaled": 116752,
            "stop_scaled": None,
            "target_scaled": 116252,
        }

    def test_carries_no_money(self):
        assert "profit" not in normalize_position(position(), digits=5)

    def test_unknown_type_refused(self):
        with pytest.raises(NormalizeError):
            normalize_position(position(type=5), digits=5)


def account(trade_mode):
    return AccountInfo(1, trade_mode, "B", "S", "USD", 1.5)


class TestAccount:
    @pytest.mark.parametrize("mode, name", [(0, "DEMO"), (1, "CONTEST"), (2, "REAL")])
    def test_trade_mode_named(self, mode, name):
        raw = account(trade_mode=mode)
        assert normalize_account(raw) == {
            "number": 1, "company": "B", "server": "S", "currency": "USD", "trade_mode": name,
        }

    def test_unknown_mode_refused(self):
        with pytest.raises(NormalizeError):
            normalize_account(account(trade_mode=7))
