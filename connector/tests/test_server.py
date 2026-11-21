import json
import socket
import threading
import urllib.error
import urllib.request

import pytest

from hamrah_journal_connector.build_info import REPO_ROOT, read_git_commit
from hamrah_journal_connector.mt5_client import Mt5Client, Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import NormalizeError
from hamrah_journal_connector.server import BIND_HOST, make_handler, make_server


class StubClient:
    def __init__(self, outcome):
        self.outcome = outcome
        self.asked = []

    def _answer(self):
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome

    def snapshot(self):
        return self._answer()

    def live(self):
        return self._answer()

    def specification(self, symbol):
        self.asked.append(symbol)
        return self._answer()

    def quote(self, symbol):
        self.asked.append(symbol)
        return self._answer()

    def deals(self, unix_from, unix_to, clock_symbol=None):
        self.asked.append((unix_from, unix_to) if clock_symbol is None else (unix_from, unix_to, clock_symbol))
        return self._answer()

    def bars(self, symbol, unix_from, unix_to, ohlc=False):
        self.asked.append((symbol, unix_from, unix_to, "ohlc") if ohlc else (symbol, unix_from, unix_to))
        return self._answer()

    def recorder_events(self, account):
        self.asked.append(account)
        return self._answer()

    def terminal_log(self, account, date):
        self.asked.append((account, date))
        return self._answer()


@pytest.fixture
def serve():
    servers = []

    def start(outcome):
        client = StubClient(outcome)
        start.clients.append(client)
        server = make_server(client, 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
        return f"http://{BIND_HOST}:{server.server_address[1]}"

    # So a test can assert what the handler asked the client for, not only what
    # came back - the query string is parsed here and nowhere else.
    start.clients = []

    yield start
    for server in servers:
        server.shutdown()
        server.server_close()


@pytest.fixture
def serve_real():
    """The server with the real client behind it, reading the fake package - for
    the tests that hold a route's whole answer to what the client really sends."""
    servers = []

    def start():
        server = make_server(Mt5Client(is_terminal_running=lambda: True), 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
        return f"http://{BIND_HOST}:{server.server_address[1]}"

    yield start
    for server in servers:
        server.shutdown()
        server.server_close()


def request(url, method="GET", headers=None):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method=method, headers=headers or {}), timeout=5) as response:
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as error:
        body = error.read()
        return error.code, (json.loads(body) if body.startswith(b"{") else None)


def test_binds_loopback_only(serve):
    assert serve({})
    assert BIND_HOST == "127.0.0.1"


def test_health(serve):
    status, body = request(serve({}) + "/health")
    assert status == 200 and body["ok"] is True


# SEC-1 (D-1061, threat model H2): a page that rebinds its own domain to
# 127.0.0.1 reaches this port with that domain in `Host`. Refused before
# anything is read - the stub is asked nothing.
@pytest.mark.parametrize("path", ["/health", "/snapshot", "/deals?from=1&to=2"])
@pytest.mark.parametrize("host", ["evil.example:18813", "evil.example", "127.0.0.1.evil.example:18813", "192.168.1.5:18813"])
def test_a_rebound_host_is_refused(serve, path, host):
    url = serve({})
    status, body = request(url + path, headers={"Host": host})
    assert status == 403 and body["ok"] is False
    assert serve.clients[-1].asked == []


@pytest.mark.parametrize("name", ["127.0.0.1", "localhost", "LOCALHOST", "[::1]"])
def test_this_machines_names_are_answered(serve, name):
    url = serve({})
    port = url.rsplit(":", 1)[1]
    assert request(url + "/health", headers={"Host": f"{name}:{port}"})[0] == 200
    assert request(url + "/health", headers={"Host": name})[0] == 200


def test_a_request_with_no_host_is_refused(serve):
    # http.client always names one; a raw HTTP/1.0 request is the only way to send none.
    url = serve({})
    port = int(url.rsplit(":", 1)[1])
    with socket.create_connection((BIND_HOST, port), timeout=5) as sock:
        sock.sendall(b"GET /health HTTP/1.0\r\n\r\n")
        answer = b""
        while chunk := sock.recv(4096):
            answer += chunk
    assert answer.startswith(b"HTTP/1.0 403")


