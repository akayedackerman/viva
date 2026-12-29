"""The app with stand-in engines, for looking at the interface. Results go to a temporary folder.
With --real it uses the real engines, still with a temporary folder."""

import os, sys, tempfile
from pathlib import Path

os.environ |= {"VIVA_SIMULATED": "" if "--real" in sys.argv else "1", "VIVA_DATA": tempfile.mkdtemp(prefix="viva-"), "VIVA_PORT": os.environ.get("PORT", "8750")}
sys.path.insert(0, str(Path(__file__).parents[1]))
import app.__main__  # noqa: F401
