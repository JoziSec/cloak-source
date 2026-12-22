// report.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"fmt"
	"os"
	"regexp"
	"strings"
)

// Risk levels shown in the UI.
const (
	RiskHigh = "high"   // location
	RiskMed  = "medium" // identity: names, serials, owners, companies, paths
	RiskLow  = "low"    // device, software, dates
	RiskInfo = "info"   // technical, harmless
)

type Field struct {
	Group string `json:"group"`
	Name  string `json:"name"`
	Value string `json:"value"`
	Risk  string `json:"risk"`
}

type Report struct {
	Name      string   `json:"name"`
	Kind      string   `json:"kind"`
	Size      int64    `json:"size"`
	Supported bool     `json:"supported"`
	Fields    []Field  `json:"fields"`
	Notes     []string `json:"notes"`
	Error     string   `json:"error,omitempty"`
	Origin    *Origin  `json:"origin,omitempty"`
}

func (r *Report) add(group, name, value, risk string) {
	value = strings.TrimSpace(strings.ToValidUTF8(value, "?"))
	value = strings.Map(func(c rune) rune {
		if c < 32 && c != '\n' && c != '\t' {
			return -1
		}
		return c
	}, value)
	if len(value) > 400 {
		value = value[:400] + "…"
	}
	r.Fields = append(r.Fields, Field{group, name, value, risk})
}

func (r *Report) note(format string, a ...any) {
	r.Notes = append(r.Notes, fmt.Sprintf(format, a...))
}

// Handler for one file format.
type Handler struct {
	Kind    string
	Inspect func(path string, r *Report) error
	Clean   func(in, out string) error
}

// detect picks a handler by file content, not by extension.
func detect(path string) (*Handler, string) {
	f, err := os.Open(path)
	if err != nil {
		return nil, ""
	}
	defer f.Close()
	head := make([]byte, 64)
	n, _ := f.Read(head)
	head = head[:n]
	switch {
	case len(head) >= 3 && head[0] == 0xFF && head[1] == 0xD8 && head[2] == 0xFF:
		return &jpegHandler, "JPEG image"
	case bytes.HasPrefix(head, []byte("\x89PNG\r\n\x1a\n")):
		return &pngHandler, "PNG image"
	case len(head) >= 12 && string(head[0:4]) == "RIFF" && string(head[8:12]) == "WEBP":
		return &webpHandler, "WebP image"
	case len(head) >= 12 && (string(head[0:4]) == "RIFF" || string(head[0:4]) == "RF64") && string(head[8:12]) == "WAVE":
		return &wavHandler, "WAV audio"
	case bytes.HasPrefix(head, []byte("GIF87a")) || bytes.HasPrefix(head, []byte("GIF89a")):
		return &gifHandler, "GIF image"
	case bytes.HasPrefix(head, []byte("ID3")) || isMPEGAudio(head):
		return &mp3Handler, "MP3 audio"
	case bytes.HasPrefix(head, []byte("%PDF-")):
		return &pdfHandler, "PDF document"
	case bytes.HasPrefix(head, []byte("PK\x03\x04")):
		switch officeKind(path) {
		case "docx":
			return &docxHandler, "Word document (.docx)"
		case "xlsx":
			return &xlsxHandler, "Excel spreadsheet (.xlsx)"
		case "pptx":
			return &pptxHandler, "PowerPoint presentation (.pptx)"
		}
	case len(head) >= 12 && string(head[4:8]) == "ftyp":
		brand := string(head[8:12])
		if isHeifBrand(head) {
			if brand == "avif" || brand == "avis" {
				return &heicHandler, "AVIF image"
			}
			return &heicHandler, "HEIC image"
		}
		if brand == "qt  " {
			return &mp4Handler, "QuickTime video (.mov)"
		}
		if brand == "M4A " || brand == "M4B " || brand == "M4P " {
			return &mp4Handler, "M4A audio"
		}
		return &mp4Handler, "MP4 video"
	case len(head) >= 8 && (string(head[4:8]) == "moov" || string(head[4:8]) == "wide" || string(head[4:8]) == "mdat" || string(head[4:8]) == "free"):
		return &mp4Handler, "QuickTime video (.mov)"
	}
	return nil, ""
}

