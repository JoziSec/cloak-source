// heic.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"errors"
	"fmt"
	"os"
	"strings"
)

var heicHandler = Handler{Kind: "heic", Inspect: inspectHEIC, Clean: cleanHEIC}

type heifItem struct {
	id         uint32
	typ, ctype string
	method     int
	extents    [][2]int64 // file offsets + lengths
}

type heifFile struct {
	meta  box
	items []*heifItem
}

func readUint(b []byte, p *int, n int) uint64 {
	var v uint64
	for i := 0; i < n; i++ {
		if *p >= len(b) {
			panic("truncated HEIF table")
		}
		v = v<<8 | uint64(b[*p])
		*p++
	}
	return v
}

func parseHEIF(f *os.File) (*heifFile, error) {
	st, _ := f.Stat()
	top := readBoxes(f, 0, st.Size())
	m := find(top, "meta")
	if m == nil {
		return nil, errors.New("no HEIF metadata box found")
	}
	hf := &heifFile{meta: *m}
	kids := readBoxes(f, m.body()+4, m.end())
	byID := map[uint32]*heifItem{}
	get := func(id uint32) *heifItem {
		if it, ok := byID[id]; ok {
			return it
		}
		it := &heifItem{id: id}
		byID[id] = it
		hf.items = append(hf.items, it)
		return it
	}
	if iinf := find(kids, "iinf"); iinf != nil {
		d := readAt(f, iinf.body(), 6)
		start := iinf.body() + 6
		if len(d) >= 1 && d[0] == 0 {
			start = iinf.body() + 6
		} else {
			start = iinf.body() + 8
		}
		for _, e := range readBoxes(f, start, iinf.end()) {
			if e.typ != "infe" {
				continue
			}
			b := readAt(f, e.body(), e.size-e.hdr)
			if len(b) < 4 || b[0] < 2 {
				continue
			}
			p := 4
			var id uint32
			if b[0] == 2 {
				id = uint32(readUint(b, &p, 2))
			} else {
				id = uint32(readUint(b, &p, 4))
			}
			p += 2
			if p+4 > len(b) {
				continue
			}
			it := get(id)
			it.typ = string(b[p : p+4])
			p += 4
			if i := strings.IndexByte(string(b[p:]), 0); i >= 0 {
				p += i + 1
			}
			if it.typ == "mime" && p < len(b) {
				ct := string(b[p:])
				if i := strings.IndexByte(ct, 0); i >= 0 {
					ct = ct[:i]
				}
				it.ctype = ct
			}
		}
	}
	var idatBody int64 = -1
	if idat := find(kids, "idat"); idat != nil {
		idatBody = idat.body()
	}
	if iloc := find(kids, "iloc"); iloc != nil {
		b := readAt(f, iloc.body(), iloc.size-iloc.hdr)
		p := 0
		ver := int(readUint(b, &p, 4) >> 24)
		x := readUint(b, &p, 2)
		offSize, lenSize, baseSize, idxSize := int(x>>12&15), int(x>>8&15), int(x>>4&15), 0
		if ver == 1 || ver == 2 {
			idxSize = int(x & 15)
		}
		var count int
		if ver < 2 {
			count = int(readUint(b, &p, 2))
		} else {
			count = int(readUint(b, &p, 4))
		}
		for i := 0; i < count; i++ {
			var id uint32
			if ver < 2 {
				id = uint32(readUint(b, &p, 2))
			} else {
				id = uint32(readUint(b, &p, 4))
			}
			it := get(id)
			if ver == 1 || ver == 2 {
				it.method = int(readUint(b, &p, 2) & 15)
			}
			readUint(b, &p, 2) // data_reference_index
			base := int64(readUint(b, &p, baseSize))
			n := int(readUint(b, &p, 2))
			for j := 0; j < n; j++ {
				if idxSize > 0 {
					readUint(b, &p, idxSize)
				}
				off := base + int64(readUint(b, &p, offSize))
				ln := int64(readUint(b, &p, lenSize))
				if it.method == 1 {
					if idatBody < 0 {
						continue
					}
					off += idatBody
				} else if it.method != 0 {
					continue
				}
				it.extents = append(it.extents, [2]int64{off, ln})
			}
		}
	}
	return hf, nil
}

func (it *heifItem) data(f *os.File) []byte {
	var out []byte
	for _, e := range it.extents {
		if e[1] > 16<<20 {
			return out
		}
		out = append(out, readAt(f, e[0], e[1])...)
	}
	return out
}

func (it *heifItem) isXMP() bool {
	return it.typ == "mime" && strings.Contains(it.ctype, "rdf+xml")
}

func inspectHEIC(path string, r *Report) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	hf, err := parseHEIF(f)
	if err != nil {
		return err
	}
	images := 0
	for _, it := range hf.items {
		switch {
		case it.typ == "Exif":
			d := it.data(f)
			if len(d) >= 4 {
				off := int(be32(d))
				if 4+off < len(d) {
					parseTIFF(d[4+off:], "EXIF", r)
				}
			}
		case it.isXMP():
			summarizeXMP(it.data(f), "XMP", r)
		case it.typ == "hvc1" || it.typ == "av01" || it.typ == "grid" || it.typ == "jpeg":
			images++
		}
	}
	st, _ := f.Stat()
	for _, b := range readBoxes(f, 0, st.Size()) {
		if b.typ == "uuid" {
			inspectUUID(f, b, r)
		}
	}
	r.note("The small preview thumbnail stored inside HEIC files is kept (it holds no metadata). Depth maps and HDR gain maps are kept so the photo looks the same.")
	return nil
}

// cleanHEIC overwrites EXIF and XMP items in place with empty, valid
// placeholders. Nothing moves, so all internal offsets stay correct.
func cleanHEIC(in, out string) error {
	if err := copyFile(in, out); err != nil {
		return err
	}
	f, err := os.OpenFile(out, os.O_RDWR, 0)
	if err != nil {
		return err
	}
	defer f.Close()
	hf, err := parseHEIF(f)
	if err != nil {
		return err
	}
	for _, it := range hf.items {
		var repl []byte
		switch {
		case it.typ == "Exif":
			// 4-byte TIFF offset (0) + big-endian TIFF header + empty IFD0
			repl = []byte{0, 0, 0, 0, 'M', 'M', 0, 42, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0}
		case it.isXMP():
			repl = []byte(`<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"></x:xmpmeta>`)
		default:
			continue
		}
		total := int64(0)
		for _, e := range it.extents {
			total += e[1]
		}
		buf := make([]byte, total)
		if int64(len(repl)) <= total {
			copy(buf, repl)
			if it.isXMP() {
				for i := len(repl); i < len(buf); i++ {
					buf[i] = ' '
				}
				end := []byte(`<?xpacket end="w"?>`)
				if len(buf) >= len(repl)+len(end) {
					copy(buf[len(buf)-len(end):], end)
				}
			}
		}
		p := int64(0)
		for _, e := range it.extents {
			if _, err := f.WriteAt(buf[p:p+e[1]], e[0]); err != nil {
				return err
			}
			p += e[1]
		}
	}
	st, _ := f.Stat()
	for _, b := range readBoxes(f, 0, st.Size()) {
		if b.typ == "uuid" {
			if err := neutralize(f, b); err != nil {
				return err
			}
		}
	}
	_ = fmt.Sprint
	return nil
}
