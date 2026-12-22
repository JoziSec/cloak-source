// c2pa.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"archive/zip"
	"bytes"
	"crypto/x509/pkix"
	"encoding/asn1"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// ---------- Content Credentials (C2PA) reader ----------
//
// A C2PA manifest store is a tree of JUMBF boxes. Each manifest holds a claim
// (CBOR), assertions (CBOR/JSON: actions, ingredients, ...) and a COSE
// signature whose certificate names the signer. We read it; we do not verify
// the signature or certificate trust.

type jbox struct {
	typ      string // 'jumb' superbox, or content type such as 'cbor', 'json'
	label    string // from the description box of a superbox
	data     []byte // content box payload
	children []*jbox
}

func parseJUMBF(b []byte, depth int) ([]*jbox, error) {
	if depth > 12 {
		return nil, errors.New("too deep")
	}
	var out []*jbox
	for p := 0; p+8 <= len(b); {
		l := int(binary.BigEndian.Uint32(b[p:]))
		typ := string(b[p+4 : p+8])
		hdr := 8
		if l == 1 {
			if p+16 > len(b) {
				return out, errors.New("truncated")
			}
			l64 := binary.BigEndian.Uint64(b[p+8:])
			if l64 > uint64(len(b)-p) {
				return out, errors.New("bad box length")
			}
			l, hdr = int(l64), 16
		} else if l == 0 {
			l = len(b) - p
		}
		if l < hdr || p+l > len(b) {
			return out, errors.New("bad box length")
		}
		payload := b[p+hdr : p+l]
		bx := &jbox{typ: typ}
		if typ == "jumb" {
			kids, _ := parseJUMBF(payload, depth+1)
			if len(kids) > 0 && kids[0].typ == "jumd" {
				bx.label = kids[0].label
				kids = kids[1:]
			}
			bx.children = kids
		} else if typ == "jumd" {
			if len(payload) >= 17 {
				toggles := payload[16]
				if toggles&0x02 != 0 {
					rest := payload[17:]
					if i := bytes.IndexByte(rest, 0); i >= 0 {
						bx.label = string(rest[:i])
					}
				}
			}
		} else {
			bx.data = payload
		}
		out = append(out, bx)
		p += l
	}
	return out, nil
}

func (b *jbox) child(label string) *jbox {
	for _, c := range b.children {
		if c.label == label || strings.HasPrefix(c.label, label+".v") || (strings.HasPrefix(c.label, label+"__") && c.typ == "jumb") {
			return c
		}
	}
	return nil
}

func (b *jbox) content() (string, []byte) {
	for _, c := range b.children {
		if c.typ != "jumb" && c.typ != "jumd" {
			return c.typ, c.data
		}
	}
	return "", nil
}

// ---- minimal CBOR decoder (RFC 8949): enough for C2PA claims and COSE ----

type cborTag struct {
	num uint64
	val any
}

type cborDec struct {
	b     []byte
	p     int
	depth int
}

func (d *cborDec) arg(info byte) (uint64, error) {
	switch {
	case info < 24:
		return uint64(info), nil
	case info == 24:
		if d.p+1 > len(d.b) {
			return 0, errors.New("eof")
		}
		d.p++
		return uint64(d.b[d.p-1]), nil
	case info == 25:
		if d.p+2 > len(d.b) {
			return 0, errors.New("eof")
		}
		d.p += 2
		return uint64(binary.BigEndian.Uint16(d.b[d.p-2:])), nil
	case info == 26:
		if d.p+4 > len(d.b) {
			return 0, errors.New("eof")
		}
		d.p += 4
		return uint64(binary.BigEndian.Uint32(d.b[d.p-4:])), nil
	case info == 27:
		if d.p+8 > len(d.b) {
			return 0, errors.New("eof")
		}
		d.p += 8
		return binary.BigEndian.Uint64(d.b[d.p-8:]), nil
	}
	return 0, errors.New("bad cbor length")
}

