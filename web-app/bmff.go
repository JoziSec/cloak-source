// bmff.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"encoding/binary"
	"errors"
	"io"
	"os"
	"sort"
)

// ISO base media file format (MP4, MOV, HEIC, AVIF) box helpers.

type box struct {
	typ  string
	off  int64 // start of box
	hdr  int64 // header length
	size int64 // total length
}

func (b box) body() int64 { return b.off + b.hdr }
func (b box) end() int64  { return b.off + b.size }

func readBoxes(f io.ReaderAt, start, end int64) []box {
	var out []box
	var h [16]byte
	for p := start; p+8 <= end; {
		if _, err := f.ReadAt(h[:8], p); err != nil {
			break
		}
		size := int64(binary.BigEndian.Uint32(h[:4]))
		typ := string(h[4:8])
		hdr := int64(8)
		if size == 1 {
			if _, err := f.ReadAt(h[8:16], p+8); err != nil {
				break
			}
			size = int64(binary.BigEndian.Uint64(h[8:16]))
			hdr = 16
		} else if size == 0 {
			size = end - p
		}
		if typ == "uuid" {
			hdr += 16
		}
		if size < hdr || p+size > end {
			// tolerate a truncated last box
			if size >= hdr && p+hdr <= end {
				out = append(out, box{typ, p, hdr, end - p})
			}
			break
		}
		out = append(out, box{typ, p, hdr, size})
		p += size
	}
	return out
}

func readAt(f io.ReaderAt, off, n int64) []byte {
	if n < 0 || n > 64<<20 {
		return nil
	}
	b := make([]byte, n)
	m, _ := f.ReadAt(b, off)
	return b[:m]
}

func find(boxes []box, typ string) *box {
	for i := range boxes {
		if boxes[i].typ == typ {
			return &boxes[i]
		}
	}
	return nil
}

// metaChildrenStart handles 'meta' being a FullBox in MP4/HEIF but a plain
// container in QuickTime.
func metaChildrenStart(f io.ReaderAt, m box) int64 {
	b := readAt(f, m.body(), 8)
	if len(b) >= 8 && be32(b) == 0 {
		return m.body() + 4
	}
	// QuickTime: next 4 bytes are a child box size, next 4 a type like 'hdlr'
	if len(b) >= 8 && string(b[4:8]) == "hdlr" {
		return m.body()
	}
	return m.body() + 4
}

func uuidOf(f io.ReaderAt, b box) []byte {
	return readAt(f, b.off+b.hdr-16, 16)
}

var (
	uuidXMP  = []byte{0xBE, 0x7A, 0xCF, 0xCB, 0x97, 0xA9, 0x42, 0xE8, 0x9C, 0x71, 0x99, 0x94, 0x91, 0xE3, 0xAF, 0xAC}
	uuidC2PA = []byte{0xD8, 0xFE, 0xC3, 0xD6, 0x1B, 0x0E, 0x48, 0x3C, 0x92, 0x97, 0x58, 0x28, 0x87, 0x7E, 0xC4, 0x81}
)

// wfile is a file the cleaners can read and write: a real *os.File, or a patchFile that only records the writes.
type wfile interface {
	io.ReaderAt
	io.WriterAt
}

func zeroRange(f wfile, off, n int64) error {
	if pf, ok := f.(*patchFile); ok { // record a run of zeros instead of writing megabytes of them
		return pf.zero(off, n)
	}
	buf := make([]byte, 1<<20)
	for n > 0 {
		k := int64(len(buf))
		if n < k {
			k = n
		}
		if _, err := f.WriteAt(buf[:k], off); err != nil {
			return err
		}
		off += k
		n -= k
	}
	return nil
}

// neutralize turns a box into an empty 'free' box of the same size, so no
// other offsets in the file change, and wipes its contents.
func neutralize(f wfile, b box) error {
	if err := zeroRange(f, b.body(), b.size-b.hdr); err != nil {
		return err
	}
	if b.typ == "uuid" { // wipe the uuid too
		if err := zeroRange(f, b.off+b.hdr-16, 16); err != nil {
			return err
		}
	}
	_, err := f.WriteAt([]byte("free"), b.off+4)
	return err
}

