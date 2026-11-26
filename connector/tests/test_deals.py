import pytest

from fake_mt5 import (
    BUY_STOP_020,
    SELL_LIMIT_015,
    CANCELLED_ORDERS,
    BIG_IN,
    BIG_OUT,
    DEPOSIT,
    GOLD_IN,
    GOLD_IN_ORDER,
    GOLD_OUT,
    HIS_DAY,
    HIS_ORDERS,
    SYNTHETIC_STOP_ORDER,
    HOST_UNIX_MS,
    QUOTE_TIME,
    US30_IN,
    deal,
    history_order,
)
from hamrah_journal_connector.deals import (
    normalize_deal,
    normalize_opening_order,
    split_deals,
)
from hamrah_journal_connector.mt5_client import Mt5Client, Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import (
    NormalizeError,
    price_scaled,
    signed_minor,
    volume_hundredths,
)

# The whole of 2026-10-06 on the broker's clock, as the journal asks for it: whole
# seconds, never a datetime.
DAY = (1791244800, 1791331200)


def reading_client(host_times=None):
    """A client that neither waits nor reads the wall clock. The host clock is a
    sequence so the test states what it was at each call instead of discovering it."""
    times = list(host_times or [HOST_UNIX_MS, HOST_UNIX_MS + 1500])
    return Mt5Client(
        is_terminal_running=lambda: True,
        sleep=lambda _seconds: None,
        host_unix_ms=lambda: times.pop(0) if times else HOST_UNIX_MS,
    )


class TestSignedMinor:
    @pytest.mark.parametrize(
        "value,expected",
        [(-0.07, -7), (-1.13, -113), (-1.12, -112), (5.26, 526), (-188.25, -18825), (0.0, 0), (1000.0, 100000)],
    )
    def test_exact_values_from_his_own_history(self, value, expected):
        assert signed_minor(value, "x") == expected

    def test_a_third_of_a_cent_is_refused_not_rounded(self):
        with pytest.raises(NormalizeError, match="whole number of minor units"):
            signed_minor(0.001, "commission")


class TestSplitDeals:
    def test_balance_rows_are_left_out_and_kept_as_ticket_stamp_and_amount(self):
        kept, balance = split_deals([row._asdict() for row in HIS_DAY])
        assert [row["ticket"] for row in kept] == [341997839, 342001982, 342046468, 342074340, 342133428]
        # 2026-10-06 09:08:11 on the broker's clock - which day it counts on is the journal's call.
        assert balance == [{"ticket": "DEAL:341932069", "broker_time_unix": 1791277691, "amount_minor": 100000}]

    def test_a_withdrawal_keeps_its_sign(self):
        out = deal(341932070, 0, 1791277700, 2, 0, 0, 0.0, 0.0, 0.0, -250.5, symbol="", comment="Withdrawal")
        assert split_deals([out._asdict()])[1] == [
            {"ticket": "DEAL:341932070", "broker_time_unix": 1791277700, "amount_minor": -25050},
        ]

    def test_an_amount_that_is_not_whole_cents_is_refused(self):
        odd = deal(341932071, 0, 1791277700, 2, 0, 0, 0.0, 0.0, 0.0, 1000.005, symbol="", comment="Deposit")
        with pytest.raises(NormalizeError, match="whole number of minor units"):
            split_deals([odd._asdict()])

    def test_an_unknown_deal_type_is_refused_by_number(self):
        odd = deal(1, 2, 1791286533, 7, 0, 2, 0.01, 4146.74, -0.07, 0.0)
        with pytest.raises(NormalizeError, match="unknown deal type 7"):
            split_deals([odd._asdict()])

    def test_a_deposit_is_refused_by_type_rather_than_converted(self):
        """Two guards, and this names which one answers. `normalize_deal` refuses a
        balance row on its type, **before** touching its price - so the first thing a
        reader sees is what the row is, not an arithmetic complaint about it."""
        with pytest.raises(NormalizeError, match="is not an executed trade"):
            normalize_deal(DEPOSIT._asdict(), 2)

    def test_and_the_price_underneath_really_is_unconvertible(self):
        """Why `split_deals` runs before the conversion at all, rather than relying on
        the guard above: a deposit carries price 0.0 and volume 0.0, and both are
        refusals. One deposit reaching the converter refuses the whole day's history,
        which is the failure this ordering exists to prevent - his own account has ten."""
        assert (DEPOSIT.price, DEPOSIT.volume) == (0.0, 0.0)
        with pytest.raises(NormalizeError, match="not positive"):
            price_scaled(DEPOSIT.price, 2)
        with pytest.raises(NormalizeError, match="not positive"):
            volume_hundredths(DEPOSIT.volume)


