// mp4.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"strings"
	"time"
)

var mp4Handler = Handler{Kind: "mp4", Inspect: inspectMP4, Clean: cleanMP4}

var mac1904 = time.Date(1904, 1, 1, 0, 0, 0, 0, time.UTC)

var qtNames = map[string]tagInfo{
	"©xyz": {"GPS location", RiskHigh}, "loci": {"Location (3GPP)", RiskHigh},
	"©mak": {"Device make", RiskLow}, "©mod": {"Device model", RiskLow}, "©swr": {"Software", RiskLow},
	"©day": {"Date", RiskLow}, "©nam": {"Title", RiskLow}, "©ART": {"Artist", RiskMed},
	"©aut": {"Author", RiskMed}, "auth": {"Author", RiskMed}, "©cmt": {"Comment", RiskMed},
	"©des": {"Description", RiskMed}, "desc": {"Description", RiskMed}, "©too": {"Encoder", RiskLow},
	"©inf": {"Information", RiskLow}, "©cpy": {"Copyright", RiskMed}, "cprt": {"Copyright", RiskMed},
	"©wrt": {"Composer", RiskMed}, "©alb": {"Album", RiskLow}, "©gen": {"Genre", RiskLow},
	"©enc": {"Encoded by", RiskMed}, "©dir": {"Director", RiskMed}, "©prd": {"Producer", RiskMed},
}

func inspectMP4(path string, r *Report) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	st, _ := f.Stat()
	top := readBoxes(f, 0, st.Size())
	moov := find(top, "moov")
	if moov == nil {
		return errors.New("no movie header (moov) found — the file may be incomplete")
	}
	for _, b := range top {
		switch b.typ {
		case "uuid":
			inspectUUID(f, b, r)
		case "meta":
			inspectMetaBox(f, b, "File metadata", r)
		case "udta":
			inspectUdta(f, b, "File metadata", r)
		}
	}
	kids := readBoxes(f, moov.body(), moov.end())
	if mvhd := find(kids, "mvhd"); mvhd != nil {
		if t := boxTime(f, *mvhd); t != "" {
			r.add("Dates", "Recording created", t, RiskLow)
		}
		if t := boxTime2(f, *mvhd); t != "" {
			r.add("Dates", "Recording modified", t, RiskLow)
		}
	}
	if find(kids, "mvex") != nil {
		r.note("This is a fragmented (streaming-style) video. Metadata will be cleaned, but extra tracks can't be removed from it.")
	}
	for _, k := range kids {
		switch k.typ {
		case "udta":
			inspectUdta(f, k, "Video metadata", r)
		case "meta":
			inspectMetaBox(f, k, "Video metadata", r)
		case "uuid":
			inspectUUID(f, k, r)
		case "trak":
			ti := trackInfo(f, k)
			if ti.remove {
				r.add("Tracks", "Extra track: "+ti.label, ti.detail, ti.risk)
			}
			tk := readBoxes(f, k.body(), k.end())
			for _, t := range tk {
				if t.typ == "udta" {
					inspectUdta(f, t, "Track metadata", r)
				}
				if t.typ == "meta" {
					inspectMetaBox(f, t, "Track metadata", r)
				}
			}
		}
	}
	return nil
}

func boxTime(f *os.File, b box) string  { return boxTimeAt(f, b, 0) }
func boxTime2(f *os.File, b box) string { return boxTimeAt(f, b, 1) }

func boxTimeAt(f *os.File, b box, which int) string {
	d := readAt(f, b.body(), 20)
	if len(d) < 12 {
		return ""
	}
	var secs uint64
	if d[0] == 1 && len(d) >= 20 {
		secs = binary.BigEndian.Uint64(d[4+8*which:])
	} else {
		secs = uint64(binary.BigEndian.Uint32(d[4+4*which:]))
	}
	if secs == 0 {
		return ""
	}
	return mac1904.Add(time.Duration(secs) * time.Second).Format("2006-01-02 15:04:05 UTC")
}

func inspectUUID(f *os.File, b box, r *Report) {
	u := uuidOf(f, b)
	switch {
	case string(u) == string(uuidXMP):
		summarizeXMP(readAt(f, b.body(), b.size-b.hdr), "XMP", r)
	case string(u) == string(uuidC2PA):
		r.add("Content Credentials", "C2PA manifest", fmt.Sprintf("%s — records origin/edit history, may name tools or AI generator", humanSize(b.size)), RiskMed)
	default:
		r.add("Other", "Vendor data block (uuid)", fmt.Sprintf("%s — camera maker data, may hold serial numbers", humanSize(b.size)), RiskLow)
	}
}

