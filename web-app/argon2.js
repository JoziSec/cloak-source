// Argon2id (RFC 9106, version 0x13) with BLAKE2b, in plain JavaScript with no outside code.
// Self-contained on purpose: the Lock tool also copies this function, as text, into self-opening locked files.
// pwd, salt: Uint8Array. t: passes. m: memory in KiB. p: lanes. len: tag bytes. Returns a Uint8Array.
function ARGON2ID(pwd, salt, t, m, p, len) {
  "use strict";
  const ARGON2_FILL_WASM = "AGFzbQEAAAABDQJgAn9/AGAEf39/fwADAwIAAQUDAQABBwkCAW0CAAFmAAEKxw8ChA4BEH4gACABQQBsQQBqaikDACECIAAgAUEAbEEIamopAwAhAyAAIAFBAWxBAGpqKQMAIQQgACABQQFsQQhqaikDACEFIAAgAUECbEEAamopAwAhBiAAIAFBAmxBCGpqKQMAIQcgACABQQNsQQBqaikDACEIIAAgAUEDbEEIamopAwAhCSAAIAFBBGxBAGpqKQMAIQogACABQQRsQQhqaikDACELIAAgAUEFbEEAamopAwAhDCAAIAFBBWxBCGpqKQMAIQ0gACABQQZsQQBqaikDACEOIAAgAUEGbEEIamopAwAhDyAAIAFBB2xBAGpqKQMAIRAgACABQQdsQQhqaikDACERIAIgBnwgAkL/////D4MgBkL/////D4N+QgGGfCECIA4gAoVCIIohDiAKIA58IApC/////w+DIA5C/////w+DfkIBhnwhCiAGIAqFQhiKIQYgAiAGfCACQv////8PgyAGQv////8Pg35CAYZ8IQIgDiAChUIQiiEOIAogDnwgCkL/////D4MgDkL/////D4N+QgGGfCEKIAYgCoVCP4ohBiADIAd8IANC/////w+DIAdC/////w+DfkIBhnwhAyAPIAOFQiCKIQ8gCyAPfCALQv////8PgyAPQv////8Pg35CAYZ8IQsgByALhUIYiiEHIAMgB3wgA0L/////D4MgB0L/////D4N+QgGGfCEDIA8gA4VCEIohDyALIA98IAtC/////w+DIA9C/////w+DfkIBhnwhCyAHIAuFQj+KIQcgBCAIfCAEQv////8PgyAIQv////8Pg35CAYZ8IQQgECAEhUIgiiEQIAwgEHwgDEL/////D4MgEEL/////D4N+QgGGfCEMIAggDIVCGIohCCAEIAh8IARC/////w+DIAhC/////w+DfkIBhnwhBCAQIASFQhCKIRAgDCAQfCAMQv////8PgyAQQv////8Pg35CAYZ8IQwgCCAMhUI/iiEIIAUgCXwgBUL/////D4MgCUL/////D4N+QgGGfCEFIBEgBYVCIIohESANIBF8IA1C/////w+DIBFC/////w+DfkIBhnwhDSAJIA2FQhiKIQkgBSAJfCAFQv////8PgyAJQv////8Pg35CAYZ8IQUgESAFhUIQiiERIA0gEXwgDUL/////D4MgEUL/////D4N+QgGGfCENIAkgDYVCP4ohCSACIAd8IAJC/////w+DIAdC/////w+DfkIBhnwhAiARIAKFQiCKIREgDCARfCAMQv////8PgyARQv////8Pg35CAYZ8IQwgByAMhUIYiiEHIAIgB3wgAkL/////D4MgB0L/////D4N+QgGGfCECIBEgAoVCEIohESAMIBF8IAxC/////w+DIBFC/////w+DfkIBhnwhDCAHIAyFQj+KIQcgAyAIfCADQv////8PgyAIQv////8Pg35CAYZ8IQMgDiADhUIgiiEOIA0gDnwgDUL/////D4MgDkL/////D4N+QgGGfCENIAggDYVCGIohCCADIAh8IANC/////w+DIAhC/////w+DfkIBhnwhAyAOIAOFQhCKIQ4gDSAOfCANQv////8PgyAOQv////8Pg35CAYZ8IQ0gCCANhUI/iiEIIAQgCXwgBEL/////D4MgCUL/////D4N+QgGGfCEEIA8gBIVCIIohDyAKIA98IApC/////w+DIA9C/////w+DfkIBhnwhCiAJIAqFQhiKIQkgBCAJfCAEQv////8PgyAJQv////8Pg35CAYZ8IQQgDyAEhUIQiiEPIAogD3wgCkL/////D4MgD0L/////D4N+QgGGfCEKIAkgCoVCP4ohCSAFIAZ8IAVC/////w+DIAZC/////w+DfkIBhnwhBSAQIAWFQiCKIRAgCyAQfCALQv////8PgyAQQv////8Pg35CAYZ8IQsgBiALhUIYiiEGIAUgBnwgBUL/////D4MgBkL/////D4N+QgGGfCEFIBAgBYVCEIohECALIBB8IAtC/////w+DIBBC/////w+DfkIBhnwhCyAGIAuFQj+KIQYgACABQQBsQQBqaiACNwMAIAAgAUEAbEEIamogAzcDACAAIAFBAWxBAGpqIAQ3AwAgACABQQFsQQhqaiAFNwMAIAAgAUECbEEAamogBjcDACAAIAFBAmxBCGpqIAc3AwAgACABQQNsQQBqaiAINwMAIAAgAUEDbEEIamogCTcDACAAIAFBBGxBAGpqIAo3AwAgACABQQRsQQhqaiALNwMAIAAgAUEFbEEAamogDDcDACAAIAFBBWxBCGpqIA03AwAgACABQQZsQQBqaiAONwMAIAAgAUEGbEEIamogDzcDACAAIAFBB2xBAGpqIBA3AwAgACABQQdsQQhqaiARNwMAC74BAgF/AX5BACEEA0AgACAEaikDACABIARqKQMAhSEFIAQgBTcDACADBEAgBSACIARqKQMAhSEFC0GACCAEaiAFNwMAIARBCGohBCAEQYAISQ0AC0EAIQQDQCAEQYABbEEQEAAgBEEBaiEEIARBCEkNAAtBACEEA0AgBEEQbEGAARAAIARBAWohBCAEQQhJDQALQQAhBANAIAIgBGogBCkDAEGACCAEaikDAIU3AwAgBEEIaiEEIARBgAhJDQALCw==";
  // ---- BLAKE2b (64-bit words held as lo/hi pairs of 32-bit numbers) ----
  const IV = [0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a,
    0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19];
  const SIGMA = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3,
    11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4, 7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8,
    9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13, 2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9,
    12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11, 13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10,
    6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5, 10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0];
  const bv = new Uint32Array(32), bm = new Uint32Array(32);
  function a64(a, b) { const o0 = bv[a] + bv[b]; let o1 = bv[a + 1] + bv[b + 1]; if (o0 >= 0x100000000) o1++; bv[a] = o0; bv[a + 1] = o1; }
  function a64c(a, b0, b1) { const o0 = bv[a] + b0; let o1 = bv[a + 1] + b1; if (o0 >= 0x100000000) o1++; bv[a] = o0; bv[a + 1] = o1; }
  function bg(a, b, c, d, ix, iy) {
    a64(a, b); a64c(a, bm[ix], bm[ix + 1]);
    let x0 = bv[d] ^ bv[a], x1 = bv[d + 1] ^ bv[a + 1]; bv[d] = x1; bv[d + 1] = x0;
    a64(c, d);
    x0 = bv[b] ^ bv[c]; x1 = bv[b + 1] ^ bv[c + 1]; bv[b] = (x0 >>> 24) ^ (x1 << 8); bv[b + 1] = (x1 >>> 24) ^ (x0 << 8);
    a64(a, b); a64c(a, bm[iy], bm[iy + 1]);
    x0 = bv[d] ^ bv[a]; x1 = bv[d + 1] ^ bv[a + 1]; bv[d] = (x0 >>> 16) ^ (x1 << 16); bv[d + 1] = (x1 >>> 16) ^ (x0 << 16);
    a64(c, d);
    x0 = bv[b] ^ bv[c]; x1 = bv[b + 1] ^ bv[c + 1]; bv[b] = (x1 >>> 31) ^ (x0 << 1); bv[b + 1] = (x0 >>> 31) ^ (x1 << 1);
  }
  function compress(h, block, off, count, last) {
    for (let i = 0; i < 16; i++) { bv[i] = h[i]; bv[i + 16] = IV[i]; }
    bv[24] ^= count; bv[25] ^= count / 0x100000000;
    if (last) { bv[28] = ~bv[28]; bv[29] = ~bv[29]; }
    for (let i = 0; i < 32; i++) bm[i] = block[off + 4 * i] | (block[off + 4 * i + 1] << 8) | (block[off + 4 * i + 2] << 16) | (block[off + 4 * i + 3] << 24);
    for (let r = 0; r < 12; r++) {
      const s = (r % 10) * 16;
      bg(0, 8, 16, 24, SIGMA[s] * 2, SIGMA[s + 1] * 2); bg(2, 10, 18, 26, SIGMA[s + 2] * 2, SIGMA[s + 3] * 2);
      bg(4, 12, 20, 28, SIGMA[s + 4] * 2, SIGMA[s + 5] * 2); bg(6, 14, 22, 30, SIGMA[s + 6] * 2, SIGMA[s + 7] * 2);
      bg(0, 10, 20, 30, SIGMA[s + 8] * 2, SIGMA[s + 9] * 2); bg(2, 12, 22, 24, SIGMA[s + 10] * 2, SIGMA[s + 11] * 2);
      bg(4, 14, 16, 26, SIGMA[s + 12] * 2, SIGMA[s + 13] * 2); bg(6, 8, 18, 28, SIGMA[s + 14] * 2, SIGMA[s + 15] * 2);
    }
    for (let i = 0; i < 16; i++) h[i] ^= bv[i] ^ bv[i + 16];
  }
  function blake2b(data, outLen) {
    const h = new Uint32Array(IV); h[0] ^= 0x01010000 ^ outLen;
    const n = data.length, full = n === 0 ? 0 : Math.floor((n - 1) / 128);
    for (let i = 0; i < full; i++) compress(h, data, i * 128, (i + 1) * 128, false);
    const last = new Uint8Array(128); last.set(data.subarray(full * 128)); compress(h, last, 0, n, true);
    const out = new Uint8Array(outLen);
    for (let i = 0; i < outLen; i++) out[i] = h[i >> 2] >>> (8 * (i & 3));
    return out;
  }
  const le32 = (x) => [x & 255, (x >>> 8) & 255, (x >>> 16) & 255, (x >>> 24) & 255];
  const cat = (...parts) => { let n = 0; for (const q of parts) n += q.length; const o = new Uint8Array(n); let k = 0; for (const q of parts) { o.set(q, k); k += q.length; } return o; };
  function hPrime(x, T) {   // variable-length hash
    const input = cat(le32(T), x);
    if (T <= 64) return blake2b(input, T);
    const out = new Uint8Array(T), r = Math.ceil(T / 32) - 2;
    let v = blake2b(input, 64); out.set(v.subarray(0, 32), 0);
    for (let i = 1; i < r; i++) { v = blake2b(v, 64); out.set(v.subarray(0, 32), i * 32); }
    out.set(blake2b(v, T - 32 * r), 32 * r);
    return out;
  }
  // ---- Argon2 memory and its compression function ----
  const h0 = blake2b(cat(le32(p), le32(len), le32(m), le32(t), le32(0x13), le32(2), le32(pwd.length), pwd, le32(salt.length), salt, le32(0), le32(0)), 64);
  // One array W holds everything, in 1 KiB blocks (256 words): 0 and 1 scratch, 2 zero, 3 address input, 4 addresses,
  // then the Argon2 memory from block 5. The heavy part runs in a 2 KB WebAssembly module (made by tools/argon2_wasm.py)
  // when the browser allows it, otherwise in plain JavaScript below (same result, about 50x slower).
  const blocks = 4 * p * Math.floor(m / (4 * p)), laneLen = blocks / p, segLen = laneLen / 4, BASE = 5, need = (BASE + blocks) * 1024;
  let W, F;
  try {
    const bin = Uint8Array.from(atob(ARGON2_FILL_WASM), (ch) => ch.charCodeAt(0));
    const ex = new WebAssembly.Instance(new WebAssembly.Module(bin)).exports;
    ex.m.grow(Math.ceil(need / 65536)); W = new Uint32Array(ex.m.buffer);
    F = (a, b, d, x) => ex.f(a * 1024, b * 1024, d * 1024, x ? 1 : 0);
  } catch (e) {
    W = new Uint32Array(need / 4); const R = new Uint32Array(256), Tmp = new Uint32Array(256);
    const mixAdd = (a, b) => {   // R[a] = R[a] + R[b] + 2 * lo32(R[a]) * lo32(R[b])
      const al = R[a], bl = R[b], a0 = al & 0xffff, a1 = al >>> 16, b0 = bl & 0xffff, b1 = bl >>> 16;
      const mid = a1 * b0 + a0 * b1, lo = a0 * b0 + (mid % 65536) * 65536;
      const hi = a1 * b1 + Math.floor(mid / 65536) + Math.floor(lo / 0x100000000), plo = lo % 0x100000000;
      const s0 = al + bl + (plo % 0x80000000) * 2;
      R[a] = s0; R[a + 1] = R[a + 1] + R[b + 1] + hi * 2 + Math.floor(plo / 0x80000000) + Math.floor(s0 / 0x100000000);
    };
    const gb = (a, b, c, d) => {
      mixAdd(a, b); let x0 = R[d] ^ R[a], x1 = R[d + 1] ^ R[a + 1]; R[d] = x1; R[d + 1] = x0;
      mixAdd(c, d); x0 = R[b] ^ R[c]; x1 = R[b + 1] ^ R[c + 1]; R[b] = (x0 >>> 24) ^ (x1 << 8); R[b + 1] = (x1 >>> 24) ^ (x0 << 8);
      mixAdd(a, b); x0 = R[d] ^ R[a]; x1 = R[d + 1] ^ R[a + 1]; R[d] = (x0 >>> 16) ^ (x1 << 16); R[d + 1] = (x1 >>> 16) ^ (x0 << 16);
      mixAdd(c, d); x0 = R[b] ^ R[c]; x1 = R[b + 1] ^ R[c + 1]; R[b] = (x1 >>> 31) ^ (x0 << 1); R[b + 1] = (x0 >>> 31) ^ (x1 << 1);
    };
    const perm = (i0, step) => {   // the BLAKE2b round on 16 words: i0 first index, step between word pairs
      const w = (k) => i0 + (k >> 1) * step + (k & 1) * 2;
      gb(w(0), w(4), w(8), w(12)); gb(w(1), w(5), w(9), w(13)); gb(w(2), w(6), w(10), w(14)); gb(w(3), w(7), w(11), w(15));
      gb(w(0), w(5), w(10), w(15)); gb(w(1), w(6), w(11), w(12)); gb(w(2), w(7), w(8), w(13)); gb(w(3), w(4), w(9), w(14));
    };
    F = (a, b, d, x) => {   // block d = P(a ^ b) ^ a ^ b (^ old d when x)
      a *= 256; b *= 256; d *= 256;
      for (let i = 0; i < 256; i++) { const v = W[a + i] ^ W[b + i]; R[i] = v; Tmp[i] = x ? v ^ W[d + i] : v; }
      for (let i = 0; i < 8; i++) perm(32 * i, 4);   // rows
      for (let i = 0; i < 8; i++) perm(4 * i, 32);   // columns
      for (let i = 0; i < 256; i++) W[d + i] = Tmp[i] ^ R[i];
    };
  }
  const put = (bytes, blk) => { const o = blk * 256; for (let i = 0; i < 256; i++) W[o + i] = bytes[4 * i] | (bytes[4 * i + 1] << 8) | (bytes[4 * i + 2] << 16) | (bytes[4 * i + 3] << 24); };
  for (let l = 0; l < p; l++) for (let j = 0; j < 2; j++) put(hPrime(cat(h0, le32(j), le32(l)), 1024), BASE + l * laneLen + j);
  const IN = 3 * 256, AD = 4 * 256;
  const mulHi = (x, y) => {   // floor(x * y / 2^32) for 32-bit x, y
    const x0 = x & 0xffff, x1 = x >>> 16, y0 = y & 0xffff, y1 = y >>> 16, mid = x1 * y0 + x0 * y1;
    return x1 * y1 + Math.floor(mid / 65536) + Math.floor((x0 * y0 + (mid % 65536) * 65536) / 0x100000000);
  };
  const nextAddresses = () => { W[IN + 12]++; F(2, 3, 4, false); F(2, 4, 4, false); };
  for (let pass = 0; pass < t; pass++) for (let slice = 0; slice < 4; slice++) for (let lane = 0; lane < p; lane++) {
    const indep = pass === 0 && slice < 2;
    if (indep) { W.fill(0, IN, IN + 256); W[IN] = pass; W[IN + 2] = lane; W[IN + 4] = slice; W[IN + 6] = blocks; W[IN + 8] = t; W[IN + 10] = 2; }
    let start = 0;
    if (pass === 0 && slice === 0) { start = 2; if (indep) nextAddresses(); }
    let cur = lane * laneLen + slice * segLen + start, prev = cur % laneLen === 0 ? cur + laneLen - 1 : cur - 1;
    for (let i = start; i < segLen; i++, cur++, prev++) {
      if (cur % laneLen === 1) prev = cur - 1;
      let j1, j2;
      if (indep) { if (i % 128 === 0) nextAddresses(); j1 = W[AD + 2 * (i % 128)]; j2 = W[AD + 2 * (i % 128) + 1]; }
      else { j1 = W[(BASE + prev) * 256]; j2 = W[(BASE + prev) * 256 + 1]; }
      const refLane = pass === 0 && slice === 0 ? lane : j2 % p, same = refLane === lane;
      let area;
      if (pass === 0) area = slice === 0 ? i - 1 : same ? slice * segLen + i - 1 : slice * segLen + (i === 0 ? -1 : 0);
      else area = same ? laneLen - segLen + i - 1 : laneLen - segLen + (i === 0 ? -1 : 0);
      const rel = area - 1 - mulHi(area, mulHi(j1, j1)), startPos = pass !== 0 && slice !== 3 ? (slice + 1) * segLen : 0;
      F(BASE + prev, BASE + refLane * laneLen + (startPos + rel) % laneLen, BASE + cur, pass > 0);
    }
  }
  const fin = new Uint32Array(256);
  for (let l = 0; l < p; l++) { const o = (BASE + l * laneLen + laneLen - 1) * 256; for (let i = 0; i < 256; i++) fin[i] ^= W[o + i]; }
  const fb = new Uint8Array(1024); for (let i = 0; i < 1024; i++) fb[i] = fin[i >> 2] >>> (8 * (i & 3));
  W.fill(0);   // don't leave password-derived memory lying around
  return hPrime(fb, len);
}