def test_health_says_which_code_is_running(serve):
    # D-308: the commit this process started from - this repository's, read
    # from .git - and the MetaTrader functions it can call, in the guard's order.
    _, body = request(serve({}) + "/health")
    assert body["commit"] == read_git_commit(REPO_ROOT)
    assert body["commit"] is not None and len(body["commit"]) == 40
    assert body["allow_list"] == [
        "initialize", "shutdown", "terminal_info", "account_info", "last_error",
        "orders_get", "positions_get", "symbol_info", "history_deals_get", "history_orders_get",
        "copy_rates_range",
    ]


def test_commit_is_none_without_a_repository(tmp_path):
    assert read_git_commit(tmp_path) is None


def test_snapshot(serve):
    snap = {"orders": [{"ticket": "ORDER:1"}], "positions": []}
    assert request(serve(snap) + "/snapshot") == (200, snap)


def test_absent_terminal_is_503_with_a_reason(serve):
    status, body = request(serve(TerminalAbsent("not running")) + "/snapshot")
    assert (status, body["reason"]) == (503, "terminal")


@pytest.mark.parametrize("error", [Mt5Error("bad"), NormalizeError("bad price")])
def test_unrepresentable_answer_is_502(serve, error):
    status, body = request(serve(error) + "/snapshot")
    assert status == 502 and "bad" in body["error"]


class TestSymbol:
    def test_answers_the_specification(self, serve):
        wire = {"symbol": "XAUUSD", "price_scale": 100}
        assert request(serve(wire) + "/symbol?name=XAUUSD") == (200, wire)

    def test_answers_the_real_clients_specification_whole(self, serve_real, fresh_fake):
        """The route with the real client behind it, so the keys the journal's
        strict schema requires are the keys that leave this process - `max_lot`
        and `server` among them since INSTR-1."""
        status, body = request(serve_real() + "/symbol?name=XAUUSD")
        assert status == 200
        assert body == {
            "symbol": "XAUUSD", "price_scale": 100,
            "value_per_unit_minor": 1000, "contract_value_per_unit_minor": 10000,
            "lot_step": 1, "min_lot": 1, "max_lot": 10000,
            "currency_profit": "USD", "account_currency": "USD",
            "account_login": 12345678, "server": "Alpari-MT5-Demo",
            "tick_value_symmetric": True,
        }

    def test_an_empty_server_name_is_a_conversion_refusal(self, serve_real, fresh_fake):
        fresh_fake.account_result = fresh_fake.account_result._replace(server="")
        status, body = request(serve_real() + "/symbol?name=XAUUSD")
        assert (status, body["reason"]) == (502, "conversion")
        assert "server name" in body["error"]

    def test_passes_the_name_through(self, serve):
        url = serve({})
        request(url + "/symbol?name=EURUSD")
        assert serve.clients[-1].asked == ["EURUSD"]

    @pytest.mark.parametrize("query", ["", "?name=", "?name=%20%20", "?symbol=XAUUSD"])
    def test_without_a_name_is_400_and_asks_nothing(self, serve, query):
        url = serve({})
        assert request(url + "/symbol" + query)[0] == 400
        assert serve.clients[-1].asked == []

    def test_absent_terminal_is_503(self, serve):
        status, body = request(serve(TerminalAbsent("not running")) + "/symbol?name=XAUUSD")
        assert (status, body["reason"]) == (503, "terminal")

    def test_a_conversion_refusal_is_named_as_one(self, serve):
        """502 with `reason: conversion` - a refusal the broker's own numbers
        forced, not a defect in this app. The journal shows the two apart."""
        status, body = request(serve(NormalizeError("tick value is not whole")) + "/symbol?name=XAUUSD")
        assert (status, body["reason"]) == (502, "conversion")

    def test_an_mt5_fault_carries_no_conversion_reason(self, serve):
        status, body = request(serve(Mt5Error("symbol_info unavailable")) + "/symbol?name=XAUUSD")
        assert status == 502 and "reason" not in body