func inspectUdta(f *os.File, u box, group string, r *Report) {
	other := 0
	for _, c := range readBoxes(f, u.body(), u.end()) {
		if c.typ == "meta" {
			inspectMetaBox(f, c, group, r)
			continue
		}
		if c.typ == "XMP_" {
			summarizeXMP(readAt(f, c.body(), c.size-c.hdr), "XMP", r)
			continue
		}
		d := readAt(f, c.body(), min(c.size-c.hdr, 4096))
		ti, known := qtNames[qtKey(c.typ)]
		if c.typ == "loci" && len(d) > 6 {
			// fullbox(4) lang(2) name\0 role(1) lon lat alt (16.16 fixed)
			name := d[6:]
			if i := strings.IndexByte(string(name), 0); i >= 0 {
				rest := name[i+1:]
				name = name[:i]
				if len(rest) >= 13 {
					lon := float64(int32(be32(rest[1:]))) / 65536
					lat := float64(int32(be32(rest[5:]))) / 65536
					r.add("Location", "GPS location (3GPP)", fmt.Sprintf("%.5f, %.5f %s", lat, lon, string(name)), RiskHigh)
					continue
				}
			}
		}
		if !known {
			if strings.HasPrefix(c.typ, "\xa9") {
				ti = tagInfo{"Field " + qtKey(c.typ), RiskLow}
			} else {
				other++
				continue
			}
		}
		val := ""
		if len(d) >= 16 && string(d[4:8]) == "data" {
			val = string(d[16:])
		} else if len(d) >= 4 {
			l := int(be16(d))
			if 4+l <= len(d) {
				val = string(d[4 : 4+l])
			} else {
				val = string(d[4:])
			}
		}
		if qtKey(c.typ) == "©xyz" {
			val = prettyISO6709(val)
			r.add("Location", ti.name, val, RiskHigh)
			continue
		}
		r.add(group, ti.name, val, ti.risk)
	}
	if other > 0 {
		r.add(group, "Other vendor fields", fmt.Sprintf("%d (camera/app specific; can include serial numbers or firmware)", other), RiskLow)
	}
}

// qtKey turns the single 0xA9 byte used in QuickTime tag names into "©".
func qtKey(t string) string {
	if strings.HasPrefix(t, "\xa9") {
		return "©" + t[1:]
	}
	return t
}

func prettyISO6709(s string) string {
	s = strings.TrimSpace(strings.Trim(s, "\x00"))
	var nums []float64
	cur := ""
	for _, ch := range s {
		if (ch == '+' || ch == '-' || ch == '/') && cur != "" {
			var v float64
			fmt.Sscanf(cur, "%g", &v)
			nums = append(nums, v)
			cur = ""
		}
		if ch != '/' {
			cur += string(ch)
		}
	}
	if len(nums) >= 2 && !math.IsNaN(nums[0]) {
		out := fmt.Sprintf("%.6f, %.6f", nums[0], nums[1])
		if len(nums) >= 3 {
			out += fmt.Sprintf(" (altitude %.0f m)", nums[2])
		}
		return out
	}
	return s
}

func inspectMetaBox(f *os.File, m box, group string, r *Report) {
	kids := readBoxes(f, metaChildrenStart(f, m), m.end())
	var keys []string
	if k := find(kids, "keys"); k != nil {
		d := readAt(f, k.body(), k.size-k.hdr)
		if len(d) >= 8 {
			n := int(be32(d[4:]))
			p := 8
			for i := 0; i < n && p+8 <= len(d); i++ {
				sz := int(be32(d[p:]))
				if sz < 8 || p+sz > len(d) {
					break
				}
				keys = append(keys, string(d[p+8:p+sz]))
				p += sz
			}
		}
	}
	ilst := find(kids, "ilst")
	if ilst == nil {
		if find(kids, "xml ") != nil {
			r.add(group, "XML metadata", "present", RiskLow)
		}
		return
	}
	for _, it := range readBoxes(f, ilst.body(), ilst.end()) {
		name := it.typ
		raw := []byte(it.typ)
		if idx := int(be32(raw)); len(keys) > 0 && idx >= 1 && idx <= len(keys) {
			name = keys[idx-1]
		}
		var val string
		for _, d := range readBoxes(f, it.body(), it.end()) {
			if d.typ != "data" {
				continue
			}
			p := readAt(f, d.body(), min(d.size-d.hdr, 4096))
			if len(p) < 8 {
				continue
			}
			kind := be32(p) & 0xFFFFFF
			v := p[8:]
			switch kind {
			case 1, 2, 18:
				val = string(v)
			case 23:
				if len(v) >= 4 {
					val = trimNum(float64(math.Float32frombits(be32(v))))
				}
			case 21, 22:
				if len(v) > 0 && len(v) <= 8 {
					var n int64
					for _, c := range v {
						n = n<<8 | int64(c)
					}
					val = fmt.Sprint(n)
				}
			default:
				val = fmt.Sprintf("%d bytes", len(v))
			}
		}
		label := strings.TrimPrefix(qtKey(name), "com.apple.quicktime.")
		risk := xmpRisk("", strings.ToLower(name), val)
		if ti, ok := qtNames[qtKey(name)]; ok {
			label, risk = ti.name, ti.risk
		}
		if strings.Contains(name, "ISO6709") || qtKey(name) == "©xyz" {
			r.add("Location", "GPS location", prettyISO6709(val), RiskHigh)
			continue
		}
		if risk == RiskHigh {
			r.add("Location", label, val, RiskHigh)
			continue
		}
		r.add(group, label, val, risk)
	}
}

