package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/ebitengine/purego"
	"github.com/egoist/mygo"
)

const (
	bundleID      = "com.chiloh.mdown"
	kCFStringUTF8 = 0x08000100
	kLSRolesAll   = 0xFFFFFFFF
)

type S3Config struct {
	Endpoint       string `json:"endpoint"`
	Region         string `json:"region"`
	Bucket         string `json:"bucket"`
	AccessKey      string `json:"accessKey"`
	SecretKey      string `json:"secretKey"`
	PathPrefix     string `json:"pathPrefix"`
	CustomDomain   string `json:"customDomain"`
	ForcePathStyle bool   `json:"forcePathStyle"`
}

type UploadConfig struct {
	Provider  string   `json:"provider"`
	AssetsDir string   `json:"assetsDir"`
	PicGoURL  string   `json:"picgoUrl"`
	UPicPath  string   `json:"upicPath"`
	Bitiful   S3Config `json:"bitiful"`
	R2        S3Config `json:"r2"`
	S3        S3Config `json:"s3"`
}

type AppSettings struct {
	Language     string              `json:"language"`
	Theme        string              `json:"theme"`
	ColorTheme   string              `json:"colorTheme"`
	PageWidth    string              `json:"pageWidth"`
	LineHeight   string              `json:"lineHeight"`
	DefaultView  string              `json:"defaultView"`
	FontSize     int                 `json:"fontSize"`
	EditorFont   string              `json:"editorFont"`
	ViewMode     string              `json:"viewMode"`
	LastNotePath string              `json:"lastNotePath"`
	LineNumbers  bool                `json:"lineNumbers"`
	Spellcheck   bool                `json:"spellcheck"`
	AutoSave     bool                `json:"autoSave"`
	Folders      []string            `json:"folders"`
	SortOrders   map[string][]string `json:"sortOrders"`
	Upload       UploadConfig        `json:"upload"`
}

func defaultSettings() AppSettings {
	return AppSettings{
		Language: "system", Theme: "system", ColorTheme: "tangerine", PageWidth: "wide", LineHeight: "normal", DefaultView: "preview",
		FontSize: 15, EditorFont: "sans", ViewMode: "preview", AutoSave: true, Folders: []string{}, SortOrders: map[string][]string{},
		Upload: UploadConfig{
			Provider: "local", AssetsDir: "assets",
			PicGoURL: "http://127.0.0.1:36677/upload", UPicPath: "/Applications/uPic.app/Contents/MacOS/uPic",
			Bitiful: S3Config{Endpoint: "https://s3.bitiful.net", Region: "cn-east-1", PathPrefix: "mdown/"},
			R2:      S3Config{Endpoint: "https://<account-id>.r2.cloudflarestorage.com", Region: "auto", PathPrefix: "mdown/", ForcePathStyle: true},
			S3:      S3Config{Endpoint: "https://s3.us-east-1.amazonaws.com", Region: "us-east-1", PathPrefix: "mdown/"},
		},
	}
}

func normalizeSettings(c *AppSettings) {
	if c.FontSize < 12 || c.FontSize > 24 {
		c.FontSize = 15
	}
	switch c.Language {
	case "system", "zh-CN", "zh-TW", "en", "ja", "ko":
	default:
		c.Language = "system"
	}
	if c.Theme != "light" && c.Theme != "dark" && c.Theme != "system" {
		c.Theme = "system"
	}
	switch c.ColorTheme {
	case "tangerine", "ink", "jade", "ocean", "amethyst", "rose":
	default:
		c.ColorTheme = "tangerine"
	}
	switch c.PageWidth {
	case "comfortable", "wide", "full":
	default:
		c.PageWidth = "wide"
	}
	switch c.LineHeight {
	case "compact", "normal", "relaxed":
	default:
		c.LineHeight = "normal"
	}
	if c.DefaultView != "edit" && c.DefaultView != "split" && c.DefaultView != "preview" {
		c.DefaultView = "preview"
	}
	if c.EditorFont != "sans" && c.EditorFont != "serif" && c.EditorFont != "mono" {
		c.EditorFont = "sans"
	}
	if c.ViewMode != "edit" && c.ViewMode != "split" && c.ViewMode != "preview" {
		c.ViewMode = "preview"
	}
	c.Upload.Provider = orDefault(c.Upload.Provider, "local")
	c.Upload.AssetsDir = orDefault(c.Upload.AssetsDir, "assets")
	c.Upload.PicGoURL = orDefault(c.Upload.PicGoURL, "http://127.0.0.1:36677/upload")
	c.Upload.UPicPath = orDefault(c.Upload.UPicPath, "/Applications/uPic.app/Contents/MacOS/uPic")
	if c.SortOrders == nil {
		c.SortOrders = map[string][]string{}
	}
}

