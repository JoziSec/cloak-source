// mp3.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"unicode/utf16"
)

// MP3: metadata lives in tags around the audio, never inside it.
//
//	ID3v2 at the start (sometimes also at the end), ID3v1 (+ "TAG+") in the last bytes,
//	APEv2 and Lyrics3v2 just before ID3v1. Cleaning keeps only the audio frames, byte for byte.
var mp3Handler = Handler{Kind: "mp3", Inspect: inspectMP3, Clean: cleanMP3File}

func synchsafe(b []byte) int {
	return int(b[0]&0x7f)<<21 | int(b[1]&0x7f)<<14 | int(b[2]&0x7f)<<7 | int(b[3]&0x7f)
}

// undo ID3 "unsynchronisation": every 0xFF 0x00 was written for a plain 0xFF
func unsync(b []byte) []byte {
	if !bytes.Contains(b, []byte{0xff, 0x00}) {
		return b
	}
	out := make([]byte, 0, len(b))
	for i := 0; i < len(b); i++ {
		out = append(out, b[i])
		if b[i] == 0xff && i+1 < len(b) && b[i+1] == 0x00 {
			i++
		}
	}
	return out
}

// isMPEGAudio: an MPEG audio frame header (MP3/MP2), not AAC (layer bits 00)
func isMPEGAudio(h []byte) bool {
	return len(h) >= 4 && h[0] == 0xff && h[1]&0xe0 == 0xe0 && h[1]&0x06 != 0 && h[1]&0x18 != 0x08 && h[2]&0xf0 != 0xf0 && h[2]&0x0c != 0x0c
}

type mp3Layout struct {
	tags         [][2]int // [start,end) of each ID3v2 tag at the start
	audioStart   int
	audioEnd     int
	tailID3v2    [2]int
	ape, lyrics  [2]int
	id3v1, tagPl [2]int
}

func id3v2Size(b []byte, p int) int {
	if p+10 > len(b) || string(b[p:p+3]) != "ID3" || b[p+3] == 0xff || b[p+4] == 0xff {
		return 0
	}
	n := 10 + synchsafe(b[p+6:p+10])
	if b[p+3] >= 4 && b[p+5]&0x10 != 0 {
		n += 10 // footer
	}
	if p+n > len(b) {
		n = len(b) - p
	}
	return n
}

func layoutMP3(b []byte) mp3Layout {
	var L mp3Layout
	p := 0
	for {
		n := id3v2Size(b, p)
		if n == 0 {
			break
		}
		L.tags = append(L.tags, [2]int{p, p + n})
		p += n
		for p < len(b) && b[p] == 0 && p < L.tags[len(L.tags)-1][1]+4096 { // padding some taggers leave after the tag
			p++
		}
	}
	L.audioStart = p
	end := len(b)
	for changed := true; changed; {
		changed = false
		if end-128 >= L.audioStart && string(b[end-128:end-125]) == "TAG" && L.id3v1[1] == 0 {
			L.id3v1 = [2]int{end - 128, end}
			end -= 128
			changed = true
			if end-227 >= L.audioStart && string(b[end-227:end-223]) == "TAG+" {
				L.tagPl = [2]int{end - 227, end}
				end -= 227
			}
		}
		if end-15 >= L.audioStart && string(b[end-9:end]) == "LYRICS200" && L.lyrics[1] == 0 {
			if sz, err := strconv.Atoi(string(b[end-15 : end-9])); err == nil && end-15-sz >= L.audioStart && sz >= 11 && string(b[end-15-sz:end-15-sz+11]) == "LYRICSBEGIN" {
				L.lyrics = [2]int{end - 15 - sz, end}
				end = L.lyrics[0]
				changed = true
			}
		}
		if end-32 >= L.audioStart && string(b[end-32:end-24]) == "APETAGEX" && L.ape[1] == 0 {
			sz := int(le32(b[end-20:]))
			flags := le32(b[end-12:])
			start := end - sz
			if flags&0x80000000 != 0 {
				start -= 32 // header
			}
			if sz >= 32 && start >= L.audioStart {
				L.ape = [2]int{start, end}
				end = start
				changed = true
			}
		}
		if end-10 >= L.audioStart && string(b[end-10:end-7]) == "3DI" && L.tailID3v2[1] == 0 {
			start := end - 20 - synchsafe(b[end-4:end])
			if start >= L.audioStart && string(b[start:start+3]) == "ID3" {
				L.tailID3v2 = [2]int{start, end}
				end = start
				changed = true
			}
		}
	}
	L.audioEnd = end
	return L
}

