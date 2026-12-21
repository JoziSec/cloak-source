// origin.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

package main

import (
	"bytes"
	"fmt"
	"regexp"
	"strings"
)

// Origin check: what the file itself says about where it came from.
// Signals only, never a verdict: markers can be removed or faked, and
// invisible watermarks (e.g. SynthID) can't be read here.

type OriginSignal struct {
	Kind   string `json:"kind"`   // ai | credentials | camera | edit | info
	Text   string `json:"text"`   // plain-language statement
	Source string `json:"source"` // where in the file it was found
}

type Origin struct {
	Summary []string       `json:"summary"` // short headline chips, most important first
	Signals []OriginSignal `json:"signals"`
}

var sourceTypes = map[string][2]string{ // IPTC digital source type → kind, wording
	"trainedalgorithmicmedia":              {"ai", "made by generative AI"},
	"compositewithtrainedalgorithmicmedia": {"ai", "partly made or edited with generative AI"},
	"algorithmicmedia":                     {"ai", "created by an algorithm"},
	"compositesynthetic":                   {"ai", "a composite including synthetic elements"},
	"datadrivenmedia":                      {"ai", "generated from data"},
	"algorithmicallyenhanced":              {"edit", "enhanced by an algorithm"},
	"digitalcapture":                       {"camera", "captured with a camera"},
	"computationalcapture":                 {"camera", "captured with a camera using computational processing"},
	"compositecapture":                     {"camera", "a composite of several camera captures"},
	"negativefilm":                         {"camera", "scanned from film"},
	"positivefilm":                         {"camera", "scanned from film"},
	"print":                                {"camera", "scanned from a print"},
	"screencapture":                        {"info", "a screen capture"},
	"virtualrecording":                     {"info", "a recording of a virtual environment"},
	"digitalcreation":                      {"info", "created digitally by a person"},
	"humanedits":                           {"edit", "edited by a person"},
	"composite":                            {"edit", "a composite of several sources"},
	"minorhumanedits":                      {"edit", "lightly edited by a person"},
}

func sourceKind(url string) (string, string, bool) {
	k := strings.ToLower(url)
	if i := strings.LastIndex(k, "/"); i >= 0 {
		k = k[i+1:]
	}
	k = strings.TrimSpace(strings.TrimSuffix(k, "  (ai-generated content marker)"))
	if f := strings.Fields(k); len(f) > 0 {
		k = f[0]
	}
	v, ok := sourceTypes[k]
	return v[0], v[1], ok
}

var actionWords = map[string]string{
	"c2pa.created": "Created", "c2pa.opened": "Opened an existing file", "c2pa.edited": "Edited",
	"c2pa.edited.metadata": "Edited metadata", "c2pa.color_adjustments": "Colour adjusted", "c2pa.cropped": "Cropped",
	"c2pa.resized": "Resized", "c2pa.orientation": "Rotated", "c2pa.filtered": "Filter applied",
	"c2pa.drawing": "Drawn on", "c2pa.placed": "Added another image", "c2pa.removed": "Removed content",
	"c2pa.converted": "Converted to another format", "c2pa.transcoded": "Re-encoded", "c2pa.repackaged": "Repackaged",
	"c2pa.published": "Published", "c2pa.redacted": "Redacted", "c2pa.watermarked": "Watermarked",
	"c2pa.translated": "Translated", "c2pa.unknown": "Unspecified changes",
}

