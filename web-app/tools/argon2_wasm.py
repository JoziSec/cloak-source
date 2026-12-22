#!/usr/bin/env python3
"""Writes argon2_fill.wat: Argon2's block compression in WebAssembly (64-bit maths runs natively, ~50x faster than
plain JavaScript). Build-time only. Assemble with: node tools/argon2_wasm_asm.js (needs `npm i wabt`), which prints
the base64 that goes into argon2.js as ARGON2_FILL_WASM.

Exports: memory "m" and f(prev, ref, dst, xor): dst = P(prev ^ ref) ^ prev ^ ref (^ old dst when xor), all byte
offsets of 1 KiB blocks. Bytes 0-2047 are scratch; argon2.js keeps everything else.
"""
import os

def g(a, b, c, d):
    def mix(x, y):  # x = x + y + 2 * lo32(x) * lo32(y)
        return (f"(local.set {x} (i64.add (i64.add (local.get {x}) (local.get {y})) (i64.shl (i64.mul "
                f"(i64.and (local.get {x}) (i64.const 0xffffffff)) (i64.and (local.get {y}) (i64.const 0xffffffff))) (i64.const 1))))")
    def rot(x, y, n):
        return f"(local.set {x} (i64.rotr (i64.xor (local.get {x}) (local.get {y})) (i64.const {n})))"
    return "\n".join([mix(a, b), rot(d, a, 32), mix(c, d), rot(b, c, 24), mix(a, b), rot(d, a, 16), mix(c, d), rot(b, c, 63)])

V = [f"$v{i}" for i in range(16)]
addr = lambda k: f"(i32.add (local.get $b) (i32.add (i32.mul (local.get $s) (i32.const {k >> 1})) (i32.const {(k & 1) * 8})))"
perm = ["(func $p (param $b i32) (param $s i32)", " ".join(f"(local {v} i64)" for v in V)]
perm += [f"(local.set {V[k]} (i64.load {addr(k)}))" for k in range(16)]
for a, b, c, d in [(0, 4, 8, 12), (1, 5, 9, 13), (2, 6, 10, 14), (3, 7, 11, 15), (0, 5, 10, 15), (1, 6, 11, 12), (2, 7, 8, 13), (3, 4, 9, 14)]:
    perm.append(g(V[a], V[b], V[c], V[d]))
perm += [f"(i64.store {addr(k)} (local.get {V[k]}))" for k in range(16)]
perm.append(")")

fill = """(func (export "f") (param $prev i32) (param $ref i32) (param $dst i32) (param $xor i32)
 (local $i i32) (local $v i64)
 (local.set $i (i32.const 0))
 (loop $a
  (local.set $v (i64.xor (i64.load (i32.add (local.get $prev) (local.get $i))) (i64.load (i32.add (local.get $ref) (local.get $i)))))
  (i64.store (local.get $i) (local.get $v))
  (if (local.get $xor) (then (local.set $v (i64.xor (local.get $v) (i64.load (i32.add (local.get $dst) (local.get $i)))))))
  (i64.store (i32.add (i32.const 1024) (local.get $i)) (local.get $v))
  (local.set $i (i32.add (local.get $i) (i32.const 8)))
  (br_if $a (i32.lt_u (local.get $i) (i32.const 1024))))
 (local.set $i (i32.const 0))
 (loop $r (call $p (i32.mul (local.get $i) (i32.const 128)) (i32.const 16))
  (local.set $i (i32.add (local.get $i) (i32.const 1))) (br_if $r (i32.lt_u (local.get $i) (i32.const 8))))
 (local.set $i (i32.const 0))
 (loop $c (call $p (i32.mul (local.get $i) (i32.const 16)) (i32.const 128))
  (local.set $i (i32.add (local.get $i) (i32.const 1))) (br_if $c (i32.lt_u (local.get $i) (i32.const 8))))
 (local.set $i (i32.const 0))
 (loop $o
  (i64.store (i32.add (local.get $dst) (local.get $i)) (i64.xor (i64.load (local.get $i)) (i64.load (i32.add (i32.const 1024) (local.get $i)))))
  (local.set $i (i32.add (local.get $i) (i32.const 8)))
  (br_if $o (i32.lt_u (local.get $i) (i32.const 1024)))))"""

wat = "(module\n(memory (export \"m\") 1)\n" + "\n".join(perm) + "\n" + fill + "\n)\n"
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "argon2_fill.wat"), "w").write(wat)
print("wrote argon2_fill.wat")
