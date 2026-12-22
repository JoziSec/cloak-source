// docx.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"os"
	"path"
	"regexp"
	"sort"
	"strings"
	"time"
)

var docxHandler = Handler{Kind: "docx", Inspect: inspectDOCX, Clean: cleanDOCX}

func isDocx(p string) bool {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return false
	}
	defer zr.Close()
	for _, f := range zr.File {
		if f.Name == "word/document.xml" {
			return true
		}
	}
	return false
}

func readZipFile(f *zip.File) []byte {
	rc, err := f.Open()
	if err != nil {
		return nil
	}
	defer rc.Close()
	b, _ := io.ReadAll(io.LimitReader(rc, 512<<20))
	return b
}

var (
	reXMLElem   = regexp.MustCompile(`(?s)<([\w]+):([\w]+)(?:\s[^>]*)?>([^<]*)</[\w]+:[\w]+>`)
	reAppElem   = regexp.MustCompile(`(?s)<(Company|Manager|TotalTime|Template|Application|AppVersion|HyperlinkBase)>([^<]*)</`)
	reCustProp  = regexp.MustCompile(`(?s)<property[^>]*\sname="([^"]*)"[^>]*>(.*?)</property>`)
	reTagText   = regexp.MustCompile(`<[^>]+>`)
	reAuthorAtt = regexp.MustCompile(`\sw:author="([^"]*)"`)
	reInsDel    = regexp.MustCompile(`<w:(ins|del|moveFrom|moveTo)\b`)
	reComment   = regexp.MustCompile(`<w:comment\b[^>]*>`)
	reRsidAttr  = regexp.MustCompile(`\sw:rsid\w*="[^"]*"`)
	reTemplate  = regexp.MustCompile(`<w:attachedTemplate\b[^>]*/>`)
	reInitials  = regexp.MustCompile(`\sw:initials="([^"]*)"`)
)

var coreNames = map[string]tagInfo{
	"creator": {"Author", RiskMed}, "lastModifiedBy": {"Last modified by", RiskMed},
	"title": {"Title", RiskLow}, "subject": {"Subject", RiskLow}, "keywords": {"Keywords", RiskLow},
	"description": {"Comments", RiskMed}, "revision": {"Revision number", RiskLow},
	"created": {"Created", RiskLow}, "modified": {"Modified", RiskLow}, "lastPrinted": {"Last printed", RiskLow},
	"category": {"Category", RiskLow}, "contentStatus": {"Status", RiskLow}, "identifier": {"Identifier", RiskLow},
	"language": {"Language", RiskInfo}, "version": {"Version", RiskLow},
}

var appNames = map[string]tagInfo{
	"Company": {"Company", RiskMed}, "Manager": {"Manager", RiskMed}, "TotalTime": {"Total editing time (minutes)", RiskLow},
	"Template": {"Template", RiskLow}, "Application": {"Application", RiskLow}, "AppVersion": {"App version", RiskLow},
	"HyperlinkBase": {"Hyperlink base", RiskMed},
}

func isWordPart(name string) bool {
	return strings.HasPrefix(name, "word/") && strings.HasSuffix(name, ".xml") && !strings.Contains(name, "/_rels/") &&
		!strings.HasPrefix(path.Base(name), "comments") && path.Base(name) != "people.xml"
}

func isImagePart(name string) bool {
	ext := strings.ToLower(path.Ext(name))
	return ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp"
}

