import math

import pytest

from fake_mt5 import AccountInfo, consistent, gold

from hamrah_journal_connector.normalize import (
    NormalizeError,
    normalize_account,
    normalize_order,
    normalize_position,
    normalize_specification,
    optional_price_scaled,
    price_scale,
    price_scaled,
    signed_minor,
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

    @pytest.mark.parametrize("lots, expected", [
        # FeneFX-96938, 2026-10-13: half of 3.68 lots, as the terminal reported it -
        # the double one step below 1.84. It refused the whole day's read.
        (1.8399999999999999, 184),
        (1.8400000000000003, 184),
        (3.68, 368),
        # Half of 3.30, either side of 1.65, and 3.30 itself as 330 * 0.01 computes it.
        (1.6499999999999997, 165),
        (1.6500000000000001, 165),
        (3.3000000000000003, 330),
    ])
    def test_a_binary_float_beside_a_whole_hundredth_is_that_hundredth(self, lots, expected):
        assert volume_hundredths(lots) == expected

    @pytest.mark.parametrize("hundredths", [1, 7, 15, 165, 184, 330, 368, 1234, 10000, 99999])
    def test_every_neighbouring_double_lands_on_its_own_hundredth(self, hundredths):
        lots = hundredths / 100
        for _ in range(8):
            lots = math.nextafter(lots, 0.0)
            assert volume_hundredths(lots) == hundredths
        lots = hundredths / 100
        for _ in range(8):
            lots = math.nextafter(lots, math.inf)
            assert volume_hundredths(lots) == hundredths

    @pytest.mark.parametrize("lots", [1.845, 1.841, 1.839, 1.84001, 1.83999, 0.0100001, math.nan, math.inf])
    def test_a_volume_really_off_the_grid_is_still_refused_with_the_same_words(self, lots):
        with pytest.raises(NormalizeError, match="is not a whole hundredth of a lot"):
            volume_hundredths(lots)

    def test_the_answer_is_an_integer_never_a_rounded_float(self):
        assert type(volume_hundredths(1.8399999999999999)) is int


class TestTolerance:
    """The same rule for money and for prices, each against its own unit (owner's
    ruling, 2026-10-13): within a millionth of a whole cent, or of a whole tick at
    the symbol's digits, is that cent or that tick. It absorbs what a binary float
    cannot hold and can never move a value by a cent or a tick."""

    @pytest.mark.parametrize("value, expected", [
        (259.04999999999998, 25905),
        (math.nextafter(259.05, math.inf), 25905),
        (math.nextafter(-0.07, 0.0), -7),
        (math.nextafter(-188.25, -math.inf), -18825),
        (math.nextafter(102605.22, 0.0), 10260522),
        (0.0, 0),
    ])
    def test_money_beside_a_whole_cent_is_that_cent(self, value, expected):
        assert signed_minor(value, "x") == expected

    @pytest.mark.parametrize("value", [259.045, 259.051, 0.001, 259.0500001, math.nan])
    def test_money_really_off_the_cent_is_still_refused(self, value):
        with pytest.raises(NormalizeError, match="whole number of minor units"):
            signed_minor(value, "profit")

    @pytest.mark.parametrize("value, digits, expected", [
        # XAUUSD at FeneFX's three digits, and at Alpari's two.
        (math.nextafter(4161.205, 0.0), 3, 4161205),
        (math.nextafter(4161.205, math.inf), 3, 4161205),
        (math.nextafter(4161.2, 0.0), 2, 416120),
        (math.nextafter(1.16752, math.inf), 5, 116752),
    ])
    def test_a_price_beside_a_whole_tick_is_that_tick(self, value, digits, expected):
        assert price_scaled(value, digits) == expected

    @pytest.mark.parametrize("value, digits", [(4161.2055, 3), (4161.205, 2), (4161.2050001, 3), (math.nan, 2)])
    def test_a_price_really_off_the_tick_is_still_refused(self, value, digits):
        with pytest.raises(NormalizeError, match="does not fit"):
            price_scaled(value, digits)

    def test_an_unset_stop_is_still_exactly_zero_and_nothing_near_it(self):
        """0.0 is MetaTrader's "not set". A price a hair above zero is not that, and
        is not a price either: it is refused, never read as absent."""
        assert optional_price_scaled(0.0, 2) is None
        with pytest.raises(NormalizeError):
            optional_price_scaled(1e-9, 2)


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


def spec(info, account_currency="USD", account_login=53196379, account_server="Alpari-MT5-Demo"):
    """The raw mapping exactly as `Mt5Client._read_specification` assembles it:
    `symbol` from `info.name`, and `volume_max` among the fields since INSTR-1."""
    raw = info._asdict()
    raw["symbol"] = raw.pop("name")
    return normalize_specification(raw, account_currency, account_login, account_server)


class TestSpecification:
    def test_his_broker_as_it_actually_reads(self):
        """The measurement of 2026-10-06 on login 53196379, turned into the
        journal's integers. The two derivations of the same figure DISAGREE by
        10x, and both are reported rather than reconciled here."""
        assert spec(gold()) == {
            "symbol": "XAUUSD",
            "price_scale": 100,
            "value_per_unit_minor": 1000,
            "contract_value_per_unit_minor": 10000,
            "lot_step": 1,
            "min_lot": 1,
            "max_lot": 10000,
            "currency_profit": "USD",
            "account_currency": "USD",
            "account_login": 53196379,
            "server": "Alpari-MT5-Demo",
            "tick_value_symmetric": True,
        }

    def test_carries_the_login_that_answered(self):
        """`instruments` is global; a confirmation is not. The journal stores
        which terminal agreed (migration 0010), so the login has to survive the
        conversion rather than being looked up again later."""
        assert spec(gold(), account_login=53080421)["account_login"] == 53080421

    def test_a_broker_whose_two_derivations_agree(self):
        wire = spec(consistent())
        assert wire["value_per_unit_minor"] == wire["contract_value_per_unit_minor"] == 10000

    def test_reports_the_currencies_rather_than_judging_them(self):
        """Whether a profit currency disqualifies the figure is a comparison
        against the account, which is the journal's decision, not a conversion."""
        wire = spec(gold(currency_profit="EUR"), account_currency="USD")
        assert (wire["currency_profit"], wire["account_currency"]) == ("EUR", "USD")

    def test_asymmetric_tick_value_is_reported_not_refused(self):
        assert spec(gold(trade_tick_value_loss=0.2))["tick_value_symmetric"] is False

    @pytest.mark.parametrize("overrides, why", [
        # At tick size 0.01 the figure is tick_value x 10000, so it takes a
        # fifth decimal to land off the grid - 0.103 is exactly 1030.
        ({"trade_tick_value": 0.10005}, "tick value per price unit"),
        ({"trade_contract_size": 100.005}, "contract size per price unit"),
        ({"volume_step": 0.001}, "whole hundredth"),
        ({"volume_min": 0.015}, "whole hundredth"),
        ({"volume_max": 100.005}, "whole hundredth"),
        ({"trade_tick_size": 0.0}, "not positive"),
        ({"trade_tick_value": 0.0}, "not positive"),
        ({"volume_min": 0.0}, "not positive"),
        ({"volume_max": 0.0}, "not positive"),
    ])
    def test_refused_never_rounded(self, overrides, why):
        with pytest.raises(NormalizeError, match=why):
            spec(gold(**overrides))

    def test_the_digit_count_sets_the_scale(self):
        assert spec(gold(digits=5))["price_scale"] == 100000

    def test_carries_the_brokers_largest_volume_in_hundredths(self):
        """volume_max has a consumer since INSTR-1 (owner's ruling, 2026-10-12):
        the sizing panel shows the broker's largest volume. It is shown, never
        enforced - so it is reported as a fact, in the unit `lot_step` and
        `min_lot` already use, and under the wire's name rather than MetaTrader's."""
        wire = spec(gold())
        assert wire["max_lot"] == 10000
        assert spec(gold(volume_max=0.5))["max_lot"] == 50
        assert "volume_max" not in wire

    def test_carries_the_server_that_answered(self):
        """A definition is per journal account, and a login alone does not say
        whose: the server has to survive the conversion beside it."""
        assert spec(gold(), account_server="Alpari-MT5")["server"] == "Alpari-MT5"

    @pytest.mark.parametrize("server", ["", "   ", None])
    def test_a_blank_server_is_refused_not_sent(self, server):
        """An empty string would be stored as if it named a server."""
        with pytest.raises(NormalizeError, match="server name .* is empty"):
            spec(gold(), account_server=server)

    def test_a_server_name_the_journal_cannot_hold_is_refused(self):
        """64 characters is the journal's own bound; one more is refused here,
        by name, rather than sent to fail there without one."""
        assert spec(gold(), account_server="S" * 64)["server"] == "S" * 64
        with pytest.raises(NormalizeError, match="longer than 64"):
            spec(gold(), account_server="S" * 65)

    def test_a_three_decimal_gold_keeps_its_scale_beside_the_new_keys(self):
        wire = spec(gold(digits=3, trade_tick_size=0.001, trade_tick_value=0.1,
                         trade_tick_value_profit=0.1, trade_tick_value_loss=0.1))
        assert (wire["price_scale"], wire["max_lot"], wire["server"]) == (1000, 10000, "Alpari-MT5-Demo")


def account(trade_mode):
    return AccountInfo(1, trade_mode, "B", "S", "USD", 1.5)


class TestAccount:
    @pytest.mark.parametrize("mode, name", [(0, "DEMO"), (1, "CONTEST"), (2, "REAL")])
    def test_trade_mode_named(self, mode, name):
        raw = account(trade_mode=mode)
        assert normalize_account(raw) == {
            "number": 1, "company": "B", "server": "S", "currency": "USD", "trade_mode": name,
            "balance_minor": 150,
        }

    def test_the_balance_is_exact_minor_units_or_refused(self):
        """BALANCE, not equity (day 23B-2): 9927.92 is 992792, and a fraction of a cent
        is refused rather than rounded - the badge compares it to the cent."""
        assert normalize_account(AccountInfo(1, 0, "B", "S", "USD", 9927.92))["balance_minor"] == 992792
        assert normalize_account(AccountInfo(1, 0, "B", "S", "USD", -0.01))["balance_minor"] == -1
        with pytest.raises(NormalizeError, match="whole number of minor units"):
            normalize_account(AccountInfo(1, 0, "B", "S", "USD", 9927.925))

    def test_unknown_mode_refused(self):
        with pytest.raises(NormalizeError):
            normalize_account(account(trade_mode=7))
