//go:build darwin

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"

	"github.com/ebitengine/purego"
)

const (
	kCFStringUTF8 = 0x08000100
	kLSRolesAll   = 0xFFFFFFFF
	qlBundleID    = "com.chiloh.mdown.quicklook"
)

func revealPathInFileManager(p string) error {
	return exec.Command("open", "-R", filepath.Clean(p)).Start()
}

func openExternalURL(u string) error {
	return exec.Command("open", u).Start()
}

func bundledQuickLookAppexPath() string {
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(filepath.Dir(exe)), "PlugIns", "MDownQuickLook.appex")
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

func registerBundledQuickLookAsync() {
	go func() {
		if p := bundledQuickLookAppexPath(); p != "" {
			_ = exec.Command("pluginkit", "-a", p).Run()
			_ = exec.Command("pluginkit", "-e", "use", "-i", qlBundleID).Run()
		}
	}()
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