class TestQuote:
    """GET /quote (PLAN-1): the symbol's last Bid and Ask, read from the same call as /symbol."""

    def test_answers_the_quote_and_passes_the_name_through(self, serve):
        wire = {"symbol": "XAUUSD", "price_scale": 1000, "bid_scaled": 4150125, "ask_scaled": 4150371,
                "quote_time": 1791311253, "account_login": 96938, "server": "FeneFX-Server"}
        assert request(serve(wire) + "/quote?name=XAUUSD") == (200, wire)
        assert serve.clients[-1].asked == ["XAUUSD"]

    @pytest.mark.parametrize("query", ["", "?name=", "?name=%20%20", "?symbol=XAUUSD"])
    def test_without_a_name_is_400_and_asks_nothing(self, serve, query):
        url = serve({})
        assert request(url + "/quote" + query)[0] == 400
        assert serve.clients[-1].asked == []

    def test_absent_terminal_is_503_and_a_price_off_the_grid_a_conversion_refusal(self, serve):
        status, body = request(serve(TerminalAbsent("not running")) + "/quote?name=XAUUSD")
        assert (status, body["reason"]) == (503, "terminal")
        status, body = request(serve(NormalizeError("price does not fit")) + "/quote?name=XAUUSD")
        assert (status, body["reason"]) == (502, "conversion")


class TestDeals:
    def test_answers_the_window(self, serve):
        wire = {"account": {"number": 53196379}, "deals": [], "balance_deal_times": [], "clock": {}}
        assert request(serve(wire) + "/deals?from=1791244800&to=1791331200") == (200, wire)

    def test_passes_the_bounds_through_as_integers(self, serve):
        """Whole seconds, never a datetime: the real package reads a naive one in the
        HOST's zone, which is not the clock the deal stamps are on (measured, day 21)."""
        url = serve({})
        request(url + "/deals?from=1791244800&to=1791331200")
        assert serve.clients[-1].asked == [(1791244800, 1791331200)]

    def test_passes_the_clock_symbol_when_the_journal_names_one(self, serve):
        """WRAP-3-LIVE item 4: the symbol to sample the clock from when no deal gives one; empty is none."""
        url = serve({})
        request(url + "/deals?from=1&to=2&clock_symbol=XAUUSD")
        request(url + "/deals?from=1&to=2&clock_symbol=")
        assert serve.clients[-1].asked == [(1, 2, "XAUUSD"), (1, 2)]

    @pytest.mark.parametrize(
        "query",
        [
            "",
            "?from=1791244800",
            "?to=1791331200",
            "?from=&to=1791331200",
            "?from=1791244800.5&to=1791331200",  # not a whole second
            "?from=yesterday&to=today",
            "?from=1791331200&to=1791244800",  # backwards
            "?from=1791244800&to=1791244800",  # empty
        ],
    )
    def test_a_window_it_cannot_read_is_400_and_asks_nothing(self, serve, query):
        url = serve({})
        assert request(url + "/deals" + query)[0] == 400
        assert serve.clients[-1].asked == []

    def test_absent_terminal_is_503(self, serve):
        status, body = request(serve(TerminalAbsent("not running")) + "/deals?from=1&to=2")
        assert (status, body["reason"]) == (503, "terminal")

    def test_a_conversion_refusal_is_named_as_one(self, serve):
        status, body = request(serve(NormalizeError("commission is not whole")) + "/deals?from=1&to=2")
        assert (status, body["reason"]) == (502, "conversion")

    def test_an_mt5_fault_carries_no_conversion_reason(self, serve):
        status, body = request(serve(Mt5Error("the deal history could not be read")) + "/deals?from=1&to=2")
        assert status == 502 and "reason" not in body


