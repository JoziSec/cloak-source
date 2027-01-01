# JoziSec Cloak

<img src="cloak-icon-512.png" alt="JoziSec Cloak logo" width="128">

**A private toolkit for your files. Check photos, GIFs, videos, music and documents for AI-generation markers and hidden personal data and save a clean copy, plus redact, document scanner, PDF, lock, convert, QR and password tools. Runs entirely on your device, works offline, and never uploads your files.**

Works on phones and computers. Install it from the website link and it gets its own icon and window, with no app store and no account.

**Open the app: https://jozisec.github.io/cloak/**

### What you can do with it

- **Check if a photo, video or song is AI-generated:** AI labels, Content Credentials (C2PA) and known AI tools such as Midjourney, DALL·E, Sora, Suno and Udio
- **Remove metadata:** strip GPS location and EXIF data from photos, and hidden data from videos, audio (MP3, M4A, WAV), PDFs, Word, Excel and PowerPoint files, and GIFs
- **Redact photos:** blur, pixelate or black out faces, number plates, addresses and text, with boxes, ovals or freehand shapes
- **Black out a PDF:** search for a name or number, or draw boxes, and save a copy where the covered text is really gone (for bank statements, payslips and contracts), several PDFs at a time if you like, and leave out pages you don't want to share
- **Scan documents:** photograph pages with your phone and get a straight, clean PDF or JPG, like a scanner
- **PDF tools:** merge, split, reorder and rotate pages, sign a PDF, add text or the date, turn photos into a PDF, shrink a PDF
- **Encrypt files:** password-protect any file with AES-256, including a self-opening file you can send to anyone
- **Convert images:** HEIC to JPG, PNG or WebP, resize photos or set an exact size for banners and posts, compress an image under a chosen file size
- **QR codes:** make QR codes for links, Wi-Fi, contacts and crypto, and check where a QR code really leads before opening it
- **Passwords:** generate strong passwords and passphrases, and check how strong a password is

New here? **What can this app do?** on the first screen explains every tool, step by step.

All of it runs offline, in your browser, on your own device. No sign-up, no uploads, free.

---

## What it does

### AI detection
For every file it lists what the file says about where it came from:

- **AI-generation labels** (such as the IPTC "made by generative AI" tag), AI image-generator settings (prompt, seed, workflow), and mentions of known AI image, video and music tools (Midjourney, DALL·E, Sora, Suno, Udio, ElevenLabs and many more)
- **Content Credentials (C2PA):** who signed the file, which tool made or edited it, and each recorded edit step, including the original file it was made from
- **Camera details:** make, model, lens and GPS, as phones and cameras record them
- **Editing software:** Photoshop, Lightroom, GIMP, CapCut, Audition, Audacity and similar, plus FFmpeg re-encoding

These are **signals, not proof**. Markers can be removed or faked, signatures are read but not verified, and invisible watermarks such as Google's SynthID cannot be detected.

### Cleaning
Saves a **clean copy** (your original is never changed) without:

| File type | What's removed |
|---|---|
| Photos: JPG, PNG, WebP, GIF, HEIC, AVIF | GPS location, camera and serial numbers, owner and author names, dates, EXIF, XMP, IPTC, Content Credentials, AI tags, thumbnails, motion-photo clips and gain maps |
| Videos: MP4, MOV | Location, device, dates, vendor data, and subtitle or telemetry tracks where drones and action cameras store GPS |
| Music: MP3 | Song tags (ID3v1/v2, APE, Lyrics3): artist, album, comments, lyrics, cover art (which can carry its own camera data), ratings with email addresses, private data, XMP and Content Credentials |
| Audio: M4A | Title, artist, comments, recording date, GPS location and cover art, as phones and voice-memo apps store them |
| Audio: WAV | Tags (artist, comments, software), Broadcast WAV data (originator, recorder reference or serial, recording date), recorder notes (iXML), XMP, ID3 and Content Credentials. The sound and the file size stay exactly the same |
| PDF | Author, creator, producer, dates, XMP and Content Credentials, including copies left by earlier saves |
| Word: DOCX | Author, last editor, company, editing time, template path, comments, tracked changes (accepted), Content Credentials, and metadata in pasted photos |
| Excel: XLSX | Author, last editor, company, the folder it was saved in, comment authors and their email addresses, printer name, custom properties, Content Credentials, and metadata in pasted photos. Hidden sheets and links to other files are pointed out (kept, so nothing breaks) |
| PowerPoint: PPTX | Author, last editor, company, comment authors and their email addresses, printer name, custom properties, Content Credentials, and metadata in pasted photos. Speaker notes are pointed out (kept) |

Pictures, video and audio are copied exactly, never re-compressed; photos stay the right way up and GIFs keep their animation.

It does **not** change anything visible: faces, text, names, signatures and watermarks stay as they are. Use **Redact** for that.

### More tools (on the home screen)