func isHeifBrand(head []byte) bool {
	if len(head) < 16 {
		return false
	}
	size := int(be32(head[0:4]))
	if size > len(head) {
		size = len(head)
	}
	brands := []string{string(head[8:12])}
	for i := 16; i+4 <= size; i += 4 {
		brands = append(brands, string(head[i:i+4]))
	}
	video := false
	heif := false
	for _, b := range brands {
		switch b {
		case "heic", "heix", "heim", "heis", "mif1", "mif2", "avif", "avis", "msf1", "hevc", "hevx":
			heif = true
		case "isom", "mp41", "mp42", "qt  ", "M4V ", "avc1", "iso2", "iso4", "iso5", "iso6", "3gp4", "3gp5", "dash":
			video = true
		}
	}
	main := string(head[8:12])
	if main == "heic" || main == "heix" || main == "mif1" || main == "avif" || main == "mif2" || main == "heim" || main == "heis" {
		return true
	}
	return heif && !video
}

func inspectFile(path, displayName string) *Report {
	r := &Report{Name: displayName, Fields: []Field{}, Notes: []string{}}
	if st, err := os.Stat(path); err == nil {
		r.Size = st.Size()
	}
	h, kind := detect(path)
	if h == nil {
		r.Kind = "Unsupported file"
		r.Error = "This file type isn't supported. Supported: JPG, PNG, WebP, GIF, HEIC/AVIF, MP4, MOV, M4A, MP3, WAV, PDF, Word, Excel and PowerPoint (DOCX, XLSX, PPTX)."
		return r
	}
	r.Kind = kind
	r.Supported = true
	func() {
		defer func() {
			if e := recover(); e != nil {
				r.Error = fmt.Sprintf("Could not fully read this file (%v)", e)
			}
		}()
		if err := h.Inspect(path, r); err != nil {
			r.Error = err.Error()
		}
		if strings.Contains(kind, "audio") { // the MP4 reader names its groups for video
			for i := range r.Fields {
				r.Fields[i].Group = strings.Replace(r.Fields[i].Group, "Video", "Audio", 1)
			}
		}
	}()
	if r.Error == "" {
		func() {
			defer func() { recover() }()
			r.Origin = analyzeOrigin(path, h, r)
		}()
	}
	return r
}

func cleanFile(in, out string) (err error) {
	h, _ := detect(in)
	if h == nil {
		return fmt.Errorf("unsupported file type")
	}
	defer func() {
		if e := recover(); e != nil {
			err = fmt.Errorf("file appears damaged or unusual (%v)", e)
		}
	}()
	return h.Clean(in, out)
}

// ---- XMP summarising (shared by all formats) ----

var (
	xmpAttrRe = regexp.MustCompile(`\s([A-Za-z][\w.-]*):([A-Za-z][\w.-]*)="([^"]*)"`)
	xmpElemRe = regexp.MustCompile(`<([A-Za-z][\w.-]*):([A-Za-z][\w.-]*)(?:\s[^>]*)?>([^<]+)</`)
	xmpLiRe   = regexp.MustCompile(`(?s)<([A-Za-z][\w.-]*):([A-Za-z][\w.-]*)(?:\s[^>/]*)?>\s*<rdf:(?:Seq|Bag|Alt)>(.*?)</rdf:(?:Seq|Bag|Alt)>`)
	liRe      = regexp.MustCompile(`(?s)<rdf:li[^>]*>([^<]*)</rdf:li>`)
)

func xmpRisk(prefix, name, value string) string {
	n := strings.ToLower(prefix + ":" + name)
	switch {
	case strings.Contains(n, "gps") || strings.Contains(n, "latitude") || strings.Contains(n, "longitude") ||
		strings.Contains(n, "location") || strings.Contains(n, "city") || strings.Contains(n, "country") ||
		strings.Contains(n, "state") && !strings.Contains(n, "statement") || strings.Contains(n, "sublocation") || strings.Contains(n, "address"):
		return RiskHigh
	case strings.Contains(n, "creator") && !strings.Contains(n, "creatortool") || strings.Contains(n, "author") ||
		strings.Contains(n, "owner") || strings.Contains(n, "serial") || strings.Contains(n, "artist") ||
		strings.Contains(n, "rights") || strings.Contains(n, "by-line") || strings.Contains(n, "email") ||
		strings.Contains(n, "lastmodifiedby") || strings.Contains(n, "company") || strings.Contains(n, "person"):
		return RiskMed
	case strings.Contains(n, "digitalsourcetype") && strings.Contains(strings.ToLower(value), "algorithmic"):
		return RiskMed
	}
	return RiskLow
}