class TestNormalizeDeal:
    def test_his_opening_deal_field_for_field(self):
        assert normalize_deal(GOLD_IN._asdict(), 2) == {
            "ticket": "DEAL:341997839",
            "order": 385735537,
            "position_id": 385735537,
            "symbol": "XAUUSD",
            "deal_type": "BUY",
            "entry": "IN",
            "price_scale": 100,
            "price_scaled": 414674,
            "volume_lots_hundredths": 1,
            "commission_minor": -7,
            "swap_minor": 0,
            "profit_minor": 0,
            "fee_minor": 0,
            "broker_time_unix": 1791286533,
            "reason": 0,
        }

    def test_a_closing_deal_says_why_it_closed_in_metatraders_own_number(self):
        """4 is his stop and 5 his target, as measured (Addendum A). The number goes
        out as it is: which of them the journal tells apart is the journal's."""
        assert normalize_deal(BIG_OUT._asdict(), 2)["reason"] == 4
        assert normalize_deal(GOLD_OUT._asdict(), 2)["reason"] == 5

    def test_the_closing_deal_carries_the_profit_and_its_own_ticket(self):
        wire = normalize_deal(GOLD_OUT._asdict(), 2)
        assert (wire["ticket"], wire["entry"], wire["deal_type"]) == ("DEAL:342001982", "OUT", "SELL")
        assert (wire["profit_minor"], wire["commission_minor"]) == (526, -7)
        # The deal's ticket is its own; the position's number is a separate field and
        # no ticket is ever built out of it (D-233).
        assert wire["position_id"] == 385735537

    def test_the_fifteen_hundredths_lot_commission_is_not_seven_per_lot(self):
        """-1.13 on 0.15 lot. The rule of thumb predicts -1.05, and the journal must
        therefore read this field and never model it."""
        wire = normalize_deal(BIG_IN._asdict(), 2)
        assert (wire["volume_lots_hundredths"], wire["commission_minor"]) == (15, -113)

    def test_us30_survives_the_conversion_so_the_journal_can_refuse_it_by_name(self):
        wire = normalize_deal(US30_IN._asdict(), 1)
        assert (wire["symbol"], wire["price_scale"], wire["price_scaled"]) == ("US30", 10, 515509)

    def test_the_broker_stamp_goes_out_unconverted(self):
        assert normalize_deal(GOLD_IN._asdict(), 2)["broker_time_unix"] == GOLD_IN.time

    def test_an_unknown_entry_is_refused(self):
        odd = deal(1, 2, 1791286533, 0, 9, 2, 0.01, 4146.74, -0.07, 0.0)
        with pytest.raises(NormalizeError, match="unknown entry 9"):
            normalize_deal(odd._asdict(), 2)

    def test_a_price_that_does_not_fit_the_scale_is_refused(self):
        odd = deal(1, 2, 1791286533, 0, 0, 2, 0.01, 4146.745, -0.07, 0.0)
        with pytest.raises(NormalizeError, match="does not fit"):
            normalize_deal(odd._asdict(), 2)


