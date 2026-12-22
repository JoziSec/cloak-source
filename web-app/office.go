// office.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

// Excel (.xlsx) and PowerPoint (.pptx). Like Word files, they are zip packages of XML parts, so they share the
// document properties, embedded pictures, printer settings and Content Credentials handling. Comments are kept
// (removing them from a workbook or deck can break it) but their author names are replaced.

package main

import (
	"archive/zip"
	"fmt"
	"os"
	"path"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf16"
)

var (
	xlsxHandler = Handler{Kind: "xlsx", Inspect: inspectXLSX, Clean: cleanXLSX}
	pptxHandler = Handler{Kind: "pptx", Inspect: inspectPPTX, Clean: cleanPPTX}
)

// officeKind tells Word, Excel and PowerPoint packages apart by their main part.
func officeKind(p string) string {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return ""
	}
	defer zr.Close()
	for _, f := range zr.File {
		switch f.Name {
		case "word/document.xml":
			return "docx"
		case "xl/workbook.xml":
			return "xlsx"
		case "ppt/presentation.xml":
			return "pptx"
		}
	}
	return ""
}

var (
	reXLAuthor     = regexp.MustCompile(`<author>([^<]*)</author>`)
	reXLComment    = regexp.MustCompile(`<comment\b`)
	reXLThreaded   = regexp.MustCompile(`<threadedComment\b`)
	rePersonAttrs  = regexp.MustCompile(`<person\b[^>]*>`)
	reAttr         = func(name string) *regexp.Regexp { return regexp.MustCompile(`\s` + name + `="([^"]*)"`) }
	reDisplayName  = reAttr("displayName")
	reUserID       = reAttr("userId")
	reNameAttr     = reAttr("name")
	reAbsPath      = regexp.MustCompile(`<x15ac:absPath\b[^>]*\burl="([^"]*)"[^>]*/>`)
	reFileSharing  = regexp.MustCompile(`<fileSharing\b[^>]*\buserName="([^"]*)"`)
	reSheet        = regexp.MustCompile(`<sheet\b[^>]*>`)
	reState        = reAttr("state")
	reTarget       = regexp.MustCompile(`\bTarget="([^"]+)"`)
	reRevUser      = regexp.MustCompile(`\buserName="([^"]*)"`)
	reCmAuthor     = regexp.MustCompile(`<p:cmAuthor\b[^>]*>`)
	reModernAuthor = regexp.MustCompile(`<p188:author\b[^>]*>`)
	rePCm          = regexp.MustCompile(`<p:cm\b|<p188:cm\b`)
	reAText        = regexp.MustCompile(`<a:t>([^<]*)</a:t>`)
)

// inspectOfficeCommon reports the parts that every Office package can have. It returns true if it handled the part.
func inspectOfficeCommon(f *zip.File, r *Report, media string, images *int) bool {
	switch {
	case f.Name == "docProps/core.xml":
		for _, m := range reXMLElem.FindAllStringSubmatch(string(readZipFile(f)), -1) {
			if ti, ok := coreNames[m[2]]; ok && strings.TrimSpace(m[3]) != "" {
				r.add("Document properties", ti.name, xmlUnescape(m[3]), ti.risk)
			}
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
	case strings.EqualFold(f.Name, docxC2PAName):
		r.add("Content Credentials", "C2PA manifest", humanSize(int64(f.UncompressedSize64))+" — records who made or signed the file and with what tool", RiskMed)
	case isPrinterSettings(f.Name):
		if name := devmodeName(readZipFile(f)); name != "" {
			r.add("Printing", "Printer name", name, RiskMed)
		}
	case (strings.HasPrefix(f.Name, media) || strings.HasPrefix(f.Name, "docProps/thumbnail")) && isImagePart(f.Name):
		tmp := &Report{}
		inspectImageBytes(readZipFile(f), tmp)
		for _, fl := range tmp.Fields {
			if fl.Risk != RiskInfo {
				*images++
				break
			}
		}
	default:
		return false
	}
	return true
}

func isPrinterSettings(name string) bool {
	return strings.Contains(name, "/printerSettings/") && strings.HasSuffix(strings.ToLower(name), ".bin")
}

// isDevmode checks for a Windows DEVMODE record: a known spec version and a sensible size after the name.
func isDevmode(b []byte) bool {
	if len(b) < 72 {
		return false
	}
	spec, size := uint16(b[64])|uint16(b[65])<<8, uint16(b[68])|uint16(b[69])<<8
	return (spec == 0x0300 || spec == 0x0320 || spec == 0x0400 || spec == 0x0401) && size >= 64 && size <= 512
}

// devmodeName reads the printer name at the start of a Windows DEVMODE (32 UTF-16 characters).
func devmodeName(b []byte) string {
	if !isDevmode(b) {
		return ""
	}
	u := make([]uint16, 0, 32)
	for i := 0; i < 64; i += 2 {
		c := uint16(b[i]) | uint16(b[i+1])<<8
		if c == 0 {
			break
		}
		u = append(u, c)
	}
	return strings.TrimSpace(string(utf16.Decode(u)))
}

// isXLComments matches Excel's note parts (xl/comments1.xml, xl/comments/comment1.xml), not threaded comments.
func isXLComments(name string) bool {
	b := path.Base(name)
	return strings.HasPrefix(name, "xl/") && !strings.HasPrefix(name, "xl/threadedComments/") &&
		strings.HasPrefix(b, "comment") && strings.HasSuffix(b, ".xml")
}

// sortedKeys lists the names found, leaving out the "Author" placeholder that cleaning puts in.
func sortedKeys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		if t := strings.TrimSpace(k); t != "" && t != "Author" {
			out = append(out, k)
		}
	}
	sort.Strings(out)
	return out
}