type trakInfo struct {
	handler, format, label, detail, risk string
	remove                               bool
}

func trackInfo(f io.ReaderAt, t box) trakInfo {
	var ti trakInfo
	tk := readBoxes(f, t.body(), t.end())
	mdia := find(tk, "mdia")
	if mdia == nil {
		return ti
	}
	md := readBoxes(f, mdia.body(), mdia.end())
	if h := find(md, "hdlr"); h != nil {
		d := readAt(f, h.body(), 12)
		if len(d) >= 12 {
			ti.handler = string(d[8:12])
		}
	}
	if minf := find(md, "minf"); minf != nil {
		if stbl := find(readBoxes(f, minf.body(), minf.end()), "stbl"); stbl != nil {
			if stsd := find(readBoxes(f, stbl.body(), stbl.end()), "stsd"); stsd != nil {
				d := readAt(f, stsd.body(), 16)
				if len(d) >= 16 {
					ti.format = string(d[12:16])
				}
			}
		}
	}
	ti.risk = RiskLow
	switch {
	case ti.format == "gpmd":
		ti.label, ti.detail, ti.risk, ti.remove = "GoPro telemetry", "GPS track, speed, sensor data", RiskHigh, true
	case ti.format == "camm":
		ti.label, ti.detail, ti.risk, ti.remove = "Camera motion/GPS data", "may include GPS positions", RiskHigh, true
	case ti.format == "mebx" || ti.handler == "meta":
		ti.label, ti.detail, ti.risk, ti.remove = "Timed metadata", "per-frame data stream (format "+strings.TrimSpace(ti.format)+"), can include location or device data", RiskMed, true
	case ti.handler == "text" || ti.handler == "sbtl" || ti.handler == "subt" || ti.handler == "clcp" ||
		ti.format == "tx3g" || ti.format == "wvtt" || ti.format == "c608":
		ti.label, ti.detail, ti.risk, ti.remove = "Subtitle/text track", "drones and dashcams often store GPS and timestamps here", RiskHigh, true
	}
	return ti
}

func cleanMP4(in, out string) error {
	ps, err := planFile(in, planMP4)
	if err != nil {
		return err
	}
	return applyPatches(in, out, ps)
}

// planFile runs a cleaner on a patchFile over the original and returns what it would change.
func planFile(in string, plan func(f *patchFile) error) ([]patch, error) {
	src, err := os.Open(in)
	if err != nil {
		return nil, err
	}
	defer src.Close()
	st, err := src.Stat()
	if err != nil {
		return nil, err
	}
	pf := &patchFile{src: src, size: st.Size()}
	if err := plan(pf); err != nil {
		return nil, err
	}
	return pf.resolved(), nil
}