// Known AI generators. Distinctive names match anywhere (case-insensitive);
// short or common words only match with their usual capitalisation.
var (
	aiNamesLoose  = regexp.MustCompile(`(?i)\b(midjourney|dall[-·\x{00B7} ]?e(?: ?[23])?|stable[ -]?diffusion|sdxl|comfyui|automatic1111|invokeai|novelai|adobe firefly|firefly image|imagen ?[234]?|nano[ -]?banana|ideogram|leonardo\.?ai|dreamstudio|bing image creator|image creator from (?:microsoft )?designer|copilot designer|imagine with meta|meta ai|grok imagine|hailuo|minimax video|dream machine|gen-?[234] alpha|runwayml|krea\.ai|recraft|seedream|seedance|hunyuan ?video|wan ?2\.[0-9]|synthesia|heygen|openai|chatgpt|gpt-image|gpt-4o|suno(?:\.com| ai)?|udio(?:\.com)?|elevenlabs|eleven ?music|stable audio|riffusion|musicgen|mubert|soundraw|boomy|aiva|soundful|beatoven|lyria|loudly)\b`)
	aiNamesStrict = regexp.MustCompile(`\b(Sora|Veo ?[0-9]?|Kling|Pika|Luma AI|Gemini|Runway|FLUX\.?[0-9]|Flux\.?[0-9])\b`)
	editors       = regexp.MustCompile(`(?i)\b(photoshop|lightroom|camera raw|gimp|snapseed|picsart|capcut|vsco|canva|pixelmator|affinity|facetune|meitu|inshot|premiere|after effects|davinci|final cut|imovie|luminar|capture one|darktable|paint\.net|photopea|kinemaster|filmora|clipchamp|photos? editor|lensa|remini|faceapp|airbrush|b612|beautyplus|snow|audition|audacity|garageband|logic pro|ableton|fl studio|pro tools|reaper|cubase|studio one|ocenaudio|wavepad|adobe podcast)\b`)
	ffmpegRe      = regexp.MustCompile(`(?i)^lavf|ffmpeg|libx26[45]|handbrake`)
)

func aiName(s string) string {
	if m := aiNamesLoose.FindString(s); m != "" {
		return m
	}
	return aiNamesStrict.FindString(s)
}

