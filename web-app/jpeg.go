// jpeg.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"strings"
)

var jpegHandler = Handler{Kind: "jpeg", Inspect: inspectJPEG, Clean: cleanJPEGFile}

type jseg struct {
	marker     byte // 0 = entropy-coded data
	start, end int  // raw byte range in file, including marker
	data       []byte
}

// walkJPEG splits the first image of a JPEG into segments and returns the
// offset just past its EOI marker (anything after is trailing data).
func walkJPEG(b []byte) ([]jseg, int, error) {
	if len(b) < 4 || b[0] != 0xFF || b[1] != 0xD8 {
		return nil, 0, errors.New("not a JPEG")
	}
	var segs []jseg
	pos := 2
	for pos < len(b)-1 {
		if b[pos] != 0xFF {
			return segs, pos, errors.New("damaged JPEG structure")
		}
		for pos < len(b)-1 && b[pos+1] == 0xFF { // fill bytes
			pos++
		}
		m := b[pos+1]
		if m == 0xD9 {
			return segs, pos + 2, nil
		}
		if (m >= 0xD0 && m <= 0xD7) || m == 0x01 {
			segs = append(segs, jseg{marker: m, start: pos, end: pos + 2})
			pos += 2
			continue
		}
		if pos+4 > len(b) {
			break
		}
		l := int(be16(b[pos+2:]))
		end := pos + 2 + l
		if l < 2 || end > len(b) {
			return segs, pos, errors.New("damaged JPEG segment")
		}
		segs = append(segs, jseg{marker: m, start: pos, end: end, data: b[pos+4 : end]})
		pos = end
		if m == 0xDA { // entropy-coded scan data follows
			i := pos
			for i < len(b)-1 {
				if b[i] == 0xFF {
					n := b[i+1]
					if n == 0x00 || (n >= 0xD0 && n <= 0xD7) {
						i += 2
						continue
					}
					if n == 0xFF {
						i++
						continue
					}
					break
				}
				i++
			}
			segs = append(segs, jseg{marker: 0, start: pos, end: i})
			pos = i
		}
	}
	return segs, len(b), errors.New("JPEG has no end marker (truncated file)")
}

var (
	exifSig  = []byte("Exif\x00\x00")
	xmpSig   = []byte("http://ns.adobe.com/xap/1.0/\x00")
	xmpExSig = []byte("http://ns.adobe.com/xmp/extension/\x00")
	iccSig   = []byte("ICC_PROFILE\x00")
	psSig    = []byte("Photoshop 3.0\x00")
)

func inspectJPEG(path string, r *Report) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	inspectJPEGBytes(b, r, "")
	return nil
}

func inspectJPEGBytes(b []byte, r *Report, prefix string) {
	segs, end, err := walkJPEG(b)
	if err != nil {
		r.note("%s%s", prefix, err.Error())
	}
	for _, s := range segs {
		d := s.data
		switch {
		case s.marker == 0xE1 && bytes.HasPrefix(d, exifSig):
			parseTIFF(d[6:], prefix+"EXIF", r)
		case s.marker == 0xE1 && bytes.HasPrefix(d, xmpSig):
			summarizeXMP(d[len(xmpSig):], prefix+"XMP", r)
		case s.marker == 0xE1 && bytes.HasPrefix(d, xmpExSig):
			r.add(prefix+"XMP", "Extended XMP block", fmt.Sprintf("%d bytes", len(d)), RiskLow)
		case s.marker == 0xED && bytes.HasPrefix(d, psSig):
			parsePhotoshopIRB(d[len(psSig):], prefix, r)
		case s.marker == 0xEB:
			if bytes.Contains(d, []byte("c2pa")) || bytes.Contains(d, []byte("jumb")) {
				r.add(prefix+"Content Credentials", "C2PA manifest (JUMBF)", fmt.Sprintf("%d bytes — records origin/edit history, may name tools or AI generator", len(d)), RiskMed)
			} else {
				r.add(prefix+"Other", "APP11 data block", fmt.Sprintf("%d bytes", len(d)), RiskLow)
			}
		case s.marker == 0xE2 && bytes.HasPrefix(d, iccSig):
			// colour profile — kept, not reported as metadata
		case s.marker == 0xE2 && bytes.HasPrefix(d, []byte("MPF\x00")):
			r.add(prefix+"Embedded images", "Multi-picture index (MPF)", "points to extra images stored after the main photo", RiskLow)
		case s.marker == 0xFE:
			r.add(prefix+"Comment", "JPEG comment", string(d), RiskMed)
		case s.marker == 0xE0 && bytes.HasPrefix(d, []byte("JFIF\x00")):
			// standard header, kept
		case s.marker == 0xEE && bytes.HasPrefix(d, []byte("Adobe")):
			// colour transform flag, kept
		case s.marker >= 0xE0 && s.marker <= 0xEF:
			sig := string(bytes.TrimRight(d[:min(len(d), 16)], "\x00"))
			sig = strings.Map(func(c rune) rune {
				if c < 32 || c > 126 {
					return -1
				}
				return c
			}, sig)
			r.add(prefix+"Other", fmt.Sprintf("APP%d block %q", s.marker-0xE0, sig), fmt.Sprintf("%d bytes (vendor data)", len(d)), RiskLow)
		}
	}
	if end < len(b) {
		extra := b[end:]
		desc := "HDR gain map, depth map or other embedded image"
		if bytes.Contains(extra[:min(len(extra), 4096)], []byte("ftyp")) || bytes.Contains(extra, []byte("MotionPhoto")) {
			desc = "motion-photo video clip"
		}
		r.add(prefix+"Embedded images", "Extra data after the main image", fmt.Sprintf("%s (%s)", humanSize(int64(len(extra))), desc), RiskLow)
	}
}