// planMP4 removes the metadata of an MP4/MOV video. Only small parts of the file change.
func planMP4(f *patchFile) error {
	size := f.size
	top := readBoxes(f, 0, size)
	moov := find(top, "moov")
	if moov == nil {
		return errors.New("no movie header (moov) found — the file may be incomplete")
	}
	for _, b := range top {
		if b.typ == "uuid" || b.typ == "meta" || b.typ == "udta" || b.typ == "XMP_" {
			if err := neutralize(f, b); err != nil {
				return err
			}
		}
	}
	kids := readBoxes(f, moov.body(), moov.end())
	fragmented := find(kids, "mvex") != nil
	videoTracks := 0
	var drop []box
	for _, k := range kids {
		if k.typ == "trak" {
			ti := trackInfo(f, k)
			if ti.remove && !fragmented {
				drop = append(drop, k)
			} else if ti.handler == "vide" || ti.handler == "soun" {
				videoTracks++
			}
		}
	}
	if videoTracks == 0 {
		drop = nil // never remove every track
	}
	for _, k := range kids {
		switch k.typ {
		case "udta", "meta", "uuid":
			if err := neutralize(f, k); err != nil {
				return err
			}
		case "mvhd":
			zeroTimes(f, k)
		case "trak":
			cleanTrak(f, k)
		}
	}
	for _, t := range drop {
		if err := zeroSamples(f, t, size); err != nil {
			return err
		}
		if err := neutralize(f, t); err != nil {
			return err
		}
	}
	return nil
}

func cleanTrak(f wfile, t box) {
	for _, c := range readBoxes(f, t.body(), t.end()) {
		switch c.typ {
		case "tkhd":
			zeroTimes(f, c)
		case "udta", "meta", "uuid":
			neutralize(f, c)
		case "mdia":
			for _, m := range readBoxes(f, c.body(), c.end()) {
				if m.typ == "mdhd" {
					zeroTimes(f, m)
				}
				if m.typ == "udta" {
					neutralize(f, m)
				}
			}
		}
	}
}

// zeroTimes clears creation/modification timestamps in mvhd/tkhd/mdhd.
func zeroTimes(f wfile, b box) {
	d := readAt(f, b.body(), 1)
	if len(d) < 1 {
		return
	}
	n := int64(8)
	if d[0] == 1 {
		n = 16
	}
	if b.size-b.hdr >= 4+n {
		zeroRange(f, b.body()+4, n)
	}
}

// zeroSamples wipes the media data that belongs to a track being removed.
func zeroSamples(f wfile, t box, fileSize int64) error {
	var stbl *box
	if mdia := find(readBoxes(f, t.body(), t.end()), "mdia"); mdia != nil {
		if minf := find(readBoxes(f, mdia.body(), mdia.end()), "minf"); minf != nil {
			stbl = find(readBoxes(f, minf.body(), minf.end()), "stbl")
		}
	}
	if stbl == nil {
		return nil
	}
	kids := readBoxes(f, stbl.body(), stbl.end())
	stsz, stsc := find(kids, "stsz"), find(kids, "stsc")
	co := find(kids, "stco")
	wide := false
	if co == nil {
		co, wide = find(kids, "co64"), true
	}
	if stsz == nil || stsc == nil || co == nil {
		return nil
	}
	sz := readAt(f, stsz.body(), stsz.size-stsz.hdr)
	sc := readAt(f, stsc.body(), stsc.size-stsc.hdr)
	cd := readAt(f, co.body(), co.size-co.hdr)
	if len(sz) < 12 || len(sc) < 8 || len(cd) < 8 {
		return nil
	}
	constSize := int64(be32(sz[4:]))
	nSamples := int(be32(sz[8:]))
	sampleSize := func(i int) int64 {
		if constSize != 0 {
			return constSize
		}
		p := 12 + 4*i
		if p+4 > len(sz) {
			return 0
		}
		return int64(be32(sz[p:]))
	}
	nChunks := int(be32(cd[4:]))
	chunkOff := func(i int) int64 {
		if wide {
			p := 8 + 8*i
			if p+8 > len(cd) {
				return -1
			}
			return int64(be64(cd[p:]))
		}
		p := 8 + 4*i
		if p+4 > len(cd) {
			return -1
		}
		return int64(be32(cd[p:]))
	}
	nEnt := int(be32(sc[4:]))
	type ent struct{ first, per int }
	var ents []ent
	for i := 0; i < nEnt && 8+12*i+12 <= len(sc); i++ {
		p := 8 + 12*i
		ents = append(ents, ent{int(be32(sc[p:])), int(be32(sc[p+4:]))})
	}
	sample := 0
	for e := 0; e < len(ents); e++ {
		last := nChunks
		if e+1 < len(ents) {
			last = ents[e+1].first - 1
		}
		for c := ents[e].first; c <= last && sample < nSamples; c++ {
			off := chunkOff(c - 1)
			if off < 0 {
				return nil
			}
			var run int64
			for s := 0; s < ents[e].per && sample < nSamples; s++ {
				run += sampleSize(sample)
				sample++
			}
			if off >= 0 && off+run <= fileSize && run > 0 {
				if err := zeroRange(f, off, run); err != nil {
					return err
				}
			}
		}
	}
	return nil
}
