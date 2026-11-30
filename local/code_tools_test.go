package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEditFileParityFeatures(t *testing.T) {
	dir := t.TempDir()

	// 1. BOM + CRLF preserved when model sends LF text, and diff returned
	crlfPath := filepath.Join(dir, "crlf.txt")
	if err := os.WriteFile(crlfPath, []byte("\xef\xbb\xbfline1\r\nhello\r\nworld\r\n"), 0600); err != nil {
		t.Fatal(err)
	}
	res := editFile(crlfPath, []fileEdit{{OldText: "hello\nworld", NewText: "hola\nmundo"}})
	if res["error"] != nil {
		t.Fatalf("unexpected error: %v", res)
	}
	got, _ := os.ReadFile(crlfPath)
	if string(got) != "\xef\xbb\xbfline1\r\nhola\r\nmundo\r\n" {
		t.Fatalf("BOM/CRLF not preserved: %q", string(got))
	}
	diffStr, _ := res["diff"].(string)
	if !strings.Contains(diffStr, "-2 hello") || !strings.Contains(diffStr, "+2 hola") {
		t.Fatalf("missing unified diff in result: %v", res)
	}
	if res["firstChangedLine"] != 2 {
		t.Fatalf("expected firstChangedLine=2, got %v", res["firstChangedLine"])
	}

	// 2. Fuzzy match preserves untouched lines verbatim
	fuzzyPath := filepath.Join(dir, "fuzzy.txt")
	if err := os.WriteFile(fuzzyPath, []byte("keep   \nquote(\u201cold\u201d);   \ntail\n"), 0600); err != nil {
		t.Fatal(err)
	}
	res = editFile(fuzzyPath, []fileEdit{{OldText: `quote("old");`, NewText: `quote("new");`}})
	if res["error"] != nil || res["fuzzyMatched"] != true {
		t.Fatalf("expected fuzzy match success, got %v", res)
	}
	got, _ = os.ReadFile(fuzzyPath)
	if string(got) != "keep   \nquote(\"new\");\ntail\n" {
		t.Fatalf("untouched lines altered: %q", string(got))
	}

	// 3. Not-found error reports closest line excerpt without writing
	cssPath := filepath.Join(dir, "a.css")
	if err := os.WriteFile(cssPath, []byte(".a { color: red; }\n.b { color: blue; }\n.c { color: green; }\n"), 0600); err != nil {
		t.Fatal(err)
	}
	res = editFile(cssPath, []fileEdit{{OldText: ".b { color: blu; }", NewText: ".b { color: navy; }"}})
	errStr, _ := res["error"].(string)
	if !strings.Contains(errStr, "Closest existing match is line 2") || !strings.Contains(errStr, "color: blue") {
		t.Fatalf("expected closest-line self-heal hint, got %q", errStr)
	}

	// 4. Duplicate match lists line numbers
	dupPath := filepath.Join(dir, "dup.txt")
	if err := os.WriteFile(dupPath, []byte("x\nsame\ny\nsame\n"), 0600); err != nil {
		t.Fatal(err)
	}
	res = editFile(dupPath, []fileEdit{{OldText: "same", NewText: "z"}})
	errStr, _ = res["error"].(string)
	if !strings.Contains(errStr, "Found 2 occurrences") || !strings.Contains(errStr, "lines: 2, 4") {
		t.Fatalf("expected duplicate line numbers, got %q", errStr)
	}
}

func TestGlobAndGrepOperations(t *testing.T) {
	dir := t.TempDir()
	srcDir := filepath.Join(dir, "src")
	ignoredDir := filepath.Join(dir, "node_modules", "pkg")
	if err := os.MkdirAll(srcDir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(ignoredDir, 0755); err != nil {
		t.Fatal(err)
	}
	appFile := filepath.Join(srcDir, "app.ts")
	if err := os.WriteFile(appFile, []byte("line1\nexport const KEY = 'hello(world)';\nline3\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(ignoredDir, "dep.ts"), []byte("export const KEY = 'hello(world)';\n"), 0600); err != nil {
		t.Fatal(err)
	}

	gRes := globFiles(dir, "**/*.ts", 100)
	if gRes["error"] != nil {
		t.Fatalf("globFiles error: %v", gRes)
	}
	files := gRes["files"].([]string)
	if len(files) != 1 || files[0] != appFile {
		t.Fatalf("expected [%s], got %v", appFile, files)
	}

	sRes := grepFiles(dir, "hello(world)", "", false, false, 1, 50)
	if sRes["error"] != nil {
		t.Fatalf("grepFiles error: %v", sRes)
	}
	matches := sRes["matches"].([]map[string]any)
	if len(matches) != 1 || matches[0]["path"] != appFile || matches[0]["line"] != 2 {
		t.Fatalf("unexpected grep matches: %v", matches)
	}

	zero := grepFiles(dir, "NO_SUCH_TOKEN_999", "", false, false, 0, 50)
	if zero["error"] != nil || zero["total"] != 0 {
		t.Fatalf("expected 0-match without error, got %v", zero)
	}
}
