import json
import threading
import urllib.error
import urllib.request

import pytest

from hamrah_journal_connector.mt5_client import Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import NormalizeError
from hamrah_journal_connector.server import BIND_HOST, make_handler, make_server


class StubClient:
    def __init__(self, outcome):
        self.outcome = outcome

    def snapshot(self):
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome


@pytest.fixture
def serve():
    servers = []

    def start(outcome):
        server = make_server(StubClient(outcome), 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
        return f"http://{BIND_HOST}:{server.server_address[1]}"

    yield start
    for server in servers:
        server.shutdown()
        server.server_close()


def request(url, method="GET"):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method=method), timeout=5) as response:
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


def test_unknown_path_is_404(serve):
    assert request(serve({}) + "/nowhere")[0] == 404


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_answers_get_only(serve, method):
    assert request(serve({}) + "/snapshot", method=method)[0] == 501


def test_handler_defines_no_write_method():
    handler = make_handler(StubClient({}))
    assert [name for name in ("do_POST", "do_PUT", "do_PATCH", "do_DELETE") if hasattr(handler, name)] == []
