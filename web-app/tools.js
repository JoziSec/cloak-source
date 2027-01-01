// tools.js — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

// ===================== Toolkit: tabs, shared helpers and the six tools =====================
// Runs inside the main script block, so it shares $, esc, size, extOf, E, MemFS, canPick, canShareFiles, MIME, writeWithPicker.

// ---------- home screen and navigation ----------
// The app opens on a home screen with a grid of tools. Each tool is its own view (#clean, #pdf …);
// the phone's back gesture and the ‹ ALL TOOLS button both return to the home screen.
const TABS = [["clean", "SCAN & CLEAN"], ["redact", "REDACT"], ["pdf", "PDF TOOLS"], ["scanner", "DOC SCANNER"], ["lock", "LOCK FILES"], ["convert", "CONVERT"], ["qr", "QR CODES"], ["pass", "PASSWORDS"]];
const TITLE = { ...Object.fromEntries(TABS), help: "WHAT CAN THIS APP DO?" };
let tab = "home";
const TOOL_INIT = {}, TOOL_DROP = {}, inited = {};
function go(t, how) {   // how: "push" (adds a step to Back), "replace", or nothing (just show it)
  if (t !== "home" && !TITLE[t]) t = "home";
  const was = tab; tab = t;
  document.querySelectorAll("[data-tab]").forEach((el) => (el.hidden = el.dataset.tab !== t));
  document.body.classList.toggle("in-tool", t !== "home");
  $("#toolbar").hidden = t === "home";
  $("#tool-title").textContent = TITLE[t] || "";
  const url = t === "home" ? location.pathname + location.search : "#" + t;
  if (how === "push" && t !== was) history.pushState({ np: t, fromHome: was === "home" }, "", url);
  else if (how === "replace") history.replaceState({ np: t }, "", url);
  if (t !== was) scrollTo(0, 0);
  if (!inited[t] && TOOL_INIT[t]) { inited[t] = true; try { TOOL_INIT[t](); } catch (e) { console.error(e); } }
  if (t !== "qr" && typeof stopCam === "function") stopCam();
  if (t !== "scanner" && typeof stopScanCam === "function") stopScanCam();
}
const fromURL = () => {
  // Back while a pop-up (signing, page preview, donate…) is open: close it along with leaving the tool
  document.querySelectorAll("dialog[open]").forEach((d) => { try { d.close(); } catch (e) { d.removeAttribute("open"); } });
  go(location.hash.slice(1) || "home");
};
addEventListener("popstate", fromURL);
addEventListener("hashchange", fromURL);
$("#home-btn").onclick = () => {
  // came here from the home screen: step back (so Back doesn't bounce between them); otherwise go home
  if (history.state && history.state.fromHome) history.back(); else go("home", "replace");
};
for (const w of ["#tiles", "#to-help", "#t-help"]) $(w).addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) { e.preventDefault(); go(b.dataset.go, "push"); } });

// Install button on the home screen (only where the browser offers it; hidden once installed)
(function install() {
  const wrap = $("#install"); if (!wrap) return;
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  document.body.classList.toggle("installed", standalone);
  if (standalone) return;
  let ask = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; wrap.hidden = false; $("#ios-hint").hidden = true; });
  addEventListener("appinstalled", () => { wrap.hidden = true; ask = null; });
  $("#install-btn").onclick = async () => { if (!ask) return; ask.prompt(); try { await ask.userChoice; } catch (e) {} ask = null; wrap.hidden = true; };
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) $("#ios-hint").hidden = false;
})();

// ---------- what's new ----------
// Opens once after an update, only for people who already had the app. "What's new" at the bottom opens it any time.
// For an update or fix people would notice: put an entry on top with the next number. Small fixes get no entry, so nothing opens.
const NEWS = [
  { id: 5, v: "0.2.4", items: [["Redact: remove pages", "Tap REMOVE PAGE under any page you don't want to share. The new PDF is saved without it, and you can put it back before you save.", "redact"]] },
  { id: 4, v: "0.2.4", items: [["Redact several PDFs at once", "Open all your bank statements together and search them in one go. Each file is saved as its own new PDF, or all of them in one .zip.", "redact"]] },
  { id: 3, v: "0.2.4", items: [["Redact: no more drawing by accident", "Photos and PDF pages now open in their own full-screen editor when you tap them, so scrolling past one never draws on it. Use two fingers to zoom in.", "redact"]] },
  { id: 2, v: "0.2.4", items: [["Black out parts of a PDF", "Redact now opens PDFs too. Search for a name or number, or draw boxes, to hide it in a bank statement, payslip or contract. The covered text is really removed, and the new file is checked before you save it.", "redact"]] },
  { id: 1, v: "0.2.3", items: [["What can this app do?", "A page on the first screen explains every tool, step by step.", "help"]] },
];
(function news() {
  const d = $("#newsdlg"), shut = () => (d.close ? d.close() : d.removeAttribute("open"));
  const show = (list) => {
    $("#newsl").innerHTML = list.map((n, i) => (i && list[i - 1].v === n.v ? "" : `<h3>Version ${esc(n.v)}</h3>`) + n.items.map(([t, text, to]) => `<div class="nw"><b>${esc(t)}</b><p>${esc(text)}</p>${to ? `<button class="ghost" type="button" data-to="${esc(to)}">SHOW ME</button>` : ""}</div>`).join("")).join("");
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
  };
  $("#newsgo").onclick = () => show(NEWS.slice(0, 10)); $("#newsx").onclick = $("#newsok").onclick = shut;
  d.addEventListener("click", (e) => { if (e.target === d) shut(); const b = e.target.closest("[data-to]"); if (b) { shut(); go(b.dataset.to, "push"); } });
  // A page that is already run by the offline worker means the app was here before this visit.
  const sw = location.protocol !== "file:" && navigator.serviceWorker, had = !!(sw && sw.controller); if (!sw || /[?&]shared=/.test(location.search)) return;
  let seen = 0, kept = false; try { seen = +localStorage.getItem("np-news") || 0; if (seen >= NEWS[0].id) return; localStorage.setItem("np-news", NEWS[0].id); kept = +localStorage.getItem("np-news") === NEWS[0].id; } catch (e) {}   // noted before it opens, so it can't keep coming back
  if (had && kept) setTimeout(() => { if (!document.querySelector("dialog[open]")) show(NEWS.filter((n) => n.id > (seen || 1))); }, 700);
})();

// ---------- third-party code, loaded only when a tool needs it ----------
const VENDOR = { pdflib: "vendor/pdf-lib.min.js", pdfjs: "vendor/pdf.min.js", pdfworker: "vendor/pdf.worker.min.js", heif: "vendor/libheif-bundle.js", jsqr: "vendor/jsQR.js", qpdf: "vendor/qpdf.js", zxcvbn: "vendor/zxcvbn.js", words: "vendor/eff-words.js" };
const vendorURLs = {};
async function vendorURL(k) {
  if (vendorURLs[k]) return vendorURLs[k];
  const emb = window.VEMBED && window.VEMBED[k];
  if (emb) { // single-file edition: code is built into the page, compressed
    const bin = Uint8Array.from(atob(emb), (c) => c.charCodeAt(0));
    const text = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    return (vendorURLs[k] = URL.createObjectURL(new Blob([text], { type: "text/javascript" })));
  }
  return (vendorURLs[k] = new URL(VENDOR[k], location.href).href);
}
const loaded = {};
function loadScript(k) {
  return loaded[k] || (loaded[k] = vendorURL(k).then((src) => new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Couldn't load a component (" + k + ")."));
    document.head.appendChild(s);
  })));
}
let _pdfjs = null;
async function pdfjs() {
  if (_pdfjs) return _pdfjs;
  const m = await import(await vendorURL("pdfjs"));
  m.GlobalWorkerOptions.workerSrc = await vendorURL("pdfworker");
  return (_pdfjs = m);
}
let _heif = null;
async function heif() { if (!_heif) { await loadScript("heif"); _heif = window.libheif(); } return _heif; }
// PDFs with only "restrictions" protection (they open without a password but forbid editing) are
// encrypted, which pdf-lib can't read. qpdf removes that encryption; it can't open a PDF that needs a password.
let qpdfWasmURL = null;
async function unlockRestricted(bytes) {
  await loadScript("qpdf");
  if (!qpdfWasmURL) {
    const b = atob(self.QPDF_WASM_B64), bin = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) bin[i] = b.charCodeAt(i);
    qpdfWasmURL = URL.createObjectURL(new Blob([bin], { type: "application/wasm" }));
  }
  const q = await self.QPDFFactory({ locateFile: () => qpdfWasmURL, noInitialRun: true, print() {}, printErr() {} });
  q.FS.writeFile("/in.pdf", bytes);
  try { q.callMain(["--decrypt", "--password=", "/in.pdf", "/out.pdf"]); } catch (e) {}
  let out = null; try { out = q.FS.readFile("/out.pdf"); } catch (e) {}
  if (!out || !out.length) throw new Error("This PDF is protected and can't be changed here.");
  return out;
}
// The interface is scaled up on big screens (body zoom); window sizes are in unscaled pixels.
const ZOOM = () => parseFloat(getComputedStyle(document.body).zoom) || 1;
function engineReady() { return new Promise((r) => { const t = () => (E ? r(E) : setTimeout(t, 100)); t(); }); }

// ---------- shared helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const baseName = (n) => (n || "file").replace(/\.[^.]+$/, "") || "file";
const isHeic = (f) => /\.(heic|heif)$/i.test(f.name || "") || /heic|heif/i.test(f.type || "");
function canvasBlob(cv, type, q) { return new Promise((r) => cv.toBlob(r, type, q)); }
function fmtBytes(n) { return size(n); }

// Decode any photo (including HEIC) to a canvas, upright.
async function decodeToCanvas(file) {
  let bmp = null;
  if (!isHeic(file) || /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent)) {
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { bmp = null; }
  }
  if (bmp) {
    const cv = document.createElement("canvas"); cv.width = bmp.width; cv.height = bmp.height;
    cv.getContext("2d").drawImage(bmp, 0, 0); bmp.close && bmp.close(); return cv;
  }
  if (!isHeic(file)) {
    // last try with an <img> (some formats decode there but not via createImageBitmap)
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const cv = document.createElement("canvas"); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      cv.getContext("2d").drawImage(img, 0, 0); return cv;
    } catch (e) { throw new Error("This browser can't open this image type."); } finally { URL.revokeObjectURL(url); }
  }
  const lib = await heif();
  const imgs = new lib.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()));
  if (!imgs || !imgs.length) throw new Error("Couldn't read this HEIC photo.");
  const im = imgs[0], w = im.get_width(), h = im.get_height();
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d"), id = ctx.createImageData(w, h);
  await new Promise((res, rej) => im.display(id, (d) => (d ? res() : rej(new Error("Couldn't read this HEIC photo.")))));
  ctx.putImageData(id, 0, 0);
  for (const x of imgs) x.free && x.free();
  return cv;
}

// Save bar: SAVE TO… where the browser can pick a folder, otherwise SAVE (to Downloads) · SHARE (phones).
// If SAVE TO… fails for a reason other than cancelling, the file goes to Downloads instead.
function download(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}
function saveBar(mount, blob, name, note) {
  mount.innerHTML = "";
  const wrap = document.createElement("div"); wrap.className = "tbar";
  const msg = document.createElement("span"); msg.className = "hint";
  const add = (label, cls, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = label; b.onclick = fn; wrap.appendChild(b); return b; };
  if (canPick) add("SAVE TO…", "primary", async () => {
    try { msg.textContent = "Saved as " + (await writeWithPicker(name, blob)) + "."; }
    catch (e) { if (!e || e.name !== "AbortError") { download(blob, name); msg.textContent = "Couldn't save there, so it was saved to Downloads as " + name + "."; } }
  });
  else add("SAVE", "primary", () => { download(blob, name); msg.textContent = "Saved to Downloads as " + name + "."; });
  if (canShareFiles) {
    const f = new File([blob], name, { type: blob.type || "application/octet-stream" });
    try { if (navigator.canShare({ files: [f] })) add("SHARE", "ghost", async () => { try { await navigator.share({ files: [f] }); } catch (e) {} }); } catch (e) {}
  }
  wrap.appendChild(msg); if (note) { const p = document.createElement("p"); p.className = "hint"; p.textContent = note; mount.appendChild(p); }
  mount.appendChild(wrap);
}
// ZIP several blobs using the built-in engine.
async function makeZip(entries) {
  const eng = await engineReady(), id = Date.now() + "_" + Math.random().toString(36).slice(2), list = [];
  for (let i = 0; i < entries.length; i++) { const p = `/out/z${id}_${i}`; MemFS.putBytes(p, new Uint8Array(await entries[i].blob.arrayBuffer())); list.push([p, entries[i].name]); }
  await eng.zip(`/out/z${id}.zip`, JSON.stringify(list));
  const out = new Blob([MemFS.get(`/out/z${id}.zip`).slice()], { type: "application/zip" });
  for (const [p] of list) MemFS.remove(p); MemFS.remove(`/out/z${id}.zip`);
  return out;
}
function uniqueNames(names) { const seen = {}; return names.map((n) => { if (!seen[n]) { seen[n] = 1; return n; } const b = baseName(n), e = n.slice(b.length); return `${b}_${++seen[n]}${e}`; }); }
function wireDrop(el, fn) {
  ["dragenter", "dragover"].forEach((t) => el.addEventListener(t, (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); el.classList.add("over"); } }));
  ["dragleave", "drop"].forEach((t) => el.addEventListener(t, () => el.classList.remove("over")));
  return fn;
}
function segPick(seg, attr, cb) { seg.addEventListener("click", (e) => { const b = e.target.closest(`[data-${attr}]`); if (!b) return; seg.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); cb(b.dataset[attr]); }); }

// ---------- full-screen editors ----------
// An editor is a step of its own for the Back button: Back closes it and stays in the tool.
function openEditor(d) { if (d.open) return; d.showModal(); history.pushState({ ...(history.state || {}), np: tab, editor: 1, fromHome: false }, ""); }
function wireEditor(d, done, closed) { done.onclick = () => d.close(); d.addEventListener("close", () => { if (history.state && history.state.editor) history.back(); closed(); }); }
// Two fingers zoom and move the picture, in any mode. get() gives the zoom, set(zoom, finished) uses it.
function pinchZoom(stage, cv, get, set, start) {
  let g = null; const mid = (t) => { const b = stage.getBoundingClientRect(), q = b.width / Math.max(1, stage.offsetWidth); return [((t[0].clientX + t[1].clientX) / 2 - b.left) / q, ((t[0].clientY + t[1].clientY) / 2 - b.top) / q]; }, far = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
  stage.addEventListener("touchstart", (e) => { if (e.touches.length !== 2) return; start(); const m = mid(e.touches); g = { d: far(e.touches), z: get(), x: (stage.scrollLeft + m[0]) / Math.max(1, cv.offsetWidth), y: (stage.scrollTop + m[1]) / Math.max(1, cv.offsetHeight) }; }, { passive: true });
  stage.addEventListener("touchmove", (e) => { if (!g || e.touches.length !== 2) return; e.preventDefault(); set(Math.max(1, Math.min(5, g.z * far(e.touches) / g.d)), false); const m = mid(e.touches); stage.scrollLeft = g.x * cv.offsetWidth - m[0]; stage.scrollTop = g.y * cv.offsetHeight - m[1]; }, { passive: false });
  const end = (e) => { if (g && e.touches.length < 2) { g = null; set(get(), true); } }; stage.addEventListener("touchend", end); stage.addEventListener("touchcancel", end);
}
// Zoom with a button: the middle of what you see stays in the middle.
function zoomMiddle(stage, cv, change) { const x = (stage.scrollLeft + stage.clientWidth / 2) / Math.max(1, cv.offsetWidth), y = (stage.scrollTop + stage.clientHeight / 2) / Math.max(1, cv.offsetHeight); change(); stage.scrollLeft = x * cv.offsetWidth - stage.clientWidth / 2; stage.scrollTop = y * cv.offsetHeight - stage.clientHeight / 2; }

// ===================== REDACT =====================
TOOL_INIT.redact = () => {
  // Two canvases: "ocv" holds the real result (photo + effects, what gets saved);
  // "cv" is what you see: the result plus the selection outline and handles, which are never saved.
  const cv = $("#rd-canvas"), ctx = cv.getContext("2d"), ocv = document.createElement("canvas"), octx = ocv.getContext("2d");
  const ed = $("#rd-ed"), stage = $("#rd-stage"), view = $("#rd-view"); let zoom = 1;
  let src = null, rects = [], mode = "black", shape = "rect", sel = -1, act = null, name = "photo.jpg", outType = "image/jpeg";
  const outFor = (n) => { const e = extOf(n); return e === "png" ? "image/png" : e === "webp" ? "image/webp" : "image/jpeg"; };
  const round = (sh) => sh === "oval" || sh === "circle", even = (sh) => sh === "square" || sh === "circle";
  const setSeg = (seg, attr, v) => seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset[attr] === v));
  segPick($("#rd-mode"), "mode", (m) => { mode = m; if (sel >= 0) { rects[sel].mode = m; render(); } });
  segPick($("#rd-shape"), "shape", (sh) => {
    shape = sh;
    if (sel >= 0) { const r = rects[sel]; if (sh === "free" && !r.pts) { render(); return; } r.shape = sh; if (even(sh)) { const z = Math.max(r.w, r.h), cx = r.x + r.w / 2, cy = r.y + r.h / 2; r.w = r.h = z; r.x = cx - z / 2; r.y = cy - z / 2; } render(); }
  });
  // Freehand shapes keep their outline as points relative to their box (0–1), so moving and resizing the box moves and stretches the drawing.
  function outline(c, r) {
    c.beginPath();
    if (r.shape === "free" && r.pts) { r.pts.forEach(([u, v], i) => (i ? c.lineTo(r.x + u * r.w, r.y + v * r.h) : c.moveTo(r.x + u * r.w, r.y + v * r.h))); c.closePath(); }
    else if (r.shape === "drawing") { r.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); }
    else if (round(r.shape)) c.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); else c.rect(r.x, r.y, r.w, r.h);
  }
  function select(i) { sel = i; $("#rd-del").disabled = sel < 0; if (sel >= 0) { setSeg($("#rd-mode"), "mode", rects[sel].mode); setSeg($("#rd-shape"), "shape", rects[sel].shape); mode = rects[sel].mode; shape = rects[sel].shape; } }
  $("#rd-pick").onclick = () => $("#rd-file").click();
  $("#rd-file").onchange = (e) => { if (e.target.files[0]) open(e.target.files[0]); e.target.value = ""; };
  $("#rd-new").onclick = () => { src = null; rects = []; select(-1); $("#rd-work").hidden = true; $("#rd-empty").hidden = false; };
  $("#rd-undo").onclick = () => { rects.pop(); select(-1); render(); };
  $("#rd-clear").onclick = () => { rects = []; select(-1); render(); };
  $("#rd-del").onclick = () => { if (sel >= 0) { rects.splice(sel, 1); select(-1); render(); } };
  addEventListener("keydown", (e) => {
    if (tab !== "redact" || sel < 0 || /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); $("#rd-del").click(); }
    if (e.key === "Escape") { e.preventDefault(); select(-1); render(); }   // once more closes the editor
  });
  TOOL_DROP.redact = (files) => { const d = files.filter((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name)); if (d.length) { $("#rd-new").click(); redactPdf.add(d); return; } const f = files.find((x) => /^image\//.test(x.type) || isHeic(x)); if (f) { redactPdf.close(); open(f); } };
  wireDrop($("#t-redact"));
  async function open(file) {
    $("#rd-info").textContent = "Opening…";
    try { src = await decodeToCanvas(file); } catch (e) { $("#rd-info").textContent = e.message; $("#rd-work").hidden = false; return; }
    name = file.name || "photo.jpg"; outType = outFor(name); rects = []; select(-1);
    cv.width = ocv.width = src.width; cv.height = ocv.height = src.height;
    $("#rd-empty").hidden = true; $("#rd-work").hidden = false; preview(); showTop($("#rd-work")); edit();
  }
  // In the editor the whole photo fits on the screen; zoom in for small things.
  function fit() { if (!src || !ed.open) return; cv.style.width = Math.max(20, Math.floor(Math.min(stage.clientWidth / cv.width, stage.clientHeight / cv.height) * cv.width * zoom)) + "px"; $("#rd-out").disabled = zoom <= 1; $("#rd-in").disabled = zoom >= 5; }
  function edit() { if (!src) return; zoom = 1; openEditor(ed); fit(); render(); }
  $("#rd-edit").onclick = edit;
  wireEditor(ed, $("#rd-done"), () => { act = null; select(-1); paint(); preview(); });
  pinchZoom(stage, cv, () => zoom, (z) => { zoom = z; fit(); render(); }, () => { act = null; });
  for (const [b, d] of [["#rd-in", 0.5], ["#rd-out", -0.5]]) $(b).onclick = () => zoomMiddle(stage, cv, () => { zoom = Math.max(1, Math.min(5, zoom + d)); fit(); render(); });
  function preview() { octx.drawImage(src, 0, 0); rects.forEach(effect); const k = Math.min(1, 1400 / Math.max(ocv.width, ocv.height)); view.width = Math.round(ocv.width * k); view.height = Math.round(ocv.height * k); view.getContext("2d").drawImage(ocv, 0, 0, view.width, view.height); refreshSave(); }
  addEventListener("resize", () => { if (ed.open) { fit(); render(); } });
  function effect(r) {
    const x = Math.max(0, Math.round(r.x)), y = Math.max(0, Math.round(r.y));
    const w = Math.min(ocv.width - x, Math.round(r.x + r.w) - x), h = Math.min(ocv.height - y, Math.round(r.y + r.h) - y);
    if (w < 2 || h < 2) return;
    octx.save(); outline(octx, r); octx.clip(); // only inside the chosen shape
    if (r.mode === "black") { octx.fillStyle = "#000"; octx.fillRect(x, y, w, h); octx.restore(); return; }
    const k = r.mode === "pixel" ? Math.max(8, Math.round(Math.max(w, h) / 12)) : Math.max(4, Math.max(w, h) / 14);
    const tw = Math.max(1, Math.round(w / k)), th = Math.max(1, Math.round(h / k));
    const t = document.createElement("canvas"); t.width = tw; t.height = th;
    const tc = t.getContext("2d"); tc.imageSmoothingEnabled = true; tc.imageSmoothingQuality = "high";
    tc.drawImage(ocv, x, y, w, h, 0, 0, tw, th);
    octx.imageSmoothingEnabled = r.mode === "blur"; if (r.mode === "blur") octx.imageSmoothingQuality = "high";
    octx.drawImage(t, 0, 0, tw, th, x, y, w, h); octx.restore();
  }
  const unit = () => cv.width / Math.max(1, cv.getBoundingClientRect().width); // canvas pixels per screen pixel
  const corners = (r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]];
  let raf = 0;
  function render() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
  function paint() {
    if (!src) return;
    octx.drawImage(src, 0, 0); rects.forEach(effect);
    ctx.drawImage(ocv, 0, 0);
    const u = unit(), lw = 2 * u;
    const dash = (r, col) => { ctx.save(); ctx.lineWidth = lw; ctx.strokeStyle = "rgba(0,0,0,.55)"; outline(ctx, r); ctx.stroke(); ctx.strokeStyle = col; ctx.setLineDash([lw * 4, lw * 3]); outline(ctx, r); ctx.stroke(); ctx.restore(); };
    if (act && act.kind === "new") dash(act.free ? { shape: "drawing", pts: act.pts } : { ...act.r, shape }, "#36e2ff");
    if (sel >= 0 && rects[sel]) {
      const r = rects[sel]; dash(r, "#ff4fd8");
      if (round(r.shape) || r.shape === "free") { ctx.save(); ctx.lineWidth = u; ctx.strokeStyle = "rgba(255,79,216,.6)"; ctx.setLineDash([u * 3, u * 3]); ctx.strokeRect(r.x, r.y, r.w, r.h); ctx.restore(); }
      for (const [hx, hy] of corners(r)) { ctx.beginPath(); ctx.arc(hx, hy, 9 * u, 0, 7); ctx.fillStyle = "#ff4fd8"; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = "#fff"; ctx.stroke(); }
    }
    $("#rd-info").textContent = $("#rd-einfo").textContent = rects.length ? `${rects.length} area${rects.length === 1 ? "" : "s"} hidden · ${cv.width}×${cv.height}` + (sel >= 0 ? " · drag to move, corners to resize" : " · tap a shape to adjust it") : `${cv.width}×${cv.height} · nothing hidden yet`;
  }
  let saveTimer = 0;
  function refreshSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      if (!src) return;
      const blob = await canvasBlob(ocv, outType, 0.92), n = baseName(name) + "_redacted." + (blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg");
      saveBar($("#rd-save"), blob, n);
    }, 150);
  }
  const pt = (e) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * cv.width / b.width, y: (e.clientY - b.top) * cv.height / b.height }; };
  function hit(p) {
    const u = unit();
    if (sel >= 0) { const c = corners(rects[sel]); for (let i = 0; i < 4; i++) if (Math.hypot(p.x - c[i][0], p.y - c[i][1]) < 22 * u) return { kind: "size", i: sel, anchor: c[3 - i] }; }
    for (let i = rects.length - 1; i >= 0; i--) { const r = rects[i], m = 6 * u; if (p.x >= r.x - m && p.x <= r.x + r.w + m && p.y >= r.y - m && p.y <= r.y + r.h + m) return { kind: "move", i }; }
    return null;
  }
  cv.addEventListener("pointerdown", (e) => {
    if (!src || act || !e.isPrimary) return; cv.setPointerCapture(e.pointerId); const p = pt(e), h = hit(p);
    if (h && h.kind === "size") act = { kind: "size", i: h.i, ax: h.anchor[0], ay: h.anchor[1] };
    else if (h) { select(h.i); const r = rects[h.i]; act = { kind: "move", i: h.i, ox: p.x - r.x, oy: p.y - r.y }; }
    else { select(-1); act = { kind: "new", x0: p.x, y0: p.y, r: { x: p.x, y: p.y, w: 0, h: 0 }, free: shape === "free", pts: [[p.x, p.y]] }; }
    render(); e.preventDefault();
  });
  const box = (ax, ay, p, sh) => {
    let dx = p.x - ax, dy = p.y - ay;
    if (even(sh)) { const z = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * z; dy = Math.sign(dy || 1) * z; }
    return { x: Math.min(ax, ax + dx), y: Math.min(ay, ay + dy), w: Math.abs(dx), h: Math.abs(dy) };
  };
  cv.addEventListener("pointermove", (e) => {
    const p = pt(e);
    if (!act) { const h = src && hit(p); cv.style.cursor = !h ? "crosshair" : h.kind === "size" ? "nwse-resize" : "move"; return; }
    if (act.kind === "new" && act.free) { const l = act.pts[act.pts.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) > 2 * unit()) act.pts.push([p.x, p.y]); }
    else if (act.kind === "new") act.r = box(act.x0, act.y0, p, shape);
    else if (act.kind === "move") { const r = rects[act.i]; r.x = Math.min(Math.max(p.x - act.ox, -r.w / 2), cv.width - r.w / 2); r.y = Math.min(Math.max(p.y - act.oy, -r.h / 2), cv.height - r.h / 2); }
    else { const r = rects[act.i], b = box(act.ax, act.ay, p, r.shape); if (b.w > 4 && b.h > 4) Object.assign(r, b); }
    render();
  });
  const end = () => {
    if (!act) return; const a = act; act = null;
    const minSide = 10 * unit(); // a tiny swipe (e.g. trying to scroll) doesn't make a shape
    if (a.kind === "new" && a.free && a.pts.length >= 3) {
      const xs = a.pts.map((q) => q[0]), ys = a.pts.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
      if (w > minSide && h > minSide) { rects.push({ x, y, w, h, mode, shape: "free", pts: a.pts.map(([px, py]) => [(px - x) / w, (py - y) / h]) }); select(rects.length - 1); }
    } else if (a.kind === "new" && !a.free && a.r.w > minSide && a.r.h > minSide) { rects.push({ ...a.r, mode, shape }); select(rects.length - 1); }
    render();
  };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
};