class TestOpeningOrder:
    """The stop and the target a deal does not carry and its opening order does (21C)."""

    def test_his_own_order_field_for_field(self):
        """Order `385735537` as his terminal holds it (D-319): sl 0.00, tp 0.00 -
        he set the stop after entry, so the order carries none."""
        assert normalize_opening_order(GOLD_IN_ORDER._asdict(), "XAUUSD", 2) == {
            "order": 385735537,
            "stop_scaled": None,
            "target_scaled": None,
        }

    def test_an_order_carrying_a_stop_field_for_field(self):
        """SYNTHETIC (D-319): the same order with SL 4141.49 / TP 4151.99. This is
        what gives a recorded `#trade` a risk and an R:R when an order has a stop."""
        assert normalize_opening_order(SYNTHETIC_STOP_ORDER._asdict(), "XAUUSD", 2) == {
            "order": 385735537,
            "stop_scaled": 414149,
            "target_scaled": 415199,
        }

    def test_three_fields_out_and_no_ticket_among_them(self):
        """No `ORDER:<n>` is minted, which is why D-233 needed no extension: the
        `#trade`'s ticket stays the deal's, and the order is read for two prices."""
        assert set(normalize_opening_order(GOLD_IN_ORDER._asdict(), "XAUUSD", 2)) == {
            "order", "stop_scaled", "target_scaled",
        }

    def test_an_unset_stop_is_absent_rather_than_zero(self):
        """MetaTrader reports 0.0 for a stop that was never set. A stop at zero and
        no stop are not the same card, and only one of them has a risk."""
        bare = history_order(385816903, 1791297973, 0.0, 0.0)
        assert normalize_opening_order(bare._asdict(), "XAUUSD", 2) == {
            "order": 385816903,
            "stop_scaled": None,
            "target_scaled": None,
        }

    def test_one_side_set_and_not_the_other(self):
        half = history_order(385816903, 1791297973, 4160.0, 0.0)
        converted = normalize_opening_order(half._asdict(), "XAUUSD", 2)
        assert (converted["stop_scaled"], converted["target_scaled"]) == (416000, None)

    def test_the_scale_is_the_deals_own(self):
        """US30 is a one-decimal symbol on his server (D-274). The deal's digits are
        passed in rather than looked up again: two lookups are two chances to format a
        price against the wrong row."""
        index = history_order(385787639, 1791294662, 51500.5, 51600.5, symbol="US30")
        assert normalize_opening_order(index._asdict(), "US30", 1) == {
            "order": 385787639,
            "stop_scaled": 515005,
            "target_scaled": 516005,
        }

    def test_a_pairing_on_another_symbol_is_refused(self):
        """The one place both rows are in hand, so the only place the pairing can be
        checked at all — and filling a gold card with an index's stop is exactly the
        kind of number that looks real (D-264)."""
        wrong = history_order(385787639, 1791294662, 51500.5, 51600.5, symbol="US30")
        with pytest.raises(NormalizeError, match="it opened a 'XAUUSD' deal"):
            normalize_opening_order(wrong._asdict(), "XAUUSD", 2)

    def test_a_stop_that_does_not_fit_the_scale_is_refused(self):
        odd = history_order(385735537, 1791286533, 4141.495, 4151.99)
        with pytest.raises(NormalizeError, match="does not fit"):
            normalize_opening_order(odd._asdict(), "XAUUSD", 2)


