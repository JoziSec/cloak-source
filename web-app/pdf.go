// pdf.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"compress/zlib"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf16"
)

var pdfHandler = Handler{Kind: "pdf", Inspect: inspectPDF, Clean: cleanPDF}

var (
	reInfoRef  = regexp.MustCompile(`/Info\s*(\d+)\s+(\d+)\s+R`)
	reInfoDir  = regexp.MustCompile(`/Info\s*<<`)
	reMetaRef  = regexp.MustCompile(`/Metadata\s*(\d+)\s+(\d+)\s+R`)
	reObj      = regexp.MustCompile(`(?:^|[^0-9])(\d+)\s+(\d+)\s+obj\b`)
	reEncrypt  = regexp.MustCompile(`/Encrypt\s*(?:\d+\s+\d+\s+R|<<)`)
	reObjStm   = regexp.MustCompile(`/Type\s*/ObjStm\b`)
	reLength   = regexp.MustCompile(`/Length\s+(\d+)(\s+\d+\s+R)?`)
	reFilter   = regexp.MustCompile(`/Filter\s*(?:/[A-Za-z0-9]+|\[[^\]]*\])`)
	reDecParms = regexp.MustCompile(`/DecodeParms\s*(?:<<[^>]*>>|\[[^\]]*\]|null)`)
)

type pdfDoc struct {
	b     []byte
	objs  map[int][]int // object number -> positions just after "obj"
	infos map[int]bool
	metas map[int]bool
}

func loadPDF(b []byte) *pdfDoc {
	d := &pdfDoc{b: b, objs: map[int][]int{}, infos: map[int]bool{}, metas: map[int]bool{}}
	for _, m := range reObj.FindAllSubmatchIndex(b, -1) {
		n, _ := strconv.Atoi(string(b[m[2]:m[3]]))
		d.objs[n] = append(d.objs[n], m[1])
	}
	for _, m := range reInfoRef.FindAllSubmatch(b, -1) {
		n, _ := strconv.Atoi(string(m[1]))
		d.infos[n] = true
	}
	for _, m := range reMetaRef.FindAllSubmatch(b, -1) {
		n, _ := strconv.Atoi(string(m[1]))
		d.metas[n] = true
	}
	// references stored inside compressed object streams (e.g. the catalog)
	for _, st := range d.objStreams() {
		for _, m := range reMetaRef.FindAllSubmatch(st.plain, -1) {
			n, _ := strconv.Atoi(string(m[1]))
			d.metas[n] = true
		}
		for _, m := range reInfoRef.FindAllSubmatch(st.plain, -1) {
			n, _ := strconv.Atoi(string(m[1]))
			d.infos[n] = true
		}
	}
	return d
}

func skipWS(b []byte, i int) int {
	for i < len(b) {
		switch b[i] {
		case ' ', '\t', '\r', '\n', '\f', 0:
			i++
		case '%':
			for i < len(b) && b[i] != '\n' && b[i] != '\r' {
				i++
			}
		default:
			return i
		}
	}
	return i
}

// dictEnd returns the index just past the ">>" matching the "<<" at i.
func dictEnd(b []byte, i int) int {
	depth := 0
	for i < len(b) {
		c := b[i]
		switch {
		case c == '(':
			i = strEnd(b, i)
			continue
		case c == '<' && i+1 < len(b) && b[i+1] == '<':
			depth++
			i += 2
			continue
		case c == '>' && i+1 < len(b) && b[i+1] == '>':
			depth--
			i += 2
			if depth == 0 {
				return i
			}
			continue
		case c == '<':
			j := bytes.IndexByte(b[i:], '>')
			if j < 0 {
				return -1
			}
			i += j + 1
			continue
		}
		i++
	}
	return -1
}

func strEnd(b []byte, i int) int {
	depth := 0
	for i < len(b) {
		switch b[i] {
		case '\\':
			i += 2
			continue
		case '(':
			depth++
		case ')':
			depth--
			if depth == 0 {
				return i + 1
			}
		}
		i++
	}
	return len(b)
}