var id3Names = map[string]string{
	"TIT2": "Title", "TIT1": "Content group", "TIT3": "Subtitle", "TPE1": "Artist", "TPE2": "Album artist", "TPE3": "Conductor",
	"TPE4": "Remixed by", "TALB": "Album", "TCOM": "Composer", "TEXT": "Lyricist", "TOLY": "Original lyricist", "TOPE": "Original artist",
	"TENC": "Encoded by", "TSSE": "Encoder", "TCOP": "Copyright", "TPUB": "Publisher", "TOWN": "File owner", "TRSN": "Radio station",
	"TRSO": "Radio station owner", "TYER": "Year", "TDAT": "Date", "TIME": "Time", "TDRC": "Recording date", "TDRL": "Release date",
	"TDEN": "Encoding date", "TDTG": "Tagging date", "TORY": "Original year", "TDOR": "Original release date", "TRCK": "Track", "TPOS": "Disc",
	"TCON": "Genre", "TBPM": "BPM", "TKEY": "Key", "TLAN": "Language", "TLEN": "Length (ms)", "TMED": "Media", "TFLT": "File type",
	"TSRC": "ISRC code", "TMOO": "Mood", "TCMP": "Compilation", "TSOA": "Album sort", "TSOP": "Artist sort", "TSOT": "Title sort",
	"TSO2": "Album artist sort", "TSOC": "Composer sort", "TIPL": "Involved people", "TMCL": "Musicians", "TOFN": "Original filename",
	"COMM": "Comment", "USLT": "Lyrics", "SYLT": "Synced lyrics", "APIC": "Cover picture", "PRIV": "Private data", "GEOB": "Embedded file",
	"UFID": "Unique file ID", "POPM": "Rating (with email)", "PCNT": "Play count", "WXXX": "Web link", "WCOM": "Buy link", "WCOP": "Copyright link",
	"WOAF": "Audio file web page", "WOAR": "Artist web page", "WOAS": "Source web page", "WORS": "Radio web page", "WPAY": "Payment link",
	"WPUB": "Publisher web page", "MCDI": "CD identifier", "TXXX": "Custom text", "USER": "Terms of use", "OWNE": "Ownership", "COMR": "Commercial",
	"ENCR": "Encryption method", "GRID": "Group ID", "LINK": "Linked info", "SEEK": "Seek", "RVA2": "Volume adjustment", "EQU2": "Equalisation",
	"RVAD": "Volume adjustment", "CHAP": "Chapter", "CTOC": "Chapters", "IPLS": "Involved people",
}

// ID3v2.2 used 3-letter ids
var id3v22 = map[string]string{"TT2": "TIT2", "TP1": "TPE1", "TP2": "TPE2", "TAL": "TALB", "TCM": "TCOM", "TEN": "TENC", "TSS": "TSSE",
	"TYE": "TYER", "TRK": "TRCK", "TPA": "TPOS", "TCO": "TCON", "COM": "COMM", "ULT": "USLT", "PIC": "APIC", "TXX": "TXXX", "WXX": "WXXX",
	"UFI": "UFID", "POP": "POPM", "CNT": "PCNT", "GEO": "GEOB", "TCR": "TCOP", "TPB": "TPUB", "TT1": "TIT1", "TT3": "TIT3", "TXT": "TEXT",
	"TOA": "TOPE", "TOL": "TOLY", "TBP": "TBPM", "TLA": "TLAN", "TOR": "TORY", "TOF": "TOFN", "TDA": "TDAT", "TIM": "TIME", "TRC": "TSRC"}

func id3Risk(id string) string {
	switch id {
	case "TPE1", "TPE2", "TPE3", "TPE4", "TCOM", "TEXT", "TOLY", "TOPE", "TENC", "TOWN", "TRSO", "TIPL", "TMCL", "IPLS", "COMM", "PRIV",
		"GEOB", "UFID", "POPM", "TXXX", "USER", "OWNE", "COMR", "TOFN", "TCOP", "TPUB":
		return RiskMed
	case "TLEN", "TFLT", "TBPM", "TKEY", "TSOA", "TSOP", "TSOT", "TSO2", "TSOC", "SEEK", "RVA2", "EQU2", "RVAD", "TCMP", "TMED", "TRCK", "TPOS":
		return RiskInfo
	}
	return RiskLow
}