// ===================== REDACT A PDF =====================
// The saved PDF is built from nothing: each page is drawn to a picture with the black boxes on it, and only those
// pictures go into the new file. No text, links, form fields, notes, layers or shared parts of the original are
// copied, because any of them could still hold what was hidden. The new file is then opened again and checked.
// Boxes are kept in points of the page as you see it (upright, scale 1).
const redactPdf = (() => {
  const shut = (d) => { try { const r = d.loadingTask.destroy(); if (r && r.catch) r.catch(() => {}); } catch (e) {} };
  let doc = null, files = [], pages = [], at = 0, sel = -1, tool = "mark", zoom = 1, act = null, past = [], job = 0, quality = "mid", pageCv = null, queue = [], broken = [], busy = false, lastPw = "", drawn = 0, ready = false;
  const cv = $("#rp-canvas"), ctx = cv.getContext("2d"), stage = $("#rp-stage"), ed = $("#rp-ed"), grid = $("#rp-pages");
  const say = (t) => ($("#rp-msg").textContent = t || ""), left = (ps) => ps.filter((p) => !p.out), gone = (ps) => ps.length - left(ps).length, boxed = (ps) => left(ps).reduce((n, p) => n + p.boxes.length, 0), total = () => boxed(pages), plural = (n, w, ws) => `${n} ${n === 1 ? w : ws || w + "s"}`;
  // pages: all pages of all files in one row. Each knows its file (f) and its number in that file (no).
  function close() {
    job++; files.forEach((f) => shut(f.doc)); doc = null; files = []; pages = []; past = []; queue = []; broken = []; busy = false; lastPw = ""; sel = -1; act = null; pageCv = null; zoom = 1; at = 0; grid.innerHTML = "";
    $("#rp-work").hidden = $("#rp-lock").hidden = $("#rp-res").hidden = true; $("#rp-pw").value = $("#rp-q").value = ""; $("#rp-status").textContent = ""; say("");
    if ($("#rd-work").hidden) $("#rd-empty").hidden = false;
  }
  function add(list) { if (!doc) { close(); doc = {}; } queue.push(...list); pump(); }
  const locked = (e) => e && e.name === "PasswordException";
  async function read(file, password) {
    const lib = await pdfjs(), d = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password, isEvalSupported: false, enableXfa: false }).promise, f = { doc: d, name: file.name || "document.pdf", pages: [] };
    try { for (let i = 1; i <= d.numPages; i++) { const v = (await d.getPage(i)).getViewport({ scale: 1 }); f.pages.push({ f, no: i, w: v.width, h: v.height, boxes: [], out: false, text: null }); } } catch (e) { shut(d); throw e; } return f;
  }
  // Opens the waiting files one by one. It stops to ask for a password; a password that worked is tried on the next file first.
  async function pump(typed) {
    if (busy || !doc) return; busy = true; const my = doc;
    while (queue.length) {
      const file = queue[0], t = queue.length > 1 || files.length ? `Opening ${file.name}…` : "Opening…"; if (files.length) say(t); else $("#rp-status").textContent = t;
      let got = null, err = null; for (const pw of typed !== undefined ? [typed] : lastPw ? [undefined, lastPw] : [undefined]) { try { got = await read(file, pw); if (pw) lastPw = pw; break; } catch (e) { err = e; if (!locked(e)) break; } }
      if (doc !== my) { if (got) shut(got.doc); return; }
      if (got) { queue.shift(); files.push(got); pages.push(...got.pages); stale(); }
      else if (locked(err)) { busy = false; $("#rd-empty").hidden = $("#rp-work").hidden = true; $("#rp-lock").hidden = false; $("#rp-pwname").textContent = file.name; $("#rp-cancel").textContent = files.length || queue.length > 1 ? "SKIP THIS FILE" : "CANCEL"; $("#rp-pwmsg").textContent = typed !== undefined ? "That password didn't open this PDF. Try again." : ""; $("#rp-pw").value = ""; $("#rp-pw").focus(); return; }
      else { queue.shift(); broken.push(file.name); }
      typed = undefined;
    }
    busy = false; const bad = broken; broken = []; $("#rp-pw").value = "";
    if (!files.length) { close(); if (bad.length) $("#rp-status").textContent = bad.length > 1 ? "These PDFs couldn't be read. They may be damaged." : "This PDF couldn't be read. It may be damaged."; return; }
    const first = $("#rp-work").hidden; $("#rp-status").textContent = ""; $("#rp-lock").hidden = true; $("#rd-empty").hidden = true; $("#rp-work").hidden = false;
    say(bad.length ? `${bad.join(", ")} couldn't be read and ${bad.length > 1 ? "were" : "was"} left out. The file may be damaged.` : ""); if (first) setTool("mark"); thumbs(); list(); if (first) requestAnimationFrame(() => showTop($("#rp-work")));
  }
  function remove(f) { if (files.length < 2) return close(); shut(f.doc); files = files.filter((x) => x !== f); pages = pages.filter((p) => p.f !== f); at = 0; sel = -1; stale(); say(""); thumbs(); list(); }
  // ---- drawing a page ----
  async function picture(i, scale) {
    const pg = await pages[i].f.doc.getPage(pages[i].no), vp = pg.getViewport({ scale }), c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const x = c.getContext("2d", { willReadFrequently: false }); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise; return c;
  }
  const fit = () => { const p = pages[at]; return Math.min(stage.clientWidth / p.w, stage.clientHeight / p.h); };
  const wide = () => { cv.style.width = Math.max(20, Math.floor(pages[at].w * fit() * zoom)) + "px"; };
  async function show(i) {
    if (!doc || !ed.open) return; const turned = i !== at; at = Math.max(0, Math.min(pages.length - 1, i)); if (turned) sel = -1; act = null; const my = ++drawn, p = pages[at], scale = Math.min(fit() * zoom * (devicePixelRatio || 1) * ZOOM(), Math.sqrt(12e6 / (p.w * p.h))); if (turned) ready = false; bar();
    let c; try { c = await picture(at, scale); } catch (e) { if (my === drawn) $("#rp-einfo").textContent = "This page couldn't be drawn."; return; }
    if (my !== drawn || !doc) return; pageCv = c; cv.width = c.width; cv.height = c.height; wide(); ready = true; paint();
  }
  const edit = (i) => { if (!doc) return; zoom = 1; at = -1; openEditor(ed); setTool("mark"); show(i); };
  // ---- the pages on the tool's own screen: pictures to look at and tap, drawn when they come into view ----
  let eye = null;
  function thumbs() {
    if (eye) eye.disconnect(); const many = files.length > 1;
    grid.innerHTML = files.map((f, n) => (many ? `<div class="rpf" data-f="${n}"><div><b>${esc(f.name)}</b><span></span></div><button type="button" class="ghost" data-rm="${n}" aria-label="Remove ${esc(f.name)}">REMOVE FILE</button></div>` : "") + f.pages.map((p) => `<div class="pg"><button type="button" class="th" aria-label="Open page ${p.no}${many ? " of " + esc(f.name) : ""}"><canvas width="3" height="4"></canvas><span class="zoom">✎ OPEN</span></button><div class="meta2"><span class="n">Page ${p.no}</span><span></span></div><div class="btns"><button type="button" data-out></button></div></div>`).join("")).join("");
    grid.querySelectorAll(".pg").forEach((g, i) => { g._p = pages[i]; pages[i].el = g; }); grid.querySelectorAll(".rpf").forEach((g, i) => (files[i].el = g));
    let line = Promise.resolve(); eye = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { eye.unobserve(e.target); const p = e.target._p; line = line.then(async () => { const i = pages.indexOf(p); if (i < 0) return; try { const t = await picture(i, 320 / p.w); if (pages.includes(p)) { p.small = t; thumb(p); } } catch (x) {} }); } }, { rootMargin: "300px" });
    for (const p of pages) if (!p.small) eye.observe(p.el);
  }
  // A removed page stays here, greyed out, until the PDF is made: it can be put back.
  function drop(p) {
    if (!p.out && left(p.f.pages).length < 2) { say(`A PDF needs at least one page.${files.length > 1 ? " To leave out the whole file, tap REMOVE FILE." : ""}`); $("#rp-msg").scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    keep(); p.out = !p.out; sel = -1; list();
  }
  function thumb(p) {
    const g = p.el; if (!g) return; const n = p.boxes.length; g.classList.toggle("has", !!n && !p.out); g.classList.toggle("out", p.out); g.querySelector(".meta2 span:last-child").textContent = p.out ? "left out" : n ? plural(n, "box", "boxes") : "";
    const o = g.querySelector("[data-out]"); o.textContent = p.out ? "PUT BACK" : "REMOVE PAGE"; o.setAttribute("aria-label", `${p.out ? "Put back" : "Remove"} page ${p.no}${files.length > 1 ? " of " + p.f.name : ""}`); g.querySelector(".th").disabled = p.out;
    if (!p.small) return; const c = g.querySelector("canvas"), x = c.getContext("2d"), s = p.small.width / p.w; c.width = p.small.width; c.height = p.small.height; x.drawImage(p.small, 0, 0); x.fillStyle = "#000"; for (const b of p.boxes) x.fillRect(b.x * s, b.y * s, b.w * s, b.h * s);
  }
  grid.addEventListener("click", (e) => { const r = e.target.closest("[data-rm]"); if (r) return remove(files[+r.dataset.rm]); const g = e.target.closest(".pg"); if (!g) return; if (e.target.closest("[data-out]")) drop(g._p); else if (e.target.closest(".th") && !g._p.out) edit(pages.indexOf(g._p)); });
  const k = () => cv.width / pages[at].w;                                          // canvas pixels per point
  const px = () => pages[at].w / Math.max(1, cv.getBoundingClientRect().width);     // points per screen pixel
  const corners = (b) => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
  function paint() {
    if (!pageCv || !doc || !ed.open || at < 0) return; const s = k(), u = px() * s; ctx.drawImage(pageCv, 0, 0);
    pages[at].boxes.forEach((b, i) => { ctx.fillStyle = i === sel ? "rgba(0,0,0,.55)" : "#000"; ctx.fillRect(b.x * s, b.y * s, b.w * s, b.h * s); });
    const line = (b, col) => { ctx.save(); ctx.lineWidth = 2 * u; ctx.strokeStyle = col; ctx.setLineDash([8 * u, 6 * u]); ctx.strokeRect(b.x * s, b.y * s, b.w * s, b.h * s); ctx.restore(); };
    if (act && act.kind === "new") { ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(act.b.x * s, act.b.y * s, act.b.w * s, act.b.h * s); line(act.b, "#0aa7c4"); }
    if (sel >= 0 && pages[at].boxes[sel]) { const b = pages[at].boxes[sel]; line(b, "#ff4fd8"); for (const [x, y] of corners(b)) { ctx.beginPath(); ctx.arc(x * s, y * s, 8 * u, 0, 7); ctx.fillStyle = "#ff4fd8"; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = "#fff"; ctx.stroke(); } }
    bar();
  }
  function bar() {
    const n = total(), off = gone(pages), on = left(pages).filter((p) => p.boxes.length).length, t = (n ? `${plural(n, "box", "boxes")} on ${plural(on, "page")}.` : "Nothing marked yet.") + (off ? ` ${plural(off, "page")} removed.` : ""); $("#rp-del").disabled = sel < 0; $("#rp-undo").disabled = $("#rp-eundo").disabled = !past.length; $("#rp-clear").disabled = $("#rp-go").disabled = !n && !off;
    const many = files.length > 1;
    $("#rp-info").textContent = `${many ? files.length + " files, " : ""}${plural(pages.length, "page")}. ${t}`; $("#rp-go").textContent = (n || !off ? "BLACK OUT THE PDF" : "MAKE THE NEW PDF") + (many ? "s" : "");
    $("#rp-how").textContent = many ? "You get a separate new PDF for each file you marked or removed pages from. Removed pages are left out. SAVE appears when they are ready." : "You get one new PDF with all the pages in it, except the ones you remove. Mark something or remove a page first, then tap the button. SAVE appears when it is ready.";
    for (const f of files) if (many && f.el) { const m = boxed(f.pages), o = gone(f.pages); f.el.querySelector("span").textContent = `${plural(f.pages.length, "page")}, ${m ? plural(m, "box", "boxes") : "nothing marked yet"}${o ? `, ${o} removed` : ""}`; }
    if (at < 0 || !pages[at]) return;
    $("#rp-prev").disabled = near(-1) < 0; $("#rp-next").disabled = near(1) < 0; $("#rp-out").disabled = zoom <= 1; $("#rp-in").disabled = zoom >= 5;
    const m = pages[at] ? pages[at].boxes.length : 0; const q = pages[at]; $("#rp-et").textContent = `PAGE ${q.no} OF ${q.f.pages.length}${many ? " · " + q.f.name : ""}`; $("#rp-einfo").textContent = sel >= 0 ? "Drag to move it, or pull a corner." : tool === "move" ? "Drag to move around the page." : m ? `${plural(m, "box", "boxes")} on this page. Tap one to change it.` : "Drag over what you want to hide.";
  }
  const near = (d) => { let i = at + d; while (pages[i] && pages[i].out) i += d; return pages[i] ? i : -1; };   // the next page that is not removed
  const list = () => { pages.forEach(thumb); bar(); };
  // ---- changes ----
  const keep = () => { past.push(new Map(pages.map((p) => [p, { out: p.out, boxes: p.boxes.map((b) => ({ ...b })) }]))); if (past.length > 60) past.shift(); stale(); };
  const stale = () => { job++; $("#rp-res").hidden = true; $("#rp-res").innerHTML = ""; };
  function undo() { const s = past.pop(); if (!s) return; stale(); pages.forEach((p) => Object.assign(p, s.get(p) || { out: false, boxes: [] })); if (ed.open && pages[at] && pages[at].out) show(Math.max(near(1), near(-1))); sel = -1; list(); paint(); }
  function setTool(t) { tool = t; $("#rp-tool").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tool === t)); stage.classList.toggle("moving", t === "move"); if (t === "move") { sel = -1; if (doc) paint(); } bar(); }
  const pt = (e) => { const b = cv.getBoundingClientRect(), p = pages[at]; return { x: (e.clientX - b.left) * p.w / b.width, y: (e.clientY - b.top) * p.h / b.height }; };
  const clampBox = (x0, y0, x1, y1) => { const p = pages[at], a = Math.max(0, Math.min(x0, x1)), b = Math.max(0, Math.min(y0, y1)); return { x: a, y: b, w: Math.min(p.w, Math.max(x0, x1)) - a, h: Math.min(p.h, Math.max(y0, y1)) - b }; };
  function hit(p) {
    const u = px(), bs = pages[at].boxes;
    if (sel >= 0 && bs[sel]) { const c = corners(bs[sel]); for (let i = 0; i < 4; i++) if (Math.hypot(p.x - c[i][0], p.y - c[i][1]) < 20 * u) return { kind: "size", i: sel, a: c[3 - i] }; }
    for (let i = bs.length - 1; i >= 0; i--) { const b = bs[i], m = 4 * u; if (p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m) return { kind: "move", i }; }
    return null;
  }
  cv.addEventListener("pointerdown", (e) => {
    if (!ready || tool !== "mark" || act || e.button > 0 || !e.isPrimary) return; cv.setPointerCapture(e.pointerId); const p = pt(e), h = hit(p);
    if (h && h.kind === "size") act = { kind: "size", i: h.i, ax: h.a[0], ay: h.a[1], id: e.pointerId };
    else if (h) { sel = h.i; const b = pages[at].boxes[h.i]; act = { kind: "move", i: h.i, ox: p.x - b.x, oy: p.y - b.y, sx: p.x, sy: p.y, id: e.pointerId }; }
    else { sel = -1; act = { kind: "new", x: p.x, y: p.y, b: { x: p.x, y: p.y, w: 0, h: 0 }, id: e.pointerId }; }
    paint(); e.preventDefault();
  });
  cv.addEventListener("pointermove", (e) => {
    if (!ready || tool !== "mark") return; const p = pt(e);
    if (!act) { const h = hit(p); cv.style.cursor = !h ? "crosshair" : h.kind === "size" ? "nwse-resize" : "move"; return; }
    if (e.pointerId !== act.id) return;
    if (act.kind === "new") act.b = clampBox(act.x, act.y, p.x, p.y);
    else {
      if (!act.saved) { if (act.kind === "move" && Math.hypot(p.x - act.sx, p.y - act.sy) < 3 * px()) return; keep(); act.saved = true; }
      const b = pages[at].boxes[act.i], g = pages[at];
      if (act.kind === "move") { b.x = Math.min(Math.max(0, p.x - act.ox), g.w - b.w); b.y = Math.min(Math.max(0, p.y - act.oy), g.h - b.h); }
      else { const n = clampBox(act.ax, act.ay, p.x, p.y); if (n.w > 2 && n.h > 2) Object.assign(b, n); }
    }
    paint();
  });
  const end = (e) => {
    if (!act || e.pointerId !== act.id) return; const a = act; act = null; const least = 6 * px();
    if (a.kind === "new" && e.type === "pointerup" && a.b.w > least && a.b.h > least) { keep(); pages[at].boxes.push(a.b); sel = pages[at].boxes.length - 1; list(); }
    paint();
  };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  // ---- finding words ----
  // The text of a page as lines of pieces, each letter knowing which piece it came from.
  let mctx = null;
  async function words(i) {
    if (pages[i].text) return pages[i].text; const page = pages[i], pg = await page.f.doc.getPage(page.no), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent(), T = vp.transform, chars = []; let prev = null;
    mctx = mctx || document.createElement("canvas").getContext("2d");
    for (const it of tc.items) {
      if (typeof it.str !== "string") continue;
      const m = it.transform, a = T[0] * m[0] + T[2] * m[1], b = T[1] * m[0] + T[3] * m[1], c = T[0] * m[2] + T[2] * m[3], d = T[1] * m[2] + T[3] * m[3], e = T[0] * m[4] + T[2] * m[5] + T[4], f = T[1] * m[4] + T[3] * m[5] + T[5];
      const len = Math.hypot(a, b) || 1, high = Math.hypot(c, d) || it.height || 10, dir = [a / len, b / len], up = [c / high, d / high], st = tc.styles[it.fontName] || {}, flat = Math.abs(dir[1]) < 0.02 && dir[0] > 0;
      const o = { x: e, y: f, w: it.width, h: high, dir, up, flat, font: `100px ${st.fontFamily || "sans-serif"}`, str: it.str, asc: Math.min(1.1, Math.max(0.75, st.ascent || 0.9)), desc: Math.min(0.4, Math.max(0.2, Math.abs(st.descent || 0.22))) };
      if (prev) {  // a wide gap or another line is not the same number, a small gap is a space
        const dx = (o.x - prev.x) * prev.dir[0] + (o.y - prev.y) * prev.dir[1] - prev.w, dy = Math.abs((o.x - prev.x) * -prev.dir[1] + (o.y - prev.y) * prev.dir[0]), z = Math.max(prev.h, 1);
        if (dy > z * 0.6) chars.push({ c: "\n" }); else if (dx > z * 1.2 || dx < -z * 2) chars.push({ c: "\t" }); else if (dx > z * 0.14) chars.push({ c: " " });
      }
      if (it.str.length) { [...it.str].reduce((n, ch) => { for (const q of ch.normalize("NFKC")) chars.push({ c: q, o, n, z: n + ch.length }); return n + ch.length; }, 0); prev = o; }
      if (it.hasEOL) chars.push({ c: "\n" });
    }
    // Filled-in form fields and typed notes are not part of the page's text, but they are on the page. They are covered whole.
    for (const an of await pg.getAnnotations()) {
      const v = [an.fieldValue, an.subtype === "FreeText" && an.contentsObj && an.contentsObj.str].flat().filter((t) => typeof t === "string" && t.trim() && an.rect).join(" "); if (!v || an.hidden) continue;
      const at2 = (x, y) => [T[0] * x + T[2] * y + T[4], T[1] * x + T[3] * y + T[5]], [x0, y0] = at2(an.rect[0], an.rect[1]), [x1, y1] = at2(an.rect[2], an.rect[3]), o = { rect: { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) } };
      chars.push({ c: "\n" }); for (const q of v.normalize("NFKC")) chars.push({ c: /[\r\n]/.test(q) ? "\n" : q, o, n: 0, z: 0 }); chars.push({ c: "\n" });
    }
    return (page.text = chars);
  }
  const PAT = {
    mail: [/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g, "email address", "email addresses"],
    phone: [/(?<![\d+])(?:\+\d{1,3}[ .-]?(?:\(0\)[ .-]?)?\(?\d{1,3}\)?|\(?0\d{1,3}\)?)(?:[ .-]?\d{3,4}){2}(?!\d)/g, "phone number"],
    long: [/(?<!\d)\d(?:[ -]?\d){7,22}(?!\d)/g, "long number"],
  };
  const isDate = (s) => /^(?:(?:19|20)\d\d[ -]?[01]\d[ -]?[0-3]\d|[0-3]\d[ -]?[01]\d[ -]?(?:19|20)\d\d)$/.test(s);
  // Which stretches of the page match, as [first letter, last letter]
  function matches(chars, what) {
    const out = [];
    if (what.pat) { const t = chars.map((x) => x.c).join(""); for (const m of t.matchAll(PAT[what.pat][0])) if (!(what.pat === "long" && isDate(m[0]))) out.push([m.index, m.index + m[0].length - 1]); return out; }
    // Typed words: capitals and accents don't matter, and for numbers neither do spaces and dashes.
    const plain = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[‐-―−]/g, "-").replace(/[‘’]/g, "'"), num = (what.q.match(/\d/g) || []).length >= 4, skip = num ? /[\s.\-()]/ : /^$/;
    let t = "", map = [], gap = false; chars.forEach((x, i) => { const s = /\s/.test(x.c); if (num ? skip.test(x.c) : s && gap) return; gap = s; for (const q of s ? " " : plain(x.c)) { t += q; map.push(i); } });
    let q = plain(what.q.normalize("NFKC")).trim(); q = num ? q.replace(/[\s.\-()]/g, "") : q.replace(/\s+/g, " "); if (!q) return out;
    for (let p = t.indexOf(q); p >= 0; p = t.indexOf(q, p + q.length)) out.push([map[p], map[p + q.length - 1]]); return out;
  }
  // Boxes for a stretch of letters. Where a letter starts is measured with a similar font, so the box is then
  // widened on the picture of the page to the nearest gap between words: no half letters are left standing.
  function boxesFor(chars, [s, e], pic, scale) {
    const by = new Map(); for (let i = s; i <= e; i++) { const c = chars[i]; if (!c.o) continue; const g = by.get(c.o); if (g) g[1] = c.z; else by.set(c.o, [c.n, c.z]); }
    const out = [];
    for (const [o, [a, z]] of by) {
      if (o.rect) { out.push({ ...o.rect }); continue; }
      mctx.font = o.font; const full = mctx.measureText(o.str).width || 1, f0 = mctx.measureText(o.str.slice(0, a)).width / full * o.w, f1 = mctx.measureText(o.str.slice(0, z)).width / full * o.w;
      if (!o.str.slice(a, z).trim()) continue; const em = o.h, top = em * (o.asc + 0.08), low = em * (o.desc + 0.05);
      if (!o.flat) { const A = a === 0 ? 0 : Math.max(0, f0 - em), B = z === o.str.length ? o.w : Math.min(o.w, f1 + em), P = [[A, top], [B, top], [A, -low], [B, -low]].map(([l, u]) => [o.x + o.dir[0] * l + o.up[0] * u, o.y + o.dir[1] * l + o.up[1] * u]), xs = P.map((q) => q[0]), ys = P.map((q) => q[1]); out.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }); continue; }
      let x0 = o.x + f0, x1 = o.x + f1; const y0 = o.y - top, y1 = o.y + low;
      const ink = column(pic, scale, y0 + em * 0.1, y1 - em * 0.1), gap = Math.max(2, Math.round(em * 0.13 * scale)), far = em * 4;
      x0 = ink.out(x0, -1, gap, far) - em * 0.06; x1 = ink.out(x1, 1, gap, far) + em * 0.06;
      out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }
  function column(pic, scale, y0, y1) {
    const Y = Math.max(0, Math.floor(y0 * scale)), H = Math.max(1, Math.min(pic.height, Math.ceil(y1 * scale)) - Y), d = pic.getContext("2d").getImageData(0, Y, pic.width, H).data, W = pic.width, has = new Uint8Array(W);
    for (let x = 0; x < W; x++) { let lo = 255, hi = 0; for (let y = 0; y < H; y++) { const i = (y * W + x) * 4, v = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; if (v < lo) lo = v; if (v > hi) hi = v; } has[x] = hi - lo > 40 ? 1 : 0; }
    return { out(x, dir, gap, far) { let p = Math.round(x * scale), empty = 0; const stop = Math.round(far * scale), from = p; while (p > 0 && p < W - 1 && Math.abs(p - from) < stop) { if (has[p]) empty = 0; else if (++empty >= gap) { p -= dir * (empty - 1); break; } p += dir; } return Math.max(0, Math.min(W, p)) / scale; } };
  }
  async function find(what) { const d = doc; try { await search(what); } catch (e) { console.error(e); if (doc === d) say("The search stopped because part of this PDF couldn't be read. Mark what you want to hide by hand."); } }
  async function search(what) {
    if (!doc) return; const set = pages, size = pages.length, moved = () => { if (pages === set && pages.length === size) return false; if (doc) say("The files changed, so the search stopped. Search again."); return true; }, found = [], blind = []; let n = 0;   // adding or removing a file ends the search
    for (let i = 0; i < pages.length; i++) {
      if (pages[i].out) continue; say(pages.length > 3 ? `Searching page ${i + 1} of ${pages.length}…` : "Searching…"); const chars = await words(i); if (moved()) return;
      if (!chars.some((c) => c.o && /\S/.test(c.c))) { blind.push(pages[i]); continue; }
      const m = matches(chars, what); if (!m.length) continue; const scale = Math.min(3, Math.sqrt(12e6 / (pages[i].w * pages[i].h))), pic = await picture(i, scale); if (moved()) return;
      const g = pages[i]; for (const r of m) { n++; for (const b of boxesFor(chars, r, pic, scale)) { const x = Math.max(0, b.x), y = Math.max(0, b.y), w = Math.min(g.w, b.x + b.w) - x, h = Math.min(g.h, b.y + b.h) - y; if (w > 0 && h > 0) found.push([i, { x, y, w, h }]); } }
    }
    const inside = (b, c) => b.x >= c.x - 0.5 && b.y >= c.y - 0.5 && b.x + b.w <= c.x + c.w + 0.5 && b.y + b.h <= c.y + c.h + 0.5, fresh = found.filter(([i, b]) => !pages[i].boxes.some((c) => inside(b, c)));
    const nums = (ps) => `page${ps.length > 1 ? "s" : ""} ${ps.length > 10 ? ps.slice(0, 10).map((p) => p.no).join(", ") + " and more" : ps.map((p) => p.no).join(", ")}`;
    const where = (ps) => (files.length < 2 ? nums(ps) : files.filter((f) => ps.some((p) => p.f === f)).map((f) => `${f.name} (${nums(ps.filter((p) => p.f === f))})`).join(", "));
    const scans = blind.length ? ` No text to search on ${where(blind)}, so mark ${blind.length > 1 ? "them" : "it"} by hand.` : "";
    if (!n) { say((what.pat ? `No ${PAT[what.pat][2] || PAT[what.pat][1] + "s"} found.` : `"${what.q}" was not found.`) + scans); return; }
    if (fresh.length) { keep(); for (const [i, b] of fresh) pages[i].boxes.push(b); }
    const on = [...new Set(found.map((f) => pages[f[0]]))], label = what.pat ? plural(n, PAT[what.pat][1], PAT[what.pat][2]) : `"${what.q}" ${n === 1 ? "once" : n + " times"}`, none = files.filter((f) => !on.some((p) => p.f === f) && !left(f.pages).every((p) => blind.includes(p)));
    say(`Found ${label}, ${files.length > 1 ? "in" : "on"} ${where(on)}. ${fresh.length ? "The boxes are in place: check them." : "All of it was already covered."}${none.length ? ` Not found in ${none.map((f) => f.name).join(", ")}.` : ""}${scans}`);
    sel = -1; list();
  }
  // ---- making and checking the new PDF ----
  async function make() {
    if (!total() && !gone(pages)) return; stale(); const my = job, o = $("#rp-res"), many = files.length > 1, done = []; o.hidden = false; o.className = "result"; $("#rp-go").disabled = true;
    const now = document.createElement("div"); o.append(now); const block = (f, html) => { const d = document.createElement("div"); d.className = "rpr"; if (many) { const b = document.createElement("p"); b.className = "rpname"; b.textContent = f.name; d.append(b); } const t = document.createElement("div"); t.innerHTML = html; d.append(t); o.insertBefore(d, now); return d; };
    const todo = files.filter((f) => boxed(f.pages) || gone(f.pages)), names = uniqueNames(todo.map((f) => baseName(f.name) + "_redacted.pdf"));
    for (const [n, f] of todo.entries()) {
      try {
        const blob = await build(f, my, (t) => (now.textContent = (many ? f.name + ": " : "") + t)); if (my !== job) return; done.push({ name: names[n], blob });
        const d = block(f, `<b>READY AND CHECKED ✓</b> ${plural(left(f.pages).length, "page")}${gone(f.pages) ? ` (${gone(f.pages)} removed)` : ""}, ${boxed(f.pages) ? plural(boxed(f.pages), "box", "boxes") + " solid black, " : ""}no text left inside the file · ${fmtBytes(blob.size)}<div${many ? "" : ' id="rp-sv"'} class="rpsv"></div>`);
        saveBar(d.querySelector(".rpsv"), blob, names[n], many ? "" : LOOK);
      } catch (e) {
        if (my !== job) return; console.error(e); if (!many) o.className = "result bad"; block(f, `<span class="no">${esc(e.check ? `The check failed (${e.check}), so this file can't be saved.` : "The PDF couldn't be made: " + (e.message || e))} Your original is not changed.</span>`);
      }
    }
    for (const f of files) if (!todo.includes(f)) block(f, "Nothing was marked or removed in this file, so no new copy was made.");
    if (done.length > 1 && done.reduce((a, d) => a + d.blob.size, 0) < 2e8) {
      now.textContent = "Putting them together…"; try { const z = await makeZip(done); if (my !== job) return; const d = block({ name: `All ${done.length} together in one .zip` }, `${fmtBytes(z.size)}<div id="rp-zip"></div>`); saveBar(d.querySelector("#rp-zip"), z, "redacted_PDFs.zip"); } catch (e) { if (my !== job) return; console.error(e); }   // each file can still be saved by itself
    }
    now.remove(); if (many && done.length) { const p = document.createElement("p"); p.className = "hint"; p.textContent = LOOK.replace("the new file", "each new file").replace("The file name is kept: change it", "File names are kept: change one"); o.append(p); }
    bar(); requestAnimationFrame(() => o.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  const LOOK = "Open the new file and look at every page before you send it. The file name is kept: change it if it gives something away.";
  async function build(f, my, tell) {
    const Q = { small: [110, 0.6], mid: [170, 0.8], sharp: [250, 0.9] }[quality]; await loadScript("pdflib"); const L = window.PDFLib, out = await L.PDFDocument.create({ updateMetadata: false });
    const use = left(f.pages); for (const [n, p] of use.entries()) {
      tell(`Making page ${n + 1} of ${use.length}…`); const s = Math.min(Q[0] / 72, Math.sqrt(30e6 / (p.w * p.h))), c = await picture(pages.indexOf(p), s); if (my !== job) return null;
      const x = c.getContext("2d"); x.fillStyle = "#000"; for (const b of p.boxes) { const X = Math.floor(b.x * s), Y = Math.floor(b.y * s); x.fillRect(X, Y, Math.ceil((b.x + b.w) * s) - X, Math.ceil((b.y + b.h) * s) - Y); }
      const im = await out.embedJpg(new Uint8Array(await (await canvasBlob(c, "image/jpeg", Q[1])).arrayBuffer())); out.addPage([p.w, p.h]).drawImage(im, { x: 0, y: 0, width: p.w, height: p.h }); c.width = c.height = 1; if (my !== job) return null;
    }
    tell("Checking the new PDF…"); const bytes = await out.save({ useObjectStreams: true }), bad = await check(bytes, use, my); if (bad) throw Object.assign(new Error(bad), { check: bad }); return new Blob([bytes], { type: "application/pdf" });
  }
  // Opens the finished file like anyone else would: there may be no text, notes or details in it, and every box must be black.
  async function check(bytes, pages, my) {
    const lib = await pdfjs(), d = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    try {
      if (d.numPages !== pages.length) return "pages are missing"; const info = (await d.getMetadata()).info || {}; if (["Title", "Author", "Subject", "Keywords"].some((f) => info[f])) return "it has document details";
      for (let i = 0; i < pages.length; i++) {
        const pg = await d.getPage(i + 1); if ((await pg.getTextContent()).items.some((t) => t.str && t.str.trim())) return `text on page ${i + 1}`; if ((await pg.getAnnotations()).length) return `notes on page ${i + 1}`;
        const p = pages[i]; if (!p.boxes.length) continue; const s = Math.min(1.5, Math.sqrt(12e6 / (p.w * p.h))), v = pg.getViewport({ scale: s }), c = document.createElement("canvas"); c.width = Math.ceil(v.width); c.height = Math.ceil(v.height); const x = c.getContext("2d", { willReadFrequently: true }); await pg.render({ canvasContext: x, viewport: v }).promise; if (my !== job) return "stopped";
        for (const b of p.boxes) { const X = Math.ceil(b.x * s) + 1, Y = Math.ceil(b.y * s) + 1, w = Math.floor((b.x + b.w) * s) - 1 - X, h = Math.floor((b.y + b.h) * s) - 1 - Y; if (w < 1 || h < 1) continue; const q = x.getImageData(X, Y, w, h).data; for (let j = 0; j < q.length; j += 4) if (q[j] + q[j + 1] + q[j + 2] > 150) return `a box on page ${i + 1} is not solid`; }
        if (i % 10 === 9) await sleep(0);
      }
      return "";
    } finally { shut(d); }
  }
  // ---- buttons ----
  $("#rp-pick").onclick = $("#rp-add").onclick = () => $("#rp-file").click(); $("#rp-file").onchange = (e) => { const l = [...e.target.files]; e.target.value = ""; if (l.length) add(l); };
  $("#rp-open").onclick = () => { if ($("#rp-pw").value) { $("#rp-pwmsg").textContent = ""; pump($("#rp-pw").value); } }; $("#rp-pw").onkeydown = (e) => { if (e.key === "Enter") $("#rp-open").click(); }; $("#rp-new").onclick = close;
  $("#rp-cancel").onclick = () => { if (busy) return; queue.shift(); if (!queue.length && !files.length) return close(); $("#rp-lock").hidden = true; pump(); };
  $("#rp-find").onclick = () => { const q = $("#rp-q").value.trim(); if (q.length < 2) { say("Type at least two letters or numbers."); $("#rp-q").focus(); return; } $("#rp-q").blur(); find({ q }); }; $("#rp-q").onkeydown = (e) => { if (e.key === "Enter") $("#rp-find").click(); };
  $("#rp-work .rpq").addEventListener("click", (e) => { const b = e.target.closest("[data-pat]"); if (b) find({ pat: b.dataset.pat }); });
  $("#rp-tool").addEventListener("click", (e) => { const b = e.target.closest("[data-tool]"); if (b) setTool(b.dataset.tool); });
  segPick($("#rp-size"), "q", (q) => { quality = q; stale(); bar(); });
  let sharpen = 0; const zoomed = (z, now) => { zoom = Math.max(1, Math.min(5, z)); wide(); paint(); clearTimeout(sharpen); if (now) sharpen = setTimeout(() => { if (ed.open) show(at); }, 120); };
  pinchZoom(stage, cv, () => zoom, zoomed, () => { act = null; });
  $("#rp-in").onclick = () => zoomMiddle(stage, cv, () => zoomed(zoom + 0.5, true)); $("#rp-out").onclick = () => zoomMiddle(stage, cv, () => zoomed(zoom - 0.5, true));
  const turn = (i) => { stage.scrollTop = 0; show(i); }; const step = (d) => { const i = near(d); if (i >= 0) turn(i); }; $("#rp-prev").onclick = () => step(-1); $("#rp-next").onclick = () => step(1);
  wireEditor(ed, $("#rp-done"), () => { act = null; sel = -1; drawn++; pageCv = null; ready = false; if (doc) { list(); const g = pages[at] && pages[at].el; if (g) g.scrollIntoView({ block: "nearest" }); } });
  $("#rp-eundo").onclick = undo;
  $("#rp-undo").onclick = undo; $("#rp-clear").onclick = () => { keep(); pages.forEach((p) => { p.boxes = []; p.out = false; }); sel = -1; say(""); list(); paint(); };
  $("#rp-del").onclick = () => { if (sel < 0) return; keep(); pages[at].boxes.splice(sel, 1); sel = -1; list(); paint(); }; $("#rp-go").onclick = make;
  addEventListener("keydown", (e) => { if (!ed.open || !doc) return; if ((e.key === "Delete" || e.key === "Backspace") && sel >= 0) { e.preventDefault(); $("#rp-del").click(); } else if (e.key === "Escape" && sel >= 0) { e.preventDefault(); sel = -1; paint(); } else if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "z" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); } });
  let rz = 0; addEventListener("resize", () => { if (!ed.open || !doc) return; clearTimeout(rz); rz = setTimeout(() => show(at), 200); });
  return { add, close };
})();