func (d *cborDec) value() (any, error) {
	if d.depth > 64 {
		return nil, errors.New("cbor too deep")
	}
	if d.p >= len(d.b) {
		return nil, errors.New("eof")
	}
	ib := d.b[d.p]
	d.p++
	major, info := ib>>5, ib&31
	if info == 31 && (major == 2 || major == 3 || major == 4 || major == 5) {
		return d.indefinite(major)
	}
	if major == 7 {
		switch info {
		case 20:
			return false, nil
		case 21:
			return true, nil
		case 22, 23:
			return nil, nil
		case 25:
			v, err := d.arg(info)
			return halfFloat(uint16(v)), err
		case 26:
			v, err := d.arg(info)
			return float64(math.Float32frombits(uint32(v))), err
		case 27:
			v, err := d.arg(info)
			return math.Float64frombits(v), err
		}
		return nil, nil
	}
	n, err := d.arg(info)
	if err != nil {
		return nil, err
	}
	switch major {
	case 0:
		return int64(n), nil
	case 1:
		return -1 - int64(n), nil
	case 2, 3:
		if n > uint64(len(d.b)-d.p) {
			return nil, errors.New("eof")
		}
		s := d.b[d.p : d.p+int(n)]
		d.p += int(n)
		if major == 3 {
			return string(s), nil
		}
		return s, nil
	case 4:
		if n > uint64(len(d.b)) {
			return nil, errors.New("bad array")
		}
		arr := make([]any, 0, n)
		d.depth++
		for i := uint64(0); i < n; i++ {
			v, err := d.value()
			if err != nil {
				return arr, err
			}
			arr = append(arr, v)
		}
		d.depth--
		return arr, nil
	case 5:
		if n > uint64(len(d.b)) {
			return nil, errors.New("bad map")
		}
		m := map[string]any{}
		d.depth++
		for i := uint64(0); i < n; i++ {
			k, err := d.value()
			if err != nil {
				return m, err
			}
			v, err := d.value()
			if err != nil {
				return m, err
			}
			m[fmt.Sprint(k)] = v
		}
		d.depth--
		return m, nil
	case 6:
		d.depth++
		v, err := d.value()
		d.depth--
		return cborTag{n, v}, err
	}
	return nil, errors.New("bad cbor")
}

func (d *cborDec) indefinite(major byte) (any, error) {
	d.depth++
	defer func() { d.depth-- }()
	var arr []any
	m := map[string]any{}
	var buf []byte
	for {
		if d.p >= len(d.b) {
			return nil, errors.New("eof")
		}
		if d.b[d.p] == 0xFF {
			d.p++
			break
		}
		v, err := d.value()
		if err != nil {
			return nil, err
		}
		switch major {
		case 2:
			if s, ok := v.([]byte); ok {
				buf = append(buf, s...)
			}
		case 3:
			if s, ok := v.(string); ok {
				buf = append(buf, s...)
			}
		case 4:
			arr = append(arr, v)
		case 5:
			val, err := d.value()
			if err != nil {
				return nil, err
			}
			m[fmt.Sprint(v)] = val
		}
	}
	switch major {
	case 2:
		return buf, nil
	case 3:
		return string(buf), nil
	case 4:
		return arr, nil
	}
	return m, nil
}

func halfFloat(h uint16) float64 {
	exp := int(h>>10) & 0x1f
	mant := float64(h & 0x3ff)
	var v float64
	switch exp {
	case 0:
		v = mant * math.Pow(2, -24)
	case 31:
		v = math.Inf(1)
	default:
		v = (1 + mant/1024) * math.Pow(2, float64(exp-15))
	}
	if h&0x8000 != 0 {
		v = -v
	}
	return v
}

func decodeCBOR(b []byte) any {
	d := &cborDec{b: b}
	v, _ := d.value()
	return v
}

func untag(v any) any {
	for {
		t, ok := v.(cborTag)
		if !ok {
			return v
		}
		v = t.val
	}
}

func mget(v any, key string) any {
	if m, ok := untag(v).(map[string]any); ok {
		return m[key]
	}
	return nil
}

func sget(v any, key string) string {
	switch s := untag(mget(v, key)).(type) {
	case string:
		return s
	case map[string]any: // e.g. softwareAgent {name, version}
		name, _ := s["name"].(string)
		if ver, ok := s["version"].(string); ok && ver != "" && !strings.Contains(name, ver) {
			name += " " + ver
		}
		return name
	}
	return ""
}

// ---- manifest summary ----

type c2paManifest struct {
	label      string
	generator  string
	title      string
	actions    []c2paAction
	ingredient []string
	signerOrg  string
	signerCN   string
	issuerOrg  string
	aiTraining string // e.g. "notAllowed"
}

type c2paAction struct {
	action, agent, source, desc string
}

