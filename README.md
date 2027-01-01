# JoziSec Cloak

A private toolkit for your files that runs entirely in your browser. It checks photos, videos, music and documents for AI-generation markers and hidden personal data, saves a clean copy, and includes tools to redact, scan, work with PDFs, convert images, lock files, make QR codes and generate passwords.

**Open the app: https://jozisec.github.io/cloak/**

## The privacy promise

- **Your files never leave your device.** Everything is processed inside the page. There is no server, no upload and no account.
- **No outside connections.** The app loads no scripts, fonts, analytics, ads or trackers from anywhere else. Once it has loaded, it works with the network switched off.
- **Your original file is never changed.** Every tool saves a new copy.

You don't have to take this on trust: the code is all here, and you can open your browser's network tab while using the app to check that nothing is sent.

## Tools

| Tool | What it does |
|---|---|
| Scan & Clean | Lists AI labels, Content Credentials (C2PA), AI-tool mentions, camera details, GPS and editing software in a file, and saves a copy without them. JPEG, PNG, WebP, HEIC, GIF, MP4/MOV, MP3, M4A, WAV, PDF, Word, Excel and PowerPoint files. |
| Redact | Blur, pixelate or black out parts of a photo with boxes, ovals or freehand shapes. Black out names, numbers and addresses in one PDF or several at once, by search or by hand: the new PDF is made only of pictures of the pages, and is checked before you can save it. |
| PDF Tools | Merge, split, reorder, rotate, sign, add text or the date, photos to PDF, shrink. |
| Doc Scanner | Photograph pages, straighten them and save a clean PDF or JPGs. |
| Convert | HEIC to JPG/PNG/WebP, resize to an exact size for banners and posts, shrink under a file size. |
| Lock Files | Password-protect any file with AES-256-GCM and Argon2id, including a self-opening HTML file. |
| Passwords | Strong passwords and passphrases, and a strength check. |
| QR | Make QR codes and see where a QR code really leads before you open it. |

**What can this app do?** on the first screen explains every tool, step by step.

AI detection reads **signals, not proof**: markers can be removed or faked, signatures are read but not verified, and invisible watermarks (such as Google's SynthID) can't be detected.

## Build it yourself

You need Go 1.24 or newer and Python 3.

```
cd web-app
sh ./build.sh
```

This makes two things:

- `web-app/app/`: the installable web app (what is published on GitHub Pages). Serve it from any static host, or locally with `python3 -m http.server -d web-app/app`.
- `web-app/JoziSec Cloak.html`: the whole app in one file that opens straight from disk.

The file-reading engine is written in Go (`web-app/*.go`) and compiled to WebAssembly. The page itself is plain HTML, CSS and JavaScript with no framework and no build step beyond `build.sh`.

When publishing an update, raise `VERSION` at the top of `web-app/sw.js` so installed copies refresh. Tell people what changed too: put an entry on top of `NEWS` in `web-app/tools.js`, with the next `id`. It opens once after the update, and only for people who already had the app. Skip it for small fixes nobody would notice. If you change the app icons, give the files new names, because browsers only fetch an installed app's icon again when its file name changes.

## Tests

Browser tests drive both builds with Playwright. See [tests/README.md](tests/README.md).

```
sh tests/run_all.sh
```

## Support the project

The app is free, with no ads and no tracking. If it helped you, a donation keeps it going: the addresses are in the app's footer.

## Licence

JoziSec Cloak is free software under the **GNU General Public License v3.0 or later** (see [LICENSE](LICENSE)). You may use, study, share and change it; if you share a changed version, you must share its source under the same licence.

It includes third-party libraries and fonts under their own licences (MIT, Apache-2.0, ISC, LGPL-3.0, SIL OFL 1.1, CC BY 3.0 US). They are listed in [web-app/vendor/README.md](web-app/vendor/README.md).

Security problems: please see [SECURITY.md](SECURITY.md). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md).