func decodePDFString(raw []byte) string {
	var out []byte
	if len(raw) > 0 && raw[0] == '(' {
		s := raw[1 : len(raw)-1]
		for i := 0; i < len(s); i++ {
			c := s[i]
			if c != '\\' || i+1 >= len(s) {
				out = append(out, c)
				continue
			}
			i++
			switch s[i] {
			case 'n':
				out = append(out, '\n')
			case 'r':
				out = append(out, '\r')
			case 't':
				out = append(out, '\t')
			case 'b', 'f':
			case '\r', '\n':
			default:
				if s[i] >= '0' && s[i] <= '7' {
					v := 0
					k := 0
					for ; k < 3 && i+k < len(s) && s[i+k] >= '0' && s[i+k] <= '7'; k++ {
						v = v*8 + int(s[i+k]-'0')
					}
					out = append(out, byte(v))
					i += k - 1
				} else {
					out = append(out, s[i])
				}
			}
		}
	} else if len(raw) > 0 && raw[0] == '<' {
		hex := strings.Map(func(r rune) rune {
			if strings.ContainsRune("0123456789abcdefABCDEF", r) {
				return r
			}
			return -1
		}, string(raw))
		if len(hex)%2 == 1 {
			hex += "0"
		}
		for i := 0; i+1 < len(hex); i += 2 {
			v, _ := strconv.ParseUint(hex[i:i+2], 16, 8)
			out = append(out, byte(v))
		}
	}
	if len(out) >= 2 && out[0] == 0xFE && out[1] == 0xFF {
		var u []uint16
		for i := 2; i+1 < len(out); i += 2 {
			u = append(u, uint16(out[i])<<8|uint16(out[i+1]))
		}
		return string(utf16.Decode(u))
	}
	if len(out) >= 3 && out[0] == 0xEF && out[1] == 0xBB && out[2] == 0xBF {
		return string(out[3:])
	}
	return latin1(out)
}

var pdfInfoRisk = map[string]tagInfo{
	"Author": {"Author", RiskMed}, "Creator": {"Created with", RiskLow}, "Producer": {"PDF producer", RiskLow},
	"Title": {"Title", RiskLow}, "Subject": {"Subject", RiskLow}, "Keywords": {"Keywords", RiskLow},
	"CreationDate": {"Created", RiskLow}, "ModDate": {"Modified", RiskLow}, "Trapped": {"Trapped", RiskInfo},
	"Company": {"Company", RiskMed}, "SourceModified": {"Source file modified", RiskLow},
}

func pdfDate(s string) string {
	s = strings.TrimPrefix(s, "D:")
	if len(s) >= 14 {
		out := fmt.Sprintf("%s-%s-%s %s:%s:%s", s[0:4], s[4:6], s[6:8], s[8:10], s[10:12], s[12:14])
		if tz := strings.ReplaceAll(s[14:], "'", ""); tz != "" {
			if tz == "Z" {
				out += " UTC"
			} else if len(tz) >= 5 {
				out += " " + tz[:3] + ":" + tz[3:5]
			}
		}
		return out
	}
	if len(s) >= 8 {
		return fmt.Sprintf("%s-%s-%s", s[0:4], s[4:6], s[6:8])
	}
	return s
}

// dictEntries reads simple key/value pairs from a dictionary body.
func dictEntries(b []byte) [][2]string {
	var out [][2]string
	i := 0
	if i = skipWS(b, i); i+1 < len(b) && b[i] == '<' && b[i+1] == '<' {
		i += 2
	}
	for i < len(b) {
		i = skipWS(b, i)
		if i >= len(b) || b[i] != '/' {
			break
		}
		j := i + 1
		for j < len(b) && !strings.ContainsRune(" \t\r\n/<>[]()%", rune(b[j])) {
			j++
		}
		key := string(b[i+1 : j])
		i = skipWS(b, j)
		if i >= len(b) {
			break
		}
		var val string
		switch {
		case b[i] == '(':
			e := strEnd(b, i)
			val = decodePDFString(b[i:e])
			i = e
		case b[i] == '<' && i+1 < len(b) && b[i+1] == '<':
			e := dictEnd(b, i)
			if e < 0 {
				return out
			}
			val = "(nested data)"
			i = e
		case b[i] == '<':
			e := bytes.IndexByte(b[i:], '>')
			if e < 0 {
				return out
			}
			val = decodePDFString(b[i : i+e+1])
			i += e + 1
		default:
			j := i
			for j < len(b) && !strings.ContainsRune("/>", rune(b[j])) {
				j++
			}
			val = strings.TrimSpace(string(b[i:j]))
			if strings.HasSuffix(val, " R") {
				val = "(stored elsewhere in file)"
			}
			i = j
		}
		out = append(out, [2]string{key, val})
	}
	return out
}

func (d *pdfDoc) dictAt(pos int) (int, int) {
	i := skipWS(d.b, pos)
	if i+1 >= len(d.b) || d.b[i] != '<' || d.b[i+1] != '<' {
		return -1, -1
	}
	e := dictEnd(d.b, i)
	return i, e
}