// ===================== DOCUMENT SCANNER =====================
// Photos of pages become straight, cleaned-up scans, then one PDF (or JPGs). Everything runs here:
// finding the page, straightening it (a perspective warp), and the looks (clean / grey / black & white).
// Pure image maths, kept outside TOOL_INIT so it can be tested on its own.
const SCAN = (() => {
  const SRC_MAX = 4096, OUT_MAX = 2480;
  // ---- page detection ----
  // On a small copy of the photo, several "is this paper?" maps are made: brightness, paper-likeness (bright and
  // colourless), difference from the surface around the edges of the photo, and areas closed in by edges (which
  // works for white paper on a white desk). Every big blob in every map is turned into its best four-sided outline.
  // Straight edges in the photo are also joined, four at a time, into outlines; that copes with shadows and busy
  // surfaces. The outline that looks most like a sheet of paper wins: its sides run along real edges with the
  // bright side facing in and a change of colour across them, its inside is light and colourless, and its angles
  // are sensible. The winning edges are then lined up with the paper's real edges on a
  // larger copy, so the corners land on the corners.
  const WORK = 480, FINE = 1200; const MIN = 0.3, CON = 14;   // lowest score that counts as found; colour change (0-441) that fully counts across a side
  function detect(cv) {
    const W = cv.width, H = cv.height, fallback = whole(W, H, 0.04);
    const s = Math.min(1, WORK / Math.max(W, H)), w = Math.max(16, Math.round(W * s)), h = Math.max(16, Math.round(H * s)), n = w * h;
    const px = pixels(cv, w, h);
    const L = new Float32Array(n), C = new Float32Array(n), R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      R[i] = r; G[i] = g; B[i] = b; L[i] = 0.299 * r + 0.587 * g + 0.114 * b; C[i] = Math.max(r, g, b) - Math.min(r, g, b);
    }
    const Lb = blur(blur(L, w, h, 2), w, h, 2), Cb = blur(C, w, h, 2), Rb = blur(R, w, h, 2), Gb = blur(G, w, h, 2), Bb = blur(B, w, h, 2);
    const grad = gradient(Lb, w, h), gradC = gradient(Cb, w, h);
    const E = new Float32Array(n); for (let i = 0; i < n; i++) E[i] = Math.max(grad[i], gradC[i] * 0.7);
    const eMax = percentile(E, 0.995) || 1;
    // the surface: the typical colour of a thin ring round the photo's edge
    const ring = []; const m = Math.max(2, Math.round(Math.min(w, h) * 0.03));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < m || y < m || x >= w - m || y >= h - m) ring.push(y * w + x);
    const med = (A) => { const v = ring.map((i) => A[i]).sort((a, b) => a - b); return v[v.length >> 1]; };
    const bg = [med(Rb), med(Gb), med(Bb)];
    const P = new Float32Array(n), D = new Float32Array(n);
    for (let i = 0; i < n; i++) { P[i] = Lb[i] - 1.5 * Cb[i]; D[i] = Math.hypot(Rb[i] - bg[0], Gb[i] - bg[1], Bb[i] - bg[2]); }
    // thin edges with their direction (pointing to the brighter side), for straight lines and for checking sides
    const GX = new Float32Array(n), GY = new Float32Array(n), GM = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, A = Lb;
      const gx = (A[i - w + 1] + 2 * A[i + 1] + A[i + w + 1] - A[i - w - 1] - 2 * A[i - 1] - A[i + w - 1]) / 4, gy = (A[i + w - 1] + 2 * A[i + w] + A[i + w + 1] - A[i - w - 1] - 2 * A[i - w] - A[i - w + 1]) / 4;
      GX[i] = gx; GY[i] = gy; GM[i] = Math.hypot(gx, gy); }
    const gT = Math.max(2.5, percentile(GM, 0.80) * 0.6), EDGE = new Uint8Array(n);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x, m = GM[i]; if (m < gT) continue;
      const ux = GX[i] / m, uy = GY[i] / m, a = sampleMag(x + ux, y + uy), b = sampleMag(x - ux, y - uy); if (m >= a && m >= b) EDGE[i] = 1; }
    function sampleMag(x, y) { const xi = Math.round(x), yi = Math.round(y); return GM[yi * w + xi]; }
    const Lhi = percentile(Lb, 0.98) || 255;
    // How much of each side runs along a real edge whose bright side faces inwards; the weakest side counts most.
    function sides(q) {
      const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4; let prod = 1, mn = 1;
      for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 6) return 0;
        let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len; if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) { nx = -nx; ny = -ny; }
        const steps = Math.min(80, Math.max(12, Math.round(len / 2))); let hit = 0, tot = 0;
        for (let t = 0; t < steps; t++) { const f = 0.04 + 0.92 * t / (steps - 1), x0 = a[0] + (b[0] - a[0]) * f, y0 = a[1] + (b[1] - a[1]) * f;
          if (x0 < 2 || y0 < 2 || x0 > w - 3 || y0 > h - 3) continue; tot++;
          for (let d = -2; d <= 2; d++) { const x = Math.round(x0 + nx * d), y = Math.round(y0 + ny * d); if (x < 0 || y < 0 || x >= w || y >= h) continue; const i = y * w + x;
            if (EDGE[i] && (GX[i] * nx + GY[i] * ny) > 0.85 * GM[i]) { hit++; break; } } }
        if (tot < steps * 0.5) return 0;   // a side mostly outside the photo cannot be checked
        // the colour just inside must differ from just outside: a line of text or a marble vein has the same on both sides
        const io = [[0, 0, 0, 0], [0, 0, 0, 0]];
        for (let t = 0; t < 24; t++) { const f = 0.08 + 0.84 * t / 23, x0 = a[0] + (b[0] - a[0]) * f, y0 = a[1] + (b[1] - a[1]) * f;
          for (const [side, d0] of [[0, 1], [1, -1]]) for (let d = 4; d <= 10; d += 2) { const x = Math.round(x0 + nx * d * d0), y = Math.round(y0 + ny * d * d0);
            if (x < 0 || y < 0 || x >= w || y >= h) continue; const i = y * w + x; io[side][0] += Rb[i]; io[side][1] += Gb[i]; io[side][2] += Bb[i]; io[side][3]++; } }
        let con = 0; if (io[0][3] && io[1][3]) for (let k2 = 0; k2 < 3; k2++) con += (io[0][k2] / io[0][3] - io[1][k2] / io[1][3]) ** 2;
        con = Math.sqrt(con);
        const c = hit / tot * Math.min(1, con / CON); prod *= c; mn = Math.min(mn, c); }
      return Math.sqrt(prod) ** 0.5 * (0.5 + 0.5 * mn);
    }
    // Inside a sheet: light (for this photo) and nearly colourless.
    function inner(q) {
      const frac = area(q) / n; if (frac < 0.012 || frac > 0.97 || !convex(q) || !angleOK(q)) return 0;
      let sl = 0, sc = 0, k = 0;
      for (let u = 0.1; u < 0.95; u += 0.1) for (let v = 0.1; v < 0.95; v += 0.1) {
        const x = Math.round((q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v), y = Math.round((q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v);
        if (x < 0 || y < 0 || x >= w || y >= h) continue; sl += Lb[y * w + x]; sc += Cb[y * w + x]; k++; }
      if (!k) return 0; const rel = sl / k / Lhi, col = sc / k;
      const paper = Math.min(1, Math.max(0, (rel - 0.4) / 0.35)) * Math.min(1, Math.max(0, 1 - (col - 18) / 50));
      return (0.3 + 0.7 * paper) * Math.min(1, frac / 0.03) * (0.9 + 0.1 * Math.min(1, frac / 0.4));
    }
    // Straight lines (Hough, keeping which side is brighter), then every four of them that close a sensible shape.
    function lineQuads() {
      const TB = 180, D = Math.ceil(Math.hypot(w, h)), RB = 2 * D + 1, acc = new Uint16Array(TB * RB), cs = [], sn = [];
      for (let t = 0; t < TB; t++) { cs.push(Math.cos(t * 2 * Math.PI / TB)); sn.push(Math.sin(t * 2 * Math.PI / TB)); }
      for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (!EDGE[i]) continue;
        let tb = Math.round(Math.atan2(GY[i], GX[i]) / (2 * Math.PI) * TB); 
        for (let dt = -3; dt <= 3; dt++) { const t = ((tb + dt) % TB + TB) % TB, r = Math.round(x * cs[t] + y * sn[t]) + D; acc[t * RB + r]++; } }
      const lines = [], minV = Math.max(14, Math.min(w, h) * 0.06), a2 = Float32Array.from(acc);
      for (let k = 0; k < 40; k++) { let bi = 0, bv = 0; for (let i = 0; i < a2.length; i++) if (a2[i] > bv) { bv = a2[i]; bi = i; }
        if (bv < minV) break; const t = (bi / RB) | 0, r = bi % RB - D; lines.push({ t, c: cs[t], s: sn[t], r });
        for (let dt = -5; dt <= 5; dt++) { const tt = ((t + dt) % TB + TB) % TB; for (let dr = -8; dr <= 8; dr++) { const rr = r + dr + D; if (rr >= 0 && rr < RB) a2[tt * RB + rr] = 0; } } }
      lines.sort((p, q2) => p.t - q2.t);
      const out = [], L = lines.length, okTurn = (d) => { d = (d + TB) % TB; return d >= TB * 44 / 360 && d <= TB * 136 / 360; };
      const meetL = (p, q2) => { const den = p.c * q2.s - p.s * q2.c; if (Math.abs(den) < 1e-6) return null; return [(p.r * q2.s - q2.r * p.s) / den, (p.c * q2.r - q2.c * p.r) / den]; };
      for (let a = 0; a < L; a++) for (let b = a + 1; b < L; b++) { if (!okTurn(lines[b].t - lines[a].t)) continue;
        for (let c = b + 1; c < L; c++) { if (!okTurn(lines[c].t - lines[b].t)) continue;
          for (let d = c + 1; d < L; d++) { if (!okTurn(lines[d].t - lines[c].t) || !okTurn(lines[a].t - lines[d].t)) continue;
            const ls = [lines[a], lines[b], lines[c], lines[d]], q = [];
            for (let k = 0; k < 4; k++) { const p = meetL(ls[k], ls[(k + 1) % 4]); if (!p) break; q.push(p); }
            if (q.length < 4 || q.some(([x, y]) => x < -w * 0.02 || y < -h * 0.02 || x > w * 1.02 || y > h * 1.02)) continue;
            const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
            if (ls.some((l) => cx * l.c + cy * l.s - l.r < 0)) continue;   // the bright side of every line must face inwards
            out.push(q); } } }
      return out;
    }
    const Lbg = blur(Lb, w, h, Math.max(6, Math.round(Math.min(w, h) * 0.08))), Loc = new Float32Array(n);
    for (let i = 0; i < n; i++) Loc[i] = Lb[i] - Lbg[i];
    const eT = Math.max(eMax * 0.12, otsu(E));
    const masks = [above(Lb, otsu(Lb)), above(P, otsu(P)), above(D, Math.max(18, otsu(D))), enclosed(E, w, h, eT), enclosed(E, w, h, eT * 0.5), above(Loc, Math.max(5, otsu(Loc)))];
    let best = null; const cands = [];
    for (const raw of masks) {
      const mk = close(raw, w, h, 2);
      for (const comp of components(mk, w, h, n * 0.012, Lb, Cb)) {
        const hull = convexHull(comp.edge);
        if (hull.length < 4) continue;
        const q = quadFromHull(hull);
        if (!q) continue;
        const sc0 = score(q, comp, E, eMax, w, h);
        const sc = sc0 > 0 ? sides(q) * (0.5 + 0.5 * Math.min(1, sc0 / 0.5)) : 0;
        if (sc > 0) cands.push({ q, sc, a: area(q), fill: Math.min(1, comp.size / area(q)) });
        if (sc > (best ? best.sc : 0)) best = { q, sc };
      }
    }
    for (const q of lineQuads()) {
      const sc = sides(q) * inner(q);
      if (sc > 0) cands.push({ q, sc, a: area(q), fill: 1 });
      if (sc > (best ? best.sc : 0)) best = { q, sc };
    }
    if (best) {   // a shadow or fold can split a page; if a bigger good shape holds the winner, it is the whole sheet
      const inside = (p, quad) => { let sg = 0; for (let i = 0; i < 4; i++) { const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % 4];
        const z = (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax), t = Math.sign(z) || 0; if (Math.abs(z) < 2 * Math.hypot(bx - ax, by - ay)) continue; if (sg && t !== sg) return false; sg = t; } return true; };
      for (const c of cands.sort((a, b) => b.a - a.a)) {
        if (c.a > area(best.q) * 1.15 && c.fill > 0.8 && c.sc >= best.sc * 0.85 && best.q.filter((p) => inside(p, c.q)).length >= 3) { best = c; break; }
      }
    }
    if (!best || best.sc < MIN) return { quad: fallback, found: false };
    let quad = order(best.q.map(([x, y]) => [x / s, y / s]));
    quad = refine(cv, quad) || quad;
    // a hair inwards, so no sliver of the surface shows along the edges
    const mx = quad.reduce((a, p) => a + p[0], 0) / 4, my = quad.reduce((a, p) => a + p[1], 0) / 4, pull = 0.003 * Math.hypot(W, H);
    quad = quad.map(([x, y]) => { const d = Math.hypot(mx - x, my - y) || 1; return [Math.min(W, Math.max(0, x + (mx - x) / d * pull)), Math.min(H, Math.max(0, y + (my - y) / d * pull))]; });
    if (!convex(quad) || area(quad) < W * H * 0.01) return { quad: fallback, found: false };
    return { quad, found: true };
  }
  function pixels(cv, w, h) {
    const t = document.createElement("canvas"); t.width = w; t.height = h;
    const c = t.getContext("2d", { willReadFrequently: true }); c.imageSmoothingQuality = "high"; c.drawImage(cv, 0, 0, w, h);
    return c.getImageData(0, 0, w, h).data;
  }
  function blur(A, w, h, r) {   // box blur, rows then columns
    const T = new Float32Array(A.length), O = new Float32Array(A.length);
    for (let y = 0; y < h; y++) { let s = 0, c = 0; const o = y * w;
      for (let x = -r; x < w; x++) { if (x + r < w) { s += A[o + x + r]; c++; } if (x - r - 1 >= 0) { s -= A[o + x - r - 1]; c--; } if (x >= 0) T[o + x] = s / c; } }
    for (let x = 0; x < w; x++) { let s = 0, c = 0;
      for (let y = -r; y < h; y++) { if (y + r < h) { s += T[(y + r) * w + x]; c++; } if (y - r - 1 >= 0) { s -= T[(y - r - 1) * w + x]; c--; } if (y >= 0) O[y * w + x] = s / c; } }
    return O;
  }
  function gradient(A, w, h) {  // Sobel magnitude
    const O = new Float32Array(A.length);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, a = A[i - w - 1], b = A[i - w], c = A[i - w + 1], d = A[i - 1], f = A[i + 1], g = A[i + w - 1], k = A[i + w], l = A[i + w + 1];
      O[i] = Math.hypot(c + 2 * f + l - a - 2 * d - g, g + 2 * k + l - a - 2 * b - c) / 4;
    }
    return O;
  }
  function percentile(A, p) { const s = Float32Array.from(A).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }
  function otsu(A) {
    let lo = Infinity, hi = -Infinity; for (const v of A) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi - lo < 1e-6) return hi;
    const bins = 256, hist = new Float64Array(bins), k = (bins - 1) / (hi - lo);
    for (const v of A) hist[Math.round((v - lo) * k)]++;
    let sum = 0; for (let i = 0; i < bins; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = -1, t = 0;
    for (let i = 0; i < bins; i++) { wB += hist[i]; if (!wB) continue; const wF = A.length - wB; if (!wF) break; sB += i * hist[i];
      const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2; if (v > best) { best = v; t = i; } }
    return lo + t / k;
  }
  function above(A, t) { const M = new Uint8Array(A.length); for (let i = 0; i < A.length; i++) M[i] = A[i] > t ? 1 : 0; return M; }
  // Everything not reachable from the photo's border without crossing an edge.
  function enclosed(E, w, h, t) {
    const edge = dilate(above(E, t), w, h, 1), out = new Uint8Array(w * h), q = new Int32Array(w * h); let qt = 0;
    const push = (i) => { if (!out[i] && !edge[i]) { out[i] = 1; q[qt++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    for (let qh = 0; qh < qt; qh++) { const i = q[qh], x = i % w, y = (i / w) | 0;
      if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w); }
    const M = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) M[i] = out[i] ? 0 : 1; return M;
  }
  function dilate(M, w, h, r) { return morph(M, w, h, r, 1); }
  function erode(M, w, h, r) { return morph(M, w, h, r, 0); }
  function morph(M, w, h, r, grow) {   // square structuring element, separable
    const T = new Uint8Array(M.length), O = new Uint8Array(M.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 1;
      for (let d = -r; d <= r; d++) { const xx = Math.min(w - 1, Math.max(0, x + d)); const b = M[y * w + xx]; if (grow ? b : !b) { v = grow; break; } } T[y * w + x] = v; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = grow ? 0 : 1;
      for (let d = -r; d <= r; d++) { const yy = Math.min(h - 1, Math.max(0, y + d)); const b = T[yy * w + x]; if (grow ? b : !b) { v = grow; break; } } O[y * w + x] = v; }
    return O;
  }
  function close(M, w, h, r) { return erode(dilate(M, w, h, r), w, h, r); }
  // Connected blobs bigger than min, each with its outline pixels.
  function components(M, w, h, min, Lv, Cv) {
    const lab = new Int32Array(w * h), q = new Int32Array(w * h), out = []; let L = 0;
    for (let s0 = 0; s0 < w * h; s0++) {
      if (!M[s0] || lab[s0]) continue; L++; let qt = 0; q[qt++] = s0; lab[s0] = L; const edge = []; let sl = 0, sc = 0;
      for (let qh = 0; qh < qt; qh++) { const i = q[qh], x = i % w, y = (i / w) | 0; sl += Lv[i]; sc += Cv[i];
        let border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
          if (j < 0) continue; if (!M[j]) border = true; else if (!lab[j]) { lab[j] = L; q[qt++] = j; } }
        if (border) edge.push([x, y]); }
      if (qt >= min) out.push({ size: qt, edge, light: sl / qt, colour: sc / qt });
    }
    return out;
  }
  function convexHull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  // The four-sided shape that hugs a convex outline: keep removing the side whose removal (extending its two
  // neighbours until they meet) adds the least area.
  function quadFromHull(hull) {
    let p = hull.slice();
    const isect = (a, b, c, d) => { const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = d[0] - c[0], y2 = d[1] - c[1], den = x1 * y2 - y1 * x2;
      if (Math.abs(den) < 1e-9) return null; const t = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / den; return [a[0] + t * x1, a[1] + t * y1, t]; };
    const tri = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    while (p.length > 4) {
      const k = p.length; let bi = -1, bx = null, ba = Infinity;
      for (let i = 0; i < k; i++) {
        const a = p[(i - 1 + k) % k], b = p[i], c = p[(i + 1) % k], d = p[(i + 2) % k], X = isect(a, b, d, c);
        if (!X || X[2] < 1) continue;   // the neighbours must meet beyond the side, not behind it
        const ad = tri(b, X, c); if (ad < ba) { ba = ad; bi = i; bx = [X[0], X[1]]; }
      }
      if (bi < 0) {   // no side can be removed that way: drop the point that matters least
        let mi = 0, mv = Infinity; for (let i = 0; i < k; i++) { const v = tri(p[(i - 1 + k) % k], p[i], p[(i + 1) % k]); if (v < mv) { mv = v; mi = i; } }
        p.splice(mi, 1); continue;
      }
      const next = (bi + 1) % k; p[bi] = bx; p.splice(next, 1);
    }
    return p.length === 4 ? p : null;
  }
  function angleOK(q) {
    for (let i = 0; i < 4; i++) { const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
      const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
      if (cos > 0.72 || cos < -0.72) return false; }   // every corner between about 44 and 136 degrees
    return true;
  }
  // How much an outline looks like a sheet of paper.
  function score(q, comp, E, eMax, w, h) {
    const size = comp.size;
    if (!convex(q) || !angleOK(q)) return 0;
    const A = area(q), frac = A / (w * h); if (frac < 0.012 || frac > 0.97) return 0;
    if (q.some(([x, y]) => x < -w * 0.02 || y < -h * 0.02 || x > w * 1.02 || y > h * 1.02)) return 0;
    const fill = Math.min(1, size / A);
    let es = 0, en = 0;   // how strong the edges are under the outline's sides
    for (let i = 0; i < 4; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4], steps = Math.max(8, Math.round(Math.hypot(x2 - x1, y2 - y1) / 2));
      for (let t = 0.05; t <= 0.95; t += 0.9 / steps) { const x = Math.round(x1 + (x2 - x1) * t), y = Math.round(y1 + (y2 - y1) * t);
        let m = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) m = Math.max(m, E[yy * w + xx]); }
        es += Math.min(1, m / (eMax * 0.5)); en++; } }
    const edge = en ? es / en : 0;
    const onBorder = q.filter(([x, y]) => x < 2 || y < 2 || x > w - 3 || y > h - 3).length;
    const sizeBonus = Math.min(1, frac / 0.04);   // tiny blobs are rarely the page
    // paper is light and nearly colourless; boxes, books and tablecloths usually aren't
    const paper = Math.min(1, Math.max(0, (comp.light - 70) / 110)) * Math.min(1, Math.max(0, 1 - (comp.colour - 18) / 50));
    // shapes whose sides run along the photo's border are the surface, not a sheet lying on it
    let along = 0; for (let i = 0; i < 4; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % 4];
      if ((Math.abs(x1) < 3 && Math.abs(x2) < 3) || (Math.abs(y1) < 3 && Math.abs(y2) < 3) || (Math.abs(x1 - w) < 4 && Math.abs(x2 - w) < 4) || (Math.abs(y1 - h) < 4 && Math.abs(y2 - h) < 4)) along++; }
    return fill ** 3 * (0.25 + 0.75 * edge) * sizeBonus * (0.3 + 0.7 * paper) * (onBorder >= 2 ? 0.4 : 1) * (along ? 0.25 : 1);
  }
  function order(q) {   // top-left, top-right, bottom-right, bottom-left
    const cx = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let start = 0; for (let i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[start][0] + s[start][1]) start = i;
    return [0, 1, 2, 3].map((i) => s[(start + i) % 4]);
  }
  // Line each side up with the strongest edge near it on a larger copy, then intersect the four lines.
  function refine(cv, quad) {
    const W = cv.width, H = cv.height, s = Math.min(1, FINE / Math.max(W, H)), w = Math.round(W * s), h = Math.round(H * s);
    const px = pixels(cv, w, h), L = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) L[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    const G = gradient(blur(L, w, h, 1), w, h), q = quad.map(([x, y]) => [x * s, y * s]), reach = Math.max(4, Math.hypot(w, h) * 0.012);
    const lines = [];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 10) return null;
      const tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len, nx = -ty, ny = tx, pts = [];
      for (let k = 1; k < 40; k++) { const t = 0.1 + 0.8 * k / 40, x0 = a[0] + (b[0] - a[0]) * t, y0 = a[1] + (b[1] - a[1]) * t;
        let bv = 0, bd = 0; for (let d = -reach; d <= reach; d += 0.5) { const x = Math.round(x0 + nx * d), y = Math.round(y0 + ny * d);
          if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue; const v = G[y * w + x]; if (v > bv) { bv = v; bd = d; } }
        if (bv > 4) pts.push([x0 + nx * bd, y0 + ny * bd, bd]); }
      if (pts.length < 10) return null;
      const md = pts.map((p) => p[2]).sort((u, v) => u - v)[pts.length >> 1];   // keep points that agree with the majority
      const good = pts.filter((p) => Math.abs(p[2] - md) < Math.max(1.5, reach * 0.25)); if (good.length < 8) return null;
      lines.push(fitLine(good));
    }
    const out = [];
    for (let i = 0; i < 4; i++) { const p = meet(lines[(i + 3) % 4], lines[i]); if (!p) return null; out.push([p[0] / s, p[1] / s]); }
    const moved = Math.max(...out.map((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1])));
    return convex(out) && moved < Math.hypot(W, H) * 0.03 ? out : null;
  }
  function fitLine(pts) {   // total least squares: a point and a direction
    const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
    let sxx = 0, sxy = 0, syy = 0; for (const [x, y] of pts) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); syy += (y - my) ** 2; }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy); return [mx, my, Math.cos(th), Math.sin(th)];
  }
  function meet(l1, l2) { const [x1, y1, a1, b1] = l1, [x2, y2, a2, b2] = l2, den = a1 * b2 - b1 * a2; if (Math.abs(den) < 1e-9) return null;
    const t = ((x2 - x1) * b2 - (y2 - y1) * a2) / den; return [x1 + a1 * t, y1 + b1 * t]; }
  const whole = (W, H, m) => [[W * m, H * m], [W * (1 - m), H * m], [W * (1 - m), H * (1 - m)], [W * m, H * (1 - m)]];
  function area(p) { let s = 0; for (let i = 0; i < 4; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % 4]; s += x1 * y2 - x2 * y1; } return Math.abs(s) / 2; }
  function convex(p) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = p[i], [bx, by] = p[(i + 1) % 4], [cx, cy] = p[(i + 2) % 4], z = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
      if (Math.abs(z) < 1e-9) return false; const s = Math.sign(z); if (sign && s !== sign) return false; sign = s;
    }
    return true;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Output size. A page photographed at an angle looks shorter than it is (the far end shrinks), so its true
  // proportions are worked out from the perspective (Zhang & He's method for whiteboard scanning, which also finds the
  // camera's focal length). Proportions close to A4 or US Letter snap to them exactly.
  function ratio(q, W, H) {
    const c = (p) => [p[0] - W / 2, p[1] - H / 2, 1], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const m1 = c(q[0]), m2 = c(q[1]), m3 = c(q[3]), m4 = c(q[2]);
    const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3), k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
    const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
    const plain = Math.sqrt((n2[0] ** 2 + n2[1] ** 2) / (n3[0] ** 2 + n3[1] ** 2));
    let r = plain;
    if (Math.abs(n2[2]) > 1e-6 && Math.abs(n3[2]) > 1e-6) {
      const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
      if (f2 > 0) r = Math.sqrt((n2[0] ** 2 / f2 + n2[1] ** 2 / f2 + n2[2] ** 2) / (n3[0] ** 2 / f2 + n3[1] ** 2 / f2 + n3[2] ** 2));
    }
    if (!isFinite(r) || r <= 0) r = plain;
    if (!isFinite(r) || r <= 0) r = Math.max(dist(q[0], q[1]), dist(q[3], q[2])) / Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    for (const std of [1 / Math.SQRT2, 8.5 / 11]) for (const t of [std, 1 / std]) if (Math.abs(r / t - 1) < 0.06) return t;
    return r;
  }
  function outSize(q, W, H) {
    const r = ratio(q, W, H), side = Math.max(dist(q[0], q[1]), dist(q[3], q[2]), dist(q[0], q[3]), dist(q[1], q[2]));
    let w = r >= 1 ? side : side * r, h = r >= 1 ? side / r : side;
    const s = Math.min(1, OUT_MAX / Math.max(w, h)); return [Math.max(16, Math.round(w * s)), Math.max(16, Math.round(h * s))];
  }
  // Homography taking the output rectangle onto the page's corners in the photo.
  function homography(W, H, q) {
    const src = [[0, 0], [W, 0], [W, H], [0, H]], A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = src[i], [x, y] = q[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); B.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); B.push(y);
    }
    for (let c = 0; c < 8; c++) {   // Gaussian elimination
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; if (!f) continue; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
    }
    return B.map((v, i) => v / A[i][i]);
  }
  function warp(cv, q) {
    const [W, H] = outSize(q, cv.width, cv.height), m = homography(W, H, q), sw = cv.width, sh = cv.height;
    const s = cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const out = document.createElement("canvas"); out.width = W; out.height = H;
    const oc = out.getContext("2d"), od = oc.createImageData(W, H), o = od.data;
    for (let v = 0; v < H; v++) {
      const vy = v + 0.5;
      for (let u = 0; u < W; u++) {
        const ux = u + 0.5, z = m[6] * ux + m[7] * vy + 1;
        let x = (m[0] * ux + m[1] * vy + m[2]) / z - 0.5, y = (m[3] * ux + m[4] * vy + m[5]) / z - 0.5;
        if (x < 0) x = 0; else if (x > sw - 1.001) x = sw - 1.001;
        if (y < 0) y = 0; else if (y > sh - 1.001) y = sh - 1.001;
        const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4, k = (v * W + u) * 4;
        for (let c = 0; c < 3; c++) {
          const a = s[i + c] + (s[i + 4 + c] - s[i + c]) * fx, b = s[j + c] + (s[j + 4 + c] - s[j + c]) * fx;
          o[k + c] = a + (b - a) * fy;
        }
        o[k + 3] = 255;
      }
    }
    oc.putImageData(od, 0, 0); return out;
  }
  // The paper's brightness across the page (shadows, uneven light): brightest value in each 16px cell,
  // spread and smoothed so text and lines don't count as paper.
  function paper(g, W, H) {
    const C = 16, gw = Math.ceil(W / C), gh = Math.ceil(H / C); let a = new Float32Array(gw * gh);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((y / C) | 0) * gw + ((x / C) | 0), v = g[y * W + x]; if (v > a[i]) a[i] = v; }
    const pass = (fn) => { const b = new Float32Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const vals = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) vals.push(a[yy * gw + xx]); } b[y * gw + x] = fn(vals); } a = b; };
    const mx = (v) => Math.max(...v), avg = (v) => v.reduce((p, c) => p + c, 0) / v.length;
    pass(mx); pass(mx); pass(mx); pass(avg); pass(avg); pass(avg);
    return (x, y) => {   // smooth (bilinear) value at any pixel
      const fx = Math.min(gw - 1, Math.max(0, x / C - 0.5)), fy = Math.min(gh - 1, Math.max(0, y / C - 0.5));
      const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const p = a[y0 * gw + x0] + (a[y0 * gw + x1] - a[y0 * gw + x0]) * tx, q = a[y1 * gw + x0] + (a[y1 * gw + x1] - a[y1 * gw + x0]) * tx;
      return p + (q - p) * ty;
    };
  }
  // Looks: colour (as photographed), clean (white paper, crisp ink, colour kept), grey, black & white.
  function look(cv, mode) {
    const W = cv.width, H = cv.height, out = document.createElement("canvas"); out.width = W; out.height = H;
    const oc = out.getContext("2d"); oc.drawImage(cv, 0, 0); if (mode === "color") return out;
    const id = oc.getImageData(0, 0, W, H), d = id.data, g = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    // anything close to paper-white becomes pure white (hides leftover shading); ink is darkened a little
    const bg = paper(g, W, H), curve = (v) => { v = (v - 35) * 255 / 190; return v < 0 ? 0 : v > 255 ? 255 : v; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, k = i * 4, f = 250 / Math.max(48, bg(x, y));
      if (mode === "enhance") { for (let c = 0; c < 3; c++) d[k + c] = curve(d[k + c] * f); continue; }
      const v = curve(g[i] * f);
      if (mode === "grey") d[k] = d[k + 1] = d[k + 2] = v;
      else d[k] = d[k + 1] = d[k + 2] = v < 190 ? 0 : 255;
    }
    oc.putImageData(id, 0, 0); return out;
  }
  function rotate(cv, deg) {
    deg = ((deg % 360) + 360) % 360; if (!deg) return cv;
    const o = document.createElement("canvas"), side = deg === 90 || deg === 270;
    o.width = side ? cv.height : cv.width; o.height = side ? cv.width : cv.height;
    const c = o.getContext("2d"); c.translate(o.width / 2, o.height / 2); c.rotate(deg * Math.PI / 180); c.drawImage(cv, -cv.width / 2, -cv.height / 2); return o;
  }
  // Photos are kept no bigger than SRC_MAX on the long side (a 12-megapixel phone photo stays full size).
  function shrink(cv) {
    const s = Math.min(1, SRC_MAX / Math.max(cv.width, cv.height)); if (s === 1) return cv;
    const o = document.createElement("canvas"); o.width = Math.round(cv.width * s); o.height = Math.round(cv.height * s);
    const c = o.getContext("2d"); c.imageSmoothingQuality = "high"; c.drawImage(cv, 0, 0, o.width, o.height); return o;
  }
  return { detect, whole, warp, look, rotate, shrink, convex, area };
})();