func inspectXLSX(p string, r *Report) error {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return err
	}
	defer zr.Close()
	images, comments, threaded := 0, 0, 0
	authors, people, links, hidden, editors := map[string]bool{}, map[string]bool{}, map[string]bool{}, map[string]bool{}, map[string]bool{}
	for _, f := range zr.File {
		if inspectOfficeCommon(f, r, "xl/media/", &images) {
			continue
		}
		switch {
		case f.Name == "xl/workbook.xml":
			s := string(readZipFile(f))
			for _, m := range reAbsPath.FindAllStringSubmatch(s, -1) {
				r.add("Workbook", "Folder it was saved in", xmlUnescape(m[1]), RiskMed)
			}
			if m := reFileSharing.FindStringSubmatch(s); m != nil && m[1] != "" {
				r.add("Workbook", "Reserved for editing by", xmlUnescape(m[1]), RiskMed)
			}
			for _, sh := range reSheet.FindAllString(s, -1) {
				if st := reState.FindStringSubmatch(sh); st != nil && (st[1] == "hidden" || st[1] == "veryHidden") {
					if n := reNameAttr.FindStringSubmatch(sh); n != nil {
						hidden[xmlUnescape(n[1])] = true
					}
				}
			}
		case isXLComments(f.Name):
			s := string(readZipFile(f))
			comments += len(reXLComment.FindAllString(s, -1))
			for _, m := range reXLAuthor.FindAllStringSubmatch(s, -1) {
				authors[xmlUnescape(m[1])] = true
			}
		case strings.HasPrefix(f.Name, "xl/threadedComments/"):
			threaded += len(reXLThreaded.FindAllString(string(readZipFile(f)), -1))
		case strings.HasPrefix(f.Name, "xl/persons/"):
			for _, tag := range rePersonAttrs.FindAllString(string(readZipFile(f)), -1) {
				who := ""
				if m := reDisplayName.FindStringSubmatch(tag); m != nil {
					who = xmlUnescape(m[1])
				}
				if m := reUserID.FindStringSubmatch(tag); m != nil && m[1] != "" {
					who += " (" + xmlUnescape(m[1]) + ")"
				}
				people[who] = true
			}
		case strings.HasPrefix(f.Name, "xl/externalLinks/_rels/"):
			for _, m := range reTarget.FindAllStringSubmatch(string(readZipFile(f)), -1) {
				links[xmlUnescape(m[1])] = true
			}
		case strings.HasPrefix(f.Name, "xl/revisions/"):
			for _, m := range reRevUser.FindAllStringSubmatch(string(readZipFile(f)), -1) {
				editors[xmlUnescape(m[1])] = true
			}
		}
	}
	if comments+threaded > 0 {
		r.add("Comments", "Comments", fmt.Sprintf("%d (kept; author names removed)", comments+threaded), RiskInfo)
	}
	if a := sortedKeys(authors); len(a) > 0 {
		r.add("Comments", "Comment authors", strings.Join(a, ", "), RiskMed)
	}
	if a := sortedKeys(people); len(a) > 0 {
		r.add("Comments", "People in threaded comments", strings.Join(a, ", "), RiskMed)
	}
	if a := sortedKeys(editors); len(a) > 0 {
		r.add("Revision history", "Shared-workbook editors", strings.Join(a, ", "), RiskMed)
	}
	if images > 0 {
		r.add("Embedded images", "Pictures with their own metadata", fmt.Sprintf("%d (e.g. GPS or camera data inside pasted photos)", images), RiskMed)
	}
	if a := sortedKeys(hidden); len(a) > 0 {
		r.add("Check yourself", "Hidden sheets", strings.Join(a, ", ")+" — hidden, not removed: they can hold data you forgot", RiskMed)
	}
	if a := sortedKeys(links); len(a) > 0 {
		r.add("Check yourself", "Links to other files", strings.Join(a, ", ")+" — kept, because removing them would break formulas", RiskMed)
	}
	r.note("Cell contents, formulas and charts are not changed. Comments are kept, but their author names are removed. Hidden sheets and rows stay as they are.")
	return nil
}