// streamData returns the byte range of the stream that follows a dict.
func (d *pdfDoc) streamData(dictStart, dictStop int) (int, int) {
	b := d.b
	i := skipWS(b, dictStop)
	if !bytes.HasPrefix(b[i:], []byte("stream")) {
		return -1, -1
	}
	i += 6
	if i < len(b) && b[i] == '\r' {
		i++
	}
	if i < len(b) && b[i] == '\n' {
		i++
	}
	if m := reLength.FindSubmatch(b[dictStart:dictStop]); m != nil && len(m[2]) == 0 {
		n, _ := strconv.Atoi(string(m[1]))
		if i+n <= len(b) && bytes.Contains(b[i+n:min(len(b), i+n+20)], []byte("endstream")) {
			return i, i + n
		}
	}
	j := bytes.Index(b[i:], []byte("endstream"))
	if j < 0 {
		return -1, -1
	}
	e := i + j
	if e > i && b[e-1] == '\n' {
		e--
	}
	if e > i && b[e-1] == '\r' {
		e--
	}
	return i, e
}

type objStm struct {
	dictStart, dictStop, dataStart, dataStop int
	plain                                    []byte
	first                                    int
	entries                                  [][2]int // objnum, offset
}

func (d *pdfDoc) objStreams() []*objStm {
	var out []*objStm
	for _, list := range d.objs {
		for _, pos := range list {
			ds, de := d.dictAt(pos)
			if ds < 0 || de < 0 || !reObjStm.Match(d.b[ds:de]) {
				continue
			}
			dict := d.b[ds:de]
			if f := reFilter.Find(dict); f == nil || !bytes.Contains(f, []byte("FlateDecode")) || bytes.Contains(f, []byte("[")) && bytes.Count(f, []byte("/")) > 2 {
				continue
			}
			if reDecParms.Match(dict) {
				continue
			}
			s, e := d.streamData(ds, de)
			if s < 0 {
				continue
			}
			plain := inflate(d.b[s:e], 64<<20)
			if plain == nil {
				continue
			}
			os := &objStm{dictStart: ds, dictStop: de, dataStart: s, dataStop: e, plain: plain}
			for _, kv := range dictEntries(dict) {
				if kv[0] == "First" {
					os.first, _ = strconv.Atoi(kv[1])
				}
			}
			fields := strings.Fields(string(plain[:min(os.first, len(plain))]))
			for k := 0; k+1 < len(fields); k += 2 {
				n, _ := strconv.Atoi(fields[k])
				o, _ := strconv.Atoi(fields[k+1])
				os.entries = append(os.entries, [2]int{n, o})
			}
			out = append(out, os)
		}
	}
	return out
}

func inspectPDF(path string, r *Report) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	d := loadPDF(b)
	encrypted := reEncrypt.Match(b)
	if encrypted {
		r.note("This PDF is encrypted/password-protected. It can't be cleaned here; remove the protection first.")
	}
	shown := map[string]bool{}
	addInfo := func(dict []byte) {
		for _, kv := range dictEntries(dict) {
			k, v := kv[0], kv[1]
			if strings.TrimSpace(v) == "" || shown[k+v] {
				continue
			}
			shown[k+v] = true
			ti, ok := pdfInfoRisk[k]
			if !ok {
				ti = tagInfo{"Custom field: " + k, RiskMed}
			}
			if k == "CreationDate" || k == "ModDate" {
				v = pdfDate(v)
			}
			if encrypted && k != "Trapped" {
				v = "(encrypted)"
			}
			r.add("Document info", ti.name, v, ti.risk)
		}
	}
	foundInfo := map[int]bool{}
	for n := range d.infos {
		for _, pos := range d.objs[n] {
			if s, e := d.dictAt(pos); s >= 0 && e > 0 {
				addInfo(b[s:e])
				foundInfo[n] = true
			}
		}
	}
	for _, m := range reInfoDir.FindAllIndex(b, -1) {
		s := m[1] - 2
		if e := dictEnd(b, s); e > 0 {
			addInfo(b[s:e])
		}
	}
	if len(foundInfo) < len(d.infos) {
		for _, os := range d.objStreams() {
			for k, ent := range os.entries {
				if d.infos[ent[0]] && !foundInfo[ent[0]] {
					s := os.first + ent[1]
					e := len(os.plain)
					if k+1 < len(os.entries) {
						e = os.first + os.entries[k+1][1]
					}
					if s < e && e <= len(os.plain) {
						addInfo(os.plain[s:e])
					}
				}
			}
		}
	}
	for n := range d.metas {
		for _, pos := range d.objs[n] {
			ds, de := d.dictAt(pos)
			if ds < 0 || de < 0 {
				continue
			}
			s, e := d.streamData(ds, de)
			if s < 0 {
				continue
			}
			data := b[s:e]
			if bytes.Contains(b[ds:de], []byte("FlateDecode")) {
				data = inflate(data, 8<<20)
			}
			if encrypted {
				r.add("XMP", "XMP metadata", "present (encrypted)", RiskLow)
			} else if len(bytes.TrimSpace(data)) > 0 {
				summarizeXMP(data, "XMP", r)
			}
		}
	}
	if s, e := pdfC2PAStream(d); s >= 0 && len(bytes.Trim(b[s:e], "\x00")) > 0 {
		r.add("Content Credentials", "C2PA manifest (embedded attachment)", humanSize(int64(e-s))+" — records who made or signed the file and with what tool", RiskMed)
	}
	if bytes.Contains(b, []byte("/ByteRange")) {
		r.note("This PDF has a digital signature. Cleaning will make the signature show as invalid.")
	}
	if c := bytes.Count(b, []byte("%%EOF")); c > 1 {
		r.note("This PDF was saved %d times (incremental updates). Metadata is removed from every saved version inside the file, not just the latest.", c)
	}
	if bytes.Contains(b, []byte("/PieceInfo")) {
		r.add("Other", "Application private data (PieceInfo)", "editor-specific data, e.g. from Illustrator", RiskLow)
	}
	r.note("Visible content (text, names, signatures, comments, attachments) is not changed.")
	return nil
}

