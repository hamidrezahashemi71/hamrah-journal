import pytest

from fake_mt5 import (
    BIG_IN,
    DEPOSIT,
    GOLD_IN,
    GOLD_OUT,
    HIS_DAY,
    HOST_UNIX_MS,
    QUOTE_TIME,
    US30_IN,
    deal,
)
from hamrah_journal_connector.deals import normalize_deal, split_deals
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
    def test_balance_rows_are_left_out_and_counted(self):
        kept, omitted = split_deals([row._asdict() for row in HIS_DAY])
        assert [row["ticket"] for row in kept] == [341997839, 342001982, 342046468, 342074340, 342133428]
        assert omitted == 1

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
        }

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


class TestDealsRead:
    def test_reads_his_day(self, fresh_fake):
        fresh_fake.deals_result = HIS_DAY
        answer = reading_client().deals(*DAY)
        assert [row["ticket"] for row in answer["deals"]] == [
            "DEAL:341997839", "DEAL:342001982", "DEAL:342046468", "DEAL:342074340", "DEAL:342133428",
        ]
        assert answer["balance_deals_omitted"] == 1
        assert answer["account"]["number"] == 12345678

    def test_the_window_is_the_deals_own_stamp(self, fresh_fake):
        fresh_fake.deals_result = HIS_DAY
        answer = reading_client().deals(GOLD_IN.time, GOLD_IN.time)
        assert [row["ticket"] for row in answer["deals"]] == ["DEAL:341997839"]

    def test_reads_only_allowed_calls(self, fresh_fake):
        fresh_fake.deals_result = HIS_DAY
        reading_client().deals(*DAY)
        names = {call[0] if isinstance(call, tuple) else call for call in fresh_fake.calls}
        assert names <= {"initialize", "account_info", "history_deals_get", "symbol_info"}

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

    def test_a_day_of_deposits_only_omits_them_and_samples_nothing(self, fresh_fake):
        fresh_fake.deals_result = (DEPOSIT,)
        answer = reading_client().deals(*DAY)
        assert (answer["deals"], answer["balance_deals_omitted"]) == ([], 1)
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