func inspectDOCX(p string, r *Report) error {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return err
	}
	defer zr.Close()
	tracked := 0
	authors := map[string]bool{}
	comments := 0
	rsids := 0
	imagesWithMeta := 0
	for _, f := range zr.File {
		switch {
		case f.Name == "docProps/core.xml":
			for _, m := range reXMLElem.FindAllStringSubmatch(string(readZipFile(f)), -1) {
				ti, ok := coreNames[m[2]]
				if !ok || strings.TrimSpace(m[3]) == "" {
					continue
				}
				r.add("Document properties", ti.name, xmlUnescape(m[3]), ti.risk)
			}
		case f.Name == "docProps/app.xml":
			for _, m := range reAppElem.FindAllStringSubmatch(string(readZipFile(f)), -1) {
				if strings.TrimSpace(m[2]) == "" || (m[1] == "TotalTime" && m[2] == "0") {
					continue
				}
				ti := appNames[m[1]]
				r.add("Document properties", ti.name, xmlUnescape(m[2]), ti.risk)
			}
		case f.Name == "docProps/custom.xml":
			for _, m := range reCustProp.FindAllStringSubmatch(string(readZipFile(f)), -1) {
				r.add("Custom properties", m[1], xmlUnescape(reTagText.ReplaceAllString(m[2], "")), RiskMed)
			}
		case strings.HasPrefix(path.Base(f.Name), "comments") && strings.HasPrefix(f.Name, "word/") && path.Base(f.Name) == "comments.xml":
			s := string(readZipFile(f))
			comments += len(reComment.FindAllString(s, -1))
			for _, m := range reAuthorAtt.FindAllStringSubmatch(s, -1) {
				authors[xmlUnescape(m[1])] = true
			}
		case f.Name == "word/people.xml":
			for _, m := range regexp.MustCompile(`w15:author="([^"]*)"`).FindAllStringSubmatch(string(readZipFile(f)), -1) {
				authors[xmlUnescape(m[1])] = true
			}
		case f.Name == "word/settings.xml":
			s := string(readZipFile(f))
			rsids += strings.Count(s, "<w:rsid ")
			if m := regexp.MustCompile(`<w:attachedTemplate\b[^>]*r:id="([^"]*)"`).FindStringSubmatch(s); m != nil {
				_ = m
			}
		case f.Name == "word/_rels/settings.xml.rels":
			for _, m := range regexp.MustCompile(`Target="([^"]+)"`).FindAllStringSubmatch(string(readZipFile(f)), -1) {
				r.add("Document properties", "Attached template path", xmlUnescape(m[1]), RiskMed)
			}
		case isWordPart(f.Name):
			s := string(readZipFile(f))
			tracked += len(reInsDel.FindAllString(s, -1))
			if tracked > 0 {
				for _, m := range reAuthorAtt.FindAllStringSubmatch(s, -1) {
					authors[xmlUnescape(m[1])] = true
				}
			}
		case isPrinterSettings(f.Name):
			if name := devmodeName(readZipFile(f)); name != "" {
				r.add("Printing", "Printer name", name, RiskMed)
			}
		case strings.EqualFold(f.Name, docxC2PAName):
			r.add("Content Credentials", "C2PA manifest", humanSize(int64(f.UncompressedSize64))+" — records who made or signed the file and with what tool", RiskMed)
		case strings.HasPrefix(f.Name, "word/media/") && isImagePart(f.Name):
			tmp := &Report{}
			inspectImageBytes(readZipFile(f), tmp)
			for _, fl := range tmp.Fields {
				if fl.Risk != RiskInfo {
					imagesWithMeta++
					break
				}
			}
		}
	}
	if tracked > 0 {
		r.add("Revision history", "Tracked changes", fmt.Sprintf("%d insertions/deletions (incl. deleted text still stored in the file)", tracked), RiskMed)
	}
	if comments > 0 {
		r.add("Revision history", "Comments", fmt.Sprintf("%d", comments), RiskMed)
	}
	if len(authors) > 0 {
		var names []string
		for a := range authors {
			names = append(names, a)
		}
		sort.Strings(names)
		r.add("Revision history", "Reviewer/author names", strings.Join(names, ", "), RiskMed)
	}
	if rsids > 0 {
		r.add("Revision history", "Editing session IDs (rsid)", fmt.Sprintf("%d — can link this file to other documents edited on the same computer", rsids), RiskLow)
	}
	if imagesWithMeta > 0 {
		r.add("Embedded images", "Pictures with their own metadata", fmt.Sprintf("%d (e.g. GPS or camera data inside pasted photos)", imagesWithMeta), RiskMed)
	}
	r.note("Visible text, names, signatures and watermarks are not changed. Comments are removed and tracked changes are accepted.")
	return nil
}