class TestDealsRead:
    def test_reads_his_day(self, fresh_fake):
        fresh_fake.deals_result = HIS_DAY
        answer = reading_client().deals(*DAY)
        assert [row["ticket"] for row in answer["deals"]] == [
            "DEAL:341997839", "DEAL:342001982", "DEAL:342046468", "DEAL:342074340", "DEAL:342133428",
        ]
        assert answer["balance_deal_times"] == [1791277691]
        assert answer["balance_deals"] == [
            {"ticket": "DEAL:341932069", "broker_time_unix": 1791277691, "amount_minor": 100000},
        ]
        assert answer["account"]["number"] == 12345678
        assert answer["account"]["balance_minor"] == 1000000

    def test_the_window_is_the_deals_own_stamp(self, fresh_fake):
        fresh_fake.deals_result = HIS_DAY
        answer = reading_client().deals(GOLD_IN.time, GOLD_IN.time)
        assert [row["ticket"] for row in answer["deals"]] == ["DEAL:341997839"]

    def test_reads_only_allowed_calls(self, fresh_fake):
        fresh_fake.deals_result = HIS_DAY
        reading_client().deals(*DAY)
        names = {call[0] if isinstance(call, tuple) else call for call in fresh_fake.calls}
        # `terminal_info` since EXEC-SENT-1 (D-1101): `connected`, reported. Already on the allow-list (`_read` reads it).
        assert names <= {
            "initialize", "account_info", "history_deals_get", "history_orders_get", "symbol_info",
            "orders_get", "terminal_info",
        }

    def test_one_symbol_info_per_symbol_plus_the_recheck(self, fresh_fake):
        fresh_fake.deals_result = HIS_DAY
        reading_client(host_times=[HOST_UNIX_MS, HOST_UNIX_MS, HOST_UNIX_MS + 1500]).deals(*DAY)
        # US30 and XAUUSD, then one of them again for the advance sample.
        assert fresh_fake.calls.count("symbol_info") == 3

    def test_the_scale_follows_each_symbol(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN, US30_IN)
        rows = {row["symbol"]: row for row in reading_client(host_times=[0, 0, 1500]).deals(*DAY)["deals"]}
        assert (rows["XAUUSD"]["price_scale"], rows["US30"]["price_scale"]) == (100, 10)

    def test_the_clock_samples_carry_the_quote_beside_the_host_clock(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN,)
        clock = reading_client().deals(*DAY)["clock"]
        assert clock["samples"] == [
            {"symbol": "XAUUSD", "quote_time": QUOTE_TIME, "host_unix_ms": HOST_UNIX_MS}
        ]
        assert clock["recheck"] == {
            "symbol": "XAUUSD",
            "quote_time": QUOTE_TIME + 1,
            "host_unix_ms": HOST_UNIX_MS + 1500,
        }

    def test_a_closed_market_reports_a_quote_that_has_not_moved(self, fresh_fake):
        """The connector does not call it stale - it reports both readings and the
        journal decides (`shared/broker-clock.ts`). This is what that looks like."""
        fresh_fake.deals_result = (GOLD_IN,)
        fresh_fake.quote_step = 0
        clock = reading_client().deals(*DAY)["clock"]
        assert clock["samples"][0]["quote_time"] == clock["recheck"]["quote_time"]

    def test_the_connector_computes_no_offset(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN,)
        clock = reading_client().deals(*DAY)["clock"]
        assert set(clock) == {"samples", "recheck"}

    def test_an_empty_window_has_nothing_to_sample(self, fresh_fake):
        fresh_fake.deals_result = ()
        answer = reading_client().deals(*DAY)
        assert answer["deals"] == []
        assert answer["clock"] == {"samples": [], "recheck": None}
        assert "symbol_info" not in fresh_fake.calls

    def test_no_deals_samples_the_clock_symbol_the_journal_names(self, fresh_fake):
        """WRAP-3-LIVE item 4 (D-764): a fresh account has no deal, so nothing measured its broker's clock and no rule
        could judge. The journal names one symbol - the newest card's - and with no deal to sample, that one is."""
        fresh_fake.deals_result = ()
        clock = reading_client().deals(*DAY, clock_symbol="XAUUSD")["clock"]
        assert clock["samples"] == [{"symbol": "XAUUSD", "quote_time": QUOTE_TIME, "host_unix_ms": HOST_UNIX_MS}]
        assert clock["recheck"] == {"symbol": "XAUUSD", "quote_time": QUOTE_TIME + 1, "host_unix_ms": HOST_UNIX_MS + 1500}

    def test_the_clock_symbol_never_widens_a_read_that_has_deals(self, fresh_fake):
        """The no-widening rule stands: with a deal's own symbol to sample, a named one is not added beside it."""
        fresh_fake.deals_result = (US30_IN,)
        clock = reading_client().deals(*DAY, clock_symbol="XAUUSD")["clock"]
        assert [sample["symbol"] for sample in clock["samples"]] == ["US30"]

    def test_a_clock_symbol_the_terminal_cannot_describe_samples_nothing(self, fresh_fake):
        """Not an error: the read is the deals', and an unknown name only leaves the clock unmeasured, as before."""
        fresh_fake.deals_result = ()
        answer = reading_client().deals(*DAY, clock_symbol="NOSUCH")
        assert answer["clock"] == {"samples": [], "recheck": None}

    def test_a_clock_symbol_lost_between_its_two_reads_samples_nothing(self, fresh_fake):
        """data-integrity-reviewer (D-764): deselected or disconnected between the sample and the re-read - the read is
        still the deals', and the clock is simply not measured, never an error."""
        fresh_fake.deals_result = ()
        symbols = fresh_fake.symbols

        class Once(dict):
            seen = 0

            def get(self, key, default=None):
                Once.seen += 1
                return symbols.get(key, default) if Once.seen == 1 else None

        fresh_fake.symbols = Once()
        answer = reading_client().deals(*DAY, clock_symbol="XAUUSD")
        assert answer["clock"] == {"samples": [], "recheck": None}

    def test_a_day_of_deposits_only_omits_them_and_samples_nothing(self, fresh_fake):
        fresh_fake.deals_result = (DEPOSIT,)
        answer = reading_client().deals(*DAY)
        assert (answer["deals"], answer["balance_deal_times"]) == ([], [1791277691])
        assert answer["clock"]["recheck"] is None

    def test_never_initializes_without_a_running_terminal(self, fresh_fake):
        with pytest.raises(TerminalAbsent, match="not running"):
            Mt5Client(is_terminal_running=lambda: False, sleep=lambda _s: None).deals(*DAY)
        assert not any(isinstance(call, tuple) and call[0] == "initialize" for call in fresh_fake.calls)

    def test_an_unreadable_history_is_an_error(self, fresh_fake):
        fresh_fake.deals_result = None
        with pytest.raises(Mt5Error, match="deal history"):
            reading_client().deals(*DAY)

    def test_not_logged_in_is_absence_and_detaches(self, fresh_fake):
        client = reading_client()
        client.deals(*DAY)
        fresh_fake.account_result = None
        with pytest.raises(TerminalAbsent, match="not logged in"):
            client.deals(*DAY)
        assert "shutdown" in fresh_fake.calls

    def test_a_symbol_the_terminal_cannot_describe_is_an_error(self, fresh_fake):
        fresh_fake.deals_result = (deal(1, 2, 1791286533, 0, 0, 2, 0.01, 25.0, -0.01, 0.0, symbol="XAGUSD"),)
        with pytest.raises(Mt5Error, match="symbol_info"):
            reading_client().deals(*DAY)