func readManifests(store []byte) []c2paManifest {
	boxes, _ := parseJUMBF(store, 0)
	var root *jbox
	for _, b := range boxes {
		if b.typ == "jumb" && b.label == "c2pa" {
			root = b
		}
	}
	if root == nil {
		return nil
	}
	var out []c2paManifest
	for _, mb := range root.children {
		if mb.typ != "jumb" {
			continue
		}
		m := c2paManifest{label: mb.label}
		for _, c := range mb.children {
			switch {
			case strings.HasPrefix(c.label, "c2pa.claim"):
				_, data := c.content()
				claim := decodeCBOR(data)
				m.title = sget(claim, "dc:title")
				m.generator = sget(claim, "claim_generator")
				if gi := untag(mget(claim, "claim_generator_info")); gi != nil {
					var parts []string
					list, ok := gi.([]any)
					if !ok {
						list = []any{gi}
					}
					for _, g := range list {
						n := sget(map[string]any{"x": g}, "x")
						if n != "" {
							parts = append(parts, n)
						}
					}
					if len(parts) > 0 {
						m.generator = strings.Join(parts, ", ")
					}
				}
				if strings.Contains(m.generator, " c2pa-rs/") { // library suffix
					m.generator = strings.Split(m.generator, " c2pa-rs/")[0]
				}
			case c.label == "c2pa.signature":
				_, data := c.content()
				m.signerOrg, m.signerCN, m.issuerOrg = coseSigner(data)
			case c.label == "c2pa.assertions":
				for _, a := range c.children {
					typ, data := a.content()
					var v any
					if typ == "cbor" {
						v = decodeCBOR(data)
					}
					switch {
					case strings.HasPrefix(a.label, "c2pa.actions"):
						for _, act := range asList(mget(v, "actions")) {
							m.actions = append(m.actions, c2paAction{
								action: sget(act, "action"), agent: sget(act, "softwareAgent"),
								source: sget(act, "digitalSourceType"), desc: sget(act, "description")})
						}
					case strings.HasPrefix(a.label, "c2pa.ingredient"):
						t := sget(v, "dc:title")
						if t == "" {
							t = sget(v, "title")
						}
						m.ingredient = append(m.ingredient, t)
					case strings.HasPrefix(a.label, "c2pa.training-mining") || strings.HasPrefix(a.label, "cawg.training-mining"):
						if e, ok := untag(mget(v, "entries")).(map[string]any); ok {
							for k, ev := range e {
								if strings.Contains(k, "generative_training") {
									m.aiTraining = sget(ev, "use")
								}
							}
						}
					}
				}
			}
		}
		out = append(out, m)
	}
	return out
}

func asList(v any) []any {
	if l, ok := untag(v).([]any); ok {
		return l
	}
	return nil
}

// coseSigner pulls the signing certificate out of a COSE_Sign1 structure.
func coseSigner(data []byte) (org, cn, issuer string) {
	arr := asList(decodeCBOR(data))
	if len(arr) < 2 {
		return
	}
	var chain any
	if prot, ok := untag(arr[0]).([]byte); ok && len(prot) > 0 {
		chain = mget(decodeCBOR(prot), "33")
	}
	if chain == nil {
		chain = mget(arr[1], "33")
	}
	var der []byte
	switch c := untag(chain).(type) {
	case []byte:
		der = c
	case []any:
		if len(c) > 0 {
			der, _ = untag(c[0]).([]byte)
		}
	}
	if der == nil {
		return
	}
	subj, iss, ok := certNames(der)
	if !ok {
		return
	}
	org = strings.Join(subj.Organization, ", ")
	cn = subj.CommonName
	issuer = strings.Join(iss.Organization, ", ")
	if issuer == "" {
		issuer = iss.CommonName
	}
	return
}

// certNames reads only the subject and issuer names from a DER certificate
// (no signature checking, so no crypto library is needed).
func certNames(der []byte) (subject, issuer pkix.Name, ok bool) {
	var cert, tbs asn1.RawValue
	if _, err := asn1.Unmarshal(der, &cert); err != nil {
		return
	}
	if _, err := asn1.Unmarshal(cert.Bytes, &tbs); err != nil {
		return
	}
	var parts []asn1.RawValue
	for rest := tbs.Bytes; len(rest) > 0; {
		var v asn1.RawValue
		r, err := asn1.Unmarshal(rest, &v)
		if err != nil {
			return
		}
		parts = append(parts, v)
		rest = r
	}
	i := 0
	if len(parts) > 0 && parts[0].Class == asn1.ClassContextSpecific { // [0] version
		i = 1
	}
	if len(parts) < i+5 { // serial, signature algorithm, issuer, validity, subject
		return
	}
	var is, ss pkix.RDNSequence
	if _, err := asn1.Unmarshal(parts[i+2].FullBytes, &is); err != nil {
		return
	}
	if _, err := asn1.Unmarshal(parts[i+4].FullBytes, &ss); err != nil {
		return
	}
	issuer.FillFromRDNSequence(&is)
	subject.FillFromRDNSequence(&ss)
	return subject, issuer, true
}

// ---- finding the manifest store in each file type ----

