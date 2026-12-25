package main

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/egoist/mygo"
)

type FolderNode struct {
	Name        string       `json:"name"`
	Path        string       `json:"path"`
	DirectCount int          `json:"directCount"`
	NoteCount   int          `json:"noteCount"`
	IsRoot      bool         `json:"isRoot"`
	Children    []FolderNode `json:"children"`
}

type NoteMeta struct {
	Path       string `json:"path"`
	Name       string `json:"name"`
	Title      string `json:"title"`
	Excerpt    string `json:"excerpt"`
	FolderPath string `json:"folderPath"`
	FolderName string `json:"folderName"`
	RootFolder string `json:"rootFolder"`
	RelPath    string `json:"relPath"`
	ModTime    int64  `json:"modTime"`
	WordCount  int    `json:"wordCount"`
	HasPPT     bool   `json:"hasPPT"`
	HasMedia   bool   `json:"hasMedia"`
}

type NoteContent struct {
	Meta    NoteMeta `json:"meta"`
	Content string   `json:"content"`
	Dir     string   `json:"dir"`
}

type WorkspaceState struct {
	Folders      []FolderNode        `json:"folders"`
	Notes        []NoteMeta          `json:"notes"`
	MediaBaseURL string              `json:"mediaBaseUrl"`
	SortOrders   map[string][]string `json:"sortOrders"`
}

type cachedNote struct {
	size, modNano int64
	root          string
	meta          NoteMeta
}

var (
	metaCacheMu sync.RWMutex
	metaCache   = map[string]cachedNote{}
	mdImageRe   = regexp.MustCompile(`!\[[^\]]*\]\([^)]+\)|<img\b|<video\b`)
	slideSepRe  = regexp.MustCompile(`(?m)^---\s*$`)
	slideDirRe  = regexp.MustCompile(`(?i)<!--\s*(?:slide|layout:|note:)`)
	slideFmRe   = regexp.MustCompile(`(?im)^(?:marp|slides|ppt)\s*:\s*true\s*$|^type\s*:\s*(?:slide|slides|ppt)\s*$`)
	slideOffRe  = regexp.MustCompile(`(?im)^(?:marp|slides|ppt)\s*:\s*false\s*$`)
	headingRe   = regexp.MustCompile(`(?m)^#\s+(.+)$`)
	yamlKeyRe   = regexp.MustCompile(`^[A-Za-z0-9_-]+\s*:`)
)

func isSubPath(child, parent string) bool {
	c, p := filepath.Clean(child), filepath.Clean(parent)
	if p == string(filepath.Separator) {
		return strings.HasPrefix(c, p)
	}
	return c == p || strings.HasPrefix(c, p+string(filepath.Separator))
}

