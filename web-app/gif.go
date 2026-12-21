// gif.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"strings"
)

// GIF: a header, then blocks. Pictures and their timing are kept exactly; comment blocks,
// application blocks other than looping and colour profile (XMP, Photoshop/IPTC, C2PA...) and
// anything after the end marker are removed.
var gifHandler = Handler{Kind: "gif", Inspect: inspectGIF, Clean: cleanGIFFile}

type gifBlock struct {
	kind  byte   // 0x21 extension, 0x2C image
	label byte   // extension label
	app   string // application identifier (label 0xFF)
	raw   []byte // the whole block as stored
	data  []byte // sub-block contents joined (after the app identifier for 0xFF)
	tail  []byte // raw bytes after the app identifier block (XMP is stored there raw)
}

type gifFile struct {
	head     []byte // header + screen descriptor + global colour table
	blocks   []gifBlock
	trailing int // bytes after the end marker
	frames   int
	w, h     int
}

func subBlocks(b []byte, p int) (data []byte, end int, err error) {
	for {
		if p >= len(b) {
			return data, p, errors.New("GIF ends early")
		}
		n := int(b[p])
		p++
		if n == 0 {
			return data, p, nil
		}
		if p+n > len(b) {
			return data, len(b), errors.New("GIF ends early")
		}
		data = append(data, b[p:p+n]...)
		p += n
	}
}

func parseGIF(b []byte) (*gifFile, error) {
	if len(b) < 13 || (string(b[:6]) != "GIF87a" && string(b[:6]) != "GIF89a") {
		return nil, errors.New("not a GIF")
	}
	g := &gifFile{w: int(b[6]) | int(b[7])<<8, h: int(b[8]) | int(b[9])<<8}
	p := 13
	if b[10]&0x80 != 0 {
		p += 3 << ((b[10] & 7) + 1)
	}
	if p > len(b) {
		return nil, errors.New("damaged GIF header")
	}
	g.head = b[:p]
	for p < len(b) {
		switch b[p] {
		case 0x3B:
			g.trailing = len(b) - p - 1
			return g, nil
		case 0x21:
			if p+2 > len(b) {
				return g, errors.New("GIF ends early")
			}
			blk := gifBlock{kind: 0x21, label: b[p+1]}
			start := p
			q := p + 2
			if blk.label == 0xFF && q < len(b) && b[q] == 11 && q+12 <= len(b) {
				blk.app = string(b[q+1 : q+12])
				q += 12
				tailStart := q
				d, e, err := subBlocks(b, q)
				blk.data, blk.tail = d, b[tailStart:e]
				q = e
				if err != nil {
					blk.raw = b[start:q]
					g.blocks = append(g.blocks, blk)
					return g, err
				}
			} else {
				d, e, err := subBlocks(b, q)
				blk.data = d
				q = e
				if err != nil {
					blk.raw = b[start:q]
					g.blocks = append(g.blocks, blk)
					return g, err
				}
			}
			blk.raw = b[start:q]
			g.blocks = append(g.blocks, blk)
			p = q
		case 0x2C:
			if p+10 > len(b) {
				return g, errors.New("GIF ends early")
			}
			start := p
			q := p + 10
			if b[p+9]&0x80 != 0 {
				q += 3 << ((b[p+9] & 7) + 1)
			}
			q++ // LZW minimum code size
			_, e, err := subBlocks(b, q)
			g.blocks = append(g.blocks, gifBlock{kind: 0x2C, raw: b[start:e]})
			g.frames++
			if err != nil {
				return g, err
			}
			p = e
		default:
			return g, fmt.Errorf("unexpected data in GIF at byte %d", p)
		}
	}
	return g, errors.New("GIF has no end marker")
}

// blocks that change how the GIF plays or looks: always kept
func gifKeep(blk gifBlock) bool {
	if blk.kind == 0x2C {
		return true
	}
	switch blk.label {
	case 0xF9, 0x01: // graphic control (timing, transparency), plain text (visible)
		return true
	case 0xFF:
		return blk.app == "NETSCAPE2.0" || blk.app == "ANIMEXTS1.0" || blk.app == "ICCRGBG1012"
	}
	return false
}

func inspectGIF(path string, r *Report) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	g, err := parseGIF(b)
	if g == nil {
		return err
	}
	if err != nil {
		r.note("%s; the readable part was checked.", err.Error())
	}
	anim := ""
	if g.frames > 1 {
		anim = fmt.Sprintf(", %d frames (animated)", g.frames)
	}
	r.add("Image", "Size", fmt.Sprintf("%d×%d%s", g.w, g.h, anim), RiskInfo)
	for _, blk := range g.blocks {
		if blk.kind != 0x21 {
			continue
		}
		switch blk.label {
		case 0xFE:
			r.add("Comment", "Comment", string(blk.data), RiskMed)
		case 0xFF:
			switch {
			case blk.app == "NETSCAPE2.0" || blk.app == "ANIMEXTS1.0":
				r.add("Animation", "Looping", "kept (needed for playback)", RiskInfo)
			case blk.app == "ICCRGBG1012":
				r.add("Colour", "Colour profile", "kept (needed for correct colours)", RiskInfo)
			case blk.app == "XMP DataXMP":
				x := blk.tail
				if i := bytes.Index(x, []byte("<?xpacket")); i >= 0 {
					x = x[i:]
				}
				if i := bytes.Index(x, []byte("</x:xmpmeta>")); i >= 0 {
					x = x[:i+12]
				}
				summarizeXMP(x, "XMP", r)
			case strings.HasPrefix(blk.app, "C2PA"):
				r.add("Content Credentials", "C2PA manifest", fmt.Sprintf("%s — records origin/edit history, may name tools or AI generator", humanSize(int64(len(blk.data)))), RiskMed)
			case strings.HasPrefix(blk.app, "MGK8BIM"):
				r.add("Photoshop", "Photoshop data (IRB)", humanSize(int64(len(blk.data))), RiskMed)
			case strings.HasPrefix(blk.app, "MGKIPTC"):
				r.add("IPTC", "IPTC data", humanSize(int64(len(blk.data))), RiskMed)
			default:
				name := strings.TrimRight(strings.ToValidUTF8(blk.app, "?"), "\x00 ")
				r.add("Other", "Application data: "+name, humanSize(int64(len(blk.data))), RiskLow)
			}
		case 0xF9, 0x01:
		default:
			r.add("Other", fmt.Sprintf("Extension 0x%02X", blk.label), humanSize(int64(len(blk.data))), RiskLow)
		}
	}
	if g.trailing > 0 {
		r.add("Other", "Data after the end of the image", humanSize(int64(g.trailing))+" (hidden extra data)", RiskMed)
	}
	return nil
}

func gifC2PA(b []byte) []byte {
	g, _ := parseGIF(b)
	if g == nil {
		return nil
	}
	for _, blk := range g.blocks {
		if blk.kind == 0x21 && blk.label == 0xFF && strings.HasPrefix(blk.app, "C2PA") {
			return blk.data
		}
	}
	return nil
}

func cleanGIFFile(in, out string) error {
	b, err := os.ReadFile(in)
	if err != nil {
		return err
	}
	g, perr := parseGIF(b)
	if g == nil {
		return perr
	}
	if perr != nil && g.frames == 0 {
		return perr
	}
	var o bytes.Buffer
	o.Write(g.head)
	for _, blk := range g.blocks {
		if gifKeep(blk) {
			o.Write(blk.raw)
		}
	}
	o.WriteByte(0x3B)
	return os.WriteFile(out, o.Bytes(), 0o644)
}
