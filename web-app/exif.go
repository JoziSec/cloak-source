// exif.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"encoding/binary"
	"fmt"
	"math"
	"strings"
	"unicode/utf16"
)

type tagInfo struct {
	name string
	risk string
}

var ifdTags = map[uint16]tagInfo{
	0x010E: {"Image description", RiskMed},
	0x010F: {"Camera make", RiskLow},
	0x0110: {"Camera model", RiskLow},
	0x0112: {"Orientation", RiskInfo},
	0x0131: {"Software", RiskLow},
	0x0132: {"Date modified", RiskLow},
	0x013B: {"Artist", RiskMed},
	0x013C: {"Host computer", RiskMed},
	0x8298: {"Copyright", RiskMed},
	0x9003: {"Date taken", RiskLow},
	0x9004: {"Date digitized", RiskLow},
	0x9010: {"Time zone offset", RiskLow},
	0x9011: {"Time zone offset (original)", RiskLow},
	0x9286: {"User comment", RiskMed},
	0xA420: {"Unique image ID", RiskMed},
	0xA430: {"Camera owner name", RiskMed},
	0xA431: {"Camera serial number", RiskMed},
	0xA432: {"Lens specification", RiskInfo},
	0xA433: {"Lens make", RiskLow},
	0xA434: {"Lens model", RiskLow},
	0xA435: {"Lens serial number", RiskMed},
	0x829A: {"Exposure time", RiskInfo},
	0x829D: {"F-number", RiskInfo},
	0x8827: {"ISO", RiskInfo},
	0x920A: {"Focal length", RiskInfo},
	0x9209: {"Flash", RiskInfo},
	0xA002: {"Pixel width", RiskInfo},
	0xA003: {"Pixel height", RiskInfo},
	0x0100: {"Width", RiskInfo},
	0x0101: {"Height", RiskInfo},
	0x9C9B: {"Windows title", RiskMed},
	0x9C9C: {"Windows comment", RiskMed},
	0x9C9D: {"Windows author", RiskMed},
	0x9C9E: {"Windows keywords", RiskMed},
	0x9C9F: {"Windows subject", RiskMed},
	0xC62F: {"Camera serial number (DNG)", RiskMed},
}

var gpsTags = map[uint16]string{
	0x0005: "GPS altitude ref", 0x0006: "GPS altitude", 0x0007: "GPS time (UTC)", 0x000C: "GPS speed ref",
	0x000D: "GPS speed", 0x0010: "GPS direction ref", 0x0011: "GPS image direction", 0x0012: "GPS map datum",
	0x001D: "GPS date", 0x001B: "GPS processing method", 0x001F: "GPS horizontal error",
}

type tiffReader struct {
	b    []byte
	bo   binary.ByteOrder
	seen map[uint32]bool
}

type ifdEntry struct {
	tag   uint16
	typ   uint16
	count uint32
	data  []byte
}

var typeSize = map[uint16]int{1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4}

func (t *tiffReader) readIFD(off uint32) ([]ifdEntry, uint32) {
	if t.seen[off] || int(off)+2 > len(t.b) || off == 0 {
		return nil, 0
	}
	t.seen[off] = true
	n := int(t.bo.Uint16(t.b[off:]))
	var out []ifdEntry
	p := int(off) + 2
	for i := 0; i < n && p+12 <= len(t.b); i++ {
		e := ifdEntry{tag: t.bo.Uint16(t.b[p:]), typ: t.bo.Uint16(t.b[p+2:]), count: t.bo.Uint32(t.b[p+4:])}
		sz := typeSize[e.typ]
		total := uint64(sz) * uint64(e.count)
		if sz > 0 && total <= 4 {
			e.data = t.b[p+8 : p+8+int(total)]
		} else if sz > 0 {
			o := uint64(t.bo.Uint32(t.b[p+8:]))
			if o+total <= uint64(len(t.b)) {
				e.data = t.b[o : o+total]
			}
		}
		out = append(out, e)
		p += 12
	}
	var next uint32
	if p+4 <= len(t.b) {
		next = t.bo.Uint32(t.b[p:])
	}
	return out, next
}