class TestDealsRefused:
    """One deal that will not convert is refused by its ticket, and the read
    goes on (2026-10-13) - what `orders_refused` already does for an order."""

    ODD_OUT = deal(342001982, 385739954, 1791286945, 1, 1, 385735537, 0.015, 4152.0, -0.07, 5.26, reason=5)

    def test_his_half_close_is_read_whole(self, fresh_fake):
        """FeneFX-96938: 3.68 lots in, half out, the half as the terminal sent it."""
        fresh_fake.deals_result = (
            deal(1, 10, 1791286533, 0, 0, 10, 3.68, 4146.74, -12.88, 0.0),
            deal(2, 11, 1791286945, 1, 1, 10, 1.8399999999999999, 4152.0, -6.44, 259.04999999999998, reason=5),
        )
        answer = reading_client().deals(*DAY)
        assert [(row["ticket"], row["volume_lots_hundredths"], row["profit_minor"]) for row in answer["deals"]] == [
            ("DEAL:1", 368, 0), ("DEAL:2", 184, 25905),
        ]
        assert answer["deals_refused"] == []

    def test_a_deal_off_the_grid_is_refused_alone_with_its_position(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN, self.ODD_OUT, BIG_IN, BIG_OUT)
        answer = reading_client().deals(*DAY)
        assert answer["deals_refused"] == [{
            "ticket": "DEAL:342001982", "symbol": "XAUUSD", "position_id": 385735537,
            "broker_time_unix": 1791286945,
            "detail": "volume 0.015 lots is not a whole hundredth of a lot",
        }]
        assert [row["ticket"] for row in answer["deals"]] == ["DEAL:341997839", "DEAL:342074340", "DEAL:342133428"]

    def test_an_unknown_entry_is_refused_the_same_way(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN, deal(7, 8, 1791286945, 0, 9, 8, 0.01, 4146.74, -0.07, 0.0))
        answer = reading_client().deals(*DAY)
        assert [(row["ticket"], row["detail"]) for row in answer["deals_refused"]] == [("DEAL:7", "deal 7: unknown entry 9")]
        assert [row["ticket"] for row in answer["deals"]] == ["DEAL:341997839"]

    def test_a_balance_row_that_will_not_convert_still_fails_the_read_by_ticket(self, fresh_fake):
        """A deposit left out is a wrong balance, not a missing row."""
        odd = deal(341932071, 0, 1791277700, 2, 0, 0, 0.0, 0.0, 0.0, 1000.005, symbol="", comment="Deposit")
        fresh_fake.deals_result = (odd, GOLD_IN)
        with pytest.raises(NormalizeError, match="balance deal 341932071 amount"):
            reading_client().deals(*DAY)


