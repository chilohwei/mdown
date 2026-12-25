//go:build !darwin

package main

import (
	"os/exec"
	"path/filepath"
	"runtime"
)

func revealPathInFileManager(p string) error {
	clean := filepath.Clean(p)
	if runtime.GOOS == "windows" {
		return exec.Command("explorer", "/select,"+clean).Start()
	}
	return exec.Command("xdg-open", filepath.Dir(clean)).Start()
}

func openExternalURL(u string) error {
	if runtime.GOOS == "windows" {
		return exec.Command("cmd", "/c", "start", "", u).Start()
	}
	return exec.Command("xdg-open", u).Start()
}

func registerBundledQuickLookAsync()     {}
func isFinderQuickLookEnabled() bool     { return false }
func registerFinderQuickLook() error     { return nil }
func isDefaultMarkdownHandler() bool     { return false }
func setDefaultMarkdownHandler() error   { return nil }
