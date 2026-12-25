import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceService, UploadService, SettingsService, events, type AppSettings, type NoteMeta, type WorkspaceState } from "./mygo";
import { Sidebar } from "./components/Sidebar";
import { MarkdownEditor, type MarkdownEditorHandle } from "./components/MarkdownEditor";
import { MarkdownPreview } from "./components/MarkdownPreview";
import { FloatingTOC, MDownLogo, PPTMode } from "./components/Overlays";
import { SettingsModal } from "./components/SettingsModal";
import { extractHeadings, renderQuickLookHTML, toggleTaskAtIndex, type HeadingItem } from "./lib/markdown";
import { cn } from "./lib/utils";
import { IconExport, IconPlay, IconSidebar, IconSpinner, IconSplit } from "./icons";

type ViewMode = "edit" | "split" | "preview";

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState>({ folders: [], notes: [], mediaBaseUrl: "", sortOrders: {} });
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeFolderPath, setActiveFolderPath] = useState("");
  const [selectedNote, setSelectedNote] = useState<NoteMeta | null>(null);
  const [content, setContent] = useState("");
  const [noteDir, setNoteDir] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("preview");
  const [focusMode, setFocusMode] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [headerHovered, setHeaderHovered] = useState(false);
  const [scrolledPastTitle, setScrolledPastTitle] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | undefined>(undefined);
  const [pptOpen, setPptOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string; err?: boolean } | null>(null);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);

  const editorRef = useRef<MarkdownEditorHandle>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const settingsTimerRef = useRef<number | null>(null);
  const syncingScroll = useRef(false);
  const scrollRatioRef = useRef(0);
  const selectedPathRef = useRef<string | null>(null);
  const saveStateRef = useRef(saveState);
  selectedPathRef.current = selectedNote?.path ?? null;
  saveStateRef.current = saveState;

  const notify = useCallback((text: string, err = false) => {
    const id = Date.now();
    setToast({ id, text, err });
    window.setTimeout(() => setToast((p) => (p?.id === id ? null : p)), 2400);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);

  const isDark = (settings?.theme ?? "system") === "dark" || ((settings?.theme ?? "system") === "system" && systemDark);
  useEffect(() => { document.documentElement.classList.toggle("dark", isDark); }, [isDark]);
  useEffect(() => { document.documentElement.dataset.palette = settings?.colorTheme || "tangerine"; }, [settings?.colorTheme]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const close = (e: MouseEvent) => { if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) setExportMenuOpen(false); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [exportMenuOpen]);

  const settingsRef = useRef<AppSettings | null>(null);
  settingsRef.current = settings;

  const openNoteByPath = useCallback(async (path: string, preferredMode?: ViewMode) => {
    const loaded = await WorkspaceService.readNote(path);
    setSelectedNote(loaded.meta); setActiveFolderPath(loaded.meta.folderPath); setContent(loaded.content); setNoteDir(loaded.dir);
    setSaveState("saved"); setScrolledPastTitle(false); setActiveHeadingId(undefined); scrollRatioRef.current = 0;
    const def = (settingsRef.current?.defaultView as ViewMode) || "preview";
    setViewMode((m) => preferredMode ?? (m === "split" ? "split" : def));
    setSettings((cfg) => {
      if (cfg && cfg.lastNotePath !== path) { const u = { ...cfg, lastNotePath: path }; SettingsService.saveSettings(u).catch(() => {}); return u; }
      return cfg;
    });
  }, []);

  const syncWorkspace = useCallback(async (givenWs?: WorkspaceState, desiredPath?: string | null, boot = false) => {
    try {
      const [ws, cfg, pending] = await Promise.all([
        givenWs ? Promise.resolve(givenWs) : WorkspaceService.getWorkspace(),
        boot || !settings ? SettingsService.getSettings() : Promise.resolve(settings),
        boot ? WorkspaceService.consumePendingOpenFile() : Promise.resolve(""),
      ]);
      setWorkspace(ws); setSettings(cfg);
      const bootMode: ViewMode = cfg.defaultView === "edit" || cfg.defaultView === "split" ? cfg.defaultView : "preview";
      if (boot) setViewMode(bootMode);
      const want = pending || (desiredPath === undefined ? (boot ? cfg.lastNotePath : selectedPathRef.current) : desiredPath);
      const target = (want && ws.notes.find((n) => n.path === want)) || ws.notes[0];
      if (target) await openNoteByPath(target.path, boot ? bootMode : undefined);
      else if (pending) await openNoteByPath(pending, boot ? bootMode : undefined);
      else { setSelectedNote(null); setActiveFolderPath(ws.folders[0]?.path ?? ""); setContent(""); }
    } catch (e) { notify(String(e), true); }
  }, [notify, openNoteByPath, settings]);

  useEffect(() => { syncWorkspace(undefined, undefined, true); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  useEffect(() => {
    const offWs = events.workspaceChanged.on((ws) => {
      setWorkspace(ws);
      const cur = selectedPathRef.current;
      if (cur && saveStateRef.current === "saved") {
        if (ws.notes.some((n) => n.path === cur)) WorkspaceService.readNote(cur).then((l) => { setSelectedNote(l.meta); setContent(l.content); }).catch(() => {});
        else if (ws.notes[0]) openNoteByPath(ws.notes[0].path).catch(() => {});
        else { setSelectedNote(null); setContent(""); }
      }
    });
    const offOpen = events.fileOpen.on((fp: string) => { if (fp) syncWorkspace(undefined, fp); });
    return () => { offWs(); offOpen(); };
  }, [openNoteByPath, syncWorkspace]);

  const headings = useMemo(() => extractHeadings(content), [content]);

  const enterWriteMode = useCallback(() => {
    const ratio = scrollRatioRef.current;
    setViewMode("edit");
    window.setTimeout(() => {
      editorRef.current?.scrollToRatio(ratio);
      editorRef.current?.focus();
    }, 25);
  }, []);

  const enterReadMode = useCallback(() => {
    const ratio = scrollRatioRef.current;
    setIsTyping(false);
    setViewMode("preview");
    window.setTimeout(() => {
      const el = previewScrollRef.current;
      if (el && el.scrollHeight > el.clientHeight) el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
    }, 20);
  }, []);

  const saveCurrentNote = useCallback(async (path: string, text: string) => {
    setSaveState("saving");
    try {
      const meta = await WorkspaceService.saveNote(path, text);
      setSelectedNote(meta);
      setWorkspace((p) => ({ ...p, notes: p.notes.map((n) => (n.path === meta.path ? meta : n)) }));
      setSaveState("saved");
    } catch (e) { setSaveState("dirty"); notify(`Save failed: ${String(e)}`, true); }
  }, [notify]);

  const handleContentChange = useCallback((next: string) => {
    setContent(next); setSaveState("dirty");
    if (!selectedNote) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    if (settings?.autoSave ?? true) { const p = selectedNote.path; saveTimerRef.current = window.setTimeout(() => saveCurrentNote(p, next), 700); }
  }, [selectedNote, settings?.autoSave, saveCurrentNote]);

  const handleSelectNote = useCallback(async (note: NoteMeta) => {
    if (saveTimerRef.current) { window.clearTimeout(saveTimerRef.current); saveTimerRef.current = null; }
    openNoteByPath(note.path).catch((e) => notify(String(e), true));
  }, [openNoteByPath, notify]);

  const handleCreateNote = useCallback(async (folderOverride?: string) => {
    const dir = folderOverride || activeFolderPath || selectedNote?.folderPath || workspace.folders[0]?.path || "";
    try {
      const created = await WorkspaceService.createNote(dir, "");
      await syncWorkspace(undefined, created.path);
      setViewMode("edit");
      setTimeout(() => editorRef.current?.focus(), 40);
    } catch (e) { notify(String(e), true); }
  }, [activeFolderPath, selectedNote?.folderPath, workspace.folders, syncWorkspace, notify]);

  const handleExportPDF = useCallback(async () => {
    if (!selectedNote || exportingPdf) return;
    setExportMenuOpen(false);
    setExportingPdf(true);
    try {
      await new Promise((r) => setTimeout(r, 120));
      const out = await WorkspaceService.exportPDF(selectedNote.path, selectedNote.title);
      if (out) notify(`Exported ${out.split("/").pop()}`);
    } catch (e) { notify(`PDF export failed: ${String(e)}`, true); } finally { setExportingPdf(false); }
  }, [selectedNote, exportingPdf, notify]);

  const handleExportHTML = useCallback(async () => {
    if (!selectedNote) return;
    setExportMenuOpen(false);
    try {
      const html = renderQuickLookHTML(content, selectedNote.title);
      const out = await WorkspaceService.exportHTML(selectedNote.path, selectedNote.title, html);
      if (out) notify(`Exported ${out.split("/").pop()}`);
    } catch (e) { notify(`HTML export failed: ${String(e)}`, true); }
  }, [selectedNote, content, notify]);

  const handleUploadBlob = useCallback(async (file: File) => {
    if (!selectedNote) return;
    setUploading(true);
    try {
      const dataBase64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
      const out = await UploadService.uploadFile({ notePath: selectedNote.path, fileName: file.name || `paste-${Date.now()}.png`, mimeType: file.type, dataBase64, localFilePath: "" });
      editorRef.current?.insertText(`\n${out.markdown}\n`); notify(`Uploaded ${out.fileName}`);
    } catch (e) { notify(`Upload failed: ${String(e)}`, true); } finally { setUploading(false); }
  }, [selectedNote, notify]);

  const handlePickUpload = useCallback(async () => {
    if (!selectedNote) return;
    setUploading(true);
    try {
      const res = await UploadService.pickAndUploadAttachment(selectedNote.path);
      if (res.length) { editorRef.current?.insertText(`${res.map((r) => r.markdown).join("\n\n")}\n`); notify(`Uploaded ${res.length} file${res.length > 1 ? "s" : ""}`); }
    } catch (e) { notify(`Upload failed: ${String(e)}`, true); } finally { setUploading(false); }
  }, [selectedNote, notify]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        const k = e.key.toLowerCase();
        if (!e.shiftKey && k === "s") { e.preventDefault(); if (selectedNote) saveCurrentNote(selectedNote.path, content); return; }
        if (k === "n") { e.preventDefault(); handleCreateNote(); return; }
        if (k === "1" || k === "2" || k === "3") { e.preventDefault(); setViewMode(k === "1" ? "edit" : k === "2" ? "split" : "preview"); return; }
        if (!e.shiftKey && k === "e") { e.preventDefault(); if (viewMode === "preview") enterWriteMode(); else enterReadMode(); return; }
        if (!e.shiftKey && k === "p") { e.preventDefault(); handleExportPDF(); return; }
        if (k === "\\") { e.preventDefault(); setFocusMode((v) => !v); return; }
        if (e.shiftKey && k === "p") { e.preventDefault(); if (selectedNote) setPptOpen(true); return; }
        if (k === ",") { e.preventDefault(); setSettingsOpen(true); return; }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [selectedNote, content, viewMode, saveCurrentNote, handleCreateNote, handleExportPDF, enterWriteMode, enterReadMode]);

  const updateActiveHeading = useCallback(() => {
    const c = previewScrollRef.current; if (!c) return;
    const max = c.scrollHeight - c.clientHeight;
    if (max > 0) scrollRatioRef.current = c.scrollTop / max;
    setScrolledPastTitle(c.scrollTop > 40);
    if (!headings.length) return;
    const top = c.getBoundingClientRect().top + 80;
    let cur = headings[0]?.id;
    for (const h of headings) {
      const el = c.querySelector<HTMLElement>(`#${CSS.escape(h.id)}`);
      if (el && el.getBoundingClientRect().top <= top) cur = h.id;
    }
    setActiveHeadingId(cur);
  }, [headings]);

  const handleEditorScroll = useCallback((ratio: number) => {
    scrollRatioRef.current = ratio;
    setScrolledPastTitle(ratio > 0.03);
    if (viewMode !== "split" || syncingScroll.current || !previewScrollRef.current) return;
    syncingScroll.current = true;
    const el = previewScrollRef.current, max = el.scrollHeight - el.clientHeight;
    if (max > 0) el.scrollTop = ratio * max;
    requestAnimationFrame(() => { syncingScroll.current = false; });
  }, [viewMode]);

  const handlePreviewScroll = useCallback(() => {
    updateActiveHeading();
    if (syncingScroll.current || !previewScrollRef.current) return;
    syncingScroll.current = true;
    const el = previewScrollRef.current, max = el.scrollHeight - el.clientHeight;
    if (max > 0) editorRef.current?.scrollToRatio(el.scrollTop / max);
    requestAnimationFrame(() => { syncingScroll.current = false; });
  }, [updateActiveHeading]);

  const jumpToHeading = useCallback((h: HeadingItem) => {
    setActiveHeadingId(h.id);
    if (viewMode !== "preview") editorRef.current?.scrollToLine(h.line);
    if (viewMode !== "edit" && previewScrollRef.current) previewScrollRef.current.querySelector<HTMLElement>(`#${CSS.escape(h.id)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [viewMode]);

  const activeFont = settings?.editorFont ?? "sans", activeFontSize = settings?.fontSize ?? 15.5;
  const activeLineHeight = settings?.lineHeight === "compact" ? 1.62 : settings?.lineHeight === "relaxed" ? 2.02 : 1.82;
  const activeMaxWidth = settings?.pageWidth === "comfortable" ? "760px" : settings?.pageWidth === "full" ? "100%" : "920px";

  return (
    <>
      <div onMouseMove={() => { if (isTyping) setIsTyping(false); }} className="mdown-app-shell flex h-screen w-screen overflow-hidden bg-background text-foreground">
        {!focusMode && (
          <Sidebar
            folders={workspace.folders} notes={workspace.notes} sortOrders={workspace.sortOrders}
            selectedNotePath={selectedNote?.path ?? null} activeFolderPath={activeFolderPath}
            onSelectFolder={setActiveFolderPath} onSelectNote={handleSelectNote}
            onFocusEditor={enterWriteMode}
            onCreateNote={handleCreateNote} onWorkspaceSync={syncWorkspace} onCollapseSidebar={() => setFocusMode(true)}
            onOpenSettings={() => setSettingsOpen(true)} onError={(m) => notify(m, true)}
          />
        )}
        <main className="relative flex min-w-0 flex-1 flex-col bg-card">
          <header
            onMouseEnter={() => setHeaderHovered(true)} onMouseLeave={() => setHeaderHovered(false)}
            className={cn("app-drag flex h-[42px] shrink-0 items-center justify-between px-4 transition-all duration-150", focusMode && "pl-20", scrolledPastTitle && "border-b border-border/35", isTyping && !headerHovered && !exportMenuOpen ? "opacity-0" : headerHovered || exportMenuOpen ? "opacity-100" : "opacity-80")}
          >
            <div className="app-no-drag flex min-w-0 items-center gap-2">
              {focusMode && <button type="button" onClick={() => setFocusMode(false)} title="Show sidebar (⌘\)" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/70 hover:bg-accent hover:text-foreground cursor-pointer"><IconSidebar /></button>}
              {selectedNote && (
                <div className={cn("flex min-w-0 items-center gap-2 transition-opacity", scrolledPastTitle || saveState !== "saved" || viewMode === "edit" ? "opacity-100" : "opacity-0")}>
                  <span className="truncate text-[12.5px] font-medium text-muted-foreground/80">{selectedNote.title}</span>
                  {viewMode === "edit" && (
                    <button type="button" onClick={enterReadMode} title="Return to Read mode (Esc)" className="rounded bg-secondary px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer">
                      Read
                    </button>
                  )}
                  {saveState !== "saved" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                </div>
              )}
            </div>

            {selectedNote && (
              <div className="app-no-drag flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === "split" ? "preview" : "split"))}
                  title="Toggle Split view (⌘2)"
                  className={cn(
                    "inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors cursor-pointer",
                    viewMode === "split" ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  <IconSplit className="h-3.5 w-3.5" />
                  <span>Split</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPptOpen(true)}
                  title="Present slides (⌘⇧P)"
                  className={cn(
                    "inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors cursor-pointer",
                    selectedNote.hasPPT ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  <IconPlay className="h-3 w-3" />
                  <span>PPT</span>
                </button>

                <div ref={exportMenuRef} className="relative">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => setExportMenuOpen((v) => !v)}
                    title="Export PDF or HTML (⌘P)"
                    className={cn(
                      "inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50",
                      exportMenuOpen ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    {exportingPdf ? <IconSpinner className="h-3.5 w-3.5 text-primary" /> : <IconExport className="h-3.5 w-3.5" />}
                    <span>Export</span>
                  </button>
                  {exportMenuOpen && (
                    <div className="md-modal-in absolute right-0 top-[31px] z-50 w-40 rounded-lg border border-border/85 bg-popover/95 p-1 text-[12.5px] text-popover-foreground shadow-lg backdrop-blur-md">
                      <button type="button" onClick={handleExportPDF} className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left hover:bg-accent cursor-pointer">
                        <span>Export PDF…</span>
                        <span className="text-[10.5px] text-muted-foreground/70">⌘P</span>
                      </button>
                      <button type="button" onClick={handleExportHTML} className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left hover:bg-accent cursor-pointer">
                        <span>Export HTML…</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </header>

          {selectedNote ? (
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              {viewMode !== "preview" && (
                <div className={cn("h-full min-w-0 flex-1 overflow-hidden bg-card", viewMode === "split" && "border-r border-border/45")}>
                  <MarkdownEditor
                    ref={editorRef} value={content} onChange={handleContentChange} onUploadBlob={handleUploadBlob} onPickUpload={handlePickUpload}
                    onEscapeBlur={viewMode === "edit" ? enterReadMode : undefined}
                    uploading={uploading} onScrollRatio={handleEditorScroll} showLineNumbers={settings?.lineNumbers ?? false} spellcheck={settings?.spellcheck ?? false}
                    fontSize={activeFontSize} lineHeight={activeLineHeight} maxWidth={activeMaxWidth} editorFont={activeFont} centered={viewMode === "edit"}
                    onTypingActivity={() => { setIsTyping(true); if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current); typingTimerRef.current = window.setTimeout(() => setIsTyping(false), 2200); }}
                  />
                </div>
              )}
              {viewMode !== "edit" && (
                <div className="h-full min-w-0 flex-1 overflow-hidden bg-card">
                  <MarkdownPreview
                    markdown={content} noteDir={noteDir} mediaBaseUrl={workspace.mediaBaseUrl} isDark={isDark} fontSize={activeFontSize} lineHeight={activeLineHeight} maxWidth={activeMaxWidth} editorFont={activeFont}
                    onToggleTask={(idx) => { const next = toggleTaskAtIndex(content, idx); if (next !== content) handleContentChange(next); }}
                    scrollRef={previewScrollRef} onScroll={viewMode === "split" ? handlePreviewScroll : updateActiveHeading}
                    onClickEdit={viewMode === "preview" ? enterWriteMode : undefined}
                  />
                </div>
              )}
              <FloatingTOC headings={headings} activeId={activeHeadingId} onSelect={jumpToHeading} />
              <div className={cn("pointer-events-none absolute bottom-3 right-5 text-[11px] tabular-nums text-muted-foreground/35 transition-opacity", isTyping && "opacity-0")}>{selectedNote.wordCount} words</div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"><MDownLogo size={52} /><p className="text-xs text-muted-foreground/75">Select or create a note to start reading.</p></div>
          )}
        </main>

        <PPTMode open={pptOpen} title={selectedNote?.title ?? "Presentation"} markdown={content} noteDir={noteDir} mediaBaseUrl={workspace.mediaBaseUrl} isDark={isDark} onClose={() => setPptOpen(false)} />
        {settings && (
          <SettingsModal
            open={settingsOpen} settings={settings} folders={workspace.folders}
            onUpdate={(next) => { setSettings(next); if (settingsTimerRef.current) window.clearTimeout(settingsTimerRef.current); settingsTimerRef.current = window.setTimeout(() => SettingsService.saveSettings(next).catch(() => {}), 250); }}
            onAddFolder={async () => { const p = await WorkspaceService.pickFolder().catch(() => ""); if (p) { const ws = await WorkspaceService.addFolder(p); setActiveFolderPath(p); await syncWorkspace(ws); } }}
            onRemoveFolder={async (p) => { const ws = await WorkspaceService.removeFolder(p); await syncWorkspace(ws, selectedNote && ws.notes.some((n) => n.path === selectedNote.path) ? selectedNote.path : null); }}
            onRevealFolder={(p) => WorkspaceService.revealInFinder(p)} onClose={() => setSettingsOpen(false)}
          />
        )}
        {toast && <div className={cn("md-modal-in fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-md backdrop-blur-md", toast.err ? "border-destructive/30 bg-destructive text-destructive-foreground" : "border-border bg-popover/95 text-foreground")}>{toast.text}</div>}
      </div>

      {exportingPdf && selectedNote && (
        <div className="mdown-print-sheet">
          <MarkdownPreview markdown={content} noteDir={noteDir} mediaBaseUrl={workspace.mediaBaseUrl} isDark={false} fontSize={14.5} editorFont={activeFont} className="overflow-visible px-4 py-2" />
        </div>
      )}
    </>
  );
}