// decode an ID3 text value (enc byte already split off)
func id3Text(enc byte, b []byte) string {
	switch enc {
	case 1, 2:
		be := enc == 2
		if len(b) >= 2 && b[0] == 0xfe && b[1] == 0xff {
			be, b = true, b[2:]
		} else if len(b) >= 2 && b[0] == 0xff && b[1] == 0xfe {
			be, b = false, b[2:]
		}
		u := make([]uint16, 0, len(b)/2)
		for i := 0; i+1 < len(b); i += 2 {
			if be {
				u = append(u, uint16(b[i])<<8|uint16(b[i+1]))
			} else {
				u = append(u, uint16(b[i+1])<<8|uint16(b[i]))
			}
		}
		return strings.TrimRight(string(utf16.Decode(u)), "\x00")
	case 3:
		return strings.TrimRight(string(b), "\x00")
	}
	r := make([]rune, len(b)) // ISO-8859-1
	for i, c := range b {
		r[i] = rune(c)
	}
	return strings.TrimRight(string(r), "\x00")
}

// split at the encoding's terminator (1 zero byte, or 2 aligned zero bytes for UTF-16)
func id3Split(enc byte, b []byte) ([]byte, []byte) {
	if enc == 1 || enc == 2 {
		for i := 0; i+1 < len(b); i += 2 {
			if b[i] == 0 && b[i+1] == 0 {
				return b[:i], b[i+2:]
			}
		}
		return b, nil
	}
	if i := bytes.IndexByte(b, 0); i >= 0 {
		return b[:i], b[i+1:]
	}
	return b, nil
}

type id3Frame struct {
	id   string
	data []byte
}

func id3Frames(tag []byte) ([]id3Frame, int, error) {
	if len(tag) < 10 {
		return nil, 0, errors.New("short ID3 tag")
	}
	ver, flags := tag[3], tag[5]
	body := tag[10:]
	if n := synchsafe(tag[6:10]); n < len(body) {
		body = body[:n]
	}
	if ver < 4 && flags&0x80 != 0 {
		body = unsync(body)
	}
	p := 0
	if flags&0x40 != 0 && len(body) >= 4 { // extended header
		if ver >= 4 {
			p = synchsafe(body[0:4])
		} else {
			p = int(be32(body[0:4])) + 4
		}
	}
	var out []id3Frame
	for {
		if ver == 2 {
			if p+6 > len(body) || body[p] == 0 {
				break
			}
			id := string(body[p : p+3])
			sz := int(body[p+3])<<16 | int(body[p+4])<<8 | int(body[p+5])
			p += 6
			if sz < 0 || p+sz > len(body) {
				break
			}
			if n, ok := id3v22[id]; ok {
				id = n
			}
			out = append(out, id3Frame{id, body[p : p+sz]})
			p += sz
			continue
		}
		if p+10 > len(body) || body[p] == 0 {
			break
		}
		id := string(body[p : p+4])
		var sz int
		if ver >= 4 {
			sz = synchsafe(body[p+4 : p+8])
		} else {
			sz = int(be32(body[p+4 : p+8]))
		}
		ff := body[p+9]
		p += 10
		if sz < 0 || p+sz > len(body) {
			break
		}
		d := body[p : p+sz]
		p += sz
		if ver >= 4 {
			if ff&0x02 != 0 {
				d = unsync(d)
			}
			if ff&0x01 != 0 && len(d) >= 4 {
				d = d[4:]
			}
			if ff&0x0c != 0 { // compressed or encrypted: can't read, still removed when cleaning
				out = append(out, id3Frame{id, nil})
				continue
			}
		} else if ff&0xc0 != 0 {
			out = append(out, id3Frame{id, nil})
			continue
		}
		out = append(out, id3Frame{id, d})
	}
	return out, int(ver), nil
}

func isC2PAMime(m string) bool {
	m = strings.ToLower(m)
	return strings.Contains(m, "c2pa")
}