func (t *tiffReader) uintVal(e ifdEntry) uint32 {
	switch e.typ {
	case 3, 8:
		if len(e.data) >= 2 {
			return uint32(t.bo.Uint16(e.data))
		}
	case 4, 9, 13:
		if len(e.data) >= 4 {
			return t.bo.Uint32(e.data)
		}
	case 1, 6, 7:
		if len(e.data) >= 1 {
			return uint32(e.data[0])
		}
	}
	return 0
}

func (t *tiffReader) rationals(e ifdEntry) []float64 {
	var out []float64
	for i := 0; i+8 <= len(e.data); i += 8 {
		num := t.bo.Uint32(e.data[i:])
		den := t.bo.Uint32(e.data[i+4:])
		if e.typ == 10 {
			if den == 0 {
				out = append(out, 0)
			} else {
				out = append(out, float64(int32(num))/float64(int32(den)))
			}
			continue
		}
		if den == 0 {
			out = append(out, 0)
		} else {
			out = append(out, float64(num)/float64(den))
		}
	}
	return out
}

func trimNum(f float64) string {
	s := fmt.Sprintf("%.4f", f)
	s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
	return s
}

func (t *tiffReader) format(e ifdEntry) string {
	switch e.typ {
	case 2:
		return strings.TrimRight(string(e.data), "\x00 ")
	case 5, 10:
		var parts []string
		for _, f := range t.rationals(e) {
			parts = append(parts, trimNum(f))
		}
		return strings.Join(parts, ", ")
	case 3, 4, 8, 9:
		if e.count == 1 {
			return fmt.Sprint(t.uintVal(e))
		}
		var parts []string
		step := typeSize[e.typ]
		for i := 0; i+step <= len(e.data) && len(parts) < 8; i += step {
			if step == 2 {
				parts = append(parts, fmt.Sprint(t.bo.Uint16(e.data[i:])))
			} else {
				parts = append(parts, fmt.Sprint(t.bo.Uint32(e.data[i:])))
			}
		}
		return strings.Join(parts, ", ")
	case 1, 7:
		if e.tag >= 0x9C9B && e.tag <= 0x9C9F { // UTF-16LE XP tags
			var u []uint16
			for i := 0; i+1 < len(e.data); i += 2 {
				u = append(u, uint16(e.data[i])|uint16(e.data[i+1])<<8)
			}
			return strings.TrimRight(string(utf16.Decode(u)), "\x00")
		}
		if e.tag == 0x9286 && len(e.data) > 8 { // UserComment: 8-byte charset header
			return strings.TrimRight(string(e.data[8:]), "\x00 ")
		}
		if e.tag == 0x0000 && len(e.data) == 4 { // GPS version
			return fmt.Sprintf("%d.%d.%d.%d", e.data[0], e.data[1], e.data[2], e.data[3])
		}
		if isPrintable(e.data) {
			return strings.TrimRight(string(e.data), "\x00 ")
		}
		return fmt.Sprintf("%d bytes of binary data", len(e.data))
	}
	return fmt.Sprintf("%d values", e.count)
}

func isPrintable(b []byte) bool {
	if len(b) == 0 {
		return false
	}
	for _, c := range b {
		if c != 0 && (c < 32 || c > 126) {
			return false
		}
	}
	return true
}

