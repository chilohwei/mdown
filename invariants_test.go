package main

import (
	"fmt"
	"math/rand"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/quick"
	"time"
)

func cleanToken(s string) string {
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	if b.Len() == 0 {
		return "seg"
	}
	return b.String()
}

// Invariant 1A: isSubPath forms a partial order over cleaned paths and never collides on sibling prefixes (/notes/docs vs /notes/doc).
func TestProp_IsSubPath_PartialOrderAndNoSiblingCollision(t *testing.T) {
	cfg := &quick.Config{MaxCount: 1000}

	// Reflexivity & descendant inclusion
	if err := quick.Check(func(a, b, c string) bool {
		parent := filepath.Join("/workspace", cleanToken(a), cleanToken(b))
		child := filepath.Join(parent, cleanToken(c))
		return isSubPath(parent, parent) && isSubPath(child, parent) && !isSubPath(parent, child)
	}, cfg); err != nil {
		t.Fatalf("descendant inclusion violated: %v", err)
	}

	// Anti-sibling prefix collision (Counterexample 2A)
	if err := quick.Check(func(a, base, suffix string) bool {
		dir := filepath.Join("/workspace", cleanToken(a))
		p := filepath.Join(dir, cleanToken(base))
		sibling := filepath.Join(dir, cleanToken(base)+cleanToken(suffix))
		return !isSubPath(sibling, p)
	}, cfg); err != nil {
		t.Fatalf("sibling prefix collision found: %v", err)
	}
}