func reportID3(tag []byte, where string, r *Report) {
	frames, ver, err := id3Frames(tag)
	if err != nil {
		r.note("%s", err.Error())
		return
	}
	group := fmt.Sprintf("ID3v2.%d tag", ver)
	if where != "" {
		group += " (" + where + ")"
	}
	for _, f := range frames {
		name := id3Names[f.id]
		if name == "" {
			name = "Frame " + f.id
		}
		risk := id3Risk(f.id)
		if f.data == nil {
			r.add(group, name, "compressed or encrypted (can't be shown)", RiskMed)
			continue
		}
		d := f.data
		switch {
		case f.id == "TXXX" && len(d) > 1:
			desc, val := id3Split(d[0], d[1:])
			label := id3Text(d[0], desc)
			r.add(group, "Custom: "+label, id3Text(d[0], val), risk)
		case strings.HasPrefix(f.id, "T") && len(d) > 0:
			v := strings.ReplaceAll(id3Text(d[0], d[1:]), "\x00", " / ")
			if f.id == "TCON" {
				v = strings.Trim(v, "()")
			}
			r.add(group, name, v, risk)
		case (f.id == "COMM" || f.id == "USLT") && len(d) > 4:
			desc, val := id3Split(d[0], d[4:])
			label := name
			if s := id3Text(d[0], desc); s != "" && !strings.HasPrefix(s, "iTun") {
				label += " (" + s + ")"
			}
			r.add(group, label, id3Text(d[0], val), risk)
		case f.id == "WXXX" && len(d) > 1:
			_, val := id3Split(d[0], d[1:])
			r.add(group, name, id3Text(0, val), risk)
		case strings.HasPrefix(f.id, "W"):
			r.add(group, name, id3Text(0, d), risk)
		case f.id == "APIC" && len(d) > 1:
			rest := d[1:]
			mime := ""
			if ver == 2 && len(rest) >= 3 {
				mime, rest = "image/"+strings.ToLower(string(rest[:3])), rest[3:]
			} else {
				var m []byte
				m, rest = id3Split(0, rest)
				mime = string(m)
			}
			if len(rest) > 0 {
				rest = rest[1:] // picture type
			}
			_, img := id3Split(d[0], rest)
			info := fmt.Sprintf("%s, %s", mime, humanSize(int64(len(img))))
			if bytes.Contains(img[:min(len(img), 4096)], []byte("Exif")) {
				info += " — the picture carries its own camera/EXIF data"
				risk = RiskMed
			}
			r.add(group, name, info, risk)
		case f.id == "PRIV":
			owner, val := id3Split(0, d)
			if string(owner) == "XMP" {
				summarizeXMP(val, "XMP (in ID3)", r)
				continue
			}
			r.add(group, name, fmt.Sprintf("%s (%s)", string(owner), humanSize(int64(len(val)))), risk)
		case f.id == "GEOB" && len(d) > 1:
			m, rest := id3Split(0, d[1:])
			fn, rest := id3Split(d[0], rest)
			desc, obj := id3Split(d[0], rest)
			if isC2PAMime(string(m)) {
				r.add("Content Credentials", "C2PA manifest", fmt.Sprintf("%s — records origin/edit history, may name tools or AI generator", humanSize(int64(len(obj)))), RiskMed)
				continue
			}
			label := strings.TrimSpace(id3Text(d[0], fn) + " " + id3Text(d[0], desc))
			r.add(group, name, fmt.Sprintf("%s %s, %s", label, string(m), humanSize(int64(len(obj)))), risk)
		case f.id == "POPM":
			email, rest := id3Split(0, d)
			v := string(email)
			if len(rest) > 0 {
				v += fmt.Sprintf(" — rating %d/255", rest[0])
			}
			r.add(group, name, v, risk)
		case f.id == "UFID":
			owner, val := id3Split(0, d)
			r.add(group, name, fmt.Sprintf("%s: %s", string(owner), strings.ToValidUTF8(string(val), "?")), risk)
		case f.id == "CHAP" || f.id == "CTOC":
			r.add(group, name, humanSize(int64(len(d))), risk)
		default:
			r.add(group, name, humanSize(int64(len(d))), risk)
		}
	}
}

func id3Latin1(b []byte) string { return strings.TrimSpace(strings.TrimRight(id3Text(0, b), "\x00 ")) }