func analyzeOrigin(path string, h *Handler, r *Report) *Origin {
	o := &Origin{Signals: []OriginSignal{}, Summary: []string{}}
	seen := map[string]bool{}
	add := func(kind, text, src string) {
		key := kind + "|" + text
		if seen[key] {
			return
		}
		seen[key] = true
		o.Signals = append(o.Signals, OriginSignal{kind, text, src})
	}

	// 1. Content Credentials
	store := extractC2PA(path, h)
	if len(store) > 0 && !bytes.Contains(store[:min(len(store), 64)], []byte("jumb")) {
		if inf := inflate(store, 64<<20); inf != nil {
			store = inf
		}
	}
	manifests := readManifests(store)
	if len(store) > 0 && len(manifests) == 0 && len(bytes.Trim(store, "\x00")) > 0 {
		add("credentials", "Content Credentials are present but could not be read", "C2PA")
	}
	if len(manifests) > 0 {
		active := manifests[len(manifests)-1]
		signer := active.signerOrg
		if signer == "" {
			signer = active.signerCN
		}
		if signer != "" {
			txt := "Content Credentials signed by " + signer
			if active.issuerOrg != "" && active.issuerOrg != signer {
				txt += " (certificate from " + active.issuerOrg + ")"
			}
			add("credentials", txt, "C2PA signature (not verified here)")
		} else {
			add("credentials", "Content Credentials present", "C2PA")
		}
		if len(manifests) > 1 {
			add("credentials", fmt.Sprintf("Credentials record %d signed steps in this file's history", len(manifests)), "C2PA")
		}
		for i, m := range manifests {
			src := "C2PA"
			if len(manifests) > 1 {
				src = fmt.Sprintf("C2PA step %d of %d", i+1, len(manifests))
			}
			if m.generator != "" {
				kind := "info"
				if aiName(m.generator) != "" {
					kind = "ai"
				}
				add(kind, "Made with "+m.generator, src)
			}
			for _, a := range m.actions {
				word := actionWords[a.action]
				if word == "" {
					word = strings.TrimPrefix(a.action, "c2pa.")
				}
				txt := word
				if a.agent != "" {
					txt += " with " + a.agent
				}
				kind := "edit"
				if a.action == "c2pa.created" || a.action == "c2pa.opened" || a.action == "c2pa.published" {
					kind = "info"
				}
				if k, what, ok := sourceKind(a.source); ok {
					kind = k
					txt += ": " + what
				}
				if kind == "edit" && aiName(a.agent) != "" {
					kind = "ai"
				}
				if a.desc != "" && len(a.desc) < 120 {
					txt += " (" + a.desc + ")"
				}
				add(kind, txt, src)
			}
			for _, ing := range m.ingredient {
				if ing != "" {
					add("info", "Made from an earlier file: "+ing, src)
				}
			}
			if m.aiTraining == "notAllowed" {
				add("info", "The creator asked that it not be used to train AI", src)
			}
		}
	}

	// 2. Metadata the report already found
	var camMake, camModel string
	camDetail := 0
	for _, f := range r.Fields {
		v := f.Value
		lname := strings.ToLower(f.Name)
		if k, what, ok := sourceKind(v); ok && strings.Contains(strings.ToLower(v), "digitalsourcetype") ||
			ok && strings.Contains(lname, "digitalsourcetype") {
			add(k, "Labelled as "+what, f.Group+" / "+f.Name)
			continue
		}
		switch {
		case f.Group == "Text" && (lname == "parameters" || lname == "prompt" || lname == "workflow"):
			add("ai", "Contains AI image-generation settings (prompt, seed or workflow)", "PNG text / "+f.Name)
			continue
		case strings.HasPrefix(f.Group, "Content Credentials"):
			if len(manifests) == 0 && len(store) == 0 {
				add("credentials", "Content Credentials present", f.Group)
			}
			continue
		}
		if n := aiName(v); n != "" && f.Risk != RiskInfo && f.Group != "Location" {
			add("ai", fmt.Sprintf("Mentions %s, a known AI tool", n), f.Group+" / "+f.Name)
			if lname != "comment" { // a comment can name both an AI tool and an editor
				continue
			}
		}
		switch lname {
		case "camera make", "device make", "make":
			camMake = v
		case "camera model", "device model", "model":
			camModel = v
		case "lens model", "lens make", "camera serial number", "lens serial number", "exposure time", "f-number", "iso", "focal length":
			camDetail++
		}
		if strings.HasPrefix(lname, "maker notes") {
			camDetail += 2
		}
		if lname == "software" || lname == "xmp:creatortool" || lname == "created with" || lname == "application" ||
			lname == "pdf producer" || lname == "encoder" || strings.HasSuffix(lname, "softwareagent") ||
			(lname == "comment" && editors.MatchString(v)) {
			switch {
			case editors.MatchString(v):
				add("edit", "Edited or exported with "+v, f.Group+" / "+f.Name)
			case ffmpegRe.MatchString(v):
				add("info", "Processed with FFmpeg ("+v+"): converted or re-encoded, common for downloads and generated video", f.Group+" / "+f.Name)
			}
		}
	}
	if camMake != "" || camModel != "" {
		dev := strings.TrimSpace(camMake + " " + camModel)
		if camMake != "" && strings.HasPrefix(strings.ToLower(camModel), strings.ToLower(camMake)) {
			dev = camModel
		}
		txt := "Camera details: " + dev
		if camDetail >= 2 {
			txt += ", with lens and exposure data"
		}
		add("camera", txt, "EXIF / device tags (can be copied or faked)")
	}
	for _, f := range r.Fields {
		if f.Group == "Location" {
			add("camera", "Has GPS location, as phones and cameras record", "Location")
			break
		}
	}

	// 3. Summary chips
	has := map[string]bool{}
	for _, s := range o.Signals {
		has[s.Kind] = true
	}
	if has["ai"] {
		o.Summary = append(o.Summary, "AI markers found")
	}
	if has["credentials"] {
		o.Summary = append(o.Summary, "Content Credentials")
	}
	if has["camera"] {
		o.Summary = append(o.Summary, "Camera details")
	}
	if has["edit"] {
		o.Summary = append(o.Summary, "Editing software")
	}
	if len(o.Signals) == 0 {
		o.Summary = append(o.Summary, "No origin information")
		add("info", "The file says nothing about where it came from. That's normal for screenshots and files from messaging apps or social media, which strip this data, and also for AI images whose tags were removed.", "whole file")
	}
	return o
}
