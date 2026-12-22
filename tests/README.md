# Tests

Browser tests that drive the real app in headless Chromium and check the results: cleaned files match the expected bytes, tools produce the right output, nothing is requested from outside the app, and the layout works on a phone and a PC.

## Setup (once)

```
pip install playwright pillow numpy openpyxl python-pptx
python3 -m playwright install chromium
```

The Doc Scanner camera test also needs `ffmpeg` (it makes a fake camera feed from a photo).

## Run

Build the app first, then run everything:

```
cd web-app && sh ./build.sh && cd ..
sh tests/run_all.sh
```

Each test can also be run on its own, from any folder. Without an argument it tests the installable app in `web-app/app`; give the absolute path of the single-file build to test that instead:

```
python3 tests/scanner_test.py
python3 tests/scanner_test.py "$PWD/web-app/JoziSec Cloak.html"
```

Screenshots, downloaded files and logs go to `tests/out/` (not stored in git).

`compat_lock_test.py` checks that files locked by the previous release still open. It needs a folder holding the previous release, for example a checkout of the GitHub Pages repository: `python3 tests/compat_lock_test.py ../previous-release`.

`layout_audit.py` lists small tap targets and overflowing elements on several screen sizes for a person to review; it doesn't pass or fail.

## Fixtures

- `fixtures/fx/`: sample files full of made-up personal data and AI markers (the Excel, PowerPoint, M4A and WAV ones are made by `make_office_audio_fixtures.py`) ("Alex", "Example Ltd", fake GPS, a fake C2PA manifest and so on).
- `fixtures/expected/`: what the cleaned copies of those files must be, byte for byte.
- `fixtures/cfx/`: AI-generated and signed samples for the detection checks.
- `fixtures/tk/`: PDFs (plain, locked, restricted) and a portrait photo for the tools.
- `fixtures/scan/`: phone photos of a printed page at an angle, sideways and flat, for the Doc Scanner.

None of the fixtures contain real personal data.