func inspectMP3(path string, r *Report) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	L := layoutMP3(b)
	for _, t := range L.tags {
		reportID3(b[t[0]:t[1]], "", r)
	}
	if L.tailID3v2[1] > 0 {
		reportID3(b[L.tailID3v2[0]:L.tailID3v2[1]], "at the end", r)
	}
	if L.ape[1] > 0 {
		reportAPE(b[L.ape[0]:L.ape[1]], r)
	}
	if L.lyrics[1] > 0 {
		r.add("Lyrics3 tag", "Lyrics3v2", humanSize(int64(L.lyrics[1]-L.lyrics[0])), RiskLow)
	}
	if L.id3v1[1] > 0 {
		t := b[L.id3v1[0]:L.id3v1[1]]
		g := "ID3v1 tag"
		for _, f := range []struct {
			name     string
			from, to int
			risk     string
		}{{"Title", 3, 33, RiskLow}, {"Artist", 33, 63, RiskMed}, {"Album", 63, 93, RiskLow}, {"Year", 93, 97, RiskLow}} {
			if v := id3Latin1(t[f.from:f.to]); v != "" {
				r.add(g, f.name, v, f.risk)
			}
		}
		c := t[97:127]
		if c[28] == 0 && c[29] != 0 {
			if v := id3Latin1(c[:28]); v != "" {
				r.add(g, "Comment", v, RiskMed)
			}
			r.add(g, "Track", strconv.Itoa(int(c[29])), RiskInfo)
		} else if v := id3Latin1(c); v != "" {
			r.add(g, "Comment", v, RiskMed)
		}
	}
	if L.tagPl[1] > 0 {
		t := b[L.tagPl[0]:L.tagPl[1]]
		for _, f := range []struct {
			name     string
			from, to int
		}{{"Title (extended)", 4, 64}, {"Artist (extended)", 64, 124}, {"Album (extended)", 124, 184}} {
			if v := id3Latin1(t[f.from:f.to]); v != "" {
				r.add("ID3v1 tag", f.name, v, RiskLow)
			}
		}
	}
	// encoder string in the first audio frame's Xing/Info/LAME header (part of the audio, kept)
	a := b[L.audioStart:min(L.audioEnd, L.audioStart+4096)]
	if i := bytes.Index(a, []byte("LAME")); i >= 0 && i+9 <= len(a) && (bytes.Contains(a[:i], []byte("Xing")) || bytes.Contains(a[:i], []byte("Info"))) {
		r.add("Audio header", "Encoder", strings.TrimRight(string(a[i:i+9]), "\x00 U"), RiskInfo)
	}
	if L.audioStart >= L.audioEnd || !isMPEGAudio(b[L.audioStart:min(len(b), L.audioStart+4)]) {
		r.note("The audio doesn't start with a normal MP3 frame; the tags were still read.")
	}
	if len(r.Fields) == 0 {
		r.note("No tags found: this MP3 carries no metadata.")
	}
	return nil
}

func reportAPE(t []byte, r *Report) {
	p := 0
	if len(t) >= 32 && string(t[:8]) == "APETAGEX" && le32(t[20:])&0x80000000 != 0 && le32(t[20:])&0x20000000 != 0 {
		p = 32 // header present
	}
	end := len(t) - 32
	for p+8 < end {
		sz := int(le32(t[p:]))
		fl := le32(t[p+4:])
		k := bytes.IndexByte(t[p+8:end], 0)
		if k < 0 || sz < 0 {
			break
		}
		key := string(t[p+8 : p+8+k])
		vs := p + 8 + k + 1
		if vs+sz > end {
			break
		}
		v := t[vs : vs+sz]
		risk := RiskLow
		switch strings.ToLower(key) {
		case "artist", "album artist", "composer", "comment", "publisher", "copyright", "lyricist", "conductor":
			risk = RiskMed
		}
		if (fl>>1)&3 == 1 { // binary (cover art etc.)
			r.add("APEv2 tag", key, humanSize(int64(sz)), risk)
		} else {
			r.add("APEv2 tag", key, strings.ReplaceAll(string(v), "\x00", " / "), risk)
		}
		p = vs + sz
	}
}

// Content Credentials in MP3: an ID3v2 GEOB frame with a C2PA MIME type
func mp3C2PA(b []byte) []byte {
	L := layoutMP3(b)
	tags := L.tags
	if L.tailID3v2[1] > 0 {
		tags = append(tags, L.tailID3v2)
	}
	for _, t := range tags {
		frames, _, _ := id3Frames(b[t[0]:t[1]])
		for _, f := range frames {
			if f.id != "GEOB" || len(f.data) < 2 {
				continue
			}
			m, rest := id3Split(0, f.data[1:])
			if !isC2PAMime(string(m)) {
				continue
			}
			_, rest = id3Split(f.data[0], rest)
			_, obj := id3Split(f.data[0], rest)
			return obj
		}
	}
	return nil
}

func cleanMP3File(in, out string) error {
	b, err := os.ReadFile(in)
	if err != nil {
		return err
	}
	L := layoutMP3(b)
	if L.audioEnd <= L.audioStart {
		return errors.New("no audio found after the tags")
	}
	return os.WriteFile(out, b[L.audioStart:L.audioEnd], 0o644)
}