class TestBars:
    """EXIT-PRICE part 2 (D-474). What a bar holds is test_bars.py's; here, only
    that the query is parsed strictly and the answer passed through."""

    def test_answers_the_window(self, serve):
        wire = {"symbol": "XAUUSD", "timeframe": "M1", "price_scale": 100, "bars": []}
        assert request(serve(wire) + "/bars?symbol=XAUUSD&from=1791286560&to=1791287040") == (200, wire)

    def test_passes_the_symbol_and_the_bounds_as_integers(self, serve):
        url = serve({})
        request(url + "/bars?symbol=XAUUSD&from=1791286560&to=1791287040")
        assert serve.clients[-1].asked == [("XAUUSD", 1791286560, 1791287040)]

    def test_one_minute_is_a_window(self, serve):
        """`from == to` names one M1 bar, both bounds inclusive - what the journal asks for a position
        with exactly one whole minute between its entry and its last exit (`shared/excursion.test.ts`,
        "is one minute"). It was a 400 until UX-5 (D-496). Red-proof: `_bar_window` back to `>=`."""
        url = serve({})
        assert request(url + "/bars?symbol=XAUUSD&from=1791286620&to=1791286620")[0] == 200
        assert serve.clients[-1].asked == [("XAUUSD", 1791286620, 1791286620)]

    def test_ohlc_1_asks_for_the_open_and_close_too(self, serve):
        """SIG-A (D-852): the SP2L detector's read. Without the flag the client is asked exactly as before."""
        url = serve({})
        request(url + "/bars?symbol=XAUUSD&from=1791286560&to=1791287040&ohlc=1")
        assert serve.clients[-1].asked == [("XAUUSD", 1791286560, 1791287040, "ohlc")]

    @pytest.mark.parametrize(
        "query",
        [
            "",
            "?from=1&to=2",  # no symbol
            "?symbol=&from=1&to=2",
            "?symbol=XAUUSD",
            "?symbol=XAUUSD&from=1.5&to=2",  # not a whole second
            "?symbol=XAUUSD&from=2&to=1",  # backwards
            "?symbol=XAUUSD&from=1&to=2&ohlc=yes",  # SIG-A: only 1 asks for open and close
            "?symbol=XAUUSD&from=1&to=2&ohlc=0",
        ],
    )
    def test_a_query_it_cannot_read_is_400_and_asks_nothing(self, serve, query):
        url = serve({})
        assert request(url + "/bars" + query)[0] == 400
        assert serve.clients[-1].asked == []

    def test_absent_terminal_is_503(self, serve):
        status, body = request(serve(TerminalAbsent("not running")) + "/bars?symbol=XAUUSD&from=1&to=2")
        assert (status, body["reason"]) == (503, "terminal")

    def test_a_conversion_refusal_is_named_as_one(self, serve):
        status, body = request(serve(NormalizeError("price does not fit")) + "/bars?symbol=XAUUSD&from=1&to=2")
        assert (status, body["reason"]) == (502, "conversion")

    def test_an_mt5_fault_carries_no_conversion_reason(self, serve):
        status, body = request(serve(Mt5Error("the bars could not be read")) + "/bars?symbol=XAUUSD&from=1&to=2")
        assert status == 502 and "reason" not in body


def test_unknown_path_is_404(serve):
    assert request(serve({}) + "/nowhere")[0] == 404


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_answers_get_only(serve, method):
    assert request(serve({}) + "/snapshot", method=method)[0] == 501


def test_handler_defines_no_write_method():
    handler = make_handler(StubClient({}))
    assert [name for name in ("do_POST", "do_PUT", "do_PATCH", "do_DELETE") if hasattr(handler, name)] == []


# Day 23C (D-371): the two file reads. What they read is test_stop_files.py's;
# here, only that the query is parsed strictly and the answer passed through.

def test_recorder_events_passes_the_account(serve):
    url = serve({"files": []})
    status, body = request(url + "/recorder-events?account=53196379")
    assert (status, body) == (200, {"files": []})
    assert serve.clients[0].asked == [53196379]


@pytest.mark.parametrize("query", ["", "?account=", "?account=-1", "?account=12a", "?account=%D9%A1"])
def test_recorder_events_refuses_an_account_that_is_not_digits(serve, query):
    status, body = request(serve({}) + "/recorder-events" + query)
    assert status == 400 and body["ok"] is False


def test_terminal_log_passes_the_account_and_date(serve):
    url = serve({"state": "absent"})
    status, body = request(url + "/terminal-log?account=53196379&date=20261006")
    assert (status, body) == (200, {"state": "absent"})
    assert serve.clients[0].asked == [(53196379, "20261006")]


@pytest.mark.parametrize("query", ["?account=1", "?account=1&date=2026-10-06", "?account=1&date=..%5Cx", "?date=20261006"])
def test_terminal_log_refuses_a_bad_query(serve, query):
    status, _ = request(serve({}) + "/terminal-log" + query)
    assert status == 400


def test_terminal_log_without_a_terminal_is_503(serve):
    status, body = request(serve(TerminalAbsent("no terminal")) + "/terminal-log?account=1&date=20261006")
    assert status == 503 and body["reason"] == "terminal"


def test_an_account_too_long_to_be_one_is_a_400_not_a_dropped_connection(serve):
    status, _ = request(serve({}) + "/recorder-events?account=" + "9" * 5000)
    assert status == 400