// parseTIFF reports EXIF fields. Returns the orientation (1 if absent).
func parseTIFF(b []byte, group string, r *Report) (orientation int) {
	orientation = 1
	if len(b) < 8 {
		return
	}
	t := &tiffReader{b: b, seen: map[uint32]bool{}}
	switch string(b[0:2]) {
	case "II":
		t.bo = binary.LittleEndian
	case "MM":
		t.bo = binary.BigEndian
	default:
		return
	}
	ifd0, next := t.readIFD(t.bo.Uint32(b[4:]))
	other := 0
	var exifOff, gpsOff uint32
	handle := func(entries []ifdEntry) {
		for _, e := range entries {
			switch e.tag {
			case 0x8769:
				exifOff = t.uintVal(e)
				continue
			case 0x8825:
				gpsOff = t.uintVal(e)
				continue
			case 0xA005, 0x0201, 0x0202, 0x0103, 0x0106, 0x0115, 0x011A, 0x011B, 0x0128, 0x0213, 0x9000, 0xA000, 0xA001, 0x9101, 0x0102, 0x0111, 0x0116, 0x0117:
				continue // structural / uninteresting
			case 0x927C:
				r.add(group, "Maker notes (manufacturer data, may include serial numbers)", fmt.Sprintf("%d bytes", len(e.data)), RiskMed)
				continue
			case 0x0112:
				orientation = int(t.uintVal(e))
			}
			if ti, ok := ifdTags[e.tag]; ok {
				v := t.format(e)
				if v != "" {
					r.add(group, ti.name, v, ti.risk)
				}
			} else {
				other++
			}
		}
	}
	handle(ifd0)
	if exifOff != 0 {
		ents, _ := t.readIFD(exifOff)
		handle(ents)
	}
	if gpsOff != 0 {
		ents, _ := t.readIFD(gpsOff)
		parseGPS(t, ents, r)
	}
	if next != 0 {
		ifd1, _ := t.readIFD(next)
		hasThumb := false
		for _, e := range ifd1 {
			if e.tag == 0x0201 || e.tag == 0x0111 {
				hasThumb = true
			}
		}
		if hasThumb {
			r.add(group, "Embedded thumbnail", "small preview copy of the image", RiskLow)
		}
	}
	if other > 0 {
		r.add(group, "Other EXIF tags", fmt.Sprintf("%d technical tags", other), RiskInfo)
	}
	return
}

func parseGPS(t *tiffReader, ents []ifdEntry, r *Report) {
	var lat, lon []float64
	latRef, lonRef := "N", "E"
	for _, e := range ents {
		switch e.tag {
		case 0x0001:
			latRef = t.format(e)
		case 0x0002:
			lat = t.rationals(e)
		case 0x0003:
			lonRef = t.format(e)
		case 0x0004:
			lon = t.rationals(e)
		}
	}
	if len(lat) == 3 && len(lon) == 3 {
		la := lat[0] + lat[1]/60 + lat[2]/3600
		lo := lon[0] + lon[1]/60 + lon[2]/3600
		if strings.HasPrefix(latRef, "S") {
			la = -la
		}
		if strings.HasPrefix(lonRef, "W") {
			lo = -lo
		}
		if !(la == 0 && lo == 0) && !math.IsNaN(la) {
			r.add("Location", "GPS coordinates", fmt.Sprintf("%.6f, %.6f", la, lo), RiskHigh)
		}
	}
	for _, e := range ents {
		if e.tag <= 0x0004 {
			continue
		}
		name, ok := gpsTags[e.tag]
		if !ok {
			name = fmt.Sprintf("GPS tag 0x%04X", e.tag)
		}
		v := t.format(e)
		if e.tag == 0x0007 {
			if rs := t.rationals(e); len(rs) == 3 {
				v = fmt.Sprintf("%02d:%02d:%02d", int(rs[0]), int(rs[1]), int(rs[2]))
			}
		}
		if e.tag == 0x0006 {
			v += " m"
		}
		if v != "" && e.tag != 0x0005 && e.tag != 0x000C && e.tag != 0x0010 {
			r.add("Location", name, v, RiskHigh)
		}
	}
}

// minimalTIFF returns a TIFF/EXIF block holding only the Orientation tag,
// so photos keep displaying upright after all other EXIF is removed.
func minimalTIFF(orientation int) []byte {
	return []byte{
		'M', 'M', 0, 42, 0, 0, 0, 8, // header, IFD0 at 8
		0, 1, // one entry
		0x01, 0x12, 0, 3, 0, 0, 0, 1, byte(orientation >> 8), byte(orientation), 0, 0, // Orientation SHORT
		0, 0, 0, 0, // no next IFD
	}
}