let stopScanCam = () => {};
TOOL_INIT.scanner = () => {
  const coarse = matchMedia("(pointer: coarse)").matches;
  $("#sc-cam").hidden = $("#sc-addcam").hidden = !coarse;
  let pages = [], seq = 0, look = "enhance", psize = /^en-(US|CA)|^es-(MX|US)|^fr-CA/.test(navigator.language || "") ? "letter" : "a4", edit = null;
  const setSeg = (seg, attr, v) => seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset[attr] === v));
  setSeg($("#sc-size"), "s", psize);
  const HELP = { color: "As photographed, only straightened.", enhance: "White paper, dark crisp text, shadows removed. Colour (stamps, signatures, logos) is kept. Best for most documents.",
    grey: "Like Clean, in shades of grey.", bw: "Pure black and white: sharpest text and smallest files. Photos and light marks may disappear." };
  const help = () => ($("#sc-fhelp").textContent = HELP[look]);
  help();
  const status = (t) => ($("#sc-status").textContent = t || "");
  segPick($("#sc-filter"), "f", async (f) => { look = f; help(); await relook(); });
  segPick($("#sc-size"), "s", (s) => { psize = s; $("#sc-out").hidden = true; });
  $("#sc-pick").onclick = $("#sc-add").onclick = () => $("#sc-file").click();
  $("#sc-cam").onclick = $("#sc-addcam").onclick = () => openCam();

  // ---- camera, inside the app (the phone's camera app is only a backup: when Chrome isn't allowed to start it, nothing happens at all) ----
  let stream = null, camOn = false, torch = false;
  const camErr = (t) => { const e = $("#sc-camerr"); e.textContent = t || ""; e.hidden = !t; };
  stopScanCam = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; torch = false; if (camOn) { camOn = false; $("#sc-camview").hidden = true; $("#sc-video").srcObject = null; draw(); } };
  document.addEventListener("visibilitychange", () => { if (document.hidden && camOn) stopScanCam(); });
  async function openCam() {
    camErr("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("#sc-camfile").click(); return; }
    try {
      const upright = innerHeight >= innerWidth;   // phone held upright: ask for a tall picture, like a page
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" },
        width: { ideal: upright ? 3072 : 4096 }, height: { ideal: upright ? 4096 : 3072 }, aspectRatio: { ideal: upright ? 3 / 4 : 4 / 3 } } });
    } catch (e) {
      stream = null;
      const blocked = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
      camErr(blocked ? "Camera access is blocked for this app. To allow it: in Chrome tap ⋮ → Settings → Site settings → Camera and allow this site, or long-press the app icon → App info → Permissions → Camera. Then try again, or use CHOOSE PHOTOS."
        : "The camera couldn't start" + (e && e.name === "NotReadableError" ? " (another app may be using it)" : "") + ". Close other camera apps and try again, or use CHOOSE PHOTOS.");
      if (pages.length) status($("#sc-camerr").textContent);
      return;
    }
    camOn = true; edit = null; $("#sc-edit").hidden = true; $("#sc-empty").hidden = true; $("#sc-work").hidden = true; $("#sc-camview").hidden = false;
    const s = stream, v = $("#sc-video"); v.srcObject = s; try { await v.play(); } catch (e) {}
    if (stream !== s) return;   // cancelled while starting
    const track = s.getVideoTracks()[0], caps = track && track.getCapabilities ? track.getCapabilities() : {};
    $("#sc-torch").hidden = !caps.torch; $("#sc-torch").classList.remove("on");
    v.onloadedmetadata = v.onresize = placeGuide; placeGuide();
    requestAnimationFrame(() => showTop($("#sc-camview")));
  }
  // The frame on the camera: A4 (tall rectangle), square or receipt (long and narrow), drawn over the live picture.
  // Its position is also used for the corners if the page edges can't be found in the photo.
  const FRAMES = { a4: Math.SQRT2, square: 1, receipt: 2.6 };
  let frame = "a4"; try { frame = localStorage.getItem("np-scan-frame") || "a4"; } catch (e) {} if (!FRAMES[frame]) frame = "a4";
  setSeg($("#sc-frame"), "fr", frame);
  segPick($("#sc-frame"), "fr", (f) => { frame = f; try { localStorage.setItem("np-scan-frame", f); } catch (e) {} placeGuide(); });
  let guideBox = null;   // the frame as fractions of the photo: [x, y, w, h]
  function placeGuide() {
    const v = $("#sc-video"), g = $("#t-scanner .scguide"), vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) return;
    const bw = v.clientWidth, bh = v.clientHeight, s = Math.min(bw / vw, bh / vh), dw = vw * s, dh = vh * s, ox = (bw - dw) / 2, oy = (bh - dh) / 2;
    let r = FRAMES[frame]; if (vw > vh && frame !== "square") r = 1 / r;   // sideways phone: sideways page
    let gw = dw * 0.86, gh = gw * r; if (gh > dh * 0.9) { gh = dh * 0.9; gw = gh / r; }
    const gx = ox + (dw - gw) / 2, gy = oy + (dh - gh) / 2;
    Object.assign(g.style, { left: gx + "px", top: gy + "px", width: gw + "px", height: gh + "px", right: "auto", bottom: "auto" });
    guideBox = [(gx - ox) / dw, (gy - oy) / dh, gw / dw, gh / dh];
  }
  addEventListener("resize", () => { if (camOn) placeGuide(); });
  $("#sc-camx").onclick = () => stopScanCam();
  $("#sc-torch").onclick = async () => { const tr = stream && stream.getVideoTracks()[0]; if (!tr) return; torch = !torch; try { await tr.applyConstraints({ advanced: [{ torch }] }); $("#sc-torch").classList.toggle("on", torch); } catch (e) { torch = !torch; } };
  $("#sc-snap").onclick = async () => {
    if (!stream) return; const v = $("#sc-video"), tr = stream.getVideoTracks()[0]; let blob = null;
    $("#sc-snap").disabled = true; $("#sc-camhint").textContent = "Taking the photo…";
    // full camera resolution where the browser offers it (Chrome on Android), otherwise the live picture
    try { if (window.ImageCapture && tr) blob = await new ImageCapture(tr).takePhoto(); } catch (e) { blob = null; }
    if (!blob && v.videoWidth) { const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0); blob = await canvasBlob(c, "image/jpeg", 0.95); }
    $("#sc-snap").disabled = false; $("#sc-camhint").textContent = "Fit the whole page in view, hold steady, then tap the round button.";
    stopScanCam();
    if (blob) add([new File([blob], "camera.jpg", { type: blob.type || "image/jpeg" })], guideBox); else status("Couldn't take the photo. Try again.");
  };
  $("#sc-file").onchange = (e) => { const fs = [...e.target.files]; e.target.value = ""; add(fs); };
  $("#sc-camfile").onchange = (e) => { const fs = [...e.target.files]; e.target.value = ""; add(fs); };
  $("#sc-clear").onclick = () => { pages = []; draw(); };
  TOOL_DROP.scanner = (files) => add(files.filter((x) => /^image\//.test(x.type) || isHeic(x)));
  wireDrop($("#t-scanner"));

  // ---- adding photos: one photo opens the corner editor; several are added straight away (tap one to adjust) ----
  async function add(files, guide) {
    if (!files.length) return;
    $("#sc-out").hidden = true;
    const one = files.length === 1;
    for (let n = 0; n < files.length; n++) {
      status(files.length > 1 ? `Reading photo ${n + 1} of ${files.length}…` : "Reading photo…"); await sleep(20);
      let cv; try { cv = SCAN.shrink(await decodeToCanvas(files[n])); } catch (e) { status((files[n].name || "Photo") + ": " + e.message); continue; }
      let { quad, found } = SCAN.detect(cv);
      if (!found && guide) { const [gx, gy, gw, gh] = guide, W = cv.width, H = cv.height; quad = [[gx * W, gy * H], [(gx + gw) * W, gy * H], [(gx + gw) * W, (gy + gh) * H], [gx * W, (gy + gh) * H]]; }
      const p = { id: ++seq, src: await canvasBlob(cv, "image/jpeg", 0.93), sw: cv.width, sh: cv.height, quad, found, rot: 0, name: files[n].name || "photo" };
      if (one) { status(""); openEditor(p, cv, true); return; }
      await process(p, cv); pages.push(p); draw();
    }
    status(""); draw();
  }
  const blobCanvas = async (blob) => { const bmp = await createImageBitmap(blob); const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); bmp.close && bmp.close(); return c; };
  // straighten (kept as "flat") and apply the look and rotation (kept as "out" plus a thumbnail)
  async function process(p, srcCv) {
    const flat = SCAN.warp(srcCv || await blobCanvas(p.src), p.quad);
    p.flat = await canvasBlob(flat, "image/jpeg", 0.92); p.fw = flat.width; p.fh = flat.height;
    await render(p, flat);
  }
  async function render(p, flat) {
    const out = SCAN.rotate(SCAN.look(flat || await blobCanvas(p.flat), look), p.rot);
    p.png = look === "bw"; p.out = await canvasBlob(out, p.png ? "image/png" : "image/jpeg", 0.86); p.ow = out.width; p.oh = out.height; p.look = look;
    const t = document.createElement("canvas"), k = Math.min(1, 360 / Math.max(out.width, out.height));
    t.width = Math.round(out.width * k); t.height = Math.round(out.height * k);
    const tc = t.getContext("2d"); tc.imageSmoothingQuality = "high"; tc.drawImage(out, 0, 0, t.width, t.height);
    if (p.thumb) URL.revokeObjectURL(p.thumb); p.thumb = URL.createObjectURL(await canvasBlob(t, "image/jpeg", 0.8));
  }
  async function relook() {
    $("#sc-out").hidden = true;
    for (let i = 0; i < pages.length; i++) { status(`Updating page ${i + 1} of ${pages.length}…`); await sleep(10); await render(pages[i]); draw(); }
    status("");
  }

  // ---- page list ----
  function draw() {
    const box = $("#sc-pages"); box.innerHTML = "";
    $("#sc-work").hidden = !pages.length || !!edit || camOn;
    $("#sc-empty").hidden = !!pages.length || !!edit || camOn;
    $("#sc-count").textContent = pages.length === 1 ? "1 page" : pages.length + " pages";
    $("#sc-jpg").textContent = pages.length > 1 ? "SAVE AS JPGs (.ZIP)" : "SAVE AS JPG";
    pages.forEach((p, i) => {
      const el = document.createElement("div"); el.className = "pg";
      el.innerHTML = `<button class="th" type="button" data-a="edit" aria-label="Adjust the corners of page ${i + 1}"><img alt="Page ${i + 1}" src="${p.thumb}"><span class="zoom">ADJUST</span></button>
        <div class="meta2"><span>Page ${i + 1}${p.found ? "" : " · check corners"}</span></div>
        <div class="btns"><button type="button" data-a="left" aria-label="Move page ${i + 1} earlier" ${i ? "" : "disabled"}>◀</button><button type="button" data-a="right" aria-label="Move page ${i + 1} later" ${i < pages.length - 1 ? "" : "disabled"}>▶</button><button type="button" data-a="rot" aria-label="Rotate page ${i + 1}">↻</button><button type="button" class="del" data-a="del" aria-label="Remove page ${i + 1}">✕</button></div>`;
      el.dataset.id = p.id; box.appendChild(el);
    });
  }
  $("#sc-pages").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-a]"), c = e.target.closest(".pg"); if (!b || !c) return;
    const i = pages.findIndex((p) => p.id === +c.dataset.id); if (i < 0) return; const p = pages[i];
    $("#sc-out").hidden = true;
    if (b.dataset.a === "left" && i > 0) [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
    if (b.dataset.a === "right" && i < pages.length - 1) [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]];
    if (b.dataset.a === "del") { pages.splice(i, 1); if (p.thumb) URL.revokeObjectURL(p.thumb); }
    if (b.dataset.a === "rot") { p.rot = (p.rot + 90) % 360; await render(p); }
    if (b.dataset.a === "edit") { openEditor(p, await blobCanvas(p.src), false); return; }
    draw();
  });

  // ---- corner editor ----
  const cv = $("#sc-cv"), ctx = cv.getContext("2d");
  let img = null, drag = -1, at = null;
  function openEditor(p, srcCv, isNew) {
    edit = { p, isNew, quad: p.quad.map((c) => c.slice()) }; img = srcCv;
    cv.width = img.width; cv.height = img.height;
    $("#sc-edtitle").textContent = isNew ? `PAGE ${pages.length + 1}: ADJUST THE CORNERS` : `PAGE ${pages.indexOf(p) + 1}: ADJUST THE CORNERS`;
    $("#sc-edinfo").textContent = p.found ? "Page found automatically. Check the corners." : "Couldn't find the page edges. Drag the corners onto them.";
    $("#sc-keep").textContent = isNew ? "KEEP THIS PAGE" : "SAVE CHANGES";
    $("#sc-edit").hidden = false; $("#sc-empty").hidden = true; $("#sc-work").hidden = true;
    fit(); paint(); requestAnimationFrame(() => showTop($("#sc-edit")));
  }
  function closeEditor() { edit = null; img = null; $("#sc-edit").hidden = true; draw(); }
  function fit() {
    if (!img) return; const st = cv.parentElement, vh = innerHeight / ZOOM(), phone = innerWidth / ZOOM() < 700;
    const maxH = phone ? Math.max(240, vh * 0.62) : Math.max(300, vh - 230);
    cv.style.width = Math.floor(Math.min(st.clientWidth, maxH * cv.width / cv.height)) + "px";
  }
  addEventListener("resize", () => { if (tab === "scanner" && edit) { fit(); paint(); } });
  const unit = () => cv.width / Math.max(1, cv.getBoundingClientRect().width);
  function paint() {
    if (!img || !edit) return; const q = edit.quad, u = unit();
    ctx.drawImage(img, 0, 0);
    ctx.save(); ctx.fillStyle = "rgba(3,6,16,.55)"; ctx.beginPath(); ctx.rect(0, 0, cv.width, cv.height);
    ctx.moveTo(q[0][0], q[0][1]); for (let i = 3; i >= 0; i--) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath(); ctx.fill("evenodd"); ctx.restore();
    const ok = SCAN.convex(q);
    ctx.save(); ctx.lineWidth = 3 * u; ctx.strokeStyle = ok ? "#36e2ff" : "#ff5c7c"; ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); ctx.restore();
    q.forEach(([x, y], i) => { ctx.beginPath(); ctx.arc(x, y, (i === drag ? 15 : 12) * u, 0, 7); ctx.fillStyle = i === drag ? "rgba(255,79,216,.35)" : "rgba(54,226,255,.25)"; ctx.fill(); ctx.lineWidth = 3 * u; ctx.strokeStyle = i === drag ? "#ff4fd8" : "#fff"; ctx.stroke(); });
    if (drag >= 0 && at) {  // magnifier, in the top corner away from the finger
      const R = 70 * u, Z = 2.6, left = at[0] > cv.width / 2, cx = left ? R + 12 * u : cv.width - R - 12 * u, cy = R + 12 * u;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.closePath(); ctx.fillStyle = "#000"; ctx.fill(); ctx.clip();
      ctx.drawImage(img, at[0] - R / Z, at[1] - R / Z, 2 * R / Z, 2 * R / Z, cx - R, cy - R, 2 * R, 2 * R);
      ctx.translate(cx - at[0] * Z, cy - at[1] * Z); ctx.scale(Z, Z);
      ctx.lineWidth = 2 * u / Z; ctx.strokeStyle = "#36e2ff"; ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
      ctx.restore();
      ctx.save(); ctx.lineWidth = 3 * u; ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      ctx.lineWidth = 1.5 * u; ctx.strokeStyle = "#ff4fd8"; ctx.beginPath(); ctx.moveTo(cx - 12 * u, cy); ctx.lineTo(cx + 12 * u, cy); ctx.moveTo(cx, cy - 12 * u); ctx.lineTo(cx, cy + 12 * u); ctx.stroke(); ctx.restore();
    }
    $("#sc-keep").disabled = !ok;
    if (!ok) $("#sc-edinfo").textContent = "The corners cross over. Drag them back into the page's shape.";
  }
  const pt = (e) => { const b = cv.getBoundingClientRect(); return [Math.min(cv.width, Math.max(0, (e.clientX - b.left) * cv.width / b.width)), Math.min(cv.height, Math.max(0, (e.clientY - b.top) * cv.height / b.height))]; };
  cv.addEventListener("pointerdown", (e) => {
    if (!edit) return; const p = pt(e), u = unit(); let best = -1, bd = 34 * u;
    edit.quad.forEach((c, i) => { const dd = Math.hypot(c[0] - p[0], c[1] - p[1]); if (dd < bd) { bd = dd; best = i; } });
    if (best < 0) return;   // not near a corner: let the page scroll
    drag = best; at = edit.quad[best].slice(); cv.setPointerCapture(e.pointerId); e.preventDefault(); paint();
  });
  cv.addEventListener("pointermove", (e) => {
    if (!edit) return; const p = pt(e);
    if (drag < 0) { const u = unit(); cv.style.cursor = edit.quad.some((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 34 * u) ? "grab" : "default"; return; }
    edit.quad[drag] = p; at = p; paint();
  });
  const up = () => { if (drag < 0) return; drag = -1; at = null; if (SCAN.convex(edit.quad)) $("#sc-edinfo").textContent = "Drag any corner to adjust."; paint(); };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  $("#sc-auto").onclick = () => { if (!edit) return; const r = SCAN.detect(img); edit.quad = r.quad; edit.p.found = r.found; $("#sc-edinfo").textContent = r.found ? "Page found. Check the corners." : "Couldn't find the page edges automatically. Drag the corners onto them."; paint(); };
  $("#sc-whole").onclick = () => { if (!edit) return; edit.quad = SCAN.whole(img.width, img.height, 0); $("#sc-edinfo").textContent = "Using the whole photo."; paint(); };
  $("#sc-cancel").onclick = () => closeEditor();
  $("#sc-keep").onclick = async () => {
    if (!edit || !SCAN.convex(edit.quad)) return;
    const { p, isNew, quad } = edit; $("#sc-keep").disabled = true; $("#sc-edinfo").textContent = "Straightening the page…"; await sleep(20);
    p.quad = quad; p.found = true; await process(p, img);
    if (isNew) pages.push(p);
    $("#sc-keep").disabled = false; closeEditor();
    requestAnimationFrame(() => showTop($("#sc-work")));
  };

  // ---- saving ----
  const stamp = () => { const d = new Date(), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}`; };
  async function ready() { for (const p of pages) if (p.look !== look) await render(p); }
  $("#sc-pdf").onclick = async () => {
    if (!pages.length) return; const o = $("#sc-out"); o.hidden = true; status("Making the PDF…");
    try {
      await ready(); await loadScript("pdflib"); const L = window.PDFLib;
      const doc = await L.PDFDocument.create({ updateMetadata: false });
      for (const p of pages) {
        const bytes = new Uint8Array(await p.out.arrayBuffer()), im = p.png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        let W, H;
        if (psize === "fit") { W = p.ow * 72 / 200; H = p.oh * 72 / 200; }
        else { [W, H] = psize === "letter" ? [612, 792] : [595.28, 841.89]; if (p.ow > p.oh) [W, H] = [H, W]; }
        const page = doc.addPage([W, H]), f = Math.min(W / p.ow, H / p.oh), w = p.ow * f, h = p.oh * f;
        if (psize !== "fit") page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: L.rgb(1, 1, 1) });
        page.drawImage(im, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
      }
      const blob = new Blob([await doc.save()], { type: "application/pdf" }), name = `Scan_${stamp()}.pdf`;
      o.hidden = false; o.className = "result";
      saveBar(o, blob, name, `${pages.length} page${pages.length === 1 ? "" : "s"} · ${size(blob.size)} · no hidden data (no location, camera details or dates).`);
      status(""); requestAnimationFrame(() => showCard(o));
    } catch (e) { status(""); o.hidden = false; o.className = "result bad"; o.textContent = "Couldn't make the PDF: " + (e && e.message || e); }
  };
  $("#sc-jpg").onclick = async () => {
    if (!pages.length) return; const o = $("#sc-out"); o.hidden = true; status("Preparing…");
    try {
      await ready(); const st = stamp();
      const files = await Promise.all(pages.map(async (p, i) => {
        if (!p.png) return { blob: p.out, name: `Scan_${st}_p${i + 1}.jpg` };
        const c = await blobCanvas(p.out); return { blob: await canvasBlob(c, "image/jpeg", 0.9), name: `Scan_${st}_p${i + 1}.jpg` };
      }));
      const one = files.length === 1, blob = one ? files[0].blob : await makeZip(files), name = one ? `Scan_${st}.jpg` : `Scan_${st}.zip`;
      o.hidden = false; o.className = "result";
      saveBar(o, blob, name, `${files.length} page${one ? "" : "s"} · ${size(blob.size)} · no hidden data.`);
      status(""); requestAnimationFrame(() => showCard(o));
    } catch (e) { status(""); o.hidden = false; o.className = "result bad"; o.textContent = "Couldn't save: " + (e && e.message || e); }
  };
};

// ===================== CONVERT =====================
TOOL_INIT.convert = () => {
  let fmt = "jpeg", mode = "keep", fit = "cover", W = 1500, H = 500, ratio = 0, prevSrc = null; const items = [];
  const setSeg = (seg, attr, v) => seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset[attr] === v));
  const changed = () => { drawPrev(); $("#cv-redo").hidden = !items.some((i) => i.out); };
  segPick($("#cv-fmt"), "f", (f) => { fmt = f; changed(); });
  segPick($("#cv-mode"), "m", (m) => { mode = m; $("#cv-exactbox").hidden = m !== "exact"; $("#cv-keepbox").hidden = m === "exact"; changed(); });
  segPick($("#cv-fit"), "fit", (f) => { fit = f; $("#cv-anchorbox").hidden = f !== "cover"; $("#cv-bgbox").hidden = f !== "contain"; changed(); });
  $("#cv-q").oninput = (e) => { $("#cv-qv").textContent = e.target.value; changed(); };
  ["#cv-max", "#cv-target", "#cv-anchor", "#cv-bg"].forEach((s) => $(s).addEventListener("input", changed));

  // ---- exact size: sliders and number boxes stay in step; the lock keeps the shape ----
  const clamp = (v) => Math.max(16, Math.min(8000, Math.round(+v || 16)));
  function setDims(w, h, from) {
    w = clamp(w); h = clamp(h);
    if ($("#cv-lock").checked && ratio) { if (from === "w") h = clamp(w / ratio); else if (from === "h") w = clamp(h * ratio); }
    W = w; H = h;
    $("#cv-w").value = Math.min(4096, W); $("#cv-h").value = Math.min(4096, H);
    if (document.activeElement !== $("#cv-wn")) $("#cv-wn").value = W;
    if (document.activeElement !== $("#cv-hn")) $("#cv-hn").value = H;
    const p = W + "x" + H; $("#cv-preset").value = [...$("#cv-preset").options].some((o) => o.value === p) ? p : "";
    changed();
  }
  $("#cv-w").oninput = (e) => setDims(e.target.value, H, "w");
  $("#cv-h").oninput = (e) => setDims(W, e.target.value, "h");
  $("#cv-wn").oninput = (e) => { if (+e.target.value >= 16) setDims(e.target.value, H, "w"); };
  $("#cv-hn").oninput = (e) => { if (+e.target.value >= 16) setDims(W, e.target.value, "h"); };
  ["#cv-wn", "#cv-hn"].forEach((s) => $(s).addEventListener("change", () => setDims($("#cv-wn").value, $("#cv-hn").value)));
  $("#cv-lock").onchange = (e) => { ratio = e.target.checked ? W / H : 0; };
  $("#cv-swap").onclick = () => { if (ratio) ratio = 1 / ratio; setDims(H, W); };
  $("#cv-preset").onchange = (e) => { const v = e.target.value; if (!v) return; const [w, h] = v.split("x").map(Number); if (ratio) ratio = w / h; setDims(w, h); };
  $("#cv-fromphoto").onclick = () => { if (!prevSrc) return; const r = prevSrc.width / prevSrc.height; if (ratio) ratio = r; setDims(W, W / r); };

  // where the photo goes inside a W x H picture
  function place(sw, sh, w, h) {
    if (fit === "stretch") return { x: 0, y: 0, w, h };
    const s = fit === "cover" ? Math.max(w / sw, h / sh) : Math.min(w / sw, h / sh), dw = sw * s, dh = sh * s, a = $("#cv-anchor").value;
    const fx = fit === "cover" ? (a === "l" ? 0 : a === "r" ? 1 : 0.5) : 0.5, fy = fit === "cover" ? (a === "t" ? 0 : a === "b" ? 1 : 0.5) : 0.5;
    return { x: (w - dw) * fx, y: (h - dh) * fy, w: dw, h: dh };
  }
  function paint(c, src, w, h, jpeg) {
    if (fit === "contain" || jpeg) { c.fillStyle = fit === "contain" ? $("#cv-bg").value : "#fff"; c.fillRect(0, 0, w, h); }
    const p = place(src.width, src.height, w, h); c.imageSmoothingQuality = "high"; c.drawImage(src, p.x, p.y, p.w, p.h);
  }
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  function drawPrev() {
    if (mode !== "exact") return;
    const cv = $("#cv-prev"), box = Math.min(320, ($("#cv-exactbox").clientWidth || 320) - 30), k = Math.min(box / W, 220 / H);
    cv.width = Math.max(8, Math.round(W * k)); cv.height = Math.max(8, Math.round(H * k));
    const c = cv.getContext("2d"); c.clearRect(0, 0, cv.width, cv.height);
    if (prevSrc) paint(c, prevSrc, cv.width, cv.height, fmt === "jpeg");
    else { c.fillStyle = "rgba(54,226,255,.12)"; c.fillRect(0, 0, cv.width, cv.height); }
    const g = gcd(W, H), rw = W / g, rh = H / g;
    $("#cv-prevtxt").textContent = `${W} × ${H} px` + (rw <= 32 && rh <= 32 ? ` · ${rw}:${rh}` : ` · ${(W / H).toFixed(2)}:1`) + (prevSrc ? "" : " · choose photos to see them here");
    $("#cv-fromphoto").hidden = !prevSrc;
  }
  addEventListener("resize", () => { if (tab === "convert") drawPrev(); });
  setDims(W, H);

  $("#cv-pick").onclick = () => $("#cv-file").click();
  $("#cv-file").onchange = (e) => { addAll([...e.target.files]); e.target.value = ""; };
  TOOL_DROP.convert = (files) => addAll(files.filter((x) => /^image\//.test(x.type) || isHeic(x)));
  wireDrop($("#t-convert"));
  $("#cv-clear").onclick = () => { items.length = 0; prevSrc = null; $("#cv-list").innerHTML = ""; $("#cv-bar").hidden = true; $("#cv-redo").hidden = true; drawPrev(); };
  $("#cv-redo").onclick = async () => {
    $("#cv-redo").hidden = true;
    for (const it of items) { it.out = null; it.err = false; it.outName = null; row(it, "Converting…"); }
    for (const it of items) if (!it.busy) await convert(it);
  };
  $("#cv-all").onclick = async () => {
    const done = items.filter((i) => i.out); if (!done.length) return;
    const names = uniqueNames(done.map((i) => i.outName));
    const zip = await makeZip(done.map((i, k) => ({ name: names[k], blob: i.out })));
    if (canPick) { try { await writeWithPicker("converted_photos.zip", zip); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    download(zip, "converted_photos.zip");
  };
  async function addAll(files) {
    if (files.length) requestAnimationFrame(() => showTop($("#cv-list")));
    for (const f of files) { const it = { file: f, el: document.createElement("div") }; it.el.className = "cvrow"; items.push(it); $("#cv-list").appendChild(it.el); $("#cv-bar").hidden = false; row(it, "Converting…"); }
    for (const it of items) if (!it.out && !it.err && !it.busy) await convert(it);
  }
  function row(it, status, cls) {
    it.el.innerHTML = `<img alt=""><div class="nm"><b></b><span></span></div><div class="sv"></div>`;
    it.el.querySelector("b").textContent = it.outName || it.file.name; const s = it.el.querySelector("span"); s.textContent = status; if (cls) s.className = cls;
    if (it.url) it.el.querySelector("img").src = it.url; else it.el.querySelector("img").remove();
    if (it.out) saveBar(it.el.querySelector(".sv"), it.out, it.outName);
  }
  async function convert(it) {
    it.busy = true;
    try {
      const src = await decodeToCanvas(it.file);
      if (!prevSrc) { const k = Math.min(1, 800 / Math.max(src.width, src.height)); prevSrc = document.createElement("canvas"); prevSrc.width = Math.round(src.width * k); prevSrc.height = Math.round(src.height * k); const pc = prevSrc.getContext("2d"); pc.imageSmoothingQuality = "high"; pc.drawImage(src, 0, 0, prevSrc.width, prevSrc.height); drawPrev(); }
      const exact = mode === "exact", max = +$("#cv-max").value || 0, q = (+$("#cv-q").value) / 100, targetKB = +$("#cv-target").value || 0, type = "image/" + fmt;
      let scale = !exact && max && Math.max(src.width, src.height) > max ? max / Math.max(src.width, src.height) : 1, blob, w, h;
      for (let round = 0; round < 8; round++) {
        w = exact ? W : Math.max(1, Math.round(src.width * scale)); h = exact ? H : Math.max(1, Math.round(src.height * scale));
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const c = cv.getContext("2d");
        if (exact) paint(c, src, w, h, type === "image/jpeg");
        else { if (type === "image/jpeg") { c.fillStyle = "#fff"; c.fillRect(0, 0, w, h); } c.imageSmoothingQuality = "high"; c.drawImage(src, 0, 0, w, h); }
        if (!targetKB || type === "image/png") blob = await canvasBlob(cv, type, q);
        else {
          let lo = 0.3, hi = Math.min(0.95, Math.max(q, 0.3)), best = null;
          blob = await canvasBlob(cv, type, hi); if (blob.size <= targetKB * 1024) best = blob;
          else for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2, b = await canvasBlob(cv, type, mid); if (b.size <= targetKB * 1024) { best = b; lo = mid; } else hi = mid; }
          blob = best || await canvasBlob(cv, type, 0.3);
        }
        // still too big: make it smaller and try again (not for an exact size: that size is the point)
        if (exact || !targetKB || blob.size <= targetKB * 1024 || w < 200) break;
        scale *= 0.8;
      }
      const realExt = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      it.out = blob; it.outName = baseName(it.file.name) + (exact ? `_${W}x${H}` : "") + "." + realExt;
      // two photos with the same name (photo.jpg and photo.png) mustn't both save as photo.jpg
      for (let n = 2; items.some((o) => o !== it && o.outName === it.outName); n++) it.outName = baseName(it.file.name) + (exact ? `_${W}x${H}` : "") + "_" + n + "." + realExt;
      it.url && URL.revokeObjectURL(it.url); it.url = URL.createObjectURL(blob);
      const how = exact ? ({ cover: " · cropped to fill", contain: " · fitted inside", stretch: " · stretched" })[fit] : "";
      let note = (baseName(it.outName) !== baseName(it.file.name) || extOf(it.outName) !== extOf(it.file.name) ? `from ${it.file.name} · ` : "") + `${fmtBytes(it.file.size)} → ${fmtBytes(blob.size)} · ${w}×${h}${how}` + (blob.type !== type ? ` · this browser can't make ${fmt.toUpperCase()}, saved as ${realExt.toUpperCase()}` : "");
      if (targetKB && blob.size > targetKB * 1024) note += ` · couldn't get under ${targetKB} KB`;
      row(it, note, targetKB && blob.size > targetKB * 1024 ? "bad" : "good");
    } catch (e) { it.err = true; row(it, e.message || "Couldn't convert this file.", "bad"); }
    it.busy = false;
  }
};