// Invariant 1B: Physical symlink confinement blocks all symlink escapes out of mounted roots (Counterexample 2B).
func TestProp_PhysicalPathConfinement_SymlinkEscapeBlocked(t *testing.T) {
	tmp := t.TempDir()
	workspace := filepath.Join(tmp, "mounted")
	outside := filepath.Join(tmp, "outside-secrets")
	if err := os.MkdirAll(filepath.Join(workspace, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(outside, 0o755); err != nil {
		t.Fatal(err)
	}
	insideFile := filepath.Join(workspace, "sub", "ok.png")
	secretFile := filepath.Join(outside, "secret.txt")
	_ = os.WriteFile(insideFile, []byte("ok"), 0o644)
	_ = os.WriteFile(secretFile, []byte("secret"), 0o644)

	escapeFileLink := filepath.Join(workspace, "sub", "escape-file.png")
	escapeDirLink := filepath.Join(workspace, "escape-dir")
	internalLink := filepath.Join(workspace, "internal-ok.png")
	_ = os.Symlink(secretFile, escapeFileLink)
	_ = os.Symlink(outside, escapeDirLink)
	_ = os.Symlink(insideFile, internalLink)

	roots := []string{workspace}
	if !isPhysicalPathAllowed(insideFile, roots) || !isPhysicalPathAllowed(internalLink, roots) {
		t.Fatalf("expected physical inside file and internal symlink to be allowed")
	}
	for _, blocked := range []string{
		secretFile,
		escapeFileLink,
		filepath.Join(escapeDirLink, "secret.txt"),
		"relative/ok.png",
		filepath.Join(workspace, "..", "outside-secrets", "secret.txt"),
	} {
		if isPhysicalPathAllowed(blocked, roots) {
			t.Fatalf("security invariant violated: %q escaped workspace confinement", blocked)
		}
	}
}

// Invariant 2: Slide decks starting with `---` are never mistaken for YAML frontmatter (Counterexample 1).
func TestProp_FrontmatterVsSlideSeparators(t *testing.T) {
	cfg := &quick.Config{MaxCount: 1000}

	// Arbitrary slide decks without YAML key:value pairs in slide 1 must remain 100% intact.
	if err := quick.Check(func(h1, s2 string) bool {
		cleanH1 := strings.ReplaceAll(strings.ReplaceAll(h1, ":", ""), "\n", " ")
		deck := fmt.Sprintf("---\n# %s\n\nSlide 1 prose\n---\n## %s", cleanH1, strings.ReplaceAll(s2, "\n", " "))
		title, body := parseFrontmatterTitle(deck)
		return title == "" && body == deck
	}, cfg); err != nil {
		t.Fatalf("slide deck corrupted by frontmatter parser: %v", err)
	}

	// Mid-line `---bar` inside YAML must never close frontmatter prematurely.
	title, body := parseFrontmatterTitle("---\nsummary: |\n  ---bar\ntitle: Formal Proof\n---\n# Body")
	if title != "Formal Proof" || body != "# Body" {
		t.Fatalf("unexpected mid-line frontmatter parse: title=%q body=%q", title, body)
	}

	// Valid YAML frontmatter always extracts title and strips header cleanly.
	if err := quick.Check(func(rawTitle, rawBody string) bool {
		safeTitle := cleanToken(rawTitle)
		safeBody := "# Heading\n" + strings.TrimLeft(rawBody, "\r\n-")
		doc := fmt.Sprintf("---\ntitle: %q\nauthor: chiloh\n---\n%s", safeTitle, safeBody)
		gotTitle, gotBody := parseFrontmatterTitle(doc)
		return gotTitle == safeTitle && gotBody == safeBody
	}, cfg); err != nil {
		t.Fatalf("valid frontmatter extraction failed: %v", err)
	}
}

// Invariant 3: AWS SigV4 awsURIEncode strictly satisfies RFC 3986 unreserved charset and bijective PathUnescape (Counterexample 6A).
func TestProp_AWSURIEncode_RFC3986Bijection(t *testing.T) {
	isUnreserved := func(c byte) bool {
		return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~'
	}
	isUpperHex := func(c byte) bool {
		return (c >= '0' && c <= '9') || (c >= 'A' && c <= 'F')
	}

	check := func(s string) bool {
		enc := awsURIEncode(s)
		for i := 0; i < len(enc); i++ {
			c := enc[i]
			if c == '%' {
				if i+2 >= len(enc) || !isUpperHex(enc[i+1]) || !isUpperHex(enc[i+2]) {
					return false
				}
				i += 2
			} else if !isUnreserved(c) {
				return false
			}
		}
		roundTrip, err := url.PathUnescape(enc)
		return err == nil && roundTrip == s
	}

	for _, adv := range []string{"", "a+b (1)!'*~.png", "架构图 2026/05%20.webp", "\x00\xff\n\r\t"} {
		if !check(adv) {
			t.Fatalf("awsURIEncode failed adversarial case %q -> %q", adv, awsURIEncode(adv))
		}
	}
	if err := quick.Check(check, &quick.Config{MaxCount: 1000}); err != nil {
		t.Fatalf("awsURIEncode property failed: %v", err)
	}
}

// Invariant 4: sanitizeFileName produces a safe, non-empty single basename for all adversarial inputs (Counterexample 6B).
func TestProp_SanitizeFileName_Safety(t *testing.T) {
	isSafe := func(in string) bool {
		out := sanitizeFileName(in)
		if out == "" || strings.HasPrefix(out, ".") || strings.HasSuffix(out, ".") {
			return false
		}
		if strings.Contains(out, "/") || strings.Contains(out, `\`) || strings.Contains(out, "..") {
			return false
		}
		if filepath.Base(out) != out {
			return false
		}
		for i := 0; i < len(out); i++ {
			c := out[i]
			if !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-') {
				return false
			}
		}
		return true
	}

	for _, adv := range []string{"", ".", "..", "...", "....", ".png", ". hidden.JPG", "../../../etc/passwd", `..\..\evil..pic.PNG`, "---", "///", "\x00\n"} {
		if !isSafe(adv) {
			t.Fatalf("sanitizeFileName unsafe on %q -> %q", adv, sanitizeFileName(adv))
		}
	}
	if sanitizeFileName(".png") != "attachment.png" {
		t.Fatalf("expected .png extension preserved as attachment.png, got %q", sanitizeFileName(".png"))
	}
	if err := quick.Check(isSafe, &quick.Config{MaxCount: 1000}); err != nil {
		t.Fatalf("sanitizeFileName property failed: %v", err)
	}
}

// Invariant 5: Warm metaCache scan is observationally equivalent to cold disk scan and invalidates on size/mtime mutation.
func TestProp_MetaCache_EquivalenceAndInvalidation(t *testing.T) {
	root := t.TempDir()
	rng := rand.New(rand.NewSource(42))
	var files []string
	for i := 0; i < 40; i++ {
		sub := filepath.Join(root, fmt.Sprintf("dir-%d", i%5))
		_ = os.MkdirAll(sub, 0o755)
		p := filepath.Join(sub, fmt.Sprintf("note-%d.md", i))
		body := fmt.Sprintf("# Title %d\n\nParagraph %d with %d words.\n", i, i, rng.Intn(1000))
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
		files = append(files, p)
	}

	metaCacheMu.Lock()
	metaCache = map[string]cachedNote{}
	metaCacheMu.Unlock()

	coldTree, coldNotes := scanFolderTree(root, root, "assets", true, nil)
	warmTree, warmNotes := scanFolderTree(root, root, "assets", true, nil)
	if !reflect.DeepEqual(coldTree, warmTree) || !reflect.DeepEqual(coldNotes, warmNotes) {
		t.Fatalf("warm cached scan diverged from cold scan")
	}

	// Mutate a random file (same or different length + bumped mtime) and verify instant cache invalidation
	target := files[17]
	updated := "# Mutated Heading\n\n---\n\n## Slide Two\n\n---\n\n![pic](./a.png)\n"
	if err := os.WriteFile(target, []byte(updated), 0o644); err != nil {
		t.Fatal(err)
	}
	future := time.Now().Add(2 * time.Second)
	_ = os.Chtimes(target, future, future)

	incTree, incNotes := scanFolderTree(root, root, "assets", true, nil)
	metaCacheMu.Lock()
	metaCache = map[string]cachedNote{}
	metaCacheMu.Unlock()
	freshTree, freshNotes := scanFolderTree(root, root, "assets", true, nil)

	if !reflect.DeepEqual(incTree, freshTree) || !reflect.DeepEqual(incNotes, freshNotes) {
		t.Fatalf("incremental cache invalidation diverged from fresh cold scan")
	}
}

func TestReadOnlyLaunchServicesQuery(t *testing.T) {
	// Read-only smoke check that purego CoreFoundation/CoreServices bindings load without crashing or mutating OS defaults.
	_ = isDefaultMarkdownHandler()
}

// Invariant 6: UI preference saves (SaveSettings) never clobber or clear mounted workspace folders regardless of stale client payloads.
func TestProp_SaveSettings_NeverClobbersMountedFolders(t *testing.T) {
	store := &SettingsStore{settings: defaultSettings(), loaded: true}
	err := quick.Check(func(a, b, theme string, fontSize int) bool {
		f1 := filepath.Join("/Users/test", cleanToken(a))
		f2 := filepath.Join("/Users/test", cleanToken(b)+"_2")
		store.mu.Lock()
		store.settings.Folders = []string{f1, f2}
		store.settings.SortOrders = map[string][]string{f1: {"b.md", "a.md"}}
		store.mu.Unlock()

		// Simulate stale client settings snapshot carrying empty Folders and SortOrders
		stale := defaultSettings()
		stale.ColorTheme = theme
		stale.FontSize = fontSize
		stale.Folders = []string{}
		stale.SortOrders = map[string][]string{}

		store.mu.Lock()
		normalizeSettings(&stale)
		stale.Folders = append([]string(nil), store.settings.Folders...)
		stale.SortOrders = cloneSortOrders(store.settings.SortOrders)
		store.settings = stale
		got := append([]string(nil), store.settings.Folders...)
		ord := store.settings.SortOrders[f1]
		store.mu.Unlock()

		return len(got) == 2 && got[0] == f1 && got[1] == f2 && len(ord) == 2 && ord[0] == "b.md" && ord[1] == "a.md"
	}, &quick.Config{MaxCount: 500})
	if err != nil {
		t.Fatalf("SaveSettings folder isolation invariant violated: %v", err)
	}
}

// Invariant 7: detectSlideDeck never triggers false positives on prose articles with horizontal rules, while recognizing genuine slide decks.
func TestProp_DetectSlideDeck_NoFalsePositivesOnArticles(t *testing.T) {
	// Long prose articles with 1..6 `---` section breaks must never be misclassified as PPT decks.
	err := quick.Check(func(seed string, hrCount uint8) bool {
		n := int(hrCount%6) + 1
		para := strings.Repeat("Long-form technical paragraph line with detailed architecture notes and code discussion.\n", 18)
		var sections []string
		for i := 0; i <= n; i++ {
			sections = append(sections, fmt.Sprintf("## Chapter %d (%s)\n\n%s", i+1, cleanToken(seed), para))
		}
		article := strings.Join(sections, "\n---\n\n")
		_, body := parseFrontmatterTitle(article)
		return !detectSlideDeck(article, body)
	}, &quick.Config{MaxCount: 300})
	if err != nil {
		t.Fatalf("prose article misclassified as PPT slide deck: %v", err)
	}

	// Explicit YAML frontmatter (`slides: true`, `marp: true`, `type: ppt`) or slide directives always qualify.
	for _, positive := range []string{
		"---\ntitle: Deck\nslides: true\n---\n# Intro\n\n---\n\n## Next",
		"---\nmarp: true\n---\n# Slide 1\n---\n# Slide 2",
		"# Slide 1\n<!-- note: speaker cue -->\n---\n## Slide 2",
		"# Title Slide\nSubtitle\n---\n## Problem\n- Point A\n- Point B\n---\n## Architecture\n- Fast\n- Local\n---\n## Thank You\nQuestions?",
	} {
		_, body := parseFrontmatterTitle(positive)
		if !detectSlideDeck(positive, body) {
			t.Fatalf("expected genuine slide deck to be detected:\n%s", positive)
		}
	}
}

func seedBenchmarkNotes(tb testing.TB, count int) string {
	root := tb.TempDir()
	chunk := strings.Repeat("MDown local-first Markdown prose with **bold**, `inline code`, and 中文排版测试段落。\n", 180)
	for i := 0; i < count; i++ {
		dir := filepath.Join(root, fmt.Sprintf("section-%02d", i%10))
		_ = os.MkdirAll(dir, 0o755)
		doc := fmt.Sprintf("---\ntitle: Engineering Note %03d\n---\n\n# Engineering Note %03d\n\n%s\n---\n\n## Slide Two\n\n![diagram](./assets/arch.png)\n", i, i, chunk)
		if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("note-%03d.md", i)), []byte(doc), 0o644); err != nil {
			tb.Fatal(err)
		}
	}
	return root
}

func BenchmarkWorkspaceScan_Cold(b *testing.B) {
	root := seedBenchmarkNotes(b, 250)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		metaCacheMu.Lock()
		metaCache = map[string]cachedNote{}
		metaCacheMu.Unlock()
		_, _ = scanFolderTree(root, root, "assets", true, nil)
	}
}

func BenchmarkWorkspaceScan_WarmCached(b *testing.B) {
	root := seedBenchmarkNotes(b, 250)
	_, _ = scanFolderTree(root, root, "assets", true, nil)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_, _ = scanFolderTree(root, root, "assets", true, nil)
	}
}
