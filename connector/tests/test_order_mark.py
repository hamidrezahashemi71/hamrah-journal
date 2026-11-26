"""The executor's mark on an order, and whether MetaTrader was connected (EXEC-SENT-1, D-1101).

His ruling of 2026-11-25 15:48 (Q1 = A) widened the nine order fields of 2026-10-08 to eleven: an
order's `magic` and `comment` - the executor writes magic 26102201 and `H#<id>` on every order it
places - so the journal can recognise its own order in MetaTrader. And the deals read reports
`connected`, read from `terminal_info()` AFTER the orders: reported, never refused, so the guard's
deals read keeps its failure rule (scope-warden's cut (a)). Nothing in the journal reads them yet.
"""

from fake_mt5 import BUY_STOP_020, DEPOSIT, GOLD_IN, HIS_ORDERS, TerminalInfo
from hamrah_journal_connector.day_orders import MAX_EXACT_MAGIC, normalize_day_order

from hamrah_journal_connector.mt5_client import Mt5Client

# The whole of 2026-10-06 on the broker's clock, as `test_deals.py` reads it.
DAY = (1791244800, 1791331200)


def reading_client(host_times=None):
    """As `test_deals.py`'s: a client that neither waits nor reads the wall clock."""
    times = list(host_times or [1791300453000, 1791300454500])
    return Mt5Client(
        is_terminal_running=lambda: True,
        sleep=lambda _seconds: None,
        host_unix_ms=lambda: times.pop(0) if times else 1791300453000,
    )

EXECUTOR = dict(magic=26102201, comment="H#umb3jene")


class TestTheMark:
    def test_a_finished_order_carries_its_magic_and_comment(self, fresh_fake):
        fresh_fake.deals_result = (DEPOSIT,)
        fresh_fake.orders_history_result = (BUY_STOP_020._replace(**EXECUTOR),)
        answer = reading_client().deals(*DAY)
        assert [(row["magic"], row["comment"]) for row in answer["orders"]] == [(26102201, "H#umb3jene")]

    def test_an_active_order_carries_them_too(self, fresh_fake):
        fresh_fake.deals_result = ()
        fresh_fake.orders_result = (BUY_STOP_020._replace(state=1, time_done=0, **EXECUTOR),)
        answer = reading_client().deals(*DAY)
        assert [(row["state"], row["magic"], row["comment"]) for row in answer["orders"]] == [("PLACED", 26102201, "H#umb3jene")]

    def test_a_hand_order_carries_magic_zero_and_its_own_comment(self, fresh_fake):
        fresh_fake.deals_result = (GOLD_IN,)
        fresh_fake.orders_history_result = HIS_ORDERS
        answer = reading_client(host_times=[0, 0, 1500]).deals(*DAY)
        assert [(row["magic"], row["comment"]) for row in answer["orders"]] == [(0, "")]

    def test_a_magic_json_cannot_carry_exactly_is_null_and_the_order_is_kept(self):
        """Another EA may use any 64-bit magic. Above 2**53 - 1 the journal would read a rounded
        number - and a rounded number must never be compared - so it is null, never the executor's
        (its heartbeat's magic is at most ten digits). The row itself is kept: one odd order never
        fails or loses anything beside it (23A-1)."""
        assert MAX_EXACT_MAGIC == 2**53 - 1
        for magic, said in [(MAX_EXACT_MAGIC, MAX_EXACT_MAGIC), (MAX_EXACT_MAGIC + 1, None), (2**64 - 1, None), (-1, None)]:
            row = normalize_day_order(BUY_STOP_020._replace(magic=magic)._asdict(), 2)
            assert (row["ticket"], row["magic"]) == ("ORDER:385836186", said)

    def test_a_terminal_whose_rows_hold_no_mark_sends_none(self):
        """The simulator's terminal (`sim/replay`) models only the fields its EA's double needs: its orders reach the
        journal with the two keys ABSENT - as from a connector before D-1101 - and the row is kept. Read as
        `raw["magic"]`, the whole simulated deals read died (eleven SIM tests, found by the integration suite)."""
        raw = {key: value for key, value in BUY_STOP_020._asdict().items() if key not in ("magic", "comment")}
        row = normalize_day_order(raw, 2)
        assert ("magic" in row, "comment" in row, row["ticket"]) == (False, False, "ORDER:385836186")

    def test_a_long_comment_is_cut_at_sixty_four(self):
        """MetaTrader's own limit is 31; 64 is the wire's ceiling, so a terminal that ever sends
        more cannot grow the line without bound."""
        row = normalize_day_order(BUY_STOP_020._replace(comment="x" * 100)._asdict(), 2)
        assert row["comment"] == "x" * 64


class TestConnected:
    def test_a_connected_terminal_says_so(self, fresh_fake):
        fresh_fake.deals_result = (DEPOSIT,)
        assert reading_client().deals(*DAY)["connected"] is True

    def test_a_terminal_without_its_broker_is_reported_never_refused(self, fresh_fake):
        """The read still answers whole: refusing it would fail the guard's deals read for a minute
        (`RETRY_FAILED_READ_MS`) - a change to the guard's read path this item does not make."""
        fresh_fake.deals_result = (DEPOSIT,)
        fresh_fake.orders_history_result = (BUY_STOP_020,)
        fresh_fake.terminal_result = TerminalInfo("MetaTrader 5", 6182, False)
        answer = reading_client().deals(*DAY)
        assert answer["connected"] is False
        assert [row["ticket"] for row in answer["orders"]] == ["ORDER:385836186"]

    def test_no_terminal_info_is_not_connected(self, fresh_fake):
        fresh_fake.deals_result = (DEPOSIT,)
        fresh_fake.terminal_result = None
        assert reading_client().deals(*DAY)["connected"] is False

    def test_it_is_read_after_the_orders(self, fresh_fake):
        """A terminal that reconnects between the two reads must not vouch for orders it read
        while it was not connected: `connected` is asked last of the three."""
        fresh_fake.deals_result = (DEPOSIT,)
        reading_client().deals(*DAY)
        calls = [call for call in fresh_fake.calls if call in ("orders_get", "history_orders_get", "terminal_info")]
        assert calls == ["orders_get", "history_orders_get", "terminal_info"]