// ===================== QR =====================
let stopCam = () => {};
TOOL_INIT.qr = () => {
  qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s)); // UTF-8 for any language
  segPick($("#t-qr .seg.big"), "qm", (m) => { $("#qr-make").hidden = m !== "make"; $("#qr-read").hidden = m !== "read"; if (m !== "read") stopCam(); });
  const F = {
    url: [["text", "Link or text", "textarea", "https://"]],
    wifi: [["ssid", "Network name (SSID)", "text"], ["pass", "Password", "text"], ["sec", "Security", "select", ["WPA", "WEP", "nopass"]], ["hidden", "Hidden network", "check"]],
    vcard: [["first", "First name", "text"], ["last", "Last name", "text"], ["tel", "Phone", "tel"], ["email", "Email", "email"], ["org", "Company", "text"], ["url", "Website", "url"]],
    email: [["to", "To", "email"], ["subject", "Subject", "text"], ["body", "Message", "textarea"]],
    tel: [["tel", "Phone number", "tel"]],
    sms: [["tel", "Phone number", "tel"], ["body", "Message", "textarea"]],
    crypto: [["coin", "Coin", "select", ["Bitcoin", "Ethereum", "Solana"]], ["addr", "Address", "text"], ["amount", "Amount (optional, BTC/SOL)", "text"]],
  };
  const fields = $("#qr-fields");
  function buildFields() {
    const t = $("#qr-type").value;
    fields.innerHTML = F[t].map(([k, label, kind, opt]) => kind === "check" ? `<label class="chk"><input type="checkbox" data-k="${k}"> ${label}</label>`
      : kind === "select" ? `<label class="fld"><span>${label.toUpperCase()}</span><select data-k="${k}">${opt.map((o) => `<option value="${o}">${o === "nopass" ? "None (open)" : o}</option>`).join("")}</select></label>`
      : kind === "textarea" ? `<label class="fld"><span>${label.toUpperCase()}</span><textarea data-k="${k}" placeholder="${esc(opt || "")}"></textarea></label>`
      : `<label class="fld"><span>${label.toUpperCase()}</span><input type="${kind}" data-k="${k}" autocomplete="off" spellcheck="false"></label>`).join("");
    if (t === "url") fields.querySelector("textarea").value = "https://";
    draw();
  }
  const v = (k) => { const el = fields.querySelector(`[data-k="${k}"]`); return !el ? "" : el.type === "checkbox" ? el.checked : el.value.trim(); };
  const wesc = (s) => s.replace(/([\\;,:"])/g, "\\$1");
  function payload() {
    const t = $("#qr-type").value;
    if (t === "url") return v("text");
    if (t === "wifi") return `WIFI:T:${v("sec")};S:${wesc(v("ssid"))};${v("sec") === "nopass" ? "" : "P:" + wesc(v("pass")) + ";"}${v("hidden") ? "H:true;" : ""};`;
    if (t === "vcard") return ["BEGIN:VCARD", "VERSION:3.0", `N:${v("last")};${v("first")};;;`, `FN:${(v("first") + " " + v("last")).trim()}`, v("org") && `ORG:${v("org")}`, v("tel") && `TEL:${v("tel")}`, v("email") && `EMAIL:${v("email")}`, v("url") && `URL:${v("url")}`, "END:VCARD"].filter(Boolean).join("\n");
    if (t === "email") { const q = [v("subject") && "subject=" + encodeURIComponent(v("subject")), v("body") && "body=" + encodeURIComponent(v("body"))].filter(Boolean).join("&"); return "mailto:" + v("to") + (q ? "?" + q : ""); }
    if (t === "tel") return "tel:" + v("tel").replace(/[^\d+]/g, "");
    if (t === "sms") return "SMSTO:" + v("tel").replace(/[^\d+]/g, "") + ":" + v("body");
    if (t === "crypto") { const c = v("coin"), a = v("addr"), amt = v("amount"); if (c === "Bitcoin") return "bitcoin:" + a + (amt ? "?amount=" + encodeURIComponent(amt) : ""); if (c === "Solana") return "solana:" + a + (amt ? "?amount=" + encodeURIComponent(amt) : ""); return "ethereum:" + a; }
    return "";
  }
  let cur = null;
  function lum(hex) { const c = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function draw() {
    const text = payload(), fg = $("#qr-fg").value, bg = $("#qr-bg").value;
    const L1 = lum(fg), L2 = lum(bg); $("#qr-contrast").hidden = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) >= 4 && L1 < L2;
    $("#qr-txt").textContent = text ? text : "Fill in the details above.";
    if (!text) { $("#qr-out").innerHTML = ""; cur = null; return; }
    try { const q = qrcode(0, $("#qr-ec").value); q.addData(text, "Byte"); q.make(); cur = { q, text, fg, bg }; }
    catch (e) { cur = null; $("#qr-out").innerHTML = ""; $("#qr-txt").textContent = "Too much text for one QR code. Shorten it."; return; }
    $("#qr-out").innerHTML = svgOf(cur);
  }
  function svgOf({ q, fg, bg }) {
    const n = q.getModuleCount(), m = 4; let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
  }
  $("#qr-type").onchange = buildFields;
  ["qr-ec", "qr-fg", "qr-bg"].forEach((id) => ($("#" + id).oninput = draw));
  fields.addEventListener("input", draw); fields.addEventListener("change", draw);
  const qname = () => "qr-" + $("#qr-type").value;
  $("#qr-svg").onclick = async () => {
    if (!cur) return; const b = new Blob([svgOf(cur)], { type: "image/svg+xml" });
    if (canPick) { try { await writeWithPicker(qname() + ".svg", b); return; } catch (e) { if (e && e.name === "AbortError") return; } } download(b, qname() + ".svg");
  };
  $("#qr-png").onclick = async () => {
    if (!cur) return; const n = cur.q.getModuleCount() + 8, target = +$("#qr-size").value, px = Math.max(1, Math.floor(target / n));
    const cv = document.createElement("canvas"); cv.width = cv.height = px * n; const c = cv.getContext("2d");
    c.fillStyle = cur.bg; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = cur.fg;
    for (let r = 0; r < n - 8; r++) for (let k = 0; k < n - 8; k++) if (cur.q.isDark(r, k)) c.fillRect((k + 4) * px, (r + 4) * px, px, px);
    const b = await canvasBlob(cv, "image/png"); if (canPick) { try { await writeWithPicker(qname() + ".png", b); return; } catch (e) { if (e && e.name === "AbortError") return; } } download(b, qname() + ".png");
  };
  $("#qr-copy").onclick = async () => { if (cur) { try { await navigator.clipboard.writeText(cur.text); $("#qr-copy").textContent = "COPIED ✓"; setTimeout(() => ($("#qr-copy").textContent = "COPY TEXT"), 1500); } catch (e) {} } };
  buildFields();

  // ---- READ / CHECK ----
  let detector = null;
  try { if ("BarcodeDetector" in window) detector = new BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { detector = null; }
  async function decodeCanvas(cv) {
    if (detector) { try { const r = await detector.detect(cv); if (r && r[0]) return r[0].rawValue; } catch (e) {} }
    await loadScript("jsqr");
    const s = Math.min(1, 1600 / Math.max(cv.width, cv.height)); let src = cv;
    if (s < 1) { src = document.createElement("canvas"); src.width = Math.round(cv.width * s); src.height = Math.round(cv.height * s); src.getContext("2d").drawImage(cv, 0, 0, src.width, src.height); }
    const id = src.getContext("2d").getImageData(0, 0, src.width, src.height);
    const r = window.jsQR(id.data, id.width, id.height, { inversionAttempts: "attemptBoth" });
    return r ? r.data : null;
  }
  $("#qr-pickimg").onclick = () => $("#qr-img").click();
  $("#qr-img").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) readFile(f); };
  TOOL_DROP.qr = (files) => { const f = files.find((x) => /^image\//.test(x.type) || isHeic(x)); if (f) { $("#t-qr .seg.big [data-qm=read]").click(); readFile(f); } };
  async function readFile(f) {
    $("#qr-rstatus").textContent = "Reading…";
    try { const text = await decodeCanvas(await decodeToCanvas(f)); if (text == null) { $("#qr-rstatus").textContent = "No QR code found in that image. Try a sharper, closer photo."; return; } show(text); }
    catch (e) { $("#qr-rstatus").textContent = e.message || "Couldn't read that image."; }
  }
  let stream = null, timer = 0;
  stopCam = () => { clearTimeout(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; $("#qr-camwrap").hidden = true; };
  $("#qr-stop").onclick = stopCam;
  $("#qr-cam").onclick = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("#qr-rstatus").textContent = "This browser can't use the camera here. Use FROM A PHOTO instead."; return; }
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }); }
    catch (e) { $("#qr-rstatus").textContent = "Camera not available or permission denied. Use FROM A PHOTO instead."; return; }
    const vid = $("#qr-video"); vid.srcObject = stream; $("#qr-camwrap").hidden = false; $("#qr-result").hidden = true;
    try { await vid.play(); } catch (e) {}
    requestAnimationFrame(() => showTop($("#qr-read")));   // the camera view fills the screen, buttons on top
    $("#qr-rstatus").textContent = "Point the camera at a QR code…";
    const cv = document.createElement("canvas");
    const tick = async () => {
      if (!stream) return;
      if (vid.videoWidth) { cv.width = vid.videoWidth; cv.height = vid.videoHeight; cv.getContext("2d").drawImage(vid, 0, 0); const t = await decodeCanvas(cv); if (t != null) { stopCam(); show(t); return; } }
      timer = setTimeout(tick, 250);
    };
    tick();
  };
  const SHORT = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly", "rebrand.ly", "s.id", "t.ly", "rb.gy", "shorturl.at", "tiny.cc", "lnkd.in", "qrco.de", "qr.page", "linktr.ee", "short.io", "bl.ink"];
  function show(text) {
    const box = $("#qr-result"); box.hidden = false; box.className = "result qrres"; $("#qr-rstatus").textContent = "QR code read. Check it below before you open anything.";
    const li = (cls, t) => `<li class="${cls}">${esc(t)}</li>`;
    let h = "", u = null;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) { try { u = new URL(text); } catch (e) { u = null; } }
    if (u && /^https?:$/.test(u.protocol)) {
      const host = u.hostname, checks = [];
      checks.push(u.protocol === "https:" ? li("ok", "Uses a secure connection (https).") : li("bad", "Not secure (http): anything you type there can be read by others."));
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) checks.push(li("bad", "Goes to a bare number address instead of a name. That's unusual for real businesses."));
      if (/(^|\.)xn--/.test(host)) checks.push(li("bad", "The name uses look-alike international letters (it may imitate another site)."));
      if (u.username || u.password || /@/.test(text.split("?")[0].replace(/^https?:\/\//, "").split("/")[0])) checks.push(li("bad", "Contains an @ trick: the real site is the part after the @."));
      if (SHORT.some((s) => host === s || host.endsWith("." + s))) checks.push(li("bad", "This is a shortened link: it hides where it really goes."));
      if (host.split(".").length > 4) checks.push(li("bad", "Has many parts before the real name, a trick to look like another site. Read the end of the name."));
      if (text.length > 300) checks.push(li("bad", "Very long link."));
      if (checks.length === 1 && u.protocol === "https:") checks.push(li("ok", "No obvious tricks found. Still make sure the site name is the one you expect."));
      h = `<h4>LINK</h4><p class="hint">This opens:</p><div class="dom">${esc(host)}</div><code>${esc(text)}</code><ul>${checks.join("")}</ul>
        <div class="tbar"><button class="ghost" type="button" data-cp>COPY</button><a class="ghost btn" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">OPEN LINK</a></div>`;
    } else if (/^WIFI:/i.test(text)) {
      const g = (k) => { const m = new RegExp("(?:^|;)" + k + ":((?:\\\\.|[^;])*)", "i").exec(text.slice(5)); return m ? m[1].replace(/\\(.)/g, "$1") : ""; };
      h = `<h4>WI-FI NETWORK</h4><p>Network: <b>${esc(g("S"))}</b><br>Security: ${esc(g("T") || "none")}${g("P") ? `<br>Password: <code>${esc(g("P"))}</code>` : ""}</p><div class="tbar"><button class="ghost" type="button" data-cp>COPY ALL</button></div>`;
    } else if (/^BEGIN:VCARD/i.test(text)) {
      h = `<h4>CONTACT CARD</h4><code>${esc(text)}</code><div class="tbar"><button class="ghost" type="button" data-cp>COPY</button></div>`;
    } else if (/^(bitcoin|ethereum|solana):/i.test(text)) {
      h = `<h4>CRYPTO PAYMENT REQUEST</h4><code>${esc(text)}</code><ul>${li("bad", "Payments can't be undone. Only pay if you trust where this code came from.")}</ul><div class="tbar"><button class="ghost" type="button" data-cp>COPY</button></div>`;
    } else {
      const kind = /^mailto:/i.test(text) ? "EMAIL" : /^tel:/i.test(text) ? "PHONE NUMBER" : /^(SMSTO|sms):/i.test(text) ? "TEXT MESSAGE" : /^[a-z][a-z0-9+.-]*:/i.test(text) ? "APP LINK" : "TEXT";
      h = `<h4>${kind}</h4><code>${esc(text)}</code>${kind === "APP LINK" ? `<ul>${li("bad", "Opens an app or does something on your device, not a normal web page.")}</ul>` : ""}<div class="tbar"><button class="ghost" type="button" data-cp>COPY</button></div>`;
    }
    box.innerHTML = h;
    const cp = box.querySelector("[data-cp]"); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(text); cp.textContent = "COPIED ✓"; } catch (e) {} };
  }
};

