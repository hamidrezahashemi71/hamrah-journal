from hamrah_journal_connector.terminal_process import listed

RUNNING = """
terminal64.exe               13100 Console                    2    124,360 K
"""
NOT_RUNNING = "INFO: No tasks are running which match the specified criteria.\n"


def test_listed_when_running():
    assert listed(RUNNING) is True


def test_not_listed_when_absent():
    assert listed(NOT_RUNNING) is False
    assert listed("") is False


def test_case_insensitive_image_name():
    assert listed("Terminal64.EXE   1 Console 1 1 K") is True


def test_another_image_is_not_the_terminal():
    assert listed("metaeditor64.exe   1 Console 1 1 K") is False