func inspectImageBytes(b []byte, r *Report) {
	switch {
	case len(b) > 3 && b[0] == 0xFF && b[1] == 0xD8:
		inspectJPEGBytes(b, r, "")
	case bytes.HasPrefix(b, []byte("\x89PNG")):
		tmp, _ := os.CreateTemp("", "img*.png")
		tmp.Write(b)
		tmp.Close()
		inspectPNG(tmp.Name(), r)
		os.Remove(tmp.Name())
	}
}

func cleanImageBytes(b []byte) []byte {
	var out []byte
	var err error
	switch {
	case len(b) > 3 && b[0] == 0xFF && b[1] == 0xD8:
		out, err = cleanJPEG(b)
	case bytes.HasPrefix(b, []byte("\x89PNG")):
		out, err = cleanPNG(b)
	case len(b) > 12 && string(b[0:4]) == "RIFF" && string(b[8:12]) == "WEBP":
		out, err = cleanWebP(b)
	default:
		return b
	}
	if err != nil || len(out) == 0 {
		return b
	}
	return out
}

func removeElem(s, name string) string {
	// self-closing first, then paired (non-nesting) elements
	s = regexp.MustCompile(`<w:`+name+`\b[^>]*/>`).ReplaceAllString(s, "")
	return regexp.MustCompile(`(?s)<w:`+name+`\b(?:[^>]*[^/>])?>.*?</w:`+name+`>`).ReplaceAllString(s, "")
}

func unwrapElem(s, name string) string {
	s = regexp.MustCompile(`<w:`+name+`\b[^>]*/>`).ReplaceAllString(s, "")
	s = regexp.MustCompile(`<w:`+name+`\b(?:[^>]*[^/>])?>`).ReplaceAllString(s, "")
	return strings.ReplaceAll(s, "</w:"+name+">", "")
}

// acceptChanges accepts all tracked changes and removes comment anchors.
func acceptChanges(s string) string {
	for _, n := range []string{"rPrChange", "pPrChange", "sectPrChange", "tblPrChange", "trPrChange", "tcPrChange",
		"tblPrExChange", "tblGridChange", "numberingChange"} {
		s = removeElem(s, n)
	}
	s = removeElem(s, "del")
	s = removeElem(s, "moveFrom")
	s = unwrapElem(s, "ins")
	s = unwrapElem(s, "moveTo")
	for _, n := range []string{"moveFromRangeStart", "moveFromRangeEnd", "moveToRangeStart", "moveToRangeEnd",
		"commentRangeStart", "commentRangeEnd", "commentReference", "cellIns", "cellDel", "cellMerge",
		"customXmlDelRangeStart", "customXmlDelRangeEnd", "customXmlInsRangeStart", "customXmlInsRangeEnd"} {
		s = regexp.MustCompile(`<w:`+n+`\b[^>]*/>`).ReplaceAllString(s, "")
	}
	// annotation markers on runs that only held a comment reference
	s = regexp.MustCompile(`<w:r>\s*<w:rPr>\s*<w:rStyle w:val="[^"]*"/>\s*</w:rPr>\s*</w:r>`).ReplaceAllString(s, "")
	s = reRsidAttr.ReplaceAllString(s, "")
	return s
}

var emptyCore = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"></cp:coreProperties>`

var reRoot = regexp.MustCompile(`(?s)^(.*?<([\w]+:)?[\w]+\b[^>]*?)(/?)>`)