func validSingleName(name string) (string, error) {
	if n := strings.TrimSpace(name); n != "" && n != "." && n != ".." && !strings.ContainsAny(n, `/\`) {
		return n, nil
	}
	return "", fmt.Errorf("invalid name")
}

func isRootFolder(clean string, roots []string) bool {
	for _, r := range roots {
		if filepath.Clean(r) == clean {
			return true
		}
	}
	return false
}

type WorkspaceService struct{}

func (WorkspaceService) ConsumePendingOpenFile() (string, error) { return popPendingOpenFile(), nil }
func (WorkspaceService) RevealInFinder(p string) error           { return exec.Command("open", "-R", filepath.Clean(p)).Start() }
func (WorkspaceService) OpenExternal(u string) error             { return exec.Command("open", u).Start() }

func getMainWindow() *mygo.Window {
	openFileMu.Lock()
	defer openFileMu.Unlock()
	return mainWindow
}

func (WorkspaceService) GetWorkspace() (WorkspaceState, error) {
	cfg := settingsStore.Load()
	if len(cfg.Folders) == 0 {
		if cfg.LastNotePath != "" {
			if d := filepath.Dir(filepath.Clean(cfg.LastNotePath)); d != "" && d != "." {
				if info, err := os.Stat(d); err == nil && info.IsDir() {
					cfg.Folders = []string{d}
					_ = settingsStore.SaveFolders(cfg.Folders)
				}
			}
		}
	}
	if len(cfg.Folders) == 0 {
		if home, err := os.UserHomeDir(); err == nil {
			dir := filepath.Join(home, "Documents", "MDown")
			if os.MkdirAll(dir, 0o755) == nil {
				if entries, _ := os.ReadDir(dir); len(entries) == 0 {
					welcome := "# Welcome to MDown\n\nMDown reads and edits local Markdown files on macOS.\n\n- Click anywhere on a page to start writing; press `Esc` to return to reading.\n- Select any `.md` file in macOS Finder and press `Space` to preview.\n- Type `/` on an empty line to insert media, math, or Mermaid diagrams.\n"
					_ = os.WriteFile(filepath.Join(dir, "Welcome-to-MDown.md"), []byte(welcome), 0o644)
				}
				cfg.Folders = []string{dir}
				_ = settingsStore.SaveFolders(cfg.Folders)
			}
		}
	}
	return buildWorkspaceState(cfg.Folders), nil
}

func (WorkspaceService) PickFolder() (string, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Parent:      getMainWindow(),
		Title:       trDialog("Choose a Markdown Folder", "选择 Markdown 文件夹", "選擇 Markdown 資料夾", "Markdown フォルダを選択", "Markdown 폴더 선택"),
		ButtonLabel: trDialog("Open Folder", "打开文件夹", "開啟資料夾", "フォルダを開く", "폴더 열기"),
		Directory:   true, CreateDirectories: true,
	})
	if err != nil || len(paths) == 0 {
		return "", err
	}
	return paths[0], nil
}
func (WorkspaceService) AddFolder(folderPath string) (WorkspaceState, error) {
	clean := filepath.Clean(folderPath)
	if info, err := os.Stat(clean); err != nil || !info.IsDir() {
		return WorkspaceState{}, fmt.Errorf("invalid folder: %s", folderPath)
	}
	cfg := settingsStore.Load()
	if !isRootFolder(clean, cfg.Folders) {
		cfg.Folders = append(cfg.Folders, clean)
		if err := settingsStore.SaveFolders(cfg.Folders); err != nil {
			return WorkspaceState{}, err
		}
	}
	return buildWorkspaceState(settingsStore.Load().Folders), nil
}
func (WorkspaceService) RemoveFolder(folderPath string) (WorkspaceState, error) {
	clean, cfg := filepath.Clean(folderPath), settingsStore.Load()
	next := make([]string, 0, len(cfg.Folders))
	for _, f := range cfg.Folders {
		if filepath.Clean(f) != clean {
			next = append(next, f)
		}
	}
	return buildWorkspaceState(next), settingsStore.SaveFolders(next)
}
func (WorkspaceService) ReorderRootFolders(orderedPaths []string) (WorkspaceState, error) {
	cur := settingsStore.Load().Folders
	allowed := make(map[string]string, len(cur))
	for _, f := range cur {
		allowed[filepath.Clean(f)] = filepath.Clean(f)
	}
	next, seen := make([]string, 0, len(cur)), map[string]bool{}
	for _, p := range orderedPaths {
		c := filepath.Clean(p)
		if orig, ok := allowed[c]; ok && !seen[c] {
			seen[c], next = true, append(next, orig)
		}
	}
	for _, f := range cur {
		c := filepath.Clean(f)
		if !seen[c] {
			seen[c], next = true, append(next, c)
		}
	}
	if err := settingsStore.SaveFolders(next); err != nil {
		return WorkspaceState{}, err
	}
	return buildWorkspaceState(next), nil
}
func (WorkspaceService) SetFolderOrder(folderPath string, orderedNames []string) (WorkspaceState, error) {
	if err := settingsStore.SaveSortOrder(folderPath, orderedNames); err != nil {
		return WorkspaceState{}, err
	}
	return buildWorkspaceState(settingsStore.Load().Folders), nil
}
func (WorkspaceService) ResetFolderOrder(folderPath string) (WorkspaceState, error) {
	if err := settingsStore.SaveSortOrder(folderPath, nil); err != nil {
		return WorkspaceState{}, err
	}
	return buildWorkspaceState(settingsStore.Load().Folders), nil
}
func (WorkspaceService) CreateFolder(parentPath, name string) (WorkspaceState, error) {
	n, err := validSingleName(name)
	if err != nil {
		return WorkspaceState{}, err
	}
	cleanParent := filepath.Clean(parentPath)
	if info, err := os.Stat(cleanParent); err != nil || !info.IsDir() {
		return WorkspaceState{}, fmt.Errorf("parent folder does not exist")
	}
	target := filepath.Join(cleanParent, n)
	if _, err := os.Stat(target); err == nil {
		return WorkspaceState{}, fmt.Errorf("folder %q already exists", n)
	}
	if err := os.MkdirAll(target, 0o755); err != nil {
		return WorkspaceState{}, err
	}
	return buildWorkspaceState(settingsStore.Load().Folders), nil
}
func (WorkspaceService) RenameFolder(folderPath, newName string) (WorkspaceState, error) {
	n, err := validSingleName(newName)
	if err != nil {
		return WorkspaceState{}, err
	}
	cleanOld := filepath.Clean(folderPath)
	if newPath := filepath.Join(filepath.Dir(cleanOld), n); cleanOld != newPath {
		if _, err := os.Stat(newPath); err == nil {
			return WorkspaceState{}, fmt.Errorf("folder %q already exists", n)
		}
		if err := os.Rename(cleanOld, newPath); err != nil {
			return WorkspaceState{}, err
		}
		settingsStore.ReplaceInSortOrder(filepath.Dir(cleanOld), filepath.Base(cleanOld), n)
		metaCacheMu.Lock()
		metaCache = map[string]cachedNote{}
		metaCacheMu.Unlock()
		cfg := settingsStore.Load()
		changed := false
		for i, f := range cfg.Folders {
			if filepath.Clean(f) == cleanOld {
				cfg.Folders[i], changed = newPath, true
			}
		}
		if changed {
			_ = settingsStore.SaveFolders(cfg.Folders)
		}
	}
	return buildWorkspaceState(settingsStore.Load().Folders), nil
}
func (WorkspaceService) DeleteFolder(folderPath string) (WorkspaceState, error) {
	clean, cfg := filepath.Clean(folderPath), settingsStore.Load()
	if isRootFolder(clean, cfg.Folders) {
		return WorkspaceState{}, fmt.Errorf("cannot trash root folder")
	}
	moveToTrashOrRemove(clean)
	return buildWorkspaceState(cfg.Folders), nil
}
func (WorkspaceService) MoveFolder(folderPath, targetParentPath string) (WorkspaceState, error) {
	cleanSrc, cleanParent, cfg := filepath.Clean(folderPath), filepath.Clean(targetParentPath), settingsStore.Load()
	if isRootFolder(cleanSrc, cfg.Folders) || isSubPath(cleanParent, cleanSrc) {
		return WorkspaceState{}, fmt.Errorf("invalid folder move")
	}
	if dest := filepath.Join(cleanParent, filepath.Base(cleanSrc)); dest != cleanSrc {
		if _, err := os.Stat(dest); err == nil {
			return WorkspaceState{}, fmt.Errorf("folder %q already exists", filepath.Base(cleanSrc))
		}
		if err := os.Rename(cleanSrc, dest); err != nil {
			return WorkspaceState{}, err
		}
	}
	return buildWorkspaceState(cfg.Folders), nil
}
func (WorkspaceService) MoveNote(notePath, targetFolderPath string) (NoteMeta, error) {
	cleanNote, cleanDir := filepath.Clean(notePath), filepath.Clean(targetFolderPath)
	if info, err := os.Stat(cleanDir); err != nil || !info.IsDir() {
		return NoteMeta{}, fmt.Errorf("destination folder does not exist")
	}
	if filepath.Dir(cleanNote) == cleanDir {
		return readNoteMetaFromDisk(cleanNote)
	}
	dest := uniqueFilePath(cleanDir, filepath.Base(cleanNote))
	if err := os.Rename(cleanNote, dest); err != nil {
		return NoteMeta{}, err
	}
	return readNoteMetaFromDisk(dest)
}
func (WorkspaceService) ReadNote(notePath string) (NoteContent, error) {
	return loadNoteFromDisk(filepath.Clean(notePath))
}
func (WorkspaceService) SaveNote(notePath, content string) (NoteMeta, error) {
	clean := filepath.Clean(notePath)
	if err := os.WriteFile(clean, []byte(content), 0o644); err != nil {
		return NoteMeta{}, err
	}
	return readNoteMetaFromDisk(clean)
}
func (WorkspaceService) CreateNote(folderPath, name string) (NoteMeta, error) {
	cleanDir := filepath.Clean(folderPath)
	info, err := os.Stat(cleanDir)
	if folderPath == "" || cleanDir == "." || err != nil || !info.IsDir() {
		cfg := settingsStore.Load()
		if len(cfg.Folders) == 0 {
			return NoteMeta{}, fmt.Errorf("no workspace folder configured")
		}
		cleanDir = cfg.Folders[0]
	}
	if err := os.MkdirAll(cleanDir, 0o755); err != nil {
		return NoteMeta{}, err
	}
	base := strings.TrimSpace(name)
	if base == "" {
		base = "Untitled.md"
	} else if !isMarkdownFile(base) {
		base += ".md"
	}
	target := uniqueFilePath(cleanDir, base)
	if err := os.WriteFile(target, []byte("# "+strings.TrimSuffix(filepath.Base(target), filepath.Ext(target))+"\n\n"), 0o644); err != nil {
		return NoteMeta{}, err
	}
	return readNoteMetaFromDisk(target)
}
func (WorkspaceService) DuplicateNote(notePath string) (NoteMeta, error) {
	clean := filepath.Clean(notePath)
	data, err := os.ReadFile(clean)
	if err != nil {
		return NoteMeta{}, err
	}
	ext := filepath.Ext(clean)
	if ext == "" {
		ext = ".md"
	}
	stem := strings.TrimSuffix(filepath.Base(clean), ext)
	dest := uniqueFilePath(filepath.Dir(clean), stem+" copy"+ext)
	if err := os.WriteFile(dest, data, 0o644); err != nil {
		return NoteMeta{}, err
	}
	return readNoteMetaFromDisk(dest)
}
func (WorkspaceService) RenameNote(oldPath, newName string) (NoteMeta, error) {
	base, err := validSingleName(newName)
	if err != nil {
		return NoteMeta{}, err
	}
	oldExt := filepath.Ext(oldPath)
	if oldExt == "" {
		oldExt = ".md"
	}
	if !isMarkdownFile(base) {
		base += oldExt
	}
	cleanOld := filepath.Clean(oldPath)
	if newPath := filepath.Join(filepath.Dir(cleanOld), base); cleanOld != newPath {
		if !strings.EqualFold(cleanOld, newPath) {
			if _, err := os.Stat(newPath); err == nil {
				return NoteMeta{}, fmt.Errorf("note %s already exists", base)
			}
		}
		if err := os.Rename(cleanOld, newPath); err != nil {
			return NoteMeta{}, err
		}
		settingsStore.ReplaceInSortOrder(filepath.Dir(cleanOld), filepath.Base(cleanOld), base)
		metaCacheMu.Lock()
		delete(metaCache, cleanOld)
		metaCacheMu.Unlock()
		return readNoteMetaFromDisk(newPath)
	}
	return readNoteMetaFromDisk(cleanOld)
}

func (WorkspaceService) DeleteNote(notePath string) error {
	clean := filepath.Clean(notePath)
	metaCacheMu.Lock()
	delete(metaCache, clean)
	metaCacheMu.Unlock()
	moveToTrashOrRemove(clean)
	return nil
}

func (WorkspaceService) ExportPDF(notePath, title string) (string, error) {
	openFileMu.Lock()
	win := mainWindow
	openFileMu.Unlock()
	if win == nil || win.Page() == nil {
		return "", fmt.Errorf("window page unavailable")
	}
	stem := sanitizeFileName(title)
	if stem == "" {
		stem = "Document"
	}
	defaultDir := filepath.Dir(filepath.Clean(notePath))
	dest, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      win,
		Title:       trDialog("Export as PDF", "导出为 PDF", "匯出為 PDF", "PDF として書き出す", "PDF로 내보내기"),
		ButtonLabel: trDialog("Export PDF", "导出 PDF", "匯出 PDF", "書き出す", "내보내기"),
		DefaultPath: filepath.Join(defaultDir, stem+".pdf"), CreateDirectories: true,
		Filters: []mygo.FileFilter{{Name: "PDF", Extensions: []string{"pdf"}}},
	})
	if err != nil || dest == "" {
		return "", err
	}
	if !strings.HasSuffix(strings.ToLower(dest), ".pdf") {
		dest += ".pdf"
	}
	pdf, err := win.Page().PrintToPDF(mygo.PDFOptions{
		PageSize:   mygo.PageSize{Width: 8.27, Height: 11.69},
		Background: true,
	})
	if err != nil {
		return "", err
	}
	return dest, os.WriteFile(dest, pdf, 0o644)
}

func (WorkspaceService) ExportHTML(notePath, title, htmlContent string) (string, error) {
	openFileMu.Lock()
	win := mainWindow
	openFileMu.Unlock()
	stem := sanitizeFileName(title)
	dest, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      win,
		Title:       trDialog("Export as HTML", "导出为 HTML", "匯出為 HTML", "HTML として書き出す", "HTML로 내보내기"),
		ButtonLabel: trDialog("Export HTML", "导出 HTML", "匯出 HTML", "書き出す", "내보내기"),
		DefaultPath: filepath.Join(filepath.Dir(filepath.Clean(notePath)), stem+".html"), CreateDirectories: true,
		Filters: []mygo.FileFilter{{Name: "HTML", Extensions: []string{"html"}}},
	})
	if err != nil || dest == "" {
		return "", err
	}
	if !strings.HasSuffix(strings.ToLower(dest), ".html") {
		dest += ".html"
	}
	return dest, os.WriteFile(dest, []byte(htmlContent), 0o644)
}

func uniqueFilePath(dir, base string) string {
	if target := filepath.Join(dir, base); func() bool { _, e := os.Stat(target); return os.IsNotExist(e) }() {
		return target
	}
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	for i := 2; i < 10000; i++ {
		if cand := filepath.Join(dir, fmt.Sprintf("%s %d%s", stem, i, ext)); func() bool { _, e := os.Stat(cand); return os.IsNotExist(e) }() {
			return cand
		}
	}
	return filepath.Join(dir, fmt.Sprintf("%s-%d%s", stem, time.Now().UnixNano(), ext))
}

func moveToTrashOrRemove(clean string) {
	if home, err := os.UserHomeDir(); err == nil && os.Rename(clean, filepath.Join(home, ".Trash", fmt.Sprintf("%d-%s", time.Now().UnixNano(), filepath.Base(clean)))) == nil {
		return
	}
	_ = os.RemoveAll(clean)
}

func findRootForPath(p string) string {
	for _, r := range settingsStore.Load().Folders {
		if isSubPath(p, r) {
			return filepath.Clean(r)
		}
	}
	return filepath.Dir(p)
}

func loadNoteFromDisk(cleanPath string) (NoteContent, error) {
	data, err := os.ReadFile(cleanPath)
	if err != nil {
		return NoteContent{}, err
	}
	info, err := os.Stat(cleanPath)
	if err != nil {
		return NoteContent{}, err
	}
	content := string(data)
	return NoteContent{Meta: parseAndCacheNoteMeta(cleanPath, findRootForPath(cleanPath), content, info), Content: content, Dir: filepath.Dir(cleanPath)}, nil
}

func readNoteMetaFromDisk(cleanPath string) (NoteMeta, error) {
	n, err := loadNoteFromDisk(cleanPath)
	return n.Meta, err
}

func parseAndCacheNoteMeta(fullPath, root, content string, info os.FileInfo) NoteMeta {
	meta := parseNoteMeta(fullPath, root, content, info.ModTime())
	metaCacheMu.Lock()
	metaCache[fullPath] = cachedNote{size: info.Size(), modNano: info.ModTime().UnixNano(), root: root, meta: meta}
	metaCacheMu.Unlock()
	return meta
}

func buildWorkspaceState(roots []string) WorkspaceState {
	cfg := settingsStore.Load()
	assetsDir := strings.TrimSpace(cfg.Upload.AssetsDir)
	if assetsDir == "" {
		assetsDir = "assets"
	}
	orders := cloneSortOrders(cfg.SortOrders)
	trees, allNotes := make([]FolderNode, 0, len(roots)), make([]NoteMeta, 0, 64)
	for _, root := range roots {
		cleanRoot := filepath.Clean(root)
		if info, err := os.Stat(cleanRoot); err == nil && info.IsDir() {
			node, notes := scanFolderTree(cleanRoot, cleanRoot, assetsDir, true, orders)
			trees, allNotes = append(trees, node), append(allNotes, notes...)
		}
	}
	sort.Slice(allNotes, func(i, j int) bool { return allNotes[i].ModTime > allNotes[j].ModTime })
	return WorkspaceState{Folders: trees, Notes: allNotes, MediaBaseURL: mediaBaseURL, SortOrders: orders}
}

func scanFolderTree(dir, root, assetsDir string, isRoot bool, orders map[string][]string) (FolderNode, []NoteMeta) {
	node := FolderNode{Name: filepath.Base(dir), Path: dir, IsRoot: isRoot, Children: []FolderNode{}}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return node, nil
	}
	var notes []NoteMeta
	for _, entry := range entries {
		name := entry.Name()
		if strings.HasPrefix(name, ".") || name == "node_modules" || name == assetsDir {
			continue
		}
		fullPath := filepath.Join(dir, name)
		if entry.IsDir() {
			child, childNotes := scanFolderTree(fullPath, root, assetsDir, false, orders)
			node.Children, notes, node.NoteCount = append(node.Children, child), append(notes, childNotes...), node.NoteCount+child.NoteCount
		} else if isMarkdownFile(name) {
			info, err := entry.Info()
			if err != nil {
				continue
			}
			metaCacheMu.RLock()
			cached, ok := metaCache[fullPath]
			metaCacheMu.RUnlock()
			var meta NoteMeta
			if ok && cached.size == info.Size() && cached.modNano == info.ModTime().UnixNano() && cached.root == root {
				meta = cached.meta
			} else if data, rerr := os.ReadFile(fullPath); rerr == nil {
				meta = parseAndCacheNoteMeta(fullPath, root, string(data), info)
			} else {
				continue
			}
			notes, node.DirectCount, node.NoteCount = append(notes, meta), node.DirectCount+1, node.NoteCount+1
		}
	}
	pos := map[string]int{}
	for idx, n := range orders[dir] {
		pos[n] = idx
	}
	sort.Slice(node.Children, func(i, j int) bool {
		ai, aok := pos[node.Children[i].Name]
		bi, bok := pos[node.Children[j].Name]
		if aok && bok {
			return ai < bi
		}
		if aok != bok {
			return aok
		}
		return strings.ToLower(node.Children[i].Name) < strings.ToLower(node.Children[j].Name)
	})
	return node, notes
}

func isMarkdownFile(name string) bool {
	l := strings.ToLower(name)
	return strings.HasSuffix(l, ".md") || strings.HasSuffix(l, ".markdown") || strings.HasSuffix(l, ".mdx") || strings.HasSuffix(l, ".mdown") || strings.HasSuffix(l, ".mkd")
}

func parseNoteMeta(fullPath, root, content string, modTime time.Time) NoteMeta {
	rel, err := filepath.Rel(root, fullPath)
	if err != nil {
		rel = filepath.Base(fullPath)
	}
	fileName := filepath.Base(fullPath)
	title, body := parseFrontmatterTitle(content)
	if title == "" {
		if m := headingRe.FindStringSubmatch(body); len(m) > 1 {
			title = strings.TrimSpace(m[1])
		}
	}
	if title == "" {
		title = strings.TrimSuffix(fileName, filepath.Ext(fileName))
	}
	folderPath := filepath.Dir(fullPath)
	return NoteMeta{
		Path: fullPath, Name: fileName, Title: title, Excerpt: buildExcerpt(body),
		FolderPath: folderPath, FolderName: filepath.Base(folderPath), RootFolder: root, RelPath: rel,
		ModTime: modTime.UnixMilli(), WordCount: countWords(body),
		HasPPT:   detectSlideDeck(content, body),
		HasMedia: mdImageRe.MatchString(body),
	}
}

func detectSlideDeck(rawContent, body string) bool {
	if slideOffRe.MatchString(rawContent) {
		return false
	}
	if slideFmRe.MatchString(rawContent) || slideDirRe.MatchString(rawContent) {
		return true
	}
	sc := bufio.NewScanner(strings.NewReader(body))
	inFence, dividers, curLines, totalLines, headingSlides, slides := false, 0, 0, 0, 0, 0
	firstLineHeading := false
	flushSlide := func() {
		if curLines > 0 {
			slides++
			if firstLineHeading {
				headingSlides++
			}
		}
		curLines, firstLineHeading = 0, false
	}
	for sc.Scan() {
		t := strings.TrimSpace(sc.Text())
		if strings.HasPrefix(t, "```") || strings.HasPrefix(t, "~~~") {
			inFence = !inFence
			curLines++
			totalLines++
			continue
		}
		if !inFence && t == "---" {
			dividers++
			flushSlide()
			continue
		}
		if t != "" {
			if curLines == 0 && strings.HasPrefix(t, "#") {
				firstLineHeading = true
			}
			curLines++
			totalLines++
		}
	}
	flushSlide()
	return dividers >= 3 && slides >= 4 && totalLines <= slides*14 && headingSlides*4 >= slides*3
}

