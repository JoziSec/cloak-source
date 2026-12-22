// wav.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

// WAV audio (RIFF and RF64/BWF). Recorders, phones and editing apps add chunks with names, dates, notes, device
// serials and software. Cleaning turns those chunks into JUNK (standard padding every player skips) and blanks
// them, so the sound and the file's layout stay exactly as they were: no copy of a long recording is needed.

package main

import (
	"encoding/binary"
	"fmt"
	"io"
	"os"
	"regexp"
	"strings"
)

var wavHandler = Handler{Kind: "wav", Inspect: inspectWAV, Clean: cleanWAV}

type riffChunk struct {
	id        string
	off, size int64 // off: the chunk header; the body starts at off+8
}

func (c riffChunk) body() int64 { return c.off + 8 }

// wavChunks lists the top-level chunks. In RF64 files the real data size is in the ds64 chunk.
func wavChunks(f io.ReaderAt, size int64) []riffChunk {
	var out []riffChunk
	var h [8]byte
	var ds64Data int64 = -1
	for p := int64(12); p+8 <= size; {
		if _, err := f.ReadAt(h[:], p); err != nil {
			break
		}
		id := string(h[:4])
		n := int64(binary.LittleEndian.Uint32(h[4:]))
		if id == "ds64" && n >= 16 {
			var d [8]byte
			if _, err := f.ReadAt(d[:], p+8+8); err == nil {
				ds64Data = int64(binary.LittleEndian.Uint64(d[:]))
			}
		}
		if id == "data" && n == 0xFFFFFFFF && ds64Data >= 0 {
			n = ds64Data
		}
		if p+8+n > size {
			n = size - p - 8
		}
		out = append(out, riffChunk{id, p, n})
		p += 8 + n + n&1
	}
	return out
}

var infoNames = map[string]tagInfo{
	"INAM": {"Title", RiskLow}, "IART": {"Artist", RiskMed}, "ICMT": {"Comment", RiskMed}, "ICRD": {"Date created", RiskLow},
	"ISFT": {"Software", RiskLow}, "ICOP": {"Copyright", RiskMed}, "IENG": {"Engineer", RiskMed}, "ITCH": {"Encoded by", RiskMed},
	"IPRD": {"Album", RiskLow}, "IGNR": {"Genre", RiskLow}, "ISBJ": {"Subject", RiskLow}, "IKEY": {"Keywords", RiskLow},
	"ISRC": {"Source", RiskMed}, "ICMS": {"Commissioned by", RiskMed}, "ITRK": {"Track", RiskLow}, "IPRT": {"Part", RiskLow},
	"ISRF": {"Source form", RiskLow}, "IMED": {"Medium", RiskLow}, "ILNG": {"Language", RiskInfo}, "IDIT": {"Date recorded", RiskLow},
}

// The chunks cleaning removes: tags, notes, broadcast and recorder data, XMP, ID3, Content Credentials.
var wavMetaChunks = map[string]bool{"LIST": true, "bext": true, "iXML": true, "_PMX": true, "id3 ": true, "ID3 ": true,
	"cart": true, "axml": true, "aXML": true, "C2PA": true, "c2pa": true, "DISP": true, "umid": true}

var reXMLLeaf = regexp.MustCompile(`<([A-Za-z_][\w.-]*)>([^<]+)</([A-Za-z_][\w.-]*)>`)

func cString(b []byte) string {
	if i := strings.IndexByte(string(b), 0); i >= 0 {
		b = b[:i]
	}
	return strings.TrimSpace(strings.ToValidUTF8(string(b), "?"))
}

func inspectWAV(p string, r *Report) error {
	f, err := os.Open(p)
	if err != nil {
		return err
	}
	defer f.Close()
	st, _ := f.Stat()
	labels := 0
	for _, c := range wavChunks(f, st.Size()) {
		if !wavMetaChunks[c.id] {
			continue
		}
		b := readAt(f, c.body(), c.size)
		switch c.id {
		case "LIST":
			if len(b) < 4 {
				continue
			}
			kind, sub := string(b[:4]), b[4:]
			for q := 0; q+8 <= len(sub); {
				id := string(sub[q : q+4])
				n := int(binary.LittleEndian.Uint32(sub[q+4:]))
				if q+8+n > len(sub) {
					break
				}
				v := sub[q+8 : q+8+n]
				switch kind {
				case "INFO":
					ti, ok := infoNames[id]
					if !ok {
						ti = tagInfo{"Tag " + id, RiskLow}
					}
					if s := cString(v); s != "" {
						r.add("WAV tags", ti.name, s, ti.risk)
					}
				case "adtl":
					if id == "labl" || id == "note" || id == "ltxt" {
						labels++
					}
				}
				q += 8 + n + n&1
			}
		case "bext":
			if len(b) < 356 {
				continue
			}
			if s := cString(b[0:256]); s != "" {
				r.add("Broadcast WAV", "Description", s, RiskMed)
			}
			if s := cString(b[256:288]); s != "" {
				r.add("Broadcast WAV", "Originator", s, RiskMed)
			}
			if s := cString(b[288:320]); s != "" {
				r.add("Broadcast WAV", "Originator reference (can include the recorder's serial)", s, RiskMed)
			}
			if d, t := cString(b[320:330]), cString(b[330:338]); d != "" || t != "" {
				r.add("Broadcast WAV", "Recorded", strings.TrimSpace(d+" "+t), RiskLow)
			}
			if len(b) > 602 {
				if s := cString(b[602:]); s != "" {
					r.add("Broadcast WAV", "Coding history", s, RiskLow)
				}
			}
		case "iXML":
			found := 0
			for _, m := range reXMLLeaf.FindAllStringSubmatch(string(b), -1) {
				if m[1] != m[3] || found >= 12 {
					continue
				}
				risk := RiskLow
				if u := strings.ToUpper(m[1]); strings.Contains(u, "NOTE") || strings.Contains(u, "USER") || strings.Contains(u, "PROJECT") {
					risk = RiskMed
				}
				r.add("Recorder notes (iXML)", strings.Title(strings.ToLower(m[1])), xmlUnescape(m[2]), risk)
				found++
			}
			if found == 0 {
				r.add("Recorder notes (iXML)", "iXML block", humanSize(c.size), RiskLow)
			}
		case "_PMX":
			summarizeXMP(b, "XMP", r)
		case "id3 ", "ID3 ":
			reportID3(b, "ID3 tag", r)
		case "C2PA", "c2pa":
			r.add("Content Credentials", "C2PA manifest", humanSize(c.size)+" — records who made or signed the file and with what tool", RiskMed)
		default:
			r.add("Other", "Extra chunk '"+strings.TrimSpace(c.id)+"'", humanSize(c.size), RiskLow)
		}
	}
	if labels > 0 {
		r.add("WAV tags", "Marker labels and notes", fmt.Sprintf("%d", labels), RiskLow)
	}
	r.note("The sound is not changed. Tag chunks are blanked and marked as padding, so the file keeps its exact size.")
	return nil
}

// planWAV blanks every metadata chunk and renames it JUNK.
func planWAV(f *patchFile) error {
	for _, c := range wavChunks(f, f.size) {
		if !wavMetaChunks[c.id] {
			continue
		}
		if err := zeroRange(f, c.body(), c.size); err != nil {
			return err
		}
		if _, err := f.WriteAt([]byte("JUNK"), c.off); err != nil {
			return err
		}
	}
	return nil
}

func cleanWAV(in, out string) error {
	ps, err := planFile(in, planWAV)
	if err != nil {
		return err
	}
	return applyPatches(in, out, ps)
}