// emptyRoot keeps the XML declaration and root element, removing all children.
func emptyRoot(s string) string {
	start := 0
	for {
		i := strings.Index(s[start:], "<")
		if i < 0 {
			return s
		}
		i += start
		if strings.HasPrefix(s[i:], "<?") || strings.HasPrefix(s[i:], "<!") {
			start = i + 2
			continue
		}
		j := strings.Index(s[i:], ">")
		if j < 0 {
			return s
		}
		open := s[i : i+j+1]
		if strings.HasSuffix(open, "/>") {
			return s[:i+j+1]
		}
		name := strings.Fields(strings.TrimSuffix(strings.TrimPrefix(open, "<"), ">"))[0]
		return s[:i+j+1] + "</" + name + ">"
	}
}

func cleanDOCX(in, out string) error {
	zr, err := zip.OpenReader(in)
	if err != nil {
		return err
	}
	defer zr.Close()
	fo, err := os.Create(out)
	if err != nil {
		return err
	}
	zw := zip.NewWriter(fo)
	for _, f := range zr.File {
		if strings.EqualFold(f.Name, docxC2PAName) {
			continue // Content Credentials part
		}
		data := readZipFile(f)
		base := path.Base(f.Name)
		switch {
		case f.Name == "[Content_Types].xml" && bytes.Contains(data, []byte("content_credential")):
			data = regexp.MustCompile(`<Override[^>]*PartName="/META-INF/content_credential\.c2pa"[^>]*/>`).ReplaceAll(data, nil)
		case f.Name == "docProps/core.xml":
			data = []byte(emptyCore)
		case f.Name == "docProps/app.xml":
			s := string(data)
			for _, n := range []string{"Company", "Manager", "TotalTime", "Template", "HyperlinkBase", "Application", "AppVersion"} {
				s = regexp.MustCompile(`(?s)<`+n+`>.*?</`+n+`>|<`+n+`\s*/>`).ReplaceAllString(s, "")
			}
			data = []byte(s)
		case f.Name == "docProps/custom.xml":
			data = []byte(emptyRoot(string(data)))
		case strings.HasPrefix(f.Name, "word/") && !strings.Contains(f.Name, "/_rels/") &&
			(strings.HasPrefix(base, "comments") || base == "people.xml") && strings.HasSuffix(base, ".xml"):
			data = []byte(emptyRoot(string(data)))
		case f.Name == "word/settings.xml":
			s := string(data)
			s = regexp.MustCompile(`(?s)<w:rsids>.*?</w:rsids>`).ReplaceAllString(s, "")
			s = reTemplate.ReplaceAllString(s, "")
			s = acceptChanges(s)
			data = []byte(s)
		case f.Name == "word/_rels/settings.xml.rels":
			s := regexp.MustCompile(`<Relationship\b[^>]*attachedTemplate[^>]*/>`).ReplaceAllString(string(data), "")
			data = []byte(s)
		case isWordPart(f.Name):
			data = []byte(acceptChanges(string(data)))
		case (strings.HasPrefix(f.Name, "word/media/") || strings.HasPrefix(f.Name, "docProps/thumbnail")) && isImagePart(f.Name):
			data = cleanImageBytes(data)
		case isPrinterSettings(f.Name):
			data, _ = cleanOfficeCommon(f.Name, data, "word/media/")
		}
		hdr := &zip.FileHeader{Name: f.Name, Method: f.Method}
		// Neutral timestamp (what Word itself writes), so zip entry dates don't leak when the file was edited.
		hdr.Modified = time.Date(1980, 1, 1, 0, 0, 0, 0, time.UTC)
		w, err := zw.CreateHeader(hdr)
		if err != nil {
			fo.Close()
			return err
		}
		if _, err := w.Write(data); err != nil {
			fo.Close()
			return err
		}
	}
	if err := zw.Close(); err != nil {
		fo.Close()
		return err
	}
	return fo.Close()
}