var xmpSkip = map[string]bool{"xmlns": true, "rdf": true, "x": true, "xml": true, "stEvt": false}

func summarizeXMP(xmp []byte, group string, r *Report) {
	s := string(xmp)
	seen := map[string]bool{}
	count := 0
	addOne := func(p, n, v string) {
		if xmpSkip[p] || p == "xmlns" {
			return
		}
		v = strings.TrimSpace(xmlUnescape(v))
		key := p + ":" + n + "=" + v
		if v == "" || seen[key] {
			return
		}
		seen[key] = true
		count++
		if count > 60 {
			return
		}
		risk := xmpRisk(p, n, v)
		if strings.Contains(strings.ToLower(v), "trainedalgorithmicmedia") || strings.Contains(strings.ToLower(v), "compositesynthetic") {
			risk = RiskMed
			v += "  (AI-generated content marker)"
		}
		r.add(group, p+":"+n, v, risk)
	}
	for _, m := range xmpLiRe.FindAllStringSubmatch(s, -1) {
		var items []string
		for _, li := range liRe.FindAllStringSubmatch(m[3], -1) {
			if t := strings.TrimSpace(li[1]); t != "" {
				items = append(items, t)
			}
		}
		if len(items) > 0 {
			addOne(m[1], m[2], strings.Join(items, "; "))
		}
	}
	for _, m := range xmpAttrRe.FindAllStringSubmatch(s, -1) {
		if m[1] == "xmlns" || m[1] == "rdf" || m[1] == "x" || m[1] == "xml" {
			continue
		}
		addOne(m[1], m[2], m[3])
	}
	for _, m := range xmpElemRe.FindAllStringSubmatch(s, -1) {
		if m[1] == "rdf" || m[1] == "x" {
			continue
		}
		addOne(m[1], m[2], m[3])
	}
	if count == 0 && bytes.Contains(xmp, []byte("rdf:Description")) {
		r.add(group, "XMP packet", fmt.Sprintf("%d bytes", len(xmp)), RiskLow)
	} else if count > 60 {
		r.add(group, "More XMP fields", fmt.Sprintf("%d more not shown", count-60), RiskLow)
	}
	if strings.Contains(s, "c2pa") || strings.Contains(s, "contentauth") {
		r.add("Content Credentials", "C2PA reference in XMP", "present", RiskLow)
	}
}

func xmlUnescape(s string) string {
	return strings.NewReplacer("&amp;", "&", "&lt;", "<", "&gt;", ">", "&quot;", `"`, "&apos;", "'", "&#xA;", " ", "&#10;", " ").Replace(s)
}

func be16(b []byte) uint16 { return uint16(b[0])<<8 | uint16(b[1]) }
func be32(b []byte) uint32 {
	return uint32(b[0])<<24 | uint32(b[1])<<16 | uint32(b[2])<<8 | uint32(b[3])
}
func be64(b []byte) uint64 { return uint64(be32(b))<<32 | uint64(be32(b[4:])) }
func le32(b []byte) uint32 {
	return uint32(b[3])<<24 | uint32(b[2])<<16 | uint32(b[1])<<8 | uint32(b[0])
}

func humanSize(n int64) string {
	switch {
	case n >= 1<<30:
		return fmt.Sprintf("%.1f GB", float64(n)/(1<<30))
	case n >= 1<<20:
		return fmt.Sprintf("%.1f MB", float64(n)/(1<<20))
	case n >= 1<<10:
		return fmt.Sprintf("%.0f KB", float64(n)/(1<<10))
	}
	return fmt.Sprintf("%d bytes", n)
}

const appVersion = "2.0"