func parseFrontmatterTitle(content string) (string, string) {
	sc := bufio.NewScanner(strings.NewReader(content))
	if !sc.Scan() || strings.TrimRight(sc.Text(), " \t") != "---" {
		return "", content
	}
	var fmLines []string
	closed, hasKey, consumed := false, false, 1
	for sc.Scan() {
		consumed++
		line := sc.Text()
		if tr := strings.TrimRight(line, " \t"); tr == "---" || tr == "..." {
			closed = true
			break
		}
		if t := strings.TrimSpace(line); t == "" || (hasKey && strings.HasPrefix(t, "#")) {
			continue
		} else if yamlKeyRe.MatchString(t) {
			hasKey, fmLines = true, append(fmLines, t)
		} else if !hasKey || (!strings.HasPrefix(line, " ") && !strings.HasPrefix(line, "\t") && !strings.HasPrefix(t, "- ")) {
			return "", content
		}
	}
	if !closed || !hasKey {
		return "", content
	}
	rest := content
	for i := 0; i < consumed; i++ {
		if nl := strings.IndexByte(rest, '\n'); nl >= 0 {
			rest = rest[nl+1:]
		} else {
			rest = ""
		}
	}
	for _, t := range fmLines {
		if strings.HasPrefix(t, "title:") {
			v := strings.TrimSpace(strings.TrimPrefix(t, "title:"))
			return strings.TrimSpace(strings.Trim(v, `"'`)), strings.TrimLeft(rest, "\r\n")
		}
	}
	return "", strings.TrimLeft(rest, "\r\n")
}