func cloneSortOrders(in map[string][]string) map[string][]string {
	out := make(map[string][]string, len(in))
	for k, v := range in {
		if len(v) > 0 {
			out[k] = append([]string(nil), v...)
		}
	}
	return out
}

func activeDialogLocale() string {
	lang := settingsStore.Load().Language
	if lang != "" && lang != "system" {
		return lang
	}
	for _, env := range []string{os.Getenv("LC_ALL"), os.Getenv("LANG")} {
		l := strings.ToLower(env)
		if strings.HasPrefix(l, "zh_tw") || strings.HasPrefix(l, "zh_hk") || strings.Contains(l, "hant") {
			return "zh-TW"
		}
		if strings.HasPrefix(l, "zh") {
			return "zh-CN"
		}
		if strings.HasPrefix(l, "ja") {
			return "ja"
		}
		if strings.HasPrefix(l, "ko") {
			return "ko"
		}
	}
	if out, err := exec.Command("defaults", "read", "-g", "AppleLanguages").Output(); err == nil {
		for _, line := range strings.Split(strings.ToLower(string(out)), "\n") {
			t := strings.Trim(strings.TrimSpace(line), `",()`)
			if t == "" {
				continue
			}
			if strings.HasPrefix(t, "zh-hant") || strings.HasPrefix(t, "zh-tw") || strings.HasPrefix(t, "zh-hk") {
				return "zh-TW"
			}
			if strings.HasPrefix(t, "zh") {
				return "zh-CN"
			}
			if strings.HasPrefix(t, "ja") {
				return "ja"
			}
			if strings.HasPrefix(t, "ko") {
				return "ko"
			}
			return "en"
		}
	}
	return "en"
}

func trDialog(enStr, zhCNStr, zhTWStr, jaStr, koStr string) string {
	switch activeDialogLocale() {
	case "zh-CN":
		return zhCNStr
	case "zh-TW":
		return zhTWStr
	case "ja":
		return jaStr
	case "ko":
		return koStr
	default:
		return enStr
	}
}

type SettingsStore struct {
	mu       sync.RWMutex
	settings AppSettings
	loaded   bool
}

var settingsStore = &SettingsStore{}

func settingsFilePath() (string, error) {
	dir, err := mygo.App.Path(mygo.PathUserData)
	if err != nil || dir == "" {
		home, herr := os.UserHomeDir()
		if herr != nil {
			return "", herr
		}
		dir = filepath.Join(home, ".config", bundleID)
	}
	return filepath.Join(dir, "settings.json"), os.MkdirAll(dir, 0o755)
}

func (s *SettingsStore) Load() AppSettings {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		cfg := defaultSettings()
		if p, err := settingsFilePath(); err == nil {
			if data, rerr := os.ReadFile(p); rerr == nil {
				_ = json.Unmarshal(data, &cfg)
			}
		}
		normalizeSettings(&cfg)
		s.settings, s.loaded = cfg, true
	}
	return s.settings
}

// Save updates UI/upload preferences while strictly preserving mounted workspace folders and sort orders.
func (s *SettingsStore) Save(cfg AppSettings) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	normalizeSettings(&cfg)
	cfg.Folders = append([]string(nil), s.settings.Folders...)
	cfg.SortOrders = cloneSortOrders(s.settings.SortOrders)
	s.settings, s.loaded = cfg, true
	p, err := settingsFilePath()
	if err != nil {
		return err
	}
	data, _ := json.MarshalIndent(cfg, "", "  ")
	return os.WriteFile(p, data, 0o600)
}

func (s *SettingsStore) SaveSortOrder(dir string, names []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.settings, s.loaded = defaultSettings(), true
	}
	if s.settings.SortOrders == nil {
		s.settings.SortOrders = map[string][]string{}
	}
	cleanDir := filepath.Clean(dir)
	if len(names) == 0 {
		delete(s.settings.SortOrders, cleanDir)
	} else {
		dedup, seen := make([]string, 0, len(names)), map[string]bool{}
		for _, n := range names {
			if n = strings.TrimSpace(n); n != "" && !seen[n] {
				seen[n], dedup = true, append(dedup, n)
			}
		}
		s.settings.SortOrders[cleanDir] = dedup
	}
	p, err := settingsFilePath()
	if err != nil {
		return err
	}
	data, _ := json.MarshalIndent(s.settings, "", "  ")
	return os.WriteFile(p, data, 0o600)
}

