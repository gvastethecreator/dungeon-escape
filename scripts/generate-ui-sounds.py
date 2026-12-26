"""Rebuild the UI subset of the same bank used by build-audio-pack.ps1."""
import runpy
import sys
from pathlib import Path

if __name__ == "__main__":
    sys.argv.extend(["--prefix", "ui-"])
    runpy.run_path(str(Path(__file__).with_name("generate-effects.py")), run_name="__main__")
