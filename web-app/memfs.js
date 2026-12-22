// memfs.js — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

// In-memory file system for Go's WebAssembly runtime (Node-style fs API).
// Input files can be backed by a Blob and are read lazily, so a large video
// is not copied into memory before it is needed.
(function () {
  const C = { O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_EXCL: 128, O_TRUNC: 512, O_APPEND: 1024, O_SYNC: 4096, O_DIRECTORY: 65536 };
  const files = new Map();             // path -> {data:Uint8Array, size, blob?}
  const dirs = new Set(["/", "/tmp", "/in", "/out"]);
  const fds = new Map();               // fd -> {path, pos, dir, append}
  let nextFd = 100;
  const err = (code) => { const e = new Error(code); e.code = code; return e; };
  const norm = (p) => { p = String(p).replace(/\/+/g, "/"); return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p; };
  const parent = (p) => p.slice(0, p.lastIndexOf("/")) || "/";
  const isDir = (p) => dirs.has(p);
  const stats = (p) => {
    const d = isDir(p), f = files.get(p);
    if (!d && !f) return null;
    const now = Date.now();
    return { dev: 1, ino: 1, mode: d ? 0o40755 : 0o100644, nlink: 1, uid: 0, gid: 0, rdev: 0, size: d ? 0 : f.size,
      blksize: 4096, blocks: 0, atimeMs: now, mtimeMs: now, ctimeMs: now, isDirectory: () => d };
  };
  const ensure = (f, need) => {
    if (f.blob) throw err("EPERM");
    if (need <= f.data.length) return;
    let cap = Math.max(need, f.data.length * 2, 65536);
    const nd = new Uint8Array(cap); nd.set(f.data.subarray(0, f.size)); f.data = nd;
  };
  const decoder = new TextDecoder();
  let outBuf = "";
  const fs = {
    constants: C,
    writeSync(fd, buf) {
      outBuf += decoder.decode(buf);
      const nl = outBuf.lastIndexOf("\n");
      if (nl != -1) { console.log(outBuf.slice(0, nl)); outBuf = outBuf.slice(nl + 1); }
      return buf.length;
    },
    open(path, flags, mode, cb) {
      path = norm(path);
      if (isDir(path)) { const fd = nextFd++; fds.set(fd, { path, pos: 0, dir: true }); return cb(null, fd); }
      if (flags & C.O_DIRECTORY) return cb(err("ENOTDIR"));
      let f = files.get(path);
      if (!f) {
        if (!(flags & C.O_CREAT)) return cb(err("ENOENT"));
        if (!isDir(parent(path))) return cb(err("ENOENT"));
        f = { data: new Uint8Array(0), size: 0 }; files.set(path, f);
      } else if ((flags & C.O_CREAT) && (flags & C.O_EXCL)) return cb(err("EEXIST"));
      if (flags & C.O_TRUNC) { f.blob = null; f.data = new Uint8Array(0); f.size = 0; }
      const fd = nextFd++; fds.set(fd, { path, pos: 0, append: !!(flags & C.O_APPEND) }); cb(null, fd);
    },
    close(fd, cb) { fds.delete(fd); cb(null); },
    read(fd, buf, off, len, pos, cb) {
      const h = fds.get(fd); if (!h) return cb(err("EBADF"));
      const f = files.get(h.path); if (!f) return cb(err("EISDIR"));
      const p = pos == null ? h.pos : pos;
      const n = Math.max(0, Math.min(len, f.size - p));
      const done = () => { if (pos == null) h.pos += n; cb(null, n); };
      if (n === 0) return done();
      if (f.blob) {
        f.blob.slice(p, p + n).arrayBuffer().then((ab) => { buf.set(new Uint8Array(ab), off); done(); }, () => cb(err("EIO")));
      } else { buf.set(f.data.subarray(p, p + n), off); done(); }
    },
    write(fd, buf, off, len, pos, cb) {
      const h = fds.get(fd); if (!h) return cb(err("EBADF"));
      const f = files.get(h.path); if (!f) return cb(err("EISDIR"));
      try {
        const p = pos == null ? (h.append ? f.size : h.pos) : pos;
        ensure(f, p + len);
        f.data.set(buf.subarray(off, off + len), p);
        f.size = Math.max(f.size, p + len);
        if (pos == null) h.pos = p + len;
        cb(null, len);
      } catch (e) { cb(e.code ? e : err("ENOMEM")); }
    },
    fstat(fd, cb) { const h = fds.get(fd); if (!h) return cb(err("EBADF")); cb(null, stats(h.path)); },
    stat(path, cb) { const s = stats(norm(path)); s ? cb(null, s) : cb(err("ENOENT")); },
    lstat(path, cb) { fs.stat(path, cb); },
    ftruncate(fd, len, cb) {
      const h = fds.get(fd); const f = h && files.get(h.path); if (!f) return cb(err("EBADF"));
      try { ensure(f, len); if (len < f.size) f.data.fill(0, len, f.size); f.size = len; cb(null); } catch (e) { cb(e); }
    },
    truncate(path, len, cb) { cb(err("ENOSYS")); },
    unlink(path, cb) { path = norm(path); files.delete(path) ? cb(null) : cb(err("ENOENT")); },
    rmdir(path, cb) { path = norm(path); dirs.delete(path) ? cb(null) : cb(err("ENOENT")); },
    mkdir(path, perm, cb) { path = norm(path); if (isDir(path) || files.has(path)) return cb(err("EEXIST")); dirs.add(path); cb(null); },
    readdir(path, cb) {
      path = norm(path); if (!isDir(path)) return cb(err("ENOTDIR"));
      const pre = path === "/" ? "/" : path + "/"; const out = new Set();
      for (const k of [...files.keys(), ...dirs]) if (k.startsWith(pre) && k !== path) out.add(k.slice(pre.length).split("/")[0]);
      cb(null, [...out]);
    },
    rename(from, to, cb) { from = norm(from); to = norm(to); const f = files.get(from); if (!f) return cb(err("ENOENT")); files.delete(from); files.set(to, f); cb(null); },
    fsync(fd, cb) { cb(null); }, chmod(p, m, cb) { cb(null); }, fchmod(fd, m, cb) { cb(null); },
    chown(p, u, g, cb) { cb(null); }, fchown(fd, u, g, cb) { cb(null); }, lchown(p, u, g, cb) { cb(null); },
    utimes(p, a, m, cb) { cb(null); }, link(a, b, cb) { cb(err("ENOSYS")); }, symlink(a, b, cb) { cb(err("ENOSYS")); },
    readlink(p, cb) { cb(err("EINVAL")); },
  };
  globalThis.fs = fs;
  // Helpers used by the page.
  globalThis.MemFS = {
    putBlob(path, blob) { files.set(path, { blob, data: null, size: blob.size }); },
    putBytes(path, bytes) { files.set(path, { data: bytes, size: bytes.length }); },
    get(path) { const f = files.get(path); return f && !f.blob ? f.data.subarray(0, f.size) : null; },
    remove(path) { files.delete(path); },
    // The file as a Blob: the original Blob for files backed by one (no copy), else a Blob of the bytes.
    getBlob(path, type) { const f = files.get(path); if (!f) return null; return f.blob ? f.blob : new Blob([f.data.subarray(0, f.size)], type ? { type } : {}); },
  };
})();
