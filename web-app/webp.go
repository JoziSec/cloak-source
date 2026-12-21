// webp.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"os"
)

var webpHandler = Handler{Kind: "webp", Inspect: inspectWebP, Clean: cleanWebPFile}

type wchunk struct {
	id   string
	data []byte
}

func walkWebP(b []byte) ([]wchunk, error) {
	if len(b) < 12 || string(b[0:4]) != "RIFF" || string(b[8:12]) != "WEBP" {
		return nil, errors.New("not a WebP")
	}
	end := int(le32(b[4:])) + 8
	if end > len(b) {
		end = len(b)
	}
	var out []wchunk
	p := 12
	for p+8 <= end {
		l := int(le32(b[p+4:]))
		if p+8+l > end {
			return out, errors.New("damaged WebP chunk")
		}
		out = append(out, wchunk{string(b[p : p+4]), b[p+8 : p+8+l]})
		p += 8 + l + l%2
	}
	return out, nil
}

func webpExifTIFF(d []byte) []byte {
	if bytes.HasPrefix(d, exifSig) {
		return d[6:]
	}
	return d
}

func inspectWebP(path string, r *Report) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	chunks, err := walkWebP(b)
	if err != nil {
		r.note("%s", err.Error())
	}
	for _, c := range chunks {
		switch c.id {
		case "EXIF":
			parseTIFF(webpExifTIFF(c.data), "EXIF", r)
		case "XMP ":
			summarizeXMP(c.data, "XMP", r)
		case "VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP":
		case "C2PA":
			r.add("Content Credentials", "C2PA manifest", fmt.Sprintf("%d bytes — records origin/edit history, may name tools or AI generator", len(c.data)), RiskMed)
		default:
			r.add("Other", "Chunk "+c.id, fmt.Sprintf("%d bytes (non-standard data)", len(c.data)), RiskLow)
		}
	}
	return nil
}

func cleanWebP(b []byte) ([]byte, error) {
	chunks, err := walkWebP(b)
	if err != nil && len(chunks) == 0 {
		return nil, err
	}
	orientation := 1
	for _, c := range chunks {
		if c.id == "EXIF" {
			orientation = exifOrientation(webpExifTIFF(c.data))
		}
	}
	addExif := orientation > 1 && orientation <= 8
	var body bytes.Buffer
	writeChunk := func(id string, data []byte) {
		var h [8]byte
		copy(h[:], id)
		binary.LittleEndian.PutUint32(h[4:], uint32(len(data)))
		body.Write(h[:])
		body.Write(data)
		if len(data)%2 == 1 {
			body.WriteByte(0)
		}
	}
	hasVP8X := false
	for _, c := range chunks {
		switch c.id {
		case "VP8X":
			hasVP8X = true
			d := append([]byte{}, c.data...)
			if len(d) > 0 {
				d[0] &^= 0x08 | 0x04 // clear EXIF + XMP flags
				if addExif {
					d[0] |= 0x08
				}
			}
			writeChunk(c.id, d)
		case "VP8 ", "VP8L", "ALPH", "ANIM", "ANMF", "ICCP":
			writeChunk(c.id, c.data)
		}
	}
	if addExif && hasVP8X {
		writeChunk("EXIF", minimalTIFF(orientation))
	}
	out := make([]byte, 12, 12+body.Len())
	copy(out, "RIFF")
	binary.LittleEndian.PutUint32(out[4:], uint32(4+body.Len()))
	copy(out[8:], "WEBP")
	return append(out, body.Bytes()...), nil
}

func cleanWebPFile(in, out string) error {
	b, err := os.ReadFile(in)
	if err != nil {
		return err
	}
	c, err := cleanWebP(b)
	if err != nil {
		return err
	}
	return os.WriteFile(out, c, 0o644)
}
