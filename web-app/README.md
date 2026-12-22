# JoziSec Cloak: how the code is laid out

The app comes in two builds from the same code: the installable web app (`app/`) and one self-contained HTML file.
The scanning and cleaning engine is written in Go and compiled to WebAssembly.

- **Offline:** the page carries its own fonts, engine and tool libraries, and a Content-Security-Policy forbids every
  network connection. Files never leave the device.
- **Tools:** Scan & Clean, Redact, PDF Tools, Doc Scanner, Convert, Lock Files, Passwords, QR.
- **Runs on:** up-to-date Chrome, Edge, Brave and Firefox (the tests run in Chromium), on phones and computers. The single file opens with a double-click.
- **Saving:** "Save to…" opens the system's save dialog where the browser has one; otherwise the file goes to Downloads.

## Build

Requires Go 1.24 and Python 3. Run `sh ./build.sh` (or the two commands in it on Windows). Tests: see `../tests/README.md`.

## Files

| File | What it does |
|---|---|
| `aidc_page.html` | Page template (single-file edition): interface, styles, code rain, Scan & Clean logic |
| `aidc_pwa.html` | Page template for the installable app (adds offline, share target, update banner) |
| `tools.html`, `tools.css`, `tools.js` | The other tools: Redact, PDF Tools, Doc Scanner, Convert, Lock Files, Passwords, QR (built into both editions) |
| `argon2.js`, `tools/argon2_*` | Argon2id for Lock Files, and the generator for its 2 KB WebAssembly core (build-time only; needs `npm i wabt` to regenerate) |
| `theme.css` | Shared look, added last so it wins |
| `vendor/` | Open-source libraries the tools load when first used, with licences (`vendor/README.md`) |
| `buildlib.py`, `build.py`, `build_pwa.py`, `build.sh` | Assemble both editions: fonts, tools, the in-memory file system, Go's WebAssembly loader and the compressed engine. The single-file edition carries the `vendor/` libraries inside it (compressed); the app copies them to `app/vendor/` |
| `memfs.js` | In-memory file system the engine reads and writes through |
| `main_js.go` | WebAssembly entry point: `inspect`, `clean`, `zip` for the page |
| `origin.go`, `c2pa.go` | AI detection: Content Credentials reader and origin signals |
| `report.go`, `exif.go`, `jpeg.go`, `png.go`, `webp.go`, `gif.go`, `bmff.go`, `mp4.go`, `heic.go`, `mp3.go`, `wav.go`, `pdf.go`, `docx.go`, `office.go` | Scanning and cleaning engine |
| `brand/` | The logo artwork (`logo-artwork.png`, made with an AI image generator) and `make_logo.py`, which makes the app icons in `app-icons/` and the header emblem from it |
| `seo/` | `robots.txt` and `sitemap.xml` for the published app |
| `fonts/` | Orbitron, Exo 2 and Share Tech Mono (latin subset), with their SIL Open Font License 1.1 texts |

## Phone app (installable web app)

`./build.sh` also builds `app/`: the same page plus `manifest.webmanifest`, `sw.js` (offline cache and the
Android share target) and icons. Upload `app/` to any https static host (Netlify, Cloudflare Pages, GitHub
Pages), open it on a phone and "Add to Home screen". It then works offline, can receive files through the
Android Share menu, and offers a Share button for clean copies. Bump `VERSION` in `sw.js` on each update (np-0.0.1 → np-0.0.2).
