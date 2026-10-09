"""The recorder's files and the terminal's log, read verbatim (day 23C, D-371).

The fixtures are written to pytest's temporary folder. R8 lets a test write;
it refuses only what runs in his connector.
"""

from hamrah_journal_connector.stop_files import recorder_files, recorder_folder, terminal_log

LINE = "v1,POSITION,1791459962000,53196379,386788801,0,XAUUSD,4120.43,0.00\r\n"


def test_the_folder_is_under_appdata():
    folder = recorder_folder({"APPDATA": r"C:\Users\x\AppData\Roaming"})
    assert folder is not None
    assert folder.parts[-5:] == ("MetaQuotes", "Terminal", "Common", "Files", "HamrahJournal")


def test_no_appdata_is_no_folder_and_no_files():
    assert recorder_folder({}) is None
    assert recorder_files(None, 53196379) == {"files": []}


def test_a_missing_folder_is_no_files(tmp_path):
    assert recorder_files(tmp_path / "nowhere", 53196379) == {"files": []}


def test_reads_only_this_accounts_files_verbatim_oldest_first(tmp_path):
    (tmp_path / "events-53196379-20261008.csv").write_bytes(("#hamrah-events v1\r\n" + LINE).encode("ascii"))
    (tmp_path / "events-53196379-20261006.csv").write_bytes(b"#hamrah-events v1\r\n")
    (tmp_path / "events-53080421-20261006.csv").write_bytes(b"#hamrah-events v1\r\n")
    (tmp_path / "events-53196379-20261008.csv.bak").write_bytes(b"x")
    (tmp_path / "notes.txt").write_bytes(b"x")
    assert recorder_files(tmp_path, 53196379) == {
        "files": [
            {"name": "events-53196379-20261006.csv", "text": "#hamrah-events v1\r\n"},
            {"name": "events-53196379-20261008.csv", "text": "#hamrah-events v1\r\n" + LINE},
        ]
    }


def test_a_torn_file_is_passed_through_as_it_is(tmp_path):
    # Whether a line without its end counts is the journal's rule, decided once
    # (shared/stops/recorder-file.ts) - so the connector must not hide the tear.
    (tmp_path / "events-1-20261008.csv").write_bytes(b"#hamrah-events v1\r\nv1,POSITION,17914")
    assert recorder_files(tmp_path, 1)["files"][0]["text"] == "#hamrah-events v1\r\nv1,POSITION,17914"


def test_a_file_that_is_not_ascii_is_unreadable_never_empty(tmp_path):
    (tmp_path / "events-1-20261008.csv").write_bytes("#hamrah-events v1\r\n\u06f1".encode("utf-8"))
    assert recorder_files(tmp_path, 1) == {"files": [{"name": "events-1-20261008.csv", "unreadable": True}]}


LOG = (
    "GK\t0\t12:05:33.481\tTrades\t'53196379': deal #341997839 buy 0.01 XAUUSD at 4146.74 done (based on order #385735537)\r\n"
    "OI\t2\t09:33:12.944\tNetwork\t'53167383': authorization on Alpari-MT5-Demo failed (Invalid account)\r\n"
    "HG\t2\t09:39:35.276\tMQL5.community\tauthorization failed\r\n"
    "IH\t0\t12:08:54.778\tTrades\t'53196379': modify #385735537 buy 0.01 XAUUSD sl: 0.00, tp: 0.00 -> sl: 4141.49, tp: 4151.99\r\n"
    "LI\t0\t12:08:54.923\tTrades\t'53196379': modify #385735537 buy 0.01 XAUUSD -> sl: 4141.49, tp: 4151.99 done"
)


def test_the_log_is_utf16_and_cut_to_this_accounts_ended_lines(tmp_path):
    (tmp_path / "20261006.log").write_bytes(LOG.encode("utf-16"))
    assert terminal_log(tmp_path, 53196379, "20261006") == {
        "state": "present",
        "lines": [
            "GK\t0\t12:05:33.481\tTrades\t'53196379': deal #341997839 buy 0.01 XAUUSD at 4146.74 done (based on order #385735537)",
            "IH\t0\t12:08:54.778\tTrades\t'53196379': modify #385735537 buy 0.01 XAUUSD sl: 0.00, tp: 0.00 -> sl: 4141.49, tp: 4151.99",
        ],
    }


def test_a_missing_log_is_absent(tmp_path):
    assert terminal_log(tmp_path, 1, "20261006") == {"state": "absent"}


def test_a_log_that_is_not_utf16_is_unreadable(tmp_path):
    (tmp_path / "20261006.log").write_bytes(b"\xff\xfe\x00\xd8")  # a lone surrogate
    assert terminal_log(tmp_path, 1, "20261006") == {"state": "unreadable"}


def test_a_date_that_is_not_eight_digits_is_refused(tmp_path):
    import pytest

    with pytest.raises(ValueError):
        terminal_log(tmp_path, 1, r"..\20261006")


def test_a_date_in_another_scripts_digits_is_refused(tmp_path):
    import pytest

    with pytest.raises(ValueError):
        terminal_log(tmp_path, 1, "۲۰۲۶۱۰۰۶")


def test_a_log_caught_mid_write_still_reads_its_ended_lines(tmp_path):
    data = (LOG + "\r\n").encode("utf-16") + "XX\t0".encode("utf-16-le")[:3]  # half a code unit at the end
    (tmp_path / "20261006.log").write_bytes(data)
    assert len(terminal_log(tmp_path, 53196379, "20261006")["lines"]) == 3


def test_a_file_locked_by_another_program_is_unreadable_and_answered(tmp_path):
    def locked(path):
        raise PermissionError(13, "the process cannot access the file", str(path))

    (tmp_path / "events-1-20261008.csv").write_bytes(b"#hamrah-events v1\r\n")
    (tmp_path / "20261006.log").write_bytes(LOG.encode("utf-16"))
    assert recorder_files(tmp_path, 1, locked) == {"files": [{"name": "events-1-20261008.csv", "unreadable": True}]}
    assert terminal_log(tmp_path, 1, "20261006", locked) == {"state": "unreadable"}