var iptcNames = map[byte]tagInfo{
	5: {"Object name", RiskLow}, 25: {"Keywords", RiskLow}, 40: {"Special instructions", RiskLow},
	55: {"Date created", RiskLow}, 60: {"Time created", RiskLow}, 80: {"By-line (author)", RiskMed},
	85: {"By-line title", RiskMed}, 90: {"City", RiskHigh}, 92: {"Sub-location", RiskHigh},
	95: {"Province/State", RiskHigh}, 100: {"Country code", RiskHigh}, 101: {"Country", RiskHigh},
	103: {"Job ID", RiskLow}, 105: {"Headline", RiskLow}, 110: {"Credit", RiskMed}, 115: {"Source", RiskMed},
	116: {"Copyright notice", RiskMed}, 118: {"Contact", RiskMed}, 120: {"Caption", RiskMed}, 122: {"Caption writer", RiskMed},
}

func parsePhotoshopIRB(d []byte, prefix string, r *Report) {
	p := 0
	found := false
	for p+12 <= len(d) && string(d[p:p+4]) == "8BIM" {
		id := be16(d[p+4:])
		nl := int(d[p+6])
		nameLen := nl + 1
		if nameLen%2 == 1 {
			nameLen++
		}
		q := p + 6 + nameLen
		if q+4 > len(d) {
			break
		}
		size := int(be32(d[q:]))
		q += 4
		if q+size > len(d) {
			break
		}
		if id == 0x0404 {
			parseIPTC(d[q:q+size], prefix, r)
			found = true
		}
		p = q + size
		if size%2 == 1 {
			p++
		}
	}
	if !found {
		r.add(prefix+"IPTC", "Photoshop data block", fmt.Sprintf("%d bytes", len(d)), RiskLow)
	}
}

func parseIPTC(d []byte, prefix string, r *Report) {
	vals := map[byte][]string{}
	var order []byte
	for p := 0; p+5 <= len(d) && d[p] == 0x1C; {
		rec, ds := d[p+1], d[p+2]
		l := int(be16(d[p+3:]))
		p += 5
		if p+l > len(d) {
			break
		}
		if rec == 2 && ds != 0 {
			if _, ok := vals[ds]; !ok {
				order = append(order, ds)
			}
			vals[ds] = append(vals[ds], string(d[p:p+l]))
		}
		p += l
	}
	for _, ds := range order {
		ti, ok := iptcNames[ds]
		if !ok {
			ti = tagInfo{fmt.Sprintf("IPTC field 2:%d", ds), RiskLow}
		}
		r.add(prefix+"IPTC", ti.name, strings.Join(vals[ds], "; "), ti.risk)
	}
}

func exifOrientation(tiff []byte) int {
	var dummy Report
	return parseTIFF(tiff, "", &dummy)
}

// cleanJPEG removes all metadata, keeping only what's needed to display the
// image correctly: JFIF header, ICC colour profile, Adobe colour flag and
// the orientation. Image data is copied byte-for-byte (no re-encoding).
func cleanJPEG(b []byte) ([]byte, error) {
	segs, _, err := walkJPEG(b)
	if err != nil && len(segs) == 0 {
		return nil, err
	}
	hasScan := false
	for _, s := range segs {
		if s.marker == 0xDA {
			hasScan = true
		}
	}
	if !hasScan {
		return nil, errors.New("JPEG contains no image data")
	}
	orientation := 1
	for _, s := range segs {
		if s.marker == 0xE1 && bytes.HasPrefix(s.data, exifSig) {
			orientation = exifOrientation(s.data[6:])
		}
	}
	var out bytes.Buffer
	out.Write([]byte{0xFF, 0xD8})
	insertedExif := false
	insertExif := func() {
		if insertedExif {
			return
		}
		insertedExif = true
		if orientation > 1 && orientation <= 8 {
			payload := append(append([]byte{}, exifSig...), minimalTIFF(orientation)...)
			l := len(payload) + 2
			out.Write([]byte{0xFF, 0xE1, byte(l >> 8), byte(l)})
			out.Write(payload)
		}
	}
	for _, s := range segs {
		keep := true
		switch {
		case s.marker == 0xE0:
			keep = bytes.HasPrefix(s.data, []byte("JFIF\x00"))
		case s.marker == 0xE2:
			keep = bytes.HasPrefix(s.data, iccSig)
		case s.marker == 0xEE:
			keep = bytes.HasPrefix(s.data, []byte("Adobe"))
		case s.marker >= 0xE1 && s.marker <= 0xEF:
			keep = false
		case s.marker == 0xFE:
			keep = false
		}
		if s.marker != 0xE0 && s.marker != 0 {
			insertExif() // after JFIF (if any), before everything else
		}
		if keep {
			out.Write(b[s.start:s.end])
		}
	}
	out.Write([]byte{0xFF, 0xD9})
	return out.Bytes(), nil
}

func cleanJPEGFile(in, out string) error {
	b, err := os.ReadFile(in)
	if err != nil {
		return err
	}
	c, err := cleanJPEG(b)
	if err != nil {
		return err
	}
	return os.WriteFile(out, c, 0o644)
}