func copyFile(in, out string) error {
	src, err := os.Open(in)
	if err != nil {
		return err
	}
	defer src.Close()
	dst, err := os.Create(out)
	if err != nil {
		return err
	}
	if _, err := io.Copy(dst, src); err != nil {
		dst.Close()
		return err
	}
	return dst.Close()
}

// ---- patch plans: clean a big file without copying it ----

// A patch replaces n bytes at off: with data, or with zeros when data is nil.
type patch struct {
	off, n int64
	data   []byte
}

// patchFile reads from the original file and records every write as a patch, so a cleaner can work out what
// it would change without copying the file. Reads see the patches already recorded, like a real file would.
type patchFile struct {
	src  io.ReaderAt
	size int64
	ps   []patch
}

func (p *patchFile) add(q patch) error {
	if q.off < 0 || q.n < 0 || q.off+q.n > p.size {
		return errors.New("write outside the file")
	}
	if q.n > 0 {
		p.ps = append(p.ps, q)
	}
	return nil
}

func (p *patchFile) WriteAt(b []byte, off int64) (int, error) {
	if err := p.add(patch{off, int64(len(b)), append([]byte(nil), b...)}); err != nil {
		return 0, err
	}
	return len(b), nil
}

func (p *patchFile) zero(off, n int64) error { return p.add(patch{off: off, n: n}) }

func (p *patchFile) ReadAt(b []byte, off int64) (int, error) {
	n, err := p.src.ReadAt(b, off)
	end := off + int64(n)
	for _, q := range p.ps {
		lo, hi := max(off, q.off), min(end, q.off+q.n)
		for i := lo; i < hi; i++ {
			if q.data == nil {
				b[i-off] = 0
			} else {
				b[i-off] = q.data[i-q.off]
			}
		}
	}
	return n, err
}

// resolved returns the patches as sorted, non-overlapping runs, later writes winning, neighbouring zero runs merged.
func (p *patchFile) resolved() []patch {
	cuts := map[int64]bool{}
	for _, q := range p.ps {
		cuts[q.off], cuts[q.off+q.n] = true, true
	}
	pts := make([]int64, 0, len(cuts))
	for c := range cuts {
		pts = append(pts, c)
	}
	sort.Slice(pts, func(i, j int) bool { return pts[i] < pts[j] })
	var out []patch
	for i := 0; i+1 < len(pts); i++ {
		lo, hi := pts[i], pts[i+1]
		last := -1
		for k, q := range p.ps {
			if q.off <= lo && hi <= q.off+q.n {
				last = k
			}
		}
		if last < 0 {
			continue
		}
		q := p.ps[last]
		var piece patch
		if q.data == nil {
			piece = patch{off: lo, n: hi - lo}
		} else {
			piece = patch{lo, hi - lo, q.data[lo-q.off : hi-q.off]}
		}
		if len(out) > 0 {
			prev := &out[len(out)-1]
			if prev.off+prev.n == piece.off && prev.data == nil && piece.data == nil {
				prev.n += piece.n
				continue
			}
			if prev.off+prev.n == piece.off && prev.data != nil && piece.data != nil {
				prev.data = append(append([]byte(nil), prev.data...), piece.data...)
				prev.n += piece.n
				continue
			}
		}
		out = append(out, piece)
	}
	return out
}

// applyPatches writes a plan onto a copy of the original file.
func applyPatches(in, out string, ps []patch) error {
	if err := copyFile(in, out); err != nil {
		return err
	}
	f, err := os.OpenFile(out, os.O_RDWR, 0)
	if err != nil {
		return err
	}
	for _, q := range ps {
		if q.data == nil {
			err = zeroRange(f, q.off, q.n)
		} else {
			_, err = f.WriteAt(q.data, q.off)
		}
		if err != nil {
			f.Close()
			return err
		}
	}
	return f.Close()
}