class TestOpeningOrdersRead:
    """One windowed `history_orders_get` beside the deals, in the same lock (21C)."""

    def test_his_days_opening_order_comes_back_with_no_stop(self, fresh_fake):
        """His order carried none (D-319): read, and empty - not absent."""
        fresh_fake.deals_result = HIS_DAY
        fresh_fake.orders_history_result = HIS_ORDERS
        answer = reading_client(host_times=[0, 0, 1500]).deals(*DAY)
        assert answer["opening_orders"] == [
            {"order": 385735537, "stop_scaled": None, "target_scaled": None}
        ]

    def test_an_opening_order_comes_back_with_its_stop(self, fresh_fake):
        """SYNTHETIC (D-319): an order that carries a stop brings it through the read."""
        fresh_fake.deals_result = HIS_DAY
        fresh_fake.orders_history_result = (SYNTHETIC_STOP_ORDER,)
        answer = reading_client(host_times=[0, 0, 1500]).deals(*DAY)
        assert answer["opening_orders"] == [
            {"order": 385735537, "stop_scaled": 414149, "target_scaled": 415199}
        ]

    def test_the_other_openings_are_absent_rather_than_guessed(self, fresh_fake):
        """Their stops were never read off his terminal, so the fixture does not claim
        one. An order that is not there leaves the stop empty and still offers the
        fill — the same shape as an unmeasurable clock losing only the instant."""
        fresh_fake.deals_result = HIS_DAY
        fresh_fake.orders_history_result = HIS_ORDERS
        answer = reading_client(host_times=[0, 0, 1500]).deals(*DAY)
        assert [row["order"] for row in answer["opening_orders"]] == [385735537]
        assert len(answer["deals"]) == 5

    def test_only_the_kept_deals_own_openings_are_converted(self, fresh_fake):
        """**The symbol set is not widened, and that is the reason.** The clock is
        measured from one quote per symbol in the read and all of them have to agree,
        so a cancelled order on a market that has been shut for hours could cost him
        the instant on every row. The day-sync spec widens this filter deliberately,
        with its own symbol handling; the call is what is reused."""
        stranger = history_order(999_999_999, 1791286600, 1.0, 2.0, symbol="GBPJPY")
        fresh_fake.deals_result = (GOLD_IN,)
        fresh_fake.orders_history_result = (GOLD_IN_ORDER, stranger)
        answer = reading_client().deals(*DAY)
        assert [row["order"] for row in answer["opening_orders"]] == [385735537]
        # The stranger's symbol is never sampled for the clock...
        assert [sample["symbol"] for sample in answer["clock"]["samples"]] == ["XAUUSD"]
        # ...and the day read asks for its scale only after the recheck (23A): XAUUSD,
        # XAUUSD again, then GBPJPY - which this fake cannot describe, so it is refused by name.
        assert fresh_fake.calls.count("symbol_info") == 3
        assert answer["orders_refused"] == [
            {"ticket": "ORDER:999999999", "symbol": "GBPJPY", "reason": "symbol-unreadable", "detail": ""}
        ]

    def test_the_window_filters_the_orders_too(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN,)
        fresh_fake.orders_history_result = HIS_ORDERS
        answer = reading_client().deals(GOLD_IN.time + 1, GOLD_IN.time + 2)
        assert (answer["deals"], answer["opening_orders"]) == ([], [])

    def test_no_deals_still_reads_the_days_orders(self, fresh_fake):
        """Changed on 23A: a day of cancelled orders and no deals is a day the sync
        has something to say about, so the order history is read regardless; only
        the opening-order pairing is empty, as before."""
        fresh_fake.deals_result = (DEPOSIT,)
        fresh_fake.orders_history_result = CANCELLED_ORDERS
        answer = reading_client().deals(*DAY)
        assert answer["opening_orders"] == []
        assert [row["ticket"] for row in answer["orders"]] == [
            "ORDER:385835207", "ORDER:385835371", "ORDER:385836186",
        ]

    def test_an_unreadable_order_history_is_an_error(self, fresh_fake):
        """Loud, not empty: a read that failed must not look like a day on which he
        set no stops."""
        fresh_fake.deals_result = (GOLD_IN,)
        fresh_fake.orders_history_result = None
        with pytest.raises(Mt5Error, match="order history"):
            reading_client().deals(*DAY)