func inspectPPTX(p string, r *Report) error {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return err
	}
	defer zr.Close()
	images, comments, notes := 0, 0, 0
	authors := map[string]bool{}
	for _, f := range zr.File {
		if inspectOfficeCommon(f, r, "ppt/media/", &images) {
			continue
		}
		switch {
		case f.Name == "ppt/commentAuthors.xml":
			for _, tag := range reCmAuthor.FindAllString(string(readZipFile(f)), -1) {
				if m := reNameAttr.FindStringSubmatch(tag); m != nil {
					authors[xmlUnescape(m[1])] = true
				}
			}
		case f.Name == "ppt/authors.xml":
			for _, tag := range reModernAuthor.FindAllString(string(readZipFile(f)), -1) {
				who := ""
				if m := reNameAttr.FindStringSubmatch(tag); m != nil {
					who = xmlUnescape(m[1])
				}
				if m := reUserID.FindStringSubmatch(tag); m != nil && m[1] != "" {
					who += " (" + xmlUnescape(m[1]) + ")"
				}
				authors[who] = true
			}
		case strings.HasPrefix(f.Name, "ppt/comments/"):
			comments += len(rePCm.FindAllString(string(readZipFile(f)), -1))
		case strings.HasPrefix(f.Name, "ppt/notesSlides/") && strings.HasSuffix(f.Name, ".xml"):
			for _, m := range reAText.FindAllStringSubmatch(string(readZipFile(f)), -1) {
				if t := strings.TrimSpace(m[1]); t != "" && !regexp.MustCompile(`^\d+$`).MatchString(t) {
					notes++
					break
				}
			}
		}
	}
	if comments > 0 {
		r.add("Comments", "Comments", fmt.Sprintf("%d (kept; author names removed)", comments), RiskInfo)
	}
	if a := sortedKeys(authors); len(a) > 0 {
		r.add("Comments", "Comment authors", strings.Join(a, ", "), RiskMed)
	}
	if images > 0 {
		r.add("Embedded images", "Pictures with their own metadata", fmt.Sprintf("%d (e.g. GPS or camera data inside pasted photos)", images), RiskMed)
	}
	if notes > 0 {
		r.add("Check yourself", "Speaker notes", fmt.Sprintf("on %d slide(s) — kept: anyone you send the file to can read them", notes), RiskMed)
	}
	r.note("Slides, text and pictures are not changed. Comments are kept, but their author names are removed. Speaker notes stay as they are.")
	return nil
}

// cleanOfficeCommon cleans a part every Office package can have. ok is false if the part is not one of them.
func cleanOfficeCommon(name string, data []byte, media string) (out []byte, ok bool) {
	switch {
	case name == "[Content_Types].xml" && strings.Contains(string(data), "content_credential"):
		return regexp.MustCompile(`<Override[^>]*PartName="/META-INF/content_credential\.c2pa"[^>]*/>`).ReplaceAll(data, nil), true
	case name == "docProps/core.xml":
		return []byte(emptyCore), true
	case name == "docProps/app.xml":
		s := string(data)
		for _, n := range []string{"Company", "Manager", "TotalTime", "Template", "HyperlinkBase", "Application", "AppVersion"} {
			s = regexp.MustCompile(`(?s)<`+n+`>.*?</`+n+`>|<`+n+`\s*/>`).ReplaceAllString(s, "")
		}
		return []byte(s), true
	case name == "docProps/custom.xml":
		return []byte(emptyRoot(string(data))), true
	case isPrinterSettings(name):
		if !isDevmode(data) { // other formats (such as Mac print settings) are left alone
			return data, true
		}
		b := append([]byte(nil), data...)
		for i := 0; i < 64 && i < len(b); i++ { // blank the printer's name, keep the paper and layout settings
			b[i] = 0
		}
		return b, true
	case (strings.HasPrefix(name, media) || strings.HasPrefix(name, "docProps/thumbnail")) && isImagePart(name):
		return cleanImageBytes(data), true
	}
	return data, false
}

