# Third-party code built into the app

All of these run inside the page on the user's device. None of them is fetched from the internet.

| File | Library | Licence | Used for |
|---|---|---|---|
| `qrcode.js` | QR Code Generator for JavaScript 2.0.4, Kazuhiko Arase | MIT (notice in the file) | Making QR codes |
| `jsQR.js` | jsQR 1.4.0, Cosmo Wolfe | Apache-2.0 (`licenses/jsqr-LICENSE.txt`) | Reading QR codes from photos and the camera |
| `pdf-lib.min.js` | pdf-lib 1.17.1, Andrew Dillon | MIT (`licenses/pdf-lib-LICENSE.txt`) | Merging, splitting, rotating, signing and building PDFs |
| `pdf.min.js`, `pdf.worker.min.js` (ES modules) | PDF.js 6.5.438 (legacy build), Mozilla | Apache-2.0 (`licenses/pdfjs-dist-LICENSE.txt`) | PDF page previews and shrinking |
| `libheif-bundle.js` | libheif-js 1.23.7 (libheif compiled to WebAssembly), struktur AG / catdad | LGPL-3.0 (`licenses/libheif-LGPL-3.0.txt`, which builds on `licenses/GPL-3.0.txt`; `licenses/libheif-js-LICENSE.txt`) | Reading HEIC/HEIF photos in browsers that can't |
| `qpdf.js` | QPDF (Jay Berkenbilt, Apache-2.0, `licenses/qpdf-Apache-2.0.txt`) compiled to WebAssembly by @neslinesli93/qpdf-wasm 0.3.1 (ISC, `licenses/qpdf-wasm-LICENSE.txt`); the .wasm is included in the file as base64 | Opening PDFs that have editing restrictions but no open password |
| `zxcvbn.js` | zxcvbn 4.4.2, Dropbox | MIT (`licenses/zxcvbn-LICENSE.txt`) | Password strength estimates |
| `eff-words.js` | EFF Large Wordlist, Electronic Frontier Foundation | CC BY 3.0 US | Passphrase words |

libheif is LGPL-3.0: it is shipped as its own unmodified file (`libheif-bundle.js`), so it can be replaced with
another build. Its source code is at https://github.com/strukturag/libheif and https://github.com/catdad-experiments/libheif-js.

## Fonts

Built into the page from `web-app/fonts/`, under the SIL Open Font License 1.1 (licence texts next to the font files):
Exo 2 (the Exo 2 Project Authors), Orbitron (the Orbitron Project Authors) and Share Tech Mono (Carrois Type Design, Ralph du Carrois).

## Wordlist

The passphrase words are the EFF Large Wordlist by the Electronic Frontier Foundation, used under CC BY 3.0 US
(https://creativecommons.org/licenses/by/3.0/us/). Source: https://www.eff.org/dice
