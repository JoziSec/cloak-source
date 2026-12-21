// png.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"os"
	"strings"
)

var pngHandler = Handler{Kind: "png", Inspect: inspectPNG, Clean: cleanPNGFile}

type pchunk struct {
	typ  string
	data []byte
	raw  []byte // len+type+data+crc
}

func walkPNG(b []byte) ([]pchunk, error) {
	if !bytes.HasPrefix(b, []byte("\x89PNG\r\n\x1a\n")) {
		return nil, errors.New("not a PNG")
	}
	var out []pchunk
	p := 8
	for p+12 <= len(b) {
		l := int(be32(b[p:]))
		if l < 0 || p+12+l > len(b) {
			return out, errors.New("damaged PNG chunk")
		}
		c := pchunk{typ: string(b[p+4 : p+8]), data: b[p+8 : p+8+l], raw: b[p : p+12+l]}
		out = append(out, c)
		p += 12 + l
		if c.typ == "IEND" {
			return out, nil
		}
	}
	return out, errors.New("PNG has no end chunk (truncated)")
}

func inflate(b []byte, limit int64) []byte {
	zr, err := zlib.NewReader(bytes.NewReader(b))
	if err != nil {
		return nil
	}
	defer zr.Close()
	out, _ := io.ReadAll(io.LimitReader(zr, limit))
	return out
}

var pngTextRisk = map[string]string{
	"author": RiskMed, "copyright": RiskMed, "description": RiskMed, "comment": RiskMed,
	"title": RiskLow, "software": RiskLow, "creation time": RiskLow, "source": RiskLow,
	"disclaimer": RiskLow, "warning": RiskLow, "parameters": RiskMed, "prompt": RiskMed, "workflow": RiskMed,
}

func inspectPNG(path string, r *Report) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	chunks, err := walkPNG(b)
	if err != nil {
		r.note("%s", err.Error())
	}
	for _, c := range chunks {
		switch c.typ {
		case "tEXt", "zTXt", "iTXt":
			key, val := decodePNGText(c)
			if key == "XML:com.adobe.xmp" {
				summarizeXMP([]byte(val), "XMP", r)
				continue
			}
			if strings.HasPrefix(key, "Raw profile type") {
				r.add("Text", key, "embedded EXIF/IPTC as text", RiskMed)
				continue
			}
			risk, ok := pngTextRisk[strings.ToLower(key)]
			if !ok {
				risk = RiskLow
			}
			if lk := strings.ToLower(key); lk == "parameters" || lk == "prompt" || lk == "workflow" {
				val = "AI generation settings: " + val
			}
			r.add("Text", key, val, risk)
		case "eXIf":
			parseTIFF(c.data, "EXIF", r)
		case "tIME":
			if len(c.data) == 7 {
				r.add("Dates", "Last modified", fmt.Sprintf("%04d-%02d-%02d %02d:%02d:%02d UTC",
					be16(c.data), c.data[2], c.data[3], c.data[4], c.data[5], c.data[6]), RiskLow)
			}
		case "caBX":
			r.add("Content Credentials", "C2PA manifest", fmt.Sprintf("%d bytes — records origin/edit history, may name tools or AI generator", len(c.data)), RiskMed)
		default:
			if !pngKeep[c.typ] {
				r.add("Other", "Chunk "+c.typ, fmt.Sprintf("%d bytes (non-standard data)", len(c.data)), RiskLow)
			}
		}
	}
	return nil
}

func decodePNGText(c pchunk) (string, string) {
	d := c.data
	i := bytes.IndexByte(d, 0)
	if i < 0 {
		return string(d), ""
	}
	key := latin1(d[:i])
	rest := d[i+1:]
	switch c.typ {
	case "tEXt":
		return key, latin1(rest)
	case "zTXt":
		if len(rest) < 1 {
			return key, ""
		}
		return key, latin1(inflate(rest[1:], 1<<20))
	case "iTXt":
		if len(rest) < 2 {
			return key, ""
		}
		compressed := rest[0] == 1
		rest = rest[2:]
		// language tag, translated keyword
		for k := 0; k < 2; k++ {
			j := bytes.IndexByte(rest, 0)
			if j < 0 {
				return key, ""
			}
			rest = rest[j+1:]
		}
		if compressed {
			return key, string(inflate(rest, 4<<20))
		}
		return key, string(rest)
	}
	return key, ""
}

func latin1(b []byte) string {
	r := make([]rune, len(b))
	for i, c := range b {
		r[i] = rune(c)
	}
	return string(r)
}

// Chunks needed to display a PNG correctly (incl. colour and animation).
var pngKeep = map[string]bool{
	"IHDR": true, "PLTE": true, "IDAT": true, "IEND": true, "tRNS": true, "gAMA": true, "cHRM": true,
	"sRGB": true, "iCCP": true, "sBIT": true, "pHYs": true, "bKGD": true, "hIST": true, "sPLT": true,
	"acTL": true, "fcTL": true, "fdAT": true, "cICP": true, "mDCV": true, "cLLI": true, "mDCv": true, "cLLi": true,
}

func pngChunk(typ string, data []byte) []byte {
	out := make([]byte, 12+len(data))
	binary.BigEndian.PutUint32(out, uint32(len(data)))
	copy(out[4:], typ)
	copy(out[8:], data)
	binary.BigEndian.PutUint32(out[8+len(data):], crc32.ChecksumIEEE(out[4:8+len(data)]))
	return out
}

func cleanPNG(b []byte) ([]byte, error) {
	chunks, err := walkPNG(b)
	if err != nil && len(chunks) == 0 {
		return nil, err
	}
	orientation := 1
	for _, c := range chunks {
		if c.typ == "eXIf" {
			orientation = exifOrientation(c.data)
		}
	}
	var out bytes.Buffer
	out.Write(b[:8])
	wroteExif := false
	for _, c := range chunks {
		if (c.typ == "IDAT" || c.typ == "acTL" || c.typ == "fcTL") && !wroteExif {
			wroteExif = true
			if orientation > 1 && orientation <= 8 {
				out.Write(pngChunk("eXIf", minimalTIFF(orientation)))
			}
		}
		if pngKeep[c.typ] {
			out.Write(c.raw)
		}
	}
	if len(chunks) == 0 || chunks[len(chunks)-1].typ != "IEND" {
		out.Write(pngChunk("IEND", nil))
	}
	return out.Bytes(), nil
}

func cleanPNGFile(in, out string) error {
	b, err := os.ReadFile(in)
	if err != nil {
		return err
	}
	c, err := cleanPNG(b)
	if err != nil {
		return err
	}
	return os.WriteFile(out, c, 0o644)
}