func buildExcerpt(body string) string {
	sc, inFence, rep := bufio.NewScanner(strings.NewReader(body)), false, strings.NewReplacer("**", "", "__", "", "`", "", "*", "", "> ", "")
	var parts []string
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if strings.HasPrefix(line, "```") || strings.HasPrefix(line, "~~~") {
			inFence = !inFence
			continue
		}
		if !inFence && line != "" && !strings.HasPrefix(line, "#") && line != "---" && !strings.HasPrefix(line, "<!--") && !strings.HasPrefix(line, "![") {
			parts = append(parts, rep.Replace(line))
			if len(strings.Join(parts, " ")) > 120 {
				break
			}
		}
	}
	res := strings.Join(parts, " ")
	if utf8.RuneCountInString(res) > 110 {
		return string([]rune(res)[:110]) + "…"
	}
	return res
}

func countWords(body string) int {
	cjk, words, inWord := 0, 0, false
	flush := func() {
		if inWord {
			words, inWord = words+1, false
		}
	}
	for _, r := range body {
		if (r >= 0x4E00 && r <= 0x9FFF) || (r >= 0x3400 && r <= 0x4DBF) {
			cjk++
			flush()
		} else if r == ' ' || r == '\n' || r == '\r' || r == '\t' {
			flush()
		} else {
			inWord = true
		}
	}
	flush()
	return cjk + words
}