class TestDayOrders:
    """The day read's orders (23A), against his own three cancelled orders of 10-06."""

    def test_the_buy_stop_he_cancelled_comes_back_as_the_broker_left_it(self, fresh_fake):
        fresh_fake.deals_result = (DEPOSIT,)
        fresh_fake.orders_history_result = CANCELLED_ORDERS
        answer = reading_client().deals(*DAY)
        assert answer["orders"][-1] == {
            "ticket": "ORDER:385836186", "symbol": "XAUUSD", "placed_type": "BUY_STOP",
            "direction": "LONG", "state": "CANCELED",
            "setup_unix": 1791299873, "done_unix": 1791304436, "position_id": None,
            "volume_lots_hundredths": 20, "price_scale": 100, "entry_scaled": 419597,
            "stop_scaled": None, "target_scaled": None,
            # His hand order: no EA's magic, no comment (EXEC-SENT-1, D-1101 - the two fields his ruling added).
            "magic": 0, "comment": "",
        }

    def test_an_active_order_is_read_too_and_has_no_done_stamp(self, fresh_fake):
        fresh_fake.deals_result = ()
        fresh_fake.orders_result = (BUY_STOP_020._replace(state=1, time_done=0),)
        answer = reading_client().deals(*DAY)
        assert [(row["state"], row["done_unix"]) for row in answer["orders"]] == [("PLACED", None)]
        assert "orders_get" in fresh_fake.calls

    def test_a_market_order_names_no_entry(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN,)
        fresh_fake.orders_history_result = HIS_ORDERS
        answer = reading_client(host_times=[0, 0, 1500]).deals(*DAY)
        assert [(row["placed_type"], row["entry_scaled"], row["position_id"]) for row in answer["orders"]] == [
            ("BUY", None, 385735537)
        ]

    def test_an_unknown_state_is_refused_by_number_and_alone(self, fresh_fake):
        """One odd order is refused by its ticket; the deals and the other orders
        are still read (`data-integrity-reviewer`, 23A-1)."""
        fresh_fake.deals_result = (GOLD_IN,)
        fresh_fake.orders_history_result = (BUY_STOP_020._replace(state=42), SELL_LIMIT_015)
        answer = reading_client(host_times=[0, 0, 1500]).deals(*DAY)
        assert answer["orders_refused"] == [{
            "ticket": "ORDER:385836186", "symbol": "XAUUSD", "reason": "unconvertible",
            "detail": "order 385836186: unknown order state 42",
        }]
        assert [row["ticket"] for row in answer["orders"]] == ["ORDER:385835207"]
        assert [row["ticket"] for row in answer["deals"]] == ["DEAL:341997839"]

    def test_an_order_finishing_between_the_two_reads_is_kept_once(self, fresh_fake):
        fresh_fake.deals_result = ()
        fresh_fake.orders_result = (BUY_STOP_020._replace(state=1, time_done=0),)
        fresh_fake.orders_history_result = (BUY_STOP_020,)
        answer = reading_client().deals(*DAY)
        assert [(row["ticket"], row["state"]) for row in answer["orders"]] == [("ORDER:385836186", "CANCELED")]

    def test_an_unreadable_active_list_is_an_error(self, fresh_fake):
        fresh_fake.deals_result = ()
        fresh_fake.orders_result = None
        with pytest.raises(Mt5Error, match="order history could not be read"):
            reading_client().deals(*DAY)
