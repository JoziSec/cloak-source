# _paths.py — where the tests find the app and their files. Part of the test suite; GPL-3.0-or-later.
# Build the app first (cd web-app && sh ./build.sh): the tests use web-app/app (the installable app)
# and the single-file build next to it.
import glob, os, shutil, subprocess, sys
TESTS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TESTS)
APP = os.path.join(ROOT, "web-app", "app")
_single = [f for f in glob.glob(os.path.join(ROOT, "web-app", "*.html")) if os.path.basename(f) not in ("tools.html",) and not os.path.basename(f).startswith("aidc_")]
SINGLE = _single[0] if _single else os.path.join(ROOT, "web-app", "app.html")
SINGLE_URL = "file://" + SINGLE.replace(" ", "%20")
FIX = os.path.join(TESTS, "fixtures")
OUT = os.path.join(TESTS, "out"); os.makedirs(OUT, exist_ok=True)
SCANFX = os.path.join(FIX, "scan")                # phone photos of printed pages, for the Doc Scanner
VIDEO = os.path.join(OUT, "video"); os.makedirs(VIDEO, exist_ok=True)
def video(name):
    """A fake camera feed for Chromium: 'cam' shows a photographed page, 'grey' shows nothing to find. Needs ffmpeg."""
    out = os.path.join(VIDEO, name + ".y4m")
    if not os.path.exists(out):
        if not shutil.which("ffmpeg"): raise SystemExit("ffmpeg is needed for the camera tests")
        src = ["-loop", "1", "-i", os.path.join(SCANFX, "doc_angle.jpg"), "-vf", "scale=1536:2048,format=yuv420p"] if name == "cam" else ["-f", "lavfi", "-i", "color=c=0x808080:s=1536x2048:r=10", "-pix_fmt", "yuv420p"]
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *src, "-t", "2", "-r", "10", out], check=True)
    return out