func (s *SettingsStore) ReplaceInSortOrder(dir, oldName, newName string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cleanDir := filepath.Clean(dir)
	list := s.settings.SortOrders[cleanDir]
	changed := false
	for i, v := range list {
		if v == oldName {
			list[i], changed = newName, true
		}
	}
	if changed {
		s.settings.SortOrders[cleanDir] = list
		if p, err := settingsFilePath(); err == nil {
			data, _ := json.MarshalIndent(s.settings, "", "  ")
			_ = os.WriteFile(p, data, 0o600)
		}
	}
}

// SaveFolders atomically updates only the mounted workspace root folders.
func (s *SettingsStore) SaveFolders(folders []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.settings = defaultSettings()
		s.loaded = true
	}
	clean := make([]string, 0, len(folders))
	seen := map[string]bool{}
	for _, f := range folders {
		c := filepath.Clean(strings.TrimSpace(f))
		if c != "" && c != "." && !seen[c] {
			seen[c] = true
			clean = append(clean, c)
		}
	}
	s.settings.Folders = clean
	p, err := settingsFilePath()
	if err != nil {
		return err
	}
	data, _ := json.MarshalIndent(s.settings, "", "  ")
	return os.WriteFile(p, data, 0o600)
}

type SettingsService struct{}

func (SettingsService) GetSettings() AppSettings           { return settingsStore.Load() }
func (SettingsService) SaveSettings(cfg AppSettings) error { return settingsStore.Save(cfg) }
func (SettingsService) ResetSettings() (AppSettings, error) {
	cur := settingsStore.Load()
	fresh := defaultSettings()
	fresh.Folders, fresh.SortOrders, fresh.LastNotePath = cur.Folders, cur.SortOrders, cur.LastNotePath
	return fresh, settingsStore.Save(fresh)
}
func (SettingsService) RevealSettingsFile() error {
	p, err := settingsFilePath()
	if err != nil {
		return err
	}
	return exec.Command("open", "-R", p).Start()
}
func (SettingsService) IsDefaultMarkdownApp() bool         { return isDefaultMarkdownHandler() }
func (SettingsService) SetDefaultMarkdownApp() (bool, error) {
	err := setDefaultMarkdownHandler()
	return isDefaultMarkdownHandler(), err
}
func (SettingsService) IsFinderQuickLookEnabled() bool { return isFinderQuickLookEnabled() }
func (SettingsService) EnableFinderQuickLook() (bool, error) {
	err := registerFinderQuickLook()
	return isFinderQuickLookEnabled(), err
}

const qlBundleID = "com.chiloh.mdown.quicklook"

func bundledQuickLookAppexPath() string {
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(filepath.Dir(exe)), "PlugIns", "MDownQuickLook.appex")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func isFinderQuickLookEnabled() bool {
	out, err := exec.Command("pluginkit", "-m", "-i", qlBundleID).Output()
	if err != nil {
		return false
	}
	s := strings.TrimSpace(string(out))
	return strings.Contains(s, qlBundleID) && !strings.HasPrefix(s, "-")
}

func registerFinderQuickLook() error {
	if p := bundledQuickLookAppexPath(); p != "" {
		_ = exec.Command("/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister", "-f", filepath.Dir(filepath.Dir(filepath.Dir(p)))).Run()
		_ = exec.Command("pluginkit", "-a", p).Run()
	}
	err := exec.Command("pluginkit", "-e", "use", "-i", qlBundleID).Run()
	_ = exec.Command("qlmanage", "-r").Run()
	return err
}

var (
	lsOnce                      sync.Once
	lsErr                       error
	cfStringCreateWithCString   func(alloc uintptr, cstr string, encoding uint32) uintptr
	cfStringGetLength           func(str uintptr) int
	cfStringGetCString          func(str uintptr, buf *byte, size int, encoding uint32) bool
	cfRelease                   func(cf uintptr)
	utTypeCreatePreferredForTag func(tagClass, tag, conforming uintptr) uintptr
	lsCopyDefaultRoleHandler    func(contentType uintptr, role uint32) uintptr
	lsSetDefaultRoleHandler     func(contentType uintptr, role uint32, handlerBundleID uintptr) int32
	kUTTagClassFilenameExt      uintptr
)