func extractC2PA(path string, h *Handler) []byte {
	switch h {
	case &jpegHandler:
		b, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		return jpegC2PA(b)
	case &pngHandler:
		b, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		chunks, _ := walkPNG(b)
		for _, c := range chunks {
			if c.typ == "caBX" {
				return c.data
			}
		}
	case &webpHandler:
		b, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		chunks, _ := walkWebP(b)
		for _, c := range chunks {
			if c.id == "C2PA" {
				return c.data
			}
		}
	case &mp3Handler:
		b, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		return mp3C2PA(b)
	case &gifHandler:
		b, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		return gifC2PA(b)
	case &mp4Handler, &heicHandler:
		f, err := os.Open(path)
		if err != nil {
			return nil
		}
		defer f.Close()
		st, _ := f.Stat()
		for _, bx := range readBoxes(f, 0, st.Size()) {
			if bx.typ != "uuid" || string(uuidOf(f, bx)) != string(uuidC2PA) {
				continue
			}
			d := readAt(f, bx.body(), bx.size-bx.hdr)
			if len(d) < 5 {
				continue
			}
			rest := d[4:] // version + flags
			i := bytes.IndexByte(rest, 0)
			if i < 0 || string(rest[:i]) != "manifest" || len(rest) < i+1+8 {
				continue
			}
			return rest[i+1+8:]
		}
	case &pdfHandler:
		b, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		s, e := pdfC2PAStream(loadPDF(b))
		if s >= 0 {
			return b[s:e]
		}
	case &docxHandler, &xlsxHandler, &pptxHandler:
		zr, err := zip.OpenReader(path)
		if err != nil {
			return nil
		}
		defer zr.Close()
		for _, f := range zr.File {
			if strings.EqualFold(f.Name, docxC2PAName) {
				return readZipFile(f)
			}
		}
	}
	return nil
}

const docxC2PAName = "META-INF/content_credential.c2pa"

// jpegC2PA reassembles the JUMBF store split across APP11 segments.
func jpegC2PA(b []byte) []byte {
	segs, _, _ := walkJPEG(b)
	type pkt struct {
		seq  uint32
		data []byte
	}
	byInst := map[uint16][]pkt{}
	var order []uint16
	for _, s := range segs {
		d := s.data
		if s.marker != 0xEB || len(d) < 16 || d[0] != 'J' || d[1] != 'P' {
			continue
		}
		inst := binary.BigEndian.Uint16(d[2:])
		if _, ok := byInst[inst]; !ok {
			order = append(order, inst)
		}
		byInst[inst] = append(byInst[inst], pkt{binary.BigEndian.Uint32(d[4:]), d[8:]})
	}
	var fallback []byte
	for _, inst := range order {
		ps := byInst[inst]
		sort.Slice(ps, func(i, j int) bool { return ps[i].seq < ps[j].seq })
		var out []byte
		for i, p := range ps {
			if i == 0 {
				out = append(out, p.data...)
				continue
			}
			skip := 8
			if len(p.data) >= 4 && binary.BigEndian.Uint32(p.data) == 1 {
				skip = 16
			}
			if len(p.data) > skip {
				out = append(out, p.data[skip:]...)
			}
		}
		if !bytes.Contains(out[:min(len(out), 64)], []byte("c2pa")) {
			continue
		}
		if len(readManifests(out)) > 0 {
			return out
		}
		if fallback == nil {
			fallback = out
		}
	}
	return fallback
}

var (
	reC2PARel = regexp.MustCompile(`/AFRelationship\s*/C2PA_Manifest`)
	reEFRef   = regexp.MustCompile(`/EF\s*<<[^>]*?/(?:UF|F)\s+(\d+)\s+\d+\s+R`)
)

// pdfC2PAStream finds the embedded-file stream that holds the C2PA store.
func pdfC2PAStream(d *pdfDoc) (int, int) {
	var dicts [][]byte
	for _, list := range d.objs {
		for _, pos := range list {
			if s, e := d.dictAt(pos); s >= 0 && e > 0 && reC2PARel.Match(d.b[s:e]) {
				dicts = append(dicts, d.b[s:e])
			}
		}
	}
	for _, st := range d.objStreams() {
		for _, m := range reC2PARel.FindAllIndex(st.plain, -1) {
			start := bytes.LastIndex(st.plain[:m[0]], []byte("<<"))
			if start >= 0 {
				if e := dictEnd(st.plain, start); e > 0 {
					dicts = append(dicts, st.plain[start:e])
				}
			}
		}
	}
	for _, dict := range dicts {
		m := reEFRef.FindSubmatch(dict)
		if m == nil {
			continue
		}
		n, _ := strconv.Atoi(string(m[1]))
		for _, pos := range d.objs[n] {
			ds, de := d.dictAt(pos)
			if ds < 0 || de < 0 {
				continue
			}
			if s, e := d.streamData(ds, de); s >= 0 {
				return s, e
			}
		}
	}
	return -1, -1
}
