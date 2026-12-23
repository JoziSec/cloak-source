// sw.js — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

// JoziSec Cloak: offline support and Android "Share to" support.
// The app never sends files anywhere. This worker only keeps the app's own files
// on the device so it opens without internet, and hands shared files to the page.
const VERSION = "np-0.2.3";              // change this when you upload a new version
const BUILD = "1";                       // raise this for a small fix that keeps the version number, so installed apps still update
const CACHE = VERSION + "-" + BUILD;
const APP = ["./", "./index.html", "./manifest.webmanifest", "./jozisec-icon-192.png", "./jozisec-icon-512.png",
             "./jozisec-icon-maskable-512.png", "./jozisec-icon-apple-180.png", "./jozisec-favicon.png",
             "./vendor/pdf-lib.min.js", "./vendor/pdf.min.js", "./vendor/pdf.worker.min.js", "./vendor/libheif-bundle.js",
             "./vendor/jsQR.js", "./vendor/qpdf.js", "./vendor/zxcvbn.js", "./vendor/eff-words.js"];
const SHARED = "np-shared";

self.addEventListener("install", (e) => {
  // cache: "reload" skips the browser's own short-term copy, so an update always gets the new files.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

// Only Cloak's own old copies ("np-...") are removed. Other JoziSec apps share this web address and keep their files here too.
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("np-") && k !== CACHE && k !== SHARED).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // Files shared from another app (Android): keep them on the device for the page, then open the app.
  if (e.request.method === "POST" && url.pathname.endsWith("/share-target")) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const c = await caches.open(SHARED);
      for (const k of await c.keys()) await c.delete(k);
      let i = 0;
      for (const f of form.getAll("files")) {
        if (!(f instanceof File)) continue;
        await c.put(`./shared/${i++}`, new Response(f, { headers: { "x-name": encodeURIComponent(f.name || "shared-file"), "content-type": f.type || "application/octet-stream" } }));
      }
      return Response.redirect(new URL("./?shared=" + i, self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== "GET") return;
  // App files: from the device first, so it works offline.
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match("./index.html"))));
});