func initLS() error {
	lsOnce.Do(func() {
		cf, e1 := purego.Dlopen("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", purego.RTLD_LAZY)
		cs, e2 := purego.Dlopen("/System/Library/Frameworks/CoreServices.framework/CoreServices", purego.RTLD_LAZY)
		if e1 != nil || e2 != nil {
			if e1 != nil {
				lsErr = e1
			} else {
				lsErr = e2
			}
			return
		}
		purego.RegisterLibFunc(&cfStringCreateWithCString, cf, "CFStringCreateWithCString")
		purego.RegisterLibFunc(&cfStringGetLength, cf, "CFStringGetLength")
		purego.RegisterLibFunc(&cfStringGetCString, cf, "CFStringGetCString")
		purego.RegisterLibFunc(&cfRelease, cf, "CFRelease")
		purego.RegisterLibFunc(&utTypeCreatePreferredForTag, cs, "UTTypeCreatePreferredIdentifierForTag")
		purego.RegisterLibFunc(&lsCopyDefaultRoleHandler, cs, "LSCopyDefaultRoleHandlerForContentType")
		purego.RegisterLibFunc(&lsSetDefaultRoleHandler, cs, "LSSetDefaultRoleHandlerForContentType")
		kUTTagClassFilenameExt = cfStringCreateWithCString(0, "public.filename-extension", kCFStringUTF8)
	})
	return lsErr
}

func cfStr(s string) uintptr { return cfStringCreateWithCString(0, s, kCFStringUTF8) }
func utiForExt(ext string) uintptr {
	e := cfStr(ext)
	defer cfRelease(e)
	return utTypeCreatePreferredForTag(kUTTagClassFilenameExt, e, 0)
}

func goStr(cf uintptr) string {
	if cf == 0 {
		return ""
	}
	n := cfStringGetLength(cf)*4 + 4
	buf := make([]byte, n)
	if !cfStringGetCString(cf, &buf[0], n, kCFStringUTF8) {
		return ""
	}
	for i, b := range buf {
		if b == 0 {
			return string(buf[:i])
		}
	}
	return ""
}

func isDefaultMarkdownHandler() bool {
	if initLS() != nil {
		return false
	}
	uti := utiForExt("md")
	if uti == 0 {
		uti = cfStr("net.daringfireball.markdown")
	}
	defer cfRelease(uti)
	h := lsCopyDefaultRoleHandler(uti, kLSRolesAll)
	if h == 0 {
		return false
	}
	defer cfRelease(h)
	return strings.EqualFold(goStr(h), bundleID)
}

func setDefaultMarkdownHandler() error {
	if err := initLS(); err != nil {
		return err
	}
	seen, utis := map[string]bool{}, []uintptr{}
	add := func(s string) {
		if s = strings.TrimSpace(s); s != "" && !seen[strings.ToLower(s)] {
			seen[strings.ToLower(s)], utis = true, append(utis, cfStr(s))
		}
	}
	add("net.daringfireball.markdown")
	add("public.markdown")
	for _, ext := range []string{"md", "markdown", "mdx"} {
		if u := utiForExt(ext); u != 0 {
			add(goStr(u))
			cfRelease(u)
		}
	}
	bid := cfStr(bundleID)
	defer cfRelease(bid)
	var firstErr error
	for _, u := range utis {
		if st := lsSetDefaultRoleHandler(u, kLSRolesAll, bid); st != 0 && firstErr == nil {
			firstErr = fmt.Errorf("LaunchServices status %d", st)
		}
		cfRelease(u)
	}
	return firstErr
}

var (
	WorkspaceChanged = mygo.NewEvent[WorkspaceState]("workspace:changed")
	ExternalFileOpen = mygo.NewEvent[string]("file:open")
	mediaBaseURL     string
	openFileMu       sync.Mutex
	pendingOpenFile  string
	mainWindow       *mygo.Window
)

func popPendingOpenFile() string {
	openFileMu.Lock()
	defer openFileMu.Unlock()
	p := pendingOpenFile
	pendingOpenFile = ""
	return p
}

