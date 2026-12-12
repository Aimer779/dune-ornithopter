"""Build the offline game from the procedural model and the viewer sources."""

import argparse
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
VIEWER = ROOT / "src" / "viewer"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blender", default="blender", help="Blender 4.5 executable")
    args = parser.parse_args()
    blender = shutil.which(args.blender)
    pnpm = shutil.which("pnpm")
    if not blender:
        parser.error("Provide the Blender executable with --blender or put it on PATH.")
    if not (pnpm and shutil.which("node")):
        parser.error("Install Node.js and pnpm before building the viewer.")

    def run(*cmd, cwd=ROOT):
        subprocess.run(cmd, cwd=cwd, check=True)

    def scene(script, *files, web=False):
        # Start from factory settings for each pass. Both exports need a
        # fresh copy of the rig because export.py replaces the materials.
        run(
            blender,
            "-b",
            "--factory-startup",
            "--python-exit-code",
            "1",
            *files,
            "-P",
            f"src/{script}.py",
            *(["--", "web"] if web else []),
        )

    run(pnpm, "install", "--frozen-lockfile", "--ignore-scripts", cwd=VIEWER)
    (ROOT / "build").mkdir(exist_ok=True)
    (ROOT / "model").mkdir(exist_ok=True)
    scene("create")
    scene("master", "build/airframe.blend")
    scene("export", "model/Motion.blend")
    scene("export", "model/Motion.blend", web=True)
    run(sys.executable, "-X", "utf8", "src/flight_asset.py")
    run(pnpm, "run", "flight", cwd=VIEWER)
    print("Open", ROOT / "Ornithopter.html")


if __name__ == "__main__":
    main()
