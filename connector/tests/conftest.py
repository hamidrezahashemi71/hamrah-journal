"""Install the fake package BEFORE any connector import. The real MetaTrader5
package needs a live terminal, and no test may touch one (PHASE2_MT5_FILL_SPEC.md
section 9). The only file the read-only guard lets name the package as a string."""

import sys

import pytest

from fake_mt5 import FAKE, reset

sys.modules["MetaTrader5"] = FAKE


@pytest.fixture(autouse=True)
def fresh_fake():
    reset(FAKE)
    yield FAKE