func handleExternalFile(rawPath string) {
	clean := filepath.Clean(rawPath)
	info, err := os.Stat(clean)
	if err != nil {
		return
	}
	mountDir, fileToSelect := clean, ""
	if !info.IsDir() {
		if !isMarkdownFile(clean) {
			return
		}
		mountDir, fileToSelect = filepath.Dir(clean), clean
	}
	cfg, covered := settingsStore.Load(), false
	for _, r := range cfg.Folders {
		if isSubPath(mountDir, r) {
			covered = true
			break
		}
	}
	if !covered {
		_ = settingsStore.SaveFolders(append(cfg.Folders, mountDir))
	}
	openFileMu.Lock()
	win := mainWindow
	if fileToSelect != "" {
		pendingOpenFile = fileToSelect
	}
	openFileMu.Unlock()
	if win != nil {
		_ = WorkspaceChanged.Emit(win, buildWorkspaceState(settingsStore.Load().Folders))
		if fileToSelect != "" {
			_ = ExternalFileOpen.Emit(win, fileToSelect)
		}
	}
}

func isPhysicalPathAllowed(target string, roots []string) bool {
	if cleanTarget := filepath.Clean(target); filepath.IsAbs(cleanTarget) {
		if realTarget, err := filepath.EvalSymlinks(cleanTarget); err == nil {
			for _, root := range roots {
				if realRoot, rerr := filepath.EvalSymlinks(filepath.Clean(root)); rerr == nil && isSubPath(realTarget, realRoot) {
					return true
				}
			}
		}
	}
	return false
}

func startMediaServer() error {
	buf := make([]byte, 16)
	_, _ = rand.Read(buf)
	token := hex.EncodeToString(buf)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/media", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		p := r.URL.Query().Get("path")
		if r.URL.Query().Get("token") != token || !isPhysicalPathAllowed(p, settingsStore.Load().Folders) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if info, err := os.Stat(p); err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, p)
	})
	mediaBaseURL = fmt.Sprintf("http://%s/media?token=%s", ln.Addr().String(), token)
	go func() { _ = http.Serve(ln, mux) }()
	return nil
}

func diskHash() uint64 {
	cfg, h := settingsStore.Load(), fnv.New64a()
	assetsDir := strings.TrimSpace(cfg.Upload.AssetsDir)
	if assetsDir == "" {
		assetsDir = "assets"
	}
	for _, root := range cfg.Folders {
		cleanRoot := filepath.Clean(root)
		_ = filepath.WalkDir(cleanRoot, func(path string, d os.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if name := d.Name(); path != cleanRoot && (strings.HasPrefix(name, ".") || name == "node_modules" || name == assetsDir) {
				if d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			} else if d.IsDir() {
				_, _ = fmt.Fprintf(h, "D:%s\n", path)
			} else if isMarkdownFile(name) {
				if info, ierr := d.Info(); ierr == nil {
					_, _ = fmt.Fprintf(h, "F:%s:%d:%d\n", path, info.Size(), info.ModTime().UnixNano())
				}
			}
			return nil
		})
	}
	return h.Sum64()
}

func main() {
	if err := startMediaServer(); err != nil {
		log.Printf("warning: media server: %v", err)
	}
	mygo.App.SetOpenFileExtensions("md", "markdown", "mdx")
	mygo.App.OnOpenFile(handleExternalFile)
	mygo.Bind(WorkspaceService{})
	mygo.Bind(UploadService{})
	mygo.Bind(SettingsService{})
	mygo.App.WhenReady(func() {
		win := mygo.NewWindow(mygo.WindowOptions{
			Title: "MDown", Width: 1240, Height: 800, MinWidth: 820, MinHeight: 540,
			TitleBarStyle: mygo.TitleBarHiddenInset, TitleBarHeight: 42,
			TrafficLightPosition: &mygo.Point{X: 16, Y: 15},
			BackgroundColor:      "light-dark(#f3f4f6, #1b1d26)", StateKey: "main", URL: "/",
		})
		openFileMu.Lock()
		mainWindow = win
		openFileMu.Unlock()
		go func() {
			if p := bundledQuickLookAppexPath(); p != "" {
				_ = exec.Command("pluginkit", "-a", p).Run()
				_ = exec.Command("pluginkit", "-e", "use", "-i", qlBundleID).Run()
			}
		}()
		go func() {
			last, ticker := diskHash(), time.NewTicker(2*time.Second)
			defer ticker.Stop()
			for range ticker.C {
				if cur := diskHash(); cur != last {
					last = cur
					if WorkspaceChanged.Emit(win, buildWorkspaceState(settingsStore.Load().Folders)) != nil {
						return
					}
				}
			}
		}()
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