// ===================== PASSWORDS =====================
function randInt(n) { // unbiased random number below n
  const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1);
  for (;;) { crypto.getRandomValues(a); if (a[0] < lim) return a[0] % n; }
}
function strengthColor(s) { return ["#ff5c7c", "#ff8a5c", "#ffb547", "#7fd1ff", "#36e2ff"][s] || "#ff5c7c"; }
let zx = null;
async function zxcvbnReady() { if (!zx) { await loadScript("zxcvbn"); zx = window.zxcvbn; } return zx; }
TOOL_INIT.pass = async () => {
  const sets = (amb) => ({ up: amb ? "ABCDEFGHJKLMNPQRSTUVWXYZ" : "ABCDEFGHIJKLMNOPQRSTUVWXYZ", lo: amb ? "abcdefghijkmnopqrstuvwxyz" : "abcdefghijklmnopqrstuvwxyz", dg: amb ? "23456789" : "0123456789", sy: "!#$%&*+-=?@^_~" });
  function gen() {
    const S = sets($("#pw-amb").checked), on = ["up", "lo", "dg", "sy"].filter((k) => $("#pw-" + k).checked);
    if (!on.length) { $("#pw-out").textContent = "Pick at least one character type."; $("#pw-bits").textContent = ""; return; }
    const pool = on.map((k) => S[k]).join(""), len = +$("#pw-len").value; let pw;
    do { pw = Array.from({ length: len }, () => pool[randInt(pool.length)]).join(""); } while (len >= on.length && !on.every((k) => [...pw].some((c) => S[k].includes(c))));
    $("#pw-out").textContent = pw; $("#pw-bits").textContent = `≈ ${Math.round(len * Math.log2(pool.length))} bits of randomness`;
  }
  ["pw-up", "pw-lo", "pw-dg", "pw-sy", "pw-amb"].forEach((id) => ($("#" + id).onchange = gen));
  $("#pw-len").oninput = (e) => { $("#pw-lv").textContent = e.target.value; gen(); };
  $("#pw-new").onclick = gen;
  const copyBtn = (btn, el) => (btn.onclick = async () => { try { await navigator.clipboard.writeText(el.textContent); btn.textContent = "COPIED ✓"; setTimeout(() => (btn.textContent = "COPY"), 1500); } catch (e) {} });
  copyBtn($("#pw-copy"), $("#pw-out")); copyBtn($("#pp-copy"), $("#pp-out"));
  gen();
  const zP = zxcvbnReady();
  await loadScript("words");
  const W = window.EFF_WORDS.filter((w) => /^[a-z]+$/.test(w)); // drop the few with their own hyphen ("drop-down"), so words stay easy to tell apart
  function genPhrase() {
    const n = +$("#pp-n").value, cap = $("#pp-cap").checked, num = $("#pp-num").checked;
    let words = Array.from({ length: n }, () => W[randInt(W.length)]);
    if (cap) words = words.map((w) => w[0].toUpperCase() + w.slice(1));
    if (num) { const i = randInt(n); words[i] = words[i] + randInt(100); }
    $("#pp-out").textContent = words.join($("#pp-sep").value);
    $("#pp-bits").textContent = `≈ ${Math.round(n * Math.log2(W.length) + (num ? Math.log2(100 * n) : 0))} bits of randomness`;
  }
  $("#pp-n").oninput = (e) => { $("#pp-nv").textContent = e.target.value; genPhrase(); };
  ["pp-sep", "pp-cap", "pp-num"].forEach((id) => ($("#" + id).onchange = genPhrase));
  $("#pp-new").onclick = genPhrase; genPhrase();
  $("#ck-show").onchange = (e) => ($("#ck-pw").type = e.target.checked ? "text" : "password");
  $("#ck-pw").oninput = () => { if ($("#ck-pw").value) $("#ck-out").textContent = "Loading the checker…"; };
  const z = await zP;
  $("#ck-pw").oninput = () => {
    const pw = $("#ck-pw").value, m = $("#ck-meter");
    if (!pw) { m.style.width = "0"; $("#ck-out").textContent = ""; return; }
    const r = z(pw.slice(0, 100)), s = r.score;
    m.style.width = (s + 1) * 20 + "%"; m.style.background = strengthColor(s);
    const word = ["Very weak", "Weak", "Fair", "Strong", "Very strong"][s];
    const fb = [r.feedback.warning, ...(r.feedback.suggestions || [])].filter(Boolean);
    $("#ck-out").innerHTML = `<b style="color:${strengthColor(s)}">${word}</b> · a fast offline attack would take about <b>${esc(r.crack_times_display.offline_slow_hashing_1e4_per_second)}</b>` +
      (fb.length ? `<ul style="margin:8px 0 0;padding-left:18px">${fb.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  };
  if ($("#ck-pw").value) $("#ck-pw").oninput(); // anything typed while it was loading
};

// ===================== LOCK =====================
// Format 2 (from v0.2.1): Argon2id turns the password into the key (64 MB of memory per guess, which makes guessing
// on graphics cards slow and costly), and the file is sealed in 1 MB pieces with AES-256-GCM, so files of any size are
// read and written piece by piece instead of all at once.
//   Header, 48 bytes: "CLOAKLK2" · Argon2id memory in KiB · passes · lanes (32-bit big-endian) · salt (16 bytes) ·
//   nonce prefix (8 bytes) · piece size (32-bit). Piece i is AES-GCM with nonce = prefix + i and extra data =
//   header + i + a last-piece flag, so pieces can't be reordered, mixed with another file's, or cut off the end.
//   The first piece starts with the file's name and type (4-byte length + JSON).
// Format 1 (before v0.2.1): "AIDCLCK1", PBKDF2-SHA256 (600,000 rounds) and one AES-GCM block. Those files still open.
const LOCK_MAGIC = new TextEncoder().encode("AIDCLCK1");
const LOCK2 = { m: 65536, t: 3, p: 1, piece: 1 << 20 };
async function lockKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const tick = () => new Promise((r) => setTimeout(r, 30));   // let the page show a message before a long step
async function lockBlob(src, meta, pw, onp) {
  const head = new Uint8Array(48), dv = new DataView(head.buffer);
  head.set(new TextEncoder().encode("CLOAKLK2")); dv.setUint32(8, LOCK2.m); dv.setUint32(12, LOCK2.t); dv.setUint32(16, LOCK2.p);
  crypto.getRandomValues(head.subarray(20, 44)); dv.setUint32(44, LOCK2.piece);
  await tick();
  const raw = ARGON2ID(new TextEncoder().encode(pw.normalize("NFC")), head.slice(20, 36), LOCK2.t, LOCK2.m, LOCK2.p, 32);
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]); raw.fill(0);
  const mh = new TextEncoder().encode(JSON.stringify(meta)), pre = new Uint8Array(4 + mh.length);
  new DataView(pre.buffer).setUint32(0, mh.length); pre.set(mh, 4);
  const plain = new Blob([pre, src]), n = Math.max(1, Math.ceil(plain.size / LOCK2.piece));
  let out = new Blob([head]), parts = [];
  for (let i = 0; i < n; i++) {
    const iv = new Uint8Array(12); iv.set(head.subarray(36, 44)); new DataView(iv.buffer).setUint32(8, i);
    const ad = new Uint8Array(53); ad.set(head); new DataView(ad.buffer).setUint32(48, i); ad[52] = i === n - 1 ? 1 : 0;
    const chunk = await plain.slice(i * LOCK2.piece, (i + 1) * LOCK2.piece).arrayBuffer();
    parts.push(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: ad }, key, chunk)));
    if (parts.length === 32 || i === n - 1) { out = new Blob([out, ...parts]); parts = []; }   // hand pieces to the browser's file storage as we go
    if (onp) onp((i + 1) / n);
  }
  return out;
}
// Opens a format 2 file (a Blob). Self-contained on purpose: copied, as text, into self-opening files.
async function CLOAK_UNLOCK2(src, pw, onp) {
  const bad = (m) => new Error(m || "This locked file is damaged or incomplete.");
  const head = new Uint8Array(await src.slice(0, 48).arrayBuffer());
  if (head.length < 48 || new TextDecoder().decode(head.subarray(0, 8)) !== "CLOAKLK2") throw bad("This isn't a file locked with this app.");
  const dv = new DataView(head.buffer), m = dv.getUint32(8), t = dv.getUint32(12), p = dv.getUint32(16), piece = dv.getUint32(44);
  if (m < 8 || m > 262144 || t < 1 || t > 16 || p < 1 || p > 16 || piece < 4096 || piece > 16777216) throw bad();
  const rec = piece + 16, body = src.size - 48, n = Math.ceil(body / rec);
  if (body < 16 || body - (n - 1) * rec < 16) throw bad();
  await new Promise((r) => setTimeout(r, 30));
  const raw = ARGON2ID(new TextEncoder().encode(pw.normalize("NFC")), head.slice(20, 36), t, m, p, 32);
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); raw.fill(0);
  let out = null, parts = [], meta = null;
  for (let i = 0; i < n; i++) {
    const iv = new Uint8Array(12); iv.set(head.subarray(36, 44)); new DataView(iv.buffer).setUint32(8, i);
    const ad = new Uint8Array(53); ad.set(head); new DataView(ad.buffer).setUint32(48, i); ad[52] = i === n - 1 ? 1 : 0;
    const c = await src.slice(48 + i * rec, 48 + (i + 1) * rec).arrayBuffer();
    let pl;
    try { pl = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: ad }, key, c)); }
    catch (e) { throw bad(i === 0 ? "Wrong password, or the file was damaged." : null); }
    if (i === 0) {
      const hl = pl.length >= 4 ? new DataView(pl.buffer).getUint32(0) : 1e9; if (4 + hl > pl.length) throw bad();
      meta = JSON.parse(new TextDecoder().decode(pl.subarray(4, 4 + hl))); pl = pl.slice(4 + hl);
    }
    parts.push(pl);
    if (parts.length === 32 || i === n - 1) { out = new Blob(out ? [out, ...parts] : parts); parts = []; }
    if (onp) onp((i + 1) / n);
  }
  return { meta, blob: new Blob([out], { type: meta.t || "application/octet-stream" }) };
}
async function unlockBytes(c, pw) {   // format 1
  const iter = new DataView(c.buffer, c.byteOffset).getUint32(8);
  let plain;
  try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.slice(28, 40) }, await lockKey(pw, c.slice(12, 28), iter), c.slice(40))); }
  catch (e) { throw new Error("Wrong password, or the file was damaged."); }
  const hl = new DataView(plain.buffer).getUint32(0), meta = JSON.parse(new TextDecoder().decode(plain.slice(4, 4 + hl)));
  return { meta, data: plain.slice(4 + hl) };
}
function b64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
function selfOpeningHTML(container, displayName) {
  // A small stand-alone page: password box, Argon2id and WebCrypto, all inside the file. No internet needed.
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:">
<title>Locked file</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070e;color:#e7ecff;font:16px/1.5 system-ui,"Segoe UI",sans-serif}
main{width:min(440px,calc(100vw - 32px));border:1px solid rgba(54,226,255,.35);border-radius:8px;padding:26px;background:#0a0f1f;box-shadow:0 0 40px rgba(54,226,255,.12)}
h1{margin:0 0 4px;font-size:20px;letter-spacing:.06em;color:#36e2ff}p{color:#8d98bd;margin:0 0 16px;font-size:14px}
input{width:100%;box-sizing:border-box;min-height:46px;padding:8px 12px;border-radius:4px;border:1px solid rgba(120,160,255,.3);background:#05070e;color:#e7ecff;font-size:16px}
button,a.b{display:inline-block;margin-top:12px;min-height:46px;padding:0 20px;border:0;border-radius:4px;background:linear-gradient(135deg,#36e2ff,#6f8dff);color:#04101c;font-weight:700;letter-spacing:.06em;cursor:pointer;text-decoration:none;line-height:46px}
#m{margin-top:14px;font-size:14px}.bad{color:#ff5c7c}.ok{color:#36e2ff}</style></head><body><main>
<h1>🔒 LOCKED FILE</h1><p>This file is protected with a password. Enter it to open: everything happens in this browser, offline.</p>
<input id="pw" type="password" placeholder="Password" autocomplete="off" autofocus>
<button id="go" type="button">UNLOCK</button><div id="m"></div>
<p style="margin:18px 0 0;font-size:12px">Made with JoziSec Cloak · AES-256-GCM, Argon2id</p></main>
<script id="aidc-data" type="application/octet-stream">${b64(container)}</script>
<script>
${ARGON2ID.toString()}
${CLOAK_UNLOCK2.toString()}
(function(){
var M=document.getElementById("m");
function ub(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
async function go(){
  M.className="";M.textContent="Unlocking…";
  try{
    if(!window.crypto||!crypto.subtle)throw new Error("This browser can't unlock files here. Try Chrome, Edge, Firefox or Safari on a computer.");
    var r=await CLOAK_UNLOCK2(new Blob([ub(document.getElementById("aidc-data").textContent.trim())]),document.getElementById("pw").value);
    var a=document.createElement("a");
    a.href=URL.createObjectURL(r.blob);a.download=r.meta.n||"file";a.className="b";a.textContent="SAVE "+(r.meta.n||"FILE");
    M.className="ok";M.textContent="Unlocked. ";M.appendChild(document.createElement("br"));M.appendChild(a);a.click();
  }catch(e){M.className="bad";M.textContent=e.message}
}
document.getElementById("go").onclick=go;
document.getElementById("pw").addEventListener("keydown",function(e){if(e.key==="Enter")go()});
})();
<\/script></body></html>`;
}
const LOCK_HTML_MAX = 300e6;   // a self-opening file is decoded whole in the other person's browser
TOOL_INIT.lock = () => {
  let files = [], fmt = "html", ulFile = null;
  segPick($("#t-lock .seg.big"), "lk", (m) => { $("#lk-lock").hidden = m !== "lock"; $("#lk-unlock").hidden = m !== "unlock"; });
  segPick($("#lk-lock .seg"), "fmt", (f) => { fmt = f; help(); });
  function help() {
    $("#lk-fmthelp").textContent = fmt === "html" ? "The other person double-clicks it and types the password in their browser, on a computer or Android. They don't need this app. Up to 300 MB. (On iPhone, use .LOCKED with this app instead.)"
      : "Opened with this app (UNLOCK A FILE) on any phone or computer. Best for big files, and smaller than the self-opening file.";
  }
  help();
  $("#lk-pick").onclick = () => $("#lk-file").click();
  $("#lk-file").onchange = (e) => { files = [...e.target.files]; e.target.value = ""; showFiles(); };
  TOOL_DROP.lock = (fs) => { if ($("#lk-lock").hidden) { ulFile = fs[0]; $("#ul-name").textContent = ulFile.name; check(); } else { files = fs; showFiles(); } };
  wireDrop($("#t-lock"));
  function showFiles() { $("#lk-files").textContent = files.length ? files.map((f) => `${f.name} (${fmtBytes(f.size)})`).join(" · ") + (files.length > 1 ? " → packed into one .zip" : "") : "Several files are packed into one .zip first."; check(); }
  $("#lk-show").onchange = (e) => { $("#lk-pw").type = $("#lk-pw2").type = e.target.checked ? "text" : "password"; };
  let z = null; zxcvbnReady().then((f) => { z = f; check(); }).catch(() => {});
  function check() {
    const p = $("#lk-pw").value, p2 = $("#lk-pw2").value, m = $("#lk-meter");
    if (p && z) { const r = z(p.slice(0, 100)); m.style.width = (r.score + 1) * 20 + "%"; m.style.background = strengthColor(r.score); $("#lk-strength").textContent = ["Very weak", "Weak", "Fair", "Strong", "Very strong"][r.score] + (r.score < 3 ? ": use a longer password (4+ random words works well)." : ""); }
    else { m.style.width = "0"; $("#lk-strength").textContent = p ? "" : "Use at least 8 characters. A passphrase of 4+ random words is strong and easy to say."; }
    const ok = files.length && p.length >= 8 && p === p2; $("#lk-go").disabled = !ok;
    if (p2 && p !== p2) $("#lk-strength").textContent = "The two passwords don't match.";
    $("#ul-go").disabled = !(ulFile && $("#ul-pw").value);
  }
  ["lk-pw", "lk-pw2", "ul-pw"].forEach((id) => ($("#" + id).oninput = check));
  $("#lk-go").onclick = async () => {
    const out = $("#lk-out"); out.hidden = false; out.className = "result"; out.textContent = "Locking… (the first second is on purpose: it makes password guessing slow)";
    try {
      let blob, name;
      if (files.length === 1) { blob = files[0]; name = files[0].name; } else { blob = await makeZip(files.map((f, i) => ({ name: uniqueNames(files.map((x) => x.name))[i], blob: f }))); name = "files.zip"; }
      if (fmt === "html" && blob.size > LOCK_HTML_MAX) throw new Error(`a self-opening file can hold up to ${fmtBytes(LOCK_HTML_MAX)}. Choose .LOCKED FILE for bigger files.`);
      const big = blob.size > 20e6;
      const c = await lockBlob(blob, { n: name.slice(0, 200), t: blob.type || "", s: blob.size, v: 2 }, $("#lk-pw").value,
        big ? (f) => { out.textContent = `Locking… ${Math.round(f * 100)}%`; } : null);
      const res = fmt === "html" ? new Blob([selfOpeningHTML(new Uint8Array(await c.arrayBuffer()), name)], { type: "text/html" }) : new Blob([c], { type: "application/octet-stream" });
      const outName = name + (fmt === "html" ? ".locked.html" : ".locked");
      out.innerHTML = `<b>LOCKED ✓</b> ${esc(outName)} · ${fmtBytes(res.size)}<div id="lk-sv"></div>`;
      saveBar($("#lk-sv"), res, outName, "Send the file however you like. Share the password separately.");
      $("#lk-pw").value = $("#lk-pw2").value = ""; check();
    } catch (e) { out.className = "result bad"; out.textContent = "Couldn't lock: " + (e.message || e); }
  };
  $("#ul-pick").onclick = () => $("#ul-file").click();
  $("#ul-file").onchange = (e) => { ulFile = e.target.files[0] || null; e.target.value = ""; $("#ul-name").textContent = ulFile ? ulFile.name : ""; check(); };
  $("#ul-pw").addEventListener("keydown", (e) => { if (e.key === "Enter" && !$("#ul-go").disabled) $("#ul-go").click(); });
  $("#ul-go").onclick = async () => {
    const out = $("#ul-out"); out.hidden = false; out.className = "result"; out.textContent = "Unlocking…";
    try {
      const pw = $("#ul-pw").value, magic = (b) => new TextDecoder().decode(b.subarray(0, 8));
      let src = ulFile, start = new Uint8Array(await src.slice(0, 8).arrayBuffer());
      if (magic(start) !== "CLOAKLK2" && magic(start) !== "AIDCLCK1") { // a self-opening .html: take the locked data out of it
        const m = /<script id="aidc-data" type="application\/octet-stream">([A-Za-z0-9+/=\s]+)<\/script>/.exec(await src.text());
        if (!m) throw new Error("This isn't a file locked with this app.");
        const b = atob(m[1].replace(/\s/g, "")), c = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) c[i] = b.charCodeAt(i);
        src = new Blob([c]); start = c.subarray(0, 8);
      }
      let meta, blob;
      if (magic(start) === "CLOAKLK2") {
        ({ meta, blob } = await CLOAK_UNLOCK2(src, pw, src.size > 20e6 ? (f) => { out.textContent = `Unlocking… ${Math.round(f * 100)}%`; } : null));
      } else {
        const r = await unlockBytes(new Uint8Array(await src.arrayBuffer()), pw); meta = r.meta;
        blob = new Blob([r.data], { type: meta.t || "application/octet-stream" });
      }
      out.innerHTML = `<b>UNLOCKED ✓</b> ${esc(meta.n)} · ${fmtBytes(blob.size)}<div id="ul-sv"></div>`;
      saveBar($("#ul-sv"), blob, meta.n || "file"); $("#ul-pw").value = ""; check();
    } catch (e) { out.className = "result bad"; out.textContent = e.message || String(e); }
  };
};

// ===================== PDF =====================
TOOL_INIT.pdf = () => {
  const docs = []; let pages = [], uid = 0, shrinkQ = "mid";
  const status = (t) => ($("#pd-status").textContent = t || "");
  $("#pd-pick").onclick = () => $("#pd-file").click();
  $("#pd-file").onchange = (e) => { add([...e.target.files]); e.target.value = ""; };
  TOOL_DROP.pdf = (fs) => add(fs);
  wireDrop($("#t-pdf"));
  segPick($("#pd-shrinkopts .seg"), "q", (q) => (shrinkQ = q));
  async function add(files) {
    let lib; try { status("Loading PDF tools…"); lib = await pdfjs(); } catch (e) { status("Couldn't load the PDF tools: " + e.message); return; }
    for (const f of files) {
      const isPdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
      try {
        if (isPdf) {
          status(`Reading ${f.name}…`);
          const bytes = new Uint8Array(await f.arrayBuffer());
          let pdoc; try { pdoc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false, enableXfa: false }).promise; }
          catch (e) { status(/password/i.test(e && (e.name + e.message)) ? `${f.name} is password-protected. Remove the password first.` : `${f.name}: couldn't read this PDF.`); continue; }
          const di = docs.push({ name: f.name, bytes, pdoc, lib: null }) - 1;
          for (let i = 1; i <= pdoc.numPages; i++) {
            status(`Reading ${f.name}: page ${i} of ${pdoc.numPages}…`);
            const pg = await pdoc.getPage(i); const view = pg.view;
            const p = { id: ++uid, doc: di, idx: i - 1, base: pg.rotate || 0, rot: 0, W: view[2] - view[0], H: view[3] - view[1], x0: view[0], y0: view[1], sel: false, ov: [], src: f.name };
            pages.push(p); await thumb(p);
          }
        } else if (/^image\//.test(f.type) || isHeic(f)) {
          status(`Reading ${f.name}…`);
          const cv = await decodeToCanvas(f), png = /png/i.test(f.type);
          const img = { bytes: new Uint8Array(await (await canvasBlob(cv, png ? "image/png" : "image/jpeg", 0.9)).arrayBuffer()), png, w: cv.width, h: cv.height };
          const land = cv.width > cv.height, W = land ? 842 : 595, H = land ? 595 : 842;
          const p = { id: ++uid, doc: -1, img, base: 0, rot: 0, W, H, x0: 0, y0: 0, sel: false, ov: [], src: f.name };
          pages.push(p); await thumb(p, cv);
        } else status(`${f.name}: not a PDF or photo, skipped.`);
      } catch (e) { status(`${f.name}: ${e.message || "couldn't add this file."}`); }
    }
    if (pages.length && !/protected|couldn't|skipped|not a PDF/i.test($("#pd-status").textContent)) status(""); draw();
    if (pages.length) requestAnimationFrame(() => showTop($("#pd-work")));
  }
  // Render a page (or image page) to a canvas at the given width, with the page's current rotation.
  async function renderPage(p, cssW, rot) {
    const R = ((p.base + p.rot + (rot || 0)) % 360 + 360) % 360;
    if (p.doc >= 0) {
      const pg = await docs[p.doc].pdoc.getPage(p.idx + 1), v1 = pg.getViewport({ scale: 1, rotation: R });
      const vp = pg.getViewport({ scale: cssW / v1.width, rotation: R }), cv = document.createElement("canvas");
      cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
      const c = cv.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: c, viewport: vp }).promise;
      await drawOverlays(c, p, new DOMMatrix(vp.transform)); return { cv, R };
    }
    const sw = R % 180 ? p.H : p.W, sh = R % 180 ? p.W : p.H, k = cssW / sw, cv = document.createElement("canvas");
    cv.width = Math.ceil(sw * k); cv.height = Math.ceil(sh * k); const c = cv.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
    c.translate(cv.width / 2, cv.height / 2); c.rotate(R * Math.PI / 180);
    const im = await createImageBitmap(new Blob([p.img.bytes])), f = Math.min((p.W - 48) / p.img.w, (p.H - 48) / p.img.h) * k;
    c.drawImage(im, -p.img.w * f / 2, -p.img.h * f / 2, p.img.w * f, p.img.h * f);
    await drawOverlays(c, p, new DOMMatrix().translate(cv.width / 2, cv.height / 2).rotate(R).scale(k, -k).translate(-p.W / 2, -p.H / 2)); return { cv, R };
  }
  // Signatures and text already added, drawn exactly where they will be in the saved PDF.
  async function drawOverlays(c, p, T) {
    for (const o of p.ov) {
      if (!o.bmp) o.bmp = await createImageBitmap(new Blob([o.png], { type: "image/png" }));
      c.save(); c.setTransform(T.multiply(new DOMMatrix(o.m)).translate(0, o.h).scale(1, -1));
      c.drawImage(o.bmp, 0, 0, o.w, o.h); c.restore();
    }
  }
  async function thumb(p) { const { cv } = await renderPage(p, Math.round(300 * Math.min(2, devicePixelRatio || 1))); p.thumb = cv.toDataURL("image/jpeg", 0.85); }
  function draw() {
    $("#pd-work").hidden = !pages.length;
    $("#pd-count").textContent = `${pages.length} page${pages.length === 1 ? "" : "s"} from ${new Set(pages.map((p) => p.src)).size} file(s)` + (pages.some((p) => p.sel) ? ` · ${pages.filter((p) => p.sel).length} selected` : "");
    $("#pd-pages").innerHTML = pages.map((p, i) => `<div class="pg${p.sel ? " sel" : ""}" draggable="true" data-id="${p.id}">
      <label class="pick"><input type="checkbox" data-a="sel" ${p.sel ? "checked" : ""}>${i + 1}</label>${p.ov.length ? `<button type="button" class="sigmark" data-a="unsign" title="Remove the last thing you added to this page">ADDED${p.ov.length > 1 ? " ×" + p.ov.length : ""} ✕</button>` : ""}
      <button type="button" class="th" data-a="view" title="See this page large"><img alt="Page ${i + 1}" src="${p.thumb}"><span class="zoom">🔍 VIEW</span></button>
      <div class="meta2"><span title="${esc(p.src)}">${esc(p.src)}</span></div>
      <div class="btns"><button type="button" data-a="left" aria-label="Move left">◀</button><button type="button" data-a="rot" aria-label="Rotate">⟳</button><button type="button" data-a="right" aria-label="Move right">▶</button><button type="button" class="del" data-a="del" aria-label="Delete page">✕</button></div></div>`).join("");
    $("#pd-out").hidden = true;
  }
  $("#pd-pages").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return;
    const id = +b.closest(".pg").dataset.id, i = pages.findIndex((p) => p.id === id), p = pages[i], a = b.dataset.a;
    if (a === "sel") { p.sel = b.checked; draw(); return; }
    if (a === "unsign") { p.ov.pop(); await thumb(p); draw(); if (pv.open) showPv(); return; }
    if (a === "view") { openPv(i); return; }
    if (a === "del") pages.splice(i, 1);
    if (a === "left" && i > 0) [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
    if (a === "right" && i < pages.length - 1) [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]];
    if (a === "rot") { p.rot = (p.rot + 90) % 360; await thumb(p); }
    draw();
  });
  let dragId = null; const grid = $("#pd-pages");
  grid.addEventListener("dragstart", (e) => { const c = e.target.closest(".pg"); if (!c) return; dragId = +c.dataset.id; c.classList.add("drag"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "page"); });
  grid.addEventListener("dragend", () => { dragId = null; draw(); });
  grid.addEventListener("dragover", (e) => { if (dragId != null) e.preventDefault(); });
  grid.addEventListener("drop", (e) => {
    if (dragId == null) return; e.preventDefault(); e.stopPropagation();
    const c = e.target.closest(".pg"); if (!c) return; const to = pages.findIndex((p) => p.id === +c.dataset.id), from = pages.findIndex((p) => p.id === dragId);
    if (to < 0 || from < 0 || to === from) return; const [m] = pages.splice(from, 1); pages.splice(to, 0, m); dragId = null; draw();
  });
  $("#pd-selall").onclick = () => { const all = pages.every((p) => p.sel); pages.forEach((p) => (p.sel = !all)); draw(); };
  $("#pd-clear").onclick = () => { pages = []; docs.length = 0; draw(); status(""); };

  // ---- build a PDF from pages (rotation and signatures applied; no metadata) ----
  async function build(list) {
    await loadScript("pdflib"); const L = window.PDFLib;
    const out = await L.PDFDocument.create({ updateMetadata: false });
    for (const p of list) {
      let page;
      if (p.doc >= 0) {
        const d = docs[p.doc];
        if (!d.lib) {
          try { d.lib = await L.PDFDocument.load(d.bytes, { updateMetadata: false }); }
          catch (e) {
            if (!/encrypt/i.test(e && e.message)) throw e;
            d.bytes = await unlockRestricted(d.bytes); d.restricted = true;
            d.lib = await L.PDFDocument.load(d.bytes, { updateMetadata: false });
          }
        }
        [page] = await out.copyPages(d.lib, [p.idx]); out.addPage(page);
      } else {
        page = out.addPage([p.W, p.H]); const im = p.img.png ? await out.embedPng(p.img.bytes) : await out.embedJpg(p.img.bytes);
        const f = Math.min((p.W - 48) / p.img.w, (p.H - 48) / p.img.h), w = p.img.w * f, h = p.img.h * f;
        page.drawImage(im, { x: (p.W - w) / 2, y: (p.H - h) / 2, width: w, height: h });
      }
      page.setRotation(L.degrees((p.base + p.rot) % 360));
      for (const o of p.ov) {
        page.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(...o.m));
        let done = false;
        if (o.text) {
          try {
            const fk = o.bold ? "_aidcBold" : "_aidcFont";
            if (!out[fk]) out[fk] = await out.embedFont(o.bold ? L.StandardFonts.HelveticaBold : L.StandardFonts.Helvetica);
            out[fk].encodeText(o.text); // throws if the standard font can't write these letters
            const hex = o.ink.replace("#", ""), c = [0, 2, 4].map((i) => parseInt(hex.substr(i, 2), 16) / 255);
            page.drawText(o.text, { x: o.tx, y: o.ty, size: o.size, font: out[fk], color: L.rgb(c[0], c[1], c[2]) });
            done = true;
          } catch (e) { done = false; }
        }
        if (!done) page.drawImage(await out.embedPng(o.png), { x: 0, y: 0, width: o.w, height: o.h });
        page.pushOperators(L.popGraphicsState());
      }
    }
    return out.save({ useObjectStreams: true });
  }
  const rnote = () => docs.some((d) => d.restricted) ? `<p class="hint">One of these PDFs had editing restrictions set by whoever made it (it opened without a password). The saved copy doesn't keep those restrictions.</p>` : "";
  const outName = (suffix) => (docs.length === 1 ? baseName(docs[0].name) : pages.length && pages[0].src ? baseName(pages[0].src) : "document") + suffix;
  async function run(label, fn) {
    const o = $("#pd-out"); o.hidden = false; o.className = "result"; o.textContent = label;
    try { await fn(o); } catch (e) { o.className = "result bad"; o.textContent = "Something went wrong: " + (e.message || e); console.error(e); }
  }
  $("#pd-save").onclick = () => run("Building your PDF…", async (o) => {
    const b = new Blob([await build(pages)], { type: "application/pdf" }), n = outName(docs.length > 1 || pages.some((p) => p.doc < 0) ? "_merged.pdf" : "_edited.pdf");
    o.innerHTML = `<b>READY ✓</b> ${pages.length} page${pages.length === 1 ? "" : "s"} · ${fmtBytes(b.size)}${rnote()}<div id="pd-sv"></div>`; saveBar($("#pd-sv"), b, n);
  });
  $("#pd-extract").onclick = () => { const sel = pages.filter((p) => p.sel); if (!sel.length) { const o = $("#pd-out"); o.hidden = false; o.className = "result bad"; o.textContent = "Tick the pages you want first (the box at the top-left of each page)."; return; }
    run("Extracting…", async (o) => { const b = new Blob([await build(sel)], { type: "application/pdf" }); o.innerHTML = `<b>READY ✓</b> ${sel.length} selected page${sel.length === 1 ? "" : "s"} · ${fmtBytes(b.size)}${rnote()}<div id="pd-sv"></div>`; saveBar($("#pd-sv"), b, outName("_pages.pdf")); }); };
  $("#pd-split").onclick = () => run("Splitting…", async (o) => {
    const entries = []; for (let i = 0; i < pages.length; i++) { o.textContent = `Splitting: page ${i + 1} of ${pages.length}…`; entries.push({ name: `${outName("")}_page-${String(i + 1).padStart(3, "0")}.pdf`, blob: new Blob([await build([pages[i]])]) }); }
    const z = await makeZip(entries); o.innerHTML = `<b>READY ✓</b> ${entries.length} PDFs in one .zip · ${fmtBytes(z.size)}${rnote()}<div id="pd-sv"></div>`; saveBar($("#pd-sv"), z, outName("_pages.zip"));
  });
  $("#pd-shrink").onclick = () => ($("#pd-shrinkopts").hidden = !$("#pd-shrinkopts").hidden);
  $("#pd-shrinkgo").onclick = () => run("Shrinking…", async (o) => {
    const Q = { small: [96, 0.55], mid: [130, 0.7], sharp: [200, 0.82] }[shrinkQ], orig = await build(pages), lib = await pdfjs();
    await loadScript("pdflib"); const L = window.PDFLib, src = await lib.getDocument({ data: orig.slice(), isEvalSupported: false }).promise, out = await L.PDFDocument.create({ updateMetadata: false });
    for (let i = 1; i <= src.numPages; i++) {
      o.textContent = `Shrinking: page ${i} of ${src.numPages}…`;
      const pg = await src.getPage(i), v = pg.getViewport({ scale: Q[0] / 72, rotation: pg.rotate }), cv = document.createElement("canvas");
      cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height); const c = cv.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: c, viewport: v }).promise;
      const im = await out.embedJpg(new Uint8Array(await (await canvasBlob(cv, "image/jpeg", Q[1])).arrayBuffer()));
      const w = v.width * 72 / Q[0], h = v.height * 72 / Q[0], np = out.addPage([w, h]); np.drawImage(im, { x: 0, y: 0, width: w, height: h });
    }
    const b = new Blob([await out.save({ useObjectStreams: true })], { type: "application/pdf" });
    o.innerHTML = `<b>READY ✓</b> ${fmtBytes(orig.length)} → <b>${fmtBytes(b.size)}</b>${b.size >= orig.length ? " (no smaller: this PDF is already compact, keep the original)" : ""}${rnote()}<div id="pd-sv"></div>`; saveBar($("#pd-sv"), b, outName("_small.pdf"));
  });

  // ---- large page preview ----
  const pv = $("#pvdlg"); let pvAt = 0, pvBusy = 0;
  function openPv(i) { pvAt = Math.max(0, Math.min(pages.length - 1, i)); if (!pv.open) pv.showModal(); showPv(); }
  async function showPv() {
    if (!pages.length) { pv.close(); return; }
    const p = pages[pvAt], my = ++pvBusy, R0 = ((p.base + p.rot) % 360 + 360) % 360, aspect = R0 % 180 ? p.H / p.W : p.W / p.H;
    $("#pv-title").textContent = `PAGE ${pvAt + 1} OF ${pages.length}`;
    $("#pv-prev").disabled = pvAt === 0; $("#pv-next").disabled = pvAt === pages.length - 1;
    $("#pv-info").textContent = (p.ov.length ? `${p.ov.length} item${p.ov.length === 1 ? "" : "s"} added · ` : "") + p.src;
    $("#pv-undo").hidden = !p.ov.length;
    const cssW = Math.floor(Math.max(200, Math.min(pv.querySelector(".db").clientWidth - 4, (innerHeight / ZOOM() - 235) * aspect))), dpr = Math.min(3, (devicePixelRatio || 1) * ZOOM());
    const { cv } = await renderPage(p, Math.round(cssW * dpr));
    if (my !== pvBusy) return; // a newer page was asked for meanwhile
    const out = $("#pv-cv"); out.width = cv.width; out.height = cv.height; out.getContext("2d").drawImage(cv, 0, 0); out.style.width = cssW + "px";
  }
  $("#pv-prev").onclick = () => openPv(pvAt - 1); $("#pv-next").onclick = () => openPv(pvAt + 1);
  $("#pvx").onclick = () => pv.close();
  let signAt = null;
  $("#pv-sign").onclick = () => { pv.close(); signAt = pvAt; $("#pd-sign").click(); };
  $("#pv-undo").onclick = async () => { const p = pages[pvAt]; p.ov.pop(); await thumb(p); draw(); showPv(); };
  document.addEventListener("keydown", (e) => { if (!pv.open) return; if (e.key === "ArrowLeft" && pvAt > 0) openPv(pvAt - 1); if (e.key === "ArrowRight" && pvAt < pages.length - 1) openPv(pvAt + 1); });
  let pvX = null; // swipe left/right on phones
  $("#pv-cv").addEventListener("pointerdown", (e) => (pvX = e.clientX));
  $("#pv-cv").addEventListener("pointerup", (e) => { if (pvX == null) return; const d = e.clientX - pvX; pvX = null; if (d < -50 && pvAt < pages.length - 1) openPv(pvAt + 1); if (d > 50 && pvAt > 0) openPv(pvAt - 1); });

  // ---- signing and typed text ----
  const dlg = $("#sigdlg"), pad = $("#sig-pad");
  // low-latency canvas: strokes appear under the pen without waiting for the next screen refresh
  const pc = pad.getContext("2d", { desynchronized: true }) || pad.getContext("2d");
  let inked = false, sigPng = null, sigW = 0, sigH = 0, kind = "draw", ink = "#111111", curText = "", penW = 8, strokes = [];
  segPick($("#sig-kind"), "k", (k) => { kind = k; $("#sig-drawp").hidden = k !== "draw"; $("#sig-textp").hidden = k !== "text"; if (k === "text") setTimeout(() => $("#sig-text").focus(), 50); });
  segPick($("#sig-ink"), "ink", (c) => (ink = c));
  function resetPad() { pc.clearRect(0, 0, pad.width, pad.height); inked = false; strokes = []; }
  pc.lineCap = pc.lineJoin = "round"; pc.strokeStyle = pc.fillStyle = "#222"; pc.lineWidth = penW;
  // Every stroke is remembered, so changing the pen thickness redraws the signature already drawn.
  function redrawPad() {
    pc.clearRect(0, 0, pad.width, pad.height); pc.lineWidth = penW;
    const keep = pts; for (const s of strokes) { pts = []; dot(s[0]); for (const p of s) addPoint(p, true); finish(); } pts = keep;
  }
  segPick($("#sig-thick"), "w", (w) => { penW = +w; redrawPad(); });
  let pts = null;
  const pp = (e) => { const b = pad.getBoundingClientRect(); return [(e.clientX - b.left) * pad.width / b.width, (e.clientY - b.top) * pad.height / b.height]; };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dot = (p) => { pc.beginPath(); pc.arc(p[0], p[1], penW / 2, 0, 7); pc.fill(); };
  function finish() { if (pts && pts.length > 1) { const a = mid(pts[pts.length - 2], pts[pts.length - 1]), b = pts[pts.length - 1]; pc.beginPath(); pc.moveTo(a[0], a[1]); pc.lineTo(b[0], b[1]); pc.stroke(); } }
  function addPoint(p, replay) { // smooth curve through the midpoints of the pen's path
    const n = pts.length; pts.push(p); if (!replay) strokes[strokes.length - 1].push(p);
    if (n === 0) return;
    const a = n >= 2 ? mid(pts[n - 2], pts[n - 1]) : pts[n - 1], m = mid(pts[n - 1], p);
    pc.beginPath(); pc.moveTo(a[0], a[1]); pc.quadraticCurveTo(pts[n - 1][0], pts[n - 1][1], m[0], m[1]); pc.stroke();
  }
  pad.addEventListener("pointerdown", (e) => { pad.setPointerCapture(e.pointerId); const p = pp(e); pts = []; strokes.push([]); pc.lineWidth = penW; dot(p); addPoint(p); inked = true; e.preventDefault(); });
  pad.addEventListener("pointermove", (e) => {
    if (!pts) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; // every point the pen reported, not just one per frame
    for (const ev of evs.length ? evs : [e]) addPoint(pp(ev));
  });
  ["pointerup", "pointercancel"].forEach((t) => pad.addEventListener(t, () => { finish(); pts = null; }));
  $("#sig-clr").onclick = () => { if (kind === "draw") resetPad(); else { $("#sig-text").value = ""; $("#sig-text").focus(); } };
  $("#sig-date").onclick = () => { $("#sig-text").value = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }); };
  let lastText = ""; $("#sig-name").onclick = () => ($("#sig-text").value = lastText);
  $("#pd-sign").onclick = () => {
    $("#sig-page").innerHTML = pages.map((p, i) => `<option value="p${i}">Page ${i + 1}</option>`).join("");
    const want = signAt != null ? signAt : pages.findIndex((p) => p.sel); signAt = null; if (want >= 0) $("#sig-page").value = "p" + want;
    $("#sig-name").hidden = !lastText; if (lastText) $("#sig-name").textContent = "USE: " + (lastText.length > 24 ? lastText.slice(0, 24) + "…" : lastText);
    $("#sig-step1").hidden = false; $("#sig-step2").hidden = true; dlg.showModal();
  };
  $("#sigx").onclick = () => dlg.close();
  $("#sig-back").onclick = () => { $("#sig-step1").hidden = false; $("#sig-step2").hidden = true; };
  $("#sig-text").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#sig-next").click(); });
  const TFONT = 'Helvetica, Arial, "Liberation Sans", sans-serif', TPX = 96, TPAD = 6;
  let placing = null, curBold = false;
  $("#sig-next").onclick = async () => {
    let t;
    if (kind === "draw") {
      if (!inked) { pad.animate([{ boxShadow: "0 0 0 3px #ff5c7c" }, { boxShadow: "none" }], 600); return; }
      const d = pc.getImageData(0, 0, pad.width, pad.height).data; let x0 = pad.width, y0 = pad.height, x1 = 0, y1 = 0;
      for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (d[(y * pad.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      t = document.createElement("canvas"); t.width = x1 - x0 + 12; t.height = y1 - y0 + 12;
      const tc = t.getContext("2d"); tc.drawImage(pad, x0 - 6, y0 - 6, t.width, t.height, 0, 0, t.width, t.height);
      tc.globalCompositeOperation = "source-in"; tc.fillStyle = ink; tc.fillRect(0, 0, t.width, t.height); // chosen ink colour
      curText = "";
    } else {
      const text = $("#sig-text").value.trim();
      if (!text) { $("#sig-text").animate([{ boxShadow: "0 0 0 3px #ff5c7c" }, { boxShadow: "none" }], 600); $("#sig-text").focus(); return; }
      curBold = $("#sig-bold").checked; const F = `${curBold ? "bold " : ""}${TPX}px ${TFONT}`;
      t = document.createElement("canvas"); const tc = t.getContext("2d"); tc.font = F;
      t.width = Math.ceil(tc.measureText(text).width) + TPAD * 2; t.height = Math.ceil(TPX * 1.25);
      const c2 = t.getContext("2d"); c2.font = F; c2.fillStyle = ink; c2.textBaseline = "alphabetic"; c2.fillText(text, TPAD, TPX * 0.95);
      curText = text; lastText = text;
    }
    sigW = t.width; sigH = t.height;
    sigPng = new Uint8Array(await (await canvasBlob(t, "image/png")).arrayBuffer()); $("#sig-img").src = t.toDataURL("image/png");
    const p = pages[+$("#sig-page").value.slice(1)], R0 = ((p.base + p.rot) % 360 + 360) % 360, aspect = R0 % 180 ? p.H / p.W : p.W / p.H;
    // the whole page must fit on screen, so it can be dragged anywhere without scrolling
    const dispW = Math.floor(Math.max(160, Math.min(700, $("#sigdlg .db").clientWidth - 4, (innerHeight / ZOOM() - 250) * aspect))), { cv, R } = await renderPage(p, dispW);
    const pcv = $("#sig-pagecv"); pcv.width = cv.width; pcv.height = cv.height; pcv.getContext("2d").drawImage(cv, 0, 0); pcv.style.width = cv.width + "px";
    // start at a sensible size: a signature about a third of the page wide; text about 12 pt high
    const ptPerPx = (R % 180 ? p.H : p.W) / cv.width;
    // text starts at 14 pt, but never less than 18 px tall on screen so it's easy to see and grab
    let bw = kind === "draw" ? cv.width * 0.35 : Math.max(14 * 1.25 / ptPerPx, 18) * sigW / sigH; bw = Math.min(bw, cv.width * 0.9);
    const bh = bw * sigH / sigW; placing = { p, R, x: (cv.width - bw) / 2, y: Math.min(cv.height * 0.7, cv.height - bh - 4), w: bw, h: bh, cw: cv.width, ch: cv.height, text: curText, bold: kind === "text" && curBold, ink };
    $("#sig-step1").hidden = true; $("#sig-step2").hidden = false; placeBox(); // place once the preview is on screen and has its real size
  };
  // "placing" is kept in the preview canvas's own pixels. The canvas can be shown smaller (squeezed to fit a
  // phone) or larger (PC screens are scaled up), so convert both ways from its real on-screen size.
  const cssPerPx = () => { const c = $("#sig-pagecv"); return c.clientWidth / c.width || 1; };       // layout pixels per canvas pixel
  const pxPerScreen = () => { const c = $("#sig-pagecv"); return c.width / c.getBoundingClientRect().width || 1; }; // canvas pixels per screen pixel
  function placeBox() {
    if (!placing) return; const b = $("#sig-box"), s = placing, k = cssPerPx();
    b.style.left = s.x * k + "px"; b.style.top = s.y * k + "px"; b.style.width = s.w * k + "px"; b.style.height = s.h * k + "px";
  }
  addEventListener("resize", () => { if (dlg.open && !$("#sig-step2").hidden) placeBox(); });
  (function () { // drag and resize
    const box = $("#sig-box"); let st = null;
    box.addEventListener("pointerdown", (e) => { if (!placing) return; box.setPointerCapture(e.pointerId); st = { mode: e.target.classList.contains("grip") ? "size" : "move", sx: e.clientX, sy: e.clientY, x: placing.x, y: placing.y, w: placing.w, h: placing.h }; e.preventDefault(); });
    box.addEventListener("pointermove", (e) => {
      if (!st) return; const r = pxPerScreen(), dx = (e.clientX - st.sx) * r, dy = (e.clientY - st.sy) * r, s = placing; // finger movement in canvas pixels
      if (st.mode === "move") { s.x = Math.min(Math.max(0, st.x + dx), s.cw - s.w); s.y = Math.min(Math.max(0, st.y + dy), s.ch - s.h); }
      else { s.w = Math.min(Math.max(16 * r, st.w + dx), s.cw - s.x); s.h = s.w * sigH / sigW; if (s.y + s.h > s.ch) { s.h = s.ch - s.y; s.w = s.h * sigW / sigH; } }
      placeBox();
    });
    ["pointerup", "pointercancel"].forEach((t) => box.addEventListener(t, () => (st = null)));
  })();
  $("#sig-apply").onclick = async () => {
    const { p, R, x, y, w, h, cw, text, bold, ink: col } = placing, dispW = R % 180 ? p.H : p.W, k = dispW / cw; // display pixels → PDF points
    const X0 = x * k, Y0 = y * k, ww = w * k, hh = h * k, W = p.W, H = p.H;
    // Matrix taking the upright item (0..ww × 0..hh) to the page's own (unrotated) coordinates.
    let m;
    if (R === 0) m = [1, 0, 0, 1, X0, H - Y0 - hh];
    else if (R === 90) m = [0, 1, -1, 0, Y0 + hh, X0];
    else if (R === 180) m = [-1, 0, 0, -1, W - X0, Y0 + hh];
    else m = [0, -1, 1, 0, W - Y0 - hh, H - X0];
    m[4] += p.x0; m[5] += p.y0;
    const s = ww / sigW; // points per preview pixel
    p.ov.push({ png: sigPng, m, w: ww, h: hh, text, bold, ink: col, size: TPX * s, tx: TPAD * s, ty: (sigH - TPX * 0.95) * s });
    dlg.close(); await thumb(p); draw(); openPv(pages.indexOf(p)); // show the result straight away
    const o = $("#pd-out"); o.hidden = false; o.className = "result"; o.innerHTML = `${text ? "Text" : "Signature"} added to page ${pages.indexOf(p) + 1}. Add more, or use <b>SAVE AS ONE PDF</b> to save. (Tap the pink <b>ADDED ✕</b> tag on a page to remove the last thing added.)`;
  };
};