func blank(b []byte, s, e int) {
	for i := s; i < e; i++ {
		b[i] = ' '
	}
}

func cleanPDF(in, out string) error {
	b, err := os.ReadFile(in)
	if err != nil {
		return err
	}
	if reEncrypt.Match(b) {
		return errors.New("this PDF is encrypted; remove its password protection first")
	}
	d := loadPDF(b)
	// 1. Document info dictionaries (every revision).
	found := map[int]bool{}
	for n := range d.infos {
		for _, pos := range d.objs[n] {
			if s, e := d.dictAt(pos); s >= 0 && e > 0 {
				blank(b, s+2, e-2)
				found[n] = true
			}
		}
	}
	for _, m := range reInfoDir.FindAllIndex(b, -1) {
		s := m[1] - 2
		if e := dictEnd(b, s); e > 0 {
			blank(b, s+2, e-2)
		}
	}
	// Info dictionaries stored inside compressed object streams.
	if len(found) < len(d.infos) {
		for _, os := range d.objStreams() {
			changed := false
			for k, ent := range os.entries {
				if !d.infos[ent[0]] {
					continue
				}
				s := os.first + ent[1]
				e := len(os.plain)
				if k+1 < len(os.entries) {
					e = os.first + os.entries[k+1][1]
				}
				if s >= e || e > len(os.plain) {
					continue
				}
				i := bytes.Index(os.plain[s:e], []byte("<<"))
				if i < 0 {
					continue
				}
				de := dictEnd(os.plain, s+i)
				if de < 0 || de > e {
					continue
				}
				blank(os.plain, s+i+2, de-2)
				changed = true
				found[ent[0]] = true
			}
			if changed {
				var z bytes.Buffer
				zw, _ := zlib.NewWriterLevel(&z, zlib.BestCompression)
				zw.Write(os.plain)
				zw.Close()
				room := os.dataStop - os.dataStart
				if z.Len() > room {
					return errors.New("could not rewrite a compressed metadata section in this PDF")
				}
				copy(b[os.dataStart:], z.Bytes())
				for i := os.dataStart + z.Len(); i < os.dataStop; i++ {
					b[i] = 0
				}
			}
		}
	}
	// 2. XMP metadata streams (document and per-page/image).
	empty := []byte(`<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"></x:xmpmeta>`)
	endPk := []byte(`<?xpacket end="w"?>`)
	for n := range d.metas {
		for _, pos := range d.objs[n] {
			ds, de := d.dictAt(pos)
			if ds < 0 || de < 0 {
				continue
			}
			s, e := d.streamData(ds, de)
			if s < 0 {
				continue
			}
			blank(b, s, e)
			if e-s >= len(empty)+len(endPk) {
				copy(b[s:], empty)
				copy(b[e-len(endPk):], endPk)
			}
			dict := b[ds:de]
			for _, re := range []*regexp.Regexp{reFilter, reDecParms} {
				for _, m := range re.FindAllIndex(dict, -1) {
					blank(dict, m[0], m[1])
				}
			}
		}
	}
	// 3. Content Credentials stored as an embedded attachment: wipe its data in place.
	if s, e := pdfC2PAStream(loadPDF(b)); s >= 0 {
		for i := s; i < e; i++ {
			b[i] = 0
		}
	}
	return os.WriteFile(out, b, 0o644)
}
