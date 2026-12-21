// tools.js — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

// ===================== Toolkit: tabs, shared helpers and the six tools =====================
// Runs inside the main script block, so it shares $, esc, size, extOf, E, MemFS, canPick, canShareFiles, MIME, writeWithPicker.

// ---------- home screen and navigation ----------
// The app opens on a home screen with a grid of tools. Each tool is its own view (#clean, #pdf …);
// the phone's back gesture and the ‹ ALL TOOLS button both return to the home screen.
const TABS = [["clean", "SCAN & CLEAN"], ["redact", "REDACT"], ["pdf", "PDF TOOLS"], ["scanner", "DOC SCANNER"], ["lock", "LOCK"], ["convert", "CONVERT"], ["qr", "QR CODES"], ["pass", "PASSWORDS"]];
const TITLE = Object.fromEntries(TABS);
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
$("#tiles").addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) { e.preventDefault(); go(b.dataset.go, "push"); } });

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

// ===================== REDACT =====================
TOOL_INIT.redact = () => {
  // Two canvases: "ocv" holds the real result (photo + effects, what gets saved);
  // "cv" is what you see: the result plus the selection outline and handles, which are never saved.
  const cv = $("#rd-canvas"), ctx = cv.getContext("2d"), ocv = document.createElement("canvas"), octx = ocv.getContext("2d");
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
    if (e.key === "Escape") { select(-1); render(); }
  });
  TOOL_DROP.redact = (files) => { const f = files.find((x) => /^image\//.test(x.type) || isHeic(x)); if (f) open(f); };
  wireDrop($("#t-redact"));
  async function open(file) {
    $("#rd-info").textContent = "Opening…";
    try { src = await decodeToCanvas(file); } catch (e) { $("#rd-info").textContent = e.message; $("#rd-work").hidden = false; return; }
    name = file.name || "photo.jpg"; outType = outFor(name); rects = []; select(-1);
    cv.width = ocv.width = src.width; cv.height = ocv.height = src.height;
    $("#rd-empty").hidden = true; $("#rd-work").hidden = false; fit(); render();
    requestAnimationFrame(() => showTop($("#rd-work")));
  }
  // the whole photo fits on screen, so every part can be reached without scrolling while drawing
  // On phones the photo takes at most ~55% of the screen height, so there is always room above and below
  // it to scroll with a finger (touching the photo draws).
  function fit() {
    if (!src) return; const st = cv.parentElement, vh = innerHeight / ZOOM(), phone = innerWidth / ZOOM() < 700;
    const maxH = phone ? Math.max(200, vh * 0.55) : Math.max(240, vh - 260);
    cv.style.width = Math.floor(Math.min(st.clientWidth, maxH * cv.width / cv.height)) + "px";
  }
  addEventListener("resize", () => { if (tab === "redact") fit(); });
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
    $("#rd-info").textContent = rects.length ? `${rects.length} area${rects.length === 1 ? "" : "s"} hidden · ${cv.width}×${cv.height}` + (sel >= 0 ? " · drag to move, corners to resize" : " · tap a shape to adjust it") : `${cv.width}×${cv.height} · nothing hidden yet`;
    if (!act) refreshSave();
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
    if (!src) return; cv.setPointerCapture(e.pointerId); const p = pt(e), h = hit(p);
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

// ===================== DOCUMENT SCANNER =====================
// Photos of pages become straight, cleaned-up scans, then one PDF (or JPGs). Everything runs here:
// finding the page, straightening it (a perspective warp), and the looks (clean / grey / black & white).
// Pure image maths, kept outside TOOL_INIT so it can be tested on its own.
const SCAN = (() => {
  const SRC_MAX = 4096, OUT_MAX = 2480;
  // Find the page: on a small grey copy, the page is the biggest bright area (paper on a darker surface).
  // Its four corners are the points furthest towards each corner of the photo.
  function detect(cv) {
    const W = cv.width, H = cv.height, k = Math.min(1, 360 / Math.max(W, H));
    const w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
    const t = document.createElement("canvas"); t.width = w; t.height = h;
    const tc = t.getContext("2d", { willReadFrequently: true }); tc.drawImage(cv, 0, 0, w, h);
    const d = tc.getImageData(0, 0, w, h).data, g = new Float32Array(w * h), b = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // 5x5 blur, so text doesn't break the page apart
      let s = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -2; dx <= 2; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; s += g[yy * w + xx]; n++; } }
      b[y * w + x] = s / n;
    }
    const hist = new Float64Array(256); for (let i = 0; i < w * h; i++) hist[Math.min(255, b[i] | 0)]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = -1, thr = 128;   // Otsu's threshold
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = w * h - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; thr = i; }
    }
    const lab = new Int32Array(w * h), q = new Int32Array(w * h); let bestN = 0, bestL = 0, L = 0;
    for (let s0 = 0; s0 < w * h; s0++) {
      if (lab[s0] || b[s0] <= thr) continue; L++; let qh = 0, qt = 0, n = 0; q[qt++] = s0; lab[s0] = L;
      while (qh < qt) {
        const p = q[qh++]; n++; const x = p % w, y = (p / w) | 0;
        if (x > 0 && !lab[p - 1] && b[p - 1] > thr) { lab[p - 1] = L; q[qt++] = p - 1; }
        if (x < w - 1 && !lab[p + 1] && b[p + 1] > thr) { lab[p + 1] = L; q[qt++] = p + 1; }
        if (y > 0 && !lab[p - w] && b[p - w] > thr) { lab[p - w] = L; q[qt++] = p - w; }
        if (y < h - 1 && !lab[p + w] && b[p + w] > thr) { lab[p + w] = L; q[qt++] = p + w; }
      }
      if (n > bestN) { bestN = n; bestL = L; }
    }
    const fallback = whole(W, H, 0.04);
    if (!bestL || bestN < w * h * 0.12) return { quad: fallback, found: false };
    let tl = [0, 0, Infinity], tr = [0, 0, -Infinity], br = [0, 0, -Infinity], bl = [0, 0, Infinity];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (lab[y * w + x] !== bestL) continue;
      const s = x + y, dd = x - y;
      if (s < tl[2]) tl = [x, y, s]; if (s > br[2]) br = [x, y, s];
      if (dd > tr[2]) tr = [x, y, dd]; if (dd < bl[2]) bl = [x, y, dd];
    }
    let quad = [tl, tr, br, bl].map(([x, y]) => [Math.min(W, Math.max(0, (x + 0.5) / k)), Math.min(H, Math.max(0, (y + 0.5) / k))]);
    // pull each corner a hair towards the middle, so no sliver of the surface underneath shows along the edges
    const mx = quad.reduce((a, p) => a + p[0], 0) / 4, my = quad.reduce((a, p) => a + p[1], 0) / 4, pull = 0.006 * Math.hypot(W, H);
    quad = quad.map(([x, y]) => { const d = Math.hypot(mx - x, my - y) || 1; return [x + (mx - x) / d * pull, y + (my - y) / d * pull]; });
    const a = area(quad) / (W * H);
    if (a < 0.12 || a > 0.995 || !convex(quad)) return { quad: fallback, found: false };
    return { quad, found: true };
  }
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
const LOCK_MAGIC = new TextEncoder().encode("AIDCLCK1"), LOCK_ITER = 600000;
async function lockKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function lockBytes(bytes, meta, pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const head = new TextEncoder().encode(JSON.stringify(meta)), plain = new Uint8Array(4 + head.length + bytes.length);
  new DataView(plain.buffer).setUint32(0, head.length); plain.set(head, 4); plain.set(bytes, 4 + head.length);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await lockKey(pw, salt, LOCK_ITER), plain));
  const out = new Uint8Array(8 + 4 + 16 + 12 + ct.length);
  out.set(LOCK_MAGIC, 0); new DataView(out.buffer).setUint32(8, LOCK_ITER); out.set(salt, 12); out.set(iv, 28); out.set(ct, 40);
  return out;
}
async function unlockBytes(c, pw) {
  if (c.length < 41 || !LOCK_MAGIC.every((b, i) => c[i] === b)) throw new Error("This isn't a file locked with this app.");
  const iter = new DataView(c.buffer, c.byteOffset).getUint32(8);
  let plain;
  try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.slice(28, 40) }, await lockKey(pw, c.slice(12, 28), iter), c.slice(40))); }
  catch (e) { throw new Error("Wrong password, or the file was damaged."); }
  const hl = new DataView(plain.buffer).getUint32(0), meta = JSON.parse(new TextDecoder().decode(plain.slice(4, 4 + hl)));
  return { meta, data: plain.slice(4 + hl) };
}
function b64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
function selfOpeningHTML(container, displayName) {
  // A small stand-alone page: password box + decrypt with the browser's built-in WebCrypto. No internet needed.
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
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
<p style="margin:18px 0 0;font-size:12px">Made with JoziSec Cloak · AES-256-GCM, PBKDF2-SHA256</p></main>
<script id="aidc-data" type="application/octet-stream">${b64(container)}</script>
<script>
(function(){
var M=document.getElementById("m");
function ub(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
async function go(){
  M.className="";M.textContent="Unlocking…";
  try{
    if(!window.crypto||!crypto.subtle)throw new Error("This browser can't unlock files here. Try Chrome, Edge, Firefox or Safari on a computer.");
    var c=ub(document.getElementById("aidc-data").textContent.trim()),pw=document.getElementById("pw").value;
    var iter=new DataView(c.buffer).getUint32(8);
    var base=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveKey"]);
    var key=await crypto.subtle.deriveKey({name:"PBKDF2",salt:c.slice(12,28),iterations:iter,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["decrypt"]);
    var p;try{p=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:c.slice(28,40)},key,c.slice(40)))}catch(e){throw new Error("Wrong password.")}
    var hl=new DataView(p.buffer).getUint32(0),meta=JSON.parse(new TextDecoder().decode(p.slice(4,4+hl)));
    var blob=new Blob([p.slice(4+hl)],{type:meta.t||"application/octet-stream"}),a=document.createElement("a");
    a.href=URL.createObjectURL(blob);a.download=meta.n||"file";a.className="b";a.textContent="SAVE "+(meta.n||"FILE");
    M.className="ok";M.textContent="Unlocked. ";M.appendChild(document.createElement("br"));M.appendChild(a);a.click();
  }catch(e){M.className="bad";M.textContent=e.message}
}
document.getElementById("go").onclick=go;
document.getElementById("pw").addEventListener("keydown",function(e){if(e.key==="Enter")go()});
})();
<\/script></body></html>`;
}
TOOL_INIT.lock = () => {
  let files = [], fmt = "html", ulFile = null;
  segPick($("#t-lock .seg.big"), "lk", (m) => { $("#lk-lock").hidden = m !== "lock"; $("#lk-unlock").hidden = m !== "unlock"; });
  segPick($("#lk-lock .seg"), "fmt", (f) => { fmt = f; help(); });
  function help() {
    $("#lk-fmthelp").textContent = fmt === "html" ? "The other person double-clicks it and types the password in their browser, on a computer or Android. They don't need this app. (On iPhone, use .LOCKED with this app instead.)"
      : "Opened with this app (UNLOCK A FILE) on any phone or computer. Smaller than the self-opening file.";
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
    const out = $("#lk-out"); out.hidden = false; out.className = "result"; out.textContent = "Locking… (this takes a second on purpose, to slow down password guessing)";
    try {
      let blob, name;
      if (files.length === 1) { blob = files[0]; name = files[0].name; } else { blob = await makeZip(files.map((f, i) => ({ name: uniqueNames(files.map((x) => x.name))[i], blob: f }))); name = "files.zip"; }
      const c = await lockBytes(new Uint8Array(await blob.arrayBuffer()), { n: name, t: blob.type || "", s: blob.size, v: 1 }, $("#lk-pw").value);
      const res = fmt === "html" ? new Blob([selfOpeningHTML(c, name)], { type: "text/html" }) : new Blob([c], { type: "application/octet-stream" });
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
      let c = new Uint8Array(await ulFile.arrayBuffer());
      if (!LOCK_MAGIC.every((b, i) => c[i] === b)) { // a self-opening .html: take the locked data out of it
        const m = /<script id="aidc-data" type="application\/octet-stream">([A-Za-z0-9+/=\s]+)<\/script>/.exec(new TextDecoder().decode(c));
        if (!m) throw new Error("This isn't a file locked with this app.");
        const b = atob(m[1].replace(/\s/g, "")); c = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) c[i] = b.charCodeAt(i);
      }
      const { meta, data } = await unlockBytes(c, $("#ul-pw").value);
      const blob = new Blob([data], { type: meta.t || "application/octet-stream" });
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