// setAttr replaces an attribute's value in every tag the pattern finds.
func setAttr(s string, tag *regexp.Regexp, attr, value string) string {
	re := regexp.MustCompile(`(\s` + attr + `=")[^"]*(")`)
	return tag.ReplaceAllStringFunc(s, func(t string) string { return re.ReplaceAllString(t, "${1}"+value+"${2}") })
}

// removeAbsPath drops the folder path Excel stores, with the compatibility wrapper around it.
func removeAbsPath(s string) string {
	for {
		i := strings.Index(s, "x15ac:absPath")
		if i < 0 {
			return s
		}
		a := strings.LastIndex(s[:i], "<mc:AlternateContent")
		b := strings.Index(s[i:], "</mc:AlternateContent>")
		if a >= 0 && b >= 0 && !strings.Contains(s[a:i], "</mc:AlternateContent>") {
			s = s[:a] + s[i+b+len("</mc:AlternateContent>"):]
			continue
		}
		t := strings.LastIndex(s[:i], "<")
		e := strings.Index(s[i:], ">")
		if t < 0 || e < 0 {
			return s
		}
		s = s[:t] + s[i+e+1:]
	}
}

func cleanXLSX(in, out string) error {
	// Comment author names are swapped for "Author"; the "Name:" Excel puts at the start of a note goes too.
	var names []string
	if zr, err := zip.OpenReader(in); err == nil {
		set := map[string]bool{}
		for _, f := range zr.File {
			if isXLComments(f.Name) {
				for _, m := range reXLAuthor.FindAllStringSubmatch(string(readZipFile(f)), -1) {
					set[m[1]] = true
				}
			}
		}
		zr.Close()
		names = sortedKeys(set)
	}
	return rewriteOffice(in, out, func(name string, data []byte) []byte {
		if d, ok := cleanOfficeCommon(name, data, "xl/media/"); ok {
			return d
		}
		s := string(data)
		switch {
		case name == "xl/workbook.xml":
			s = removeAbsPath(s)
			s = setAttr(s, regexp.MustCompile(`<fileSharing\b[^>]*>`), "userName", "")
		case isXLComments(name):
			s = reXLAuthor.ReplaceAllString(s, "<author>Author</author>")
			for _, n := range names {
				q := regexp.QuoteMeta(n)
				s = regexp.MustCompile(`(?s)<r>\s*(?:<rPr>.*?</rPr>)?\s*<t(?:\s[^>]*)?>`+q+`:\s*</t>\s*</r>`).ReplaceAllString(s, "")
				s = regexp.MustCompile(`(<t(?:\s[^>]*)?>)`+q+`:(?:\r?\n)?`).ReplaceAllString(s, "$1")
			}
		case strings.HasPrefix(name, "xl/persons/"):
			p := regexp.MustCompile(`<person\b[^>]*>`)
			s = setAttr(setAttr(setAttr(s, p, "displayName", "Author"), p, "userId", ""), p, "providerId", "None")
		case strings.HasPrefix(name, "xl/revisions/"):
			s = reRevUser.ReplaceAllString(s, `userName=""`)
		default:
			return data
		}
		return []byte(s)
	})
}

func cleanPPTX(in, out string) error {
	return rewriteOffice(in, out, func(name string, data []byte) []byte {
		if d, ok := cleanOfficeCommon(name, data, "ppt/media/"); ok {
			return d
		}
		s := string(data)
		switch name {
		case "ppt/commentAuthors.xml":
			s = setAttr(setAttr(s, reCmAuthor, "name", "Author"), reCmAuthor, "initials", "A")
		case "ppt/authors.xml":
			s = setAttr(setAttr(setAttr(setAttr(s, reModernAuthor, "name", "Author"), reModernAuthor, "initials", "A"), reModernAuthor, "userId", ""), reModernAuthor, "providerId", "None")
		default:
			return data
		}
		return []byte(s)
	})
}

// rewriteOffice copies a package part by part through fix, dropping Content Credentials and zip entry dates.
func rewriteOffice(in, out string, fix func(name string, data []byte) []byte) error {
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
			continue
		}
		data := fix(f.Name, readZipFile(f))
		hdr := &zip.FileHeader{Name: f.Name, Method: f.Method, Modified: time.Date(1980, 1, 1, 0, 0, 0, 0, time.UTC)}
		w, err := zw.CreateHeader(hdr)
		if err == nil {
			_, err = w.Write(data)
		}
		if err != nil {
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