| Tool | What it does |
|---|---|
| **Redact** | Black out, pixelate or blur parts of a photo (faces, number plates, addresses, screen details) with a rectangle, square, oval, circle or a freehand shape you draw. Shapes can be moved, resized or changed after drawing. The covered area is permanently replaced, and the saved photo has no hidden data. In a PDF: find words, long numbers, phone numbers and emails, or draw boxes. Every page of the new PDF is a picture, so nothing is left underneath, but its text can't be selected or searched |
| **Doc Scanner** | Take or choose photos of pages. It finds the page edges, straightens each page as if scanned flat, and evens out shadows. Choose colour, enhanced, greyscale or black and white, then save a PDF (A4, Letter or fit) or JPGs. Scans carry no location, camera or date data |
| **PDF** | Merge PDFs, reorder, rotate, delete and extract pages, split into single pages, turn photos into a PDF, sign (draw your signature with a thin, medium or thick pen) or type text such as your name or today's date, in regular or bold, and shrink big scans. A large page preview shows exactly what you added. Saved PDFs carry no author details |
| **Lock Files** | Password-protect any file (AES-256 with Argon2id). Save it as a self-opening file (up to 300 MB) the other person unlocks in their browser without this app, or as a `.locked` file for this app |
| **Convert** | Photos (including iPhone HEIC) to JPG, PNG or WebP, resized, set to an exact size for banners, posts and headers (with presets, crop, fit or stretch), or squeezed under a file size you choose. Several at once, saved as a ZIP |
| **QR** | Make QR codes for links, Wi-Fi, contacts, email, phone, text and crypto. Read a QR code from a photo or the camera and see where it really leads, with warnings for common tricks |
| **Passwords** | Random passwords and easy-to-say passphrases, and a strength check. Nothing you type is sent or saved |

Shrinking a PDF turns its pages into pictures, so text can't be selected afterwards. PDFs that need a password to open must have it removed first. PDFs that open freely but forbid editing can be used, and the saved copy doesn't keep those restrictions. A locked file can't be opened without its password: there is no way to recover it. The self-opening locked file works on computers and Android; on iPhone, send the `.locked` file and open it with this app.

---

## Privacy

- Everything happens **inside the app on your device**. Files are never uploaded, and nothing is collected or stored.
- After the first visit it works **offline**.
- The app makes **no network connections** of its own. Its security policy blocks them, and its fonts, engine and tools are all part of the app.

---

## Install

Open the website link, then:

| Device | How |
|---|---|
| **PC** (Chrome, Edge, Brave) | Click the install icon in the address bar. Then you can also right-click a file → **Open with → JoziSec Cloak** |
| **Android** (Chrome, Brave, Edge, Samsung Internet) | Menu → **Install app** / **Add to Home screen**. Also appears in the **Share** menu |
| **iPhone / iPad** (Safari) | Share → **Add to Home Screen** |

**Saving:** *Save to…* lets you choose the folder (Chrome and Edge; in Brave enable `brave://flags` → *File System Access API*). Where the browser can't choose a folder, the file goes to your Downloads folder. *Share* (phones) sends the clean file to another app.

**Needs:** an up-to-date browser (Safari on iOS 16.4+, or a current Chrome, Edge, Brave, Firefox or Samsung Internet). Very large videos may be too big for a phone's memory; clean those on a computer.

---

## Support this project

JoziSec Cloak is free and private. If it helped you, donations are welcome:

| Coin | Network | Address |
|---|---|---|
| **Bitcoin (BTC)** | Bitcoin | `bc1qygkv9fgf2g9s09nqykhxy8vej7akxgv74z4fa8` |
| **Ethereum (ETH)** | Ethereum (also USDC/USDT on Ethereum) | `0xed11514d7ad8f51398bde5f435a8b89b01aaf1f9` |
| **Solana (SOL)** | Solana | `5RBtxPPoEU1ocseyDfqSNaoAUZjx5L5JdV4eNw7Hb81C` |

Send only the coin shown, on the network shown. The same addresses, with QR codes, are under **Donate** in the app.

---

## Files in this repository

| File | Purpose |
|---|---|
| `index.html` | The app: interface, built-in fonts, the tools and the cleaning engine (compiled to WebAssembly) |
| `vendor/` | Open-source components the PDF, iPhone-photo, QR and password tools load when used, with their licences in `vendor/licenses/` |
| `sw.js` | Offline support (keeps the app and its tools on the device) and the Android share target |
| `manifest.webmanifest` | App name, icons and install settings |
| `*.png` | App icons |
| `LICENSE` | The GNU General Public License v3.0 that the app is released under |

## Source code and licence

JoziSec Cloak is free software under the GNU General Public License v3.0 or later. The full source code, build steps and tests are at https://github.com/jozisec/cloak-source.

## Credits

- Fonts: **Orbitron**, **Exo 2** and **Share Tech Mono**, used under the SIL Open Font License 1.1.
- Cleaning engine written in Go and compiled to WebAssembly.
- QR codes: QR Code Generator for JavaScript by Kazuhiko Arase (MIT) and jsQR (Apache-2.0).
- PDF: pdf-lib (MIT), PDF.js by Mozilla (Apache-2.0) and QPDF (Apache-2.0, via qpdf-wasm, ISC).
- iPhone photos: libheif via libheif-js (LGPL-3.0, shipped unmodified as its own file).
- Passwords: zxcvbn by Dropbox (MIT) and the EFF Large Wordlist (CC BY 3.0 US).
- Full list and licence texts: `vendor/README.md` and `vendor/licenses/`.

## Disclaimer

Provided as is, without warranty. No tool can guarantee that every trace of metadata has been found or removed, and the AI check reports signals, not verdicts. Check important files yourself before sharing them.
