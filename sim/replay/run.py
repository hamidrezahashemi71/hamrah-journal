"""The replay connector's entry point: `python -I sim/replay/run.py …` (SIM-1, HAMRAH_SIM_SPEC.md).

Run isolated (`-I`), so no environment variable or user site can put another module on the path; the two
packages it needs - this one and the real connector, whose code it serves through - are added here, by place.
"""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent.parent / "connector" / "src")]

from hamrah_sim_replay.main import main  # noqa: E402 - the path is the point

sys.exit(main())
