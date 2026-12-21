// main_js.go — part of JoziSec Cloak. Copyright (C) 2026 the JoziSec Cloak contributors.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the repository root.

//go:build js

// Browser build: exposes the same inspect/clean engine to JavaScript.
// Files live in an in-memory file system provided by the page.
package main

import (
	"archive/zip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"syscall/js"
	"time"
)

func promise(fn func() (any, error)) js.Value {
	var handler js.Func
	handler = js.FuncOf(func(this js.Value, a []js.Value) any {
		resolve, reject := a[0], a[1]
		go func() {
			defer handler.Release()
			v, err := fn()
			if err != nil {
				reject.Invoke(js.Global().Get("Error").New(err.Error()))
				return
			}
			resolve.Invoke(v)
		}()
		return nil
	})
	return js.Global().Get("Promise").New(handler)
}

func zipFiles(out string, list [][2]string) (err error) {
	defer func() {
		if e := recover(); e != nil {
			err = fmt.Errorf("zip failed: %v", e)
		}
	}()
	f, err := os.Create(out)
	if err != nil {
		return err
	}
	zw := zip.NewWriter(f)
	for _, item := range list {
		w, err := zw.CreateHeader(&zip.FileHeader{Name: item[1], Method: zip.Deflate, Modified: time.Now()})
		if err != nil {
			f.Close()
			return err
		}
		in, err := os.Open(item[0])
		if err != nil {
			continue
		}
		io.Copy(w, in)
		in.Close()
	}
	if err := zw.Close(); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

func main() {
	api := js.Global().Get("Object").New()
	api.Set("version", appVersion)
	api.Set("inspect", js.FuncOf(func(this js.Value, args []js.Value) any {
		path, name := args[0].String(), args[1].String()
		return promise(func() (any, error) {
			b, err := json.Marshal(inspectFile(path, name))
			return string(b), err
		})
	}))
	api.Set("clean", js.FuncOf(func(this js.Value, args []js.Value) any {
		in, out := args[0].String(), args[1].String()
		return promise(func() (any, error) { return nil, cleanFile(in, out) })
	}))
	api.Set("zip", js.FuncOf(func(this js.Value, args []js.Value) any {
		out := args[0].String()
		var list [][2]string
		json.Unmarshal([]byte(args[1].String()), &list)
		return promise(func() (any, error) { return nil, zipFiles(out, list) })
	}))
	js.Global().Set("CloakEngine", api)
	if cb := js.Global().Get("onCloakReady"); cb.Type() == js.TypeFunction {
		cb.Invoke()
	}
	select {}
}
