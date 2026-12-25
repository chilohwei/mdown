import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceService, UploadService, SettingsService, events, type AppSettings, type NoteMeta, type WorkspaceState } from "./mygo";
import { Sidebar } from "./components/Sidebar";
import { MarkdownEditor, type MarkdownEditorHandle } from "./components/MarkdownEditor";
import { MarkdownPreview } from "./components/MarkdownPreview";
import { FloatingTOC, MDownLogo, PPTMode } from "./components/Overlays";
import { SettingsModal } from "./components/SettingsModal";
import { extractHeadings, renderQuickLookHTML, toggleTaskAtIndex, type HeadingItem } from "./lib/markdown";
import { I18nContext, MESSAGES, resolveLocale } from "./lib/i18n";
import { cn } from "./lib/utils";
import { IconCheck, IconCode, IconExport, IconFocus, IconPlay, IconSidebar, IconSpinner, IconSplit } from "./icons";

// "live": Typora-style seamless WYSIWYG read & write in one canvas
// "source": Raw Markdown source code mode (⌘/)
// "split": Side-by-side raw source + full preview (⌘2)
type ViewMode = "live" | "source" | "split";

function normalizeMode(raw?: string): ViewMode {
  if (raw === "source" || raw === "edit") return "source";
  if (raw === "split") return "split";
  return "live";
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState>({ folders: [], notes: [], mediaBaseUrl: "", sortOrders: {} });
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [activeFolderPath, setActiveFolderPath] = useState("");
  const [selectedNote, setSelectedNote] = useState<NoteMeta | null>(null);
  const [content, setContent] = useState("");
  const [noteDir, setNoteDir] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("live");
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [focusParagraph, setFocusParagraph] = useState(false);
  const [typewriter, setTypewriter] = useState(false);
  const [focusMenuOpen, setFocusMenuOpen] = useState(false);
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
  const focusMenuRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const settingsTimerRef = useRef<number | null>(null);
  const syncingScroll = useRef(false);
  const selectedPathRef = useRef<string | null>(null);
  const saveStateRef = useRef(saveState);
  const settingsRef = useRef<AppSettings | null>(null);
  selectedPathRef.current = selectedNote?.path ?? null;
  saveStateRef.current = saveState;
  settingsRef.current = settings;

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
  const locale = useMemo(() => resolveLocale(settings?.language), [settings?.language]);
  const t = MESSAGES[locale];
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => { document.documentElement.classList.toggle("dark", isDark); }, [isDark]);
  useEffect(() => { document.documentElement.dataset.palette = settings?.colorTheme || "tangerine"; }, [settings?.colorTheme]);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  useEffect(() => {
    if (!exportMenuOpen && !focusMenuOpen) return;
    const close = (e: MouseEvent) => {
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) setExportMenuOpen(false);
      if (focusMenuOpen && focusMenuRef.current && !focusMenuRef.current.contains(e.target as Node)) setFocusMenuOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [exportMenuOpen, focusMenuOpen]);

  const openNoteByPath = useCallback(async (path: string, preferredMode?: ViewMode) => {
    editorRef.current?.blur();
    const loaded = await WorkspaceService.readNote(path);
    setSelectedNote(loaded.meta); setActiveFolderPath(loaded.meta.folderPath); setContent(loaded.content); setNoteDir(loaded.dir);
    setSaveState("saved"); setScrolledPastTitle(false); setActiveHeadingId(undefined);
    const def = normalizeMode(settingsRef.current?.defaultView);
    setViewMode((m) => preferredMode ?? (m === "split" ? "split" : def));
    requestAnimationFrame(() => editorRef.current?.scrollToRatio(0));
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
      const bootMode = normalizeMode(cfg.defaultView);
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

  const saveCurrentNote = useCallback(async (path: string, text: string) => {
    setSaveState("saving");
    try {
      const meta = await WorkspaceService.saveNote(path, text);
      setSelectedNote(meta);
      setWorkspace((p) => ({ ...p, notes: p.notes.map((n) => (n.path === meta.path ? meta : n)) }));
      setSaveState("saved");
    } catch (e) { setSaveState("dirty"); notify(tRef.current.saveFailed(String(e)), true); }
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
      if (out) notify(tRef.current.exportedFile(out.split("/").pop() || out));
    } catch (e) { notify(tRef.current.pdfExportFailed(String(e)), true); } finally { setExportingPdf(false); }
  }, [selectedNote, exportingPdf, notify]);

  const handleExportHTML = useCallback(async () => {
    if (!selectedNote) return;
    setExportMenuOpen(false);
    try {
      const html = renderQuickLookHTML(content, selectedNote.title);
      const out = await WorkspaceService.exportHTML(selectedNote.path, selectedNote.title, html);
      if (out) notify(tRef.current.exportedFile(out.split("/").pop() || out));
    } catch (e) { notify(tRef.current.htmlExportFailed(String(e)), true); }
  }, [selectedNote, content, notify]);

  const handleUploadBlob = useCallback(async (file: File) => {
    if (!selectedNote) return;
    setUploading(true);
    try {
      const dataBase64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
      const out = await UploadService.uploadFile({ notePath: selectedNote.path, fileName: file.name || `paste-${Date.now()}.png`, mimeType: file.type, dataBase64, localFilePath: "" });
      editorRef.current?.insertText(`\n${out.markdown}\n`); notify(tRef.current.uploadedFile(out.fileName));
    } catch (e) { notify(tRef.current.uploadFailed(String(e)), true); } finally { setUploading(false); }
  }, [selectedNote, notify]);

  const handlePickUpload = useCallback(async () => {
    if (!selectedNote) return;
    setUploading(true);
    try {
      const res = await UploadService.pickAndUploadAttachment(selectedNote.path);
      if (res.length) { editorRef.current?.insertText(`${res.map((r) => r.markdown).join("\n\n")}\n`); notify(tRef.current.uploadedFiles(res.length)); }
    } catch (e) { notify(tRef.current.uploadFailed(String(e)), true); } finally { setUploading(false); }
  }, [selectedNote, notify]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F8") { e.preventDefault(); setFocusParagraph((v) => !v); return; }
      if (e.key === "F9") { e.preventDefault(); setTypewriter((v) => !v); return; }
      if (e.metaKey || e.ctrlKey) {
        const k = e.key.toLowerCase();
        if (!e.shiftKey && k === "s") { e.preventDefault(); if (selectedNote) saveCurrentNote(selectedNote.path, content); return; }
        if (k === "n") { e.preventDefault(); handleCreateNote(); return; }
        if (k === "/" || (!e.shiftKey && k === "e")) { e.preventDefault(); setViewMode((m) => (m === "source" ? "live" : "source")); return; }
        if (k === "1") { e.preventDefault(); setViewMode("live"); return; }
        if (k === "2") { e.preventDefault(); setViewMode((m) => (m === "split" ? "live" : "split")); return; }
        if (!e.shiftKey && k === "p") { e.preventDefault(); handleExportPDF(); return; }
        if (k === "\\") { e.preventDefault(); setSidebarHidden((v) => !v); return; }
        if (e.shiftKey && k === "f") { e.preventDefault(); setFocusParagraph((v) => !v); return; }
        if (e.shiftKey && k === "t") { e.preventDefault(); setTypewriter((v) => !v); return; }
        if (e.shiftKey && k === "p") { e.preventDefault(); if (selectedNote) setPptOpen(true); return; }
        if (k === ",") { e.preventDefault(); setSettingsOpen(true); return; }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [selectedNote, content, saveCurrentNote, handleCreateNote, handleExportPDF]);

  const handleEditorScroll = useCallback((ratio: number) => {
    setScrolledPastTitle(ratio > 0.03);
    if (headings.length > 0) {
      const approxIdx = Math.min(headings.length - 1, Math.floor(ratio * headings.length));
      setActiveHeadingId(headings[approxIdx]?.id);
    }
    if (viewMode !== "split" || syncingScroll.current || !previewScrollRef.current) return;
    syncingScroll.current = true;
    const el = previewScrollRef.current, max = el.scrollHeight - el.clientHeight;
    if (max > 0) el.scrollTop = ratio * max;
    requestAnimationFrame(() => { syncingScroll.current = false; });
  }, [viewMode, headings]);

  const handlePreviewScroll = useCallback(() => {
    const c = previewScrollRef.current;
    if (!c || syncingScroll.current) return;
    setScrolledPastTitle(c.scrollTop > 40);
    syncingScroll.current = true;
    const max = c.scrollHeight - c.clientHeight;
    if (max > 0) editorRef.current?.scrollToRatio(c.scrollTop / max);
    requestAnimationFrame(() => { syncingScroll.current = false; });
  }, []);

  const jumpToHeading = useCallback((h: HeadingItem) => {
    setActiveHeadingId(h.id);
    editorRef.current?.scrollToLine(h.line);
    if (viewMode === "split" && previewScrollRef.current) {
      previewScrollRef.current.querySelector<HTMLElement>(`#${CSS.escape(h.id)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [viewMode]);

  const activeFont = settings?.editorFont ?? "sans", activeFontSize = settings?.fontSize ?? 15.5;
  const activeLineHeight = settings?.lineHeight === "compact" ? 1.62 : settings?.lineHeight === "relaxed" ? 2.02 : 1.82;
  const activeMaxWidth = settings?.pageWidth === "comfortable" ? "760px" : settings?.pageWidth === "full" ? "100%" : "920px";
  const focusActive = focusParagraph || typewriter;

  return (
    <I18nContext.Provider value={{ locale, t }}>
      <div onMouseMove={() => { if (isTyping) setIsTyping(false); }} className="mdown-app-shell flex h-screen w-screen overflow-hidden bg-background text-foreground">
        {!sidebarHidden && (
          <Sidebar
            folders={workspace.folders} notes={workspace.notes} sortOrders={workspace.sortOrders}
            selectedNotePath={selectedNote?.path ?? null} activeFolderPath={activeFolderPath}
            onSelectFolder={setActiveFolderPath} onSelectNote={handleSelectNote}
            onFocusEditor={() => setTimeout(() => editorRef.current?.focus(), 20)}
            onCreateNote={handleCreateNote} onWorkspaceSync={syncWorkspace} onCollapseSidebar={() => setSidebarHidden(true)}
            onOpenSettings={() => setSettingsOpen(true)} onError={(m) => notify(m, true)}
          />
        )}
        <main className="relative flex min-w-0 flex-1 flex-col bg-card">
          <header
            onMouseEnter={() => setHeaderHovered(true)} onMouseLeave={() => setHeaderHovered(false)}
            className={cn(
              "app-drag flex h-[42px] shrink-0 items-center justify-between px-4 transition-all duration-150",
              sidebarHidden && "pl-20",
              scrolledPastTitle && "border-b border-border/35",
              isTyping && !headerHovered && !exportMenuOpen && !focusMenuOpen ? "opacity-0" : headerHovered || exportMenuOpen || focusMenuOpen ? "opacity-100" : "opacity-80"
            )}
          >
            <div className="app-no-drag flex min-w-0 items-center gap-2">
              {sidebarHidden && (
                <button type="button" onClick={() => setSidebarHidden(false)} title={t.showSidebar} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground/70 hover:bg-accent hover:text-foreground cursor-pointer">
                  <IconSidebar />
                </button>
              )}
              {selectedNote && (
                <div className={cn("flex min-w-0 items-center gap-2 transition-opacity", scrolledPastTitle || saveState !== "saved" || sidebarHidden ? "opacity-100" : "opacity-0")}>
                  <span className="truncate text-[12.5px] font-medium text-muted-foreground/80">{selectedNote.title}</span>
                  {saveState !== "saved" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                </div>
              )}
            </div>

            {selectedNote && (
              <div className="app-no-drag flex items-center gap-1">
                {/* Typora Focus & Typewriter Writing Aids */}
                <div ref={focusMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setFocusMenuOpen((v) => !v)}
                    title={t.focusTip}
                    className={cn(
                      "inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors cursor-pointer",
                      focusActive ? "bg-primary/12 text-primary" : focusMenuOpen ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <IconFocus className="h-3.5 w-3.5" />
                    <span>{t.focus}</span>
                  </button>
                  {focusMenuOpen && (
                    <div className="md-modal-in absolute right-0 top-[31px] z-50 w-56 rounded-xl border border-border/85 bg-popover/95 p-1.5 text-[12.5px] text-popover-foreground shadow-lg backdrop-blur-md space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setFocusParagraph((v) => !v)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-accent cursor-pointer"
                      >
                        <div>
                          <div className="font-medium text-foreground">{t.focusParagraph}</div>
                          <div className="text-[10.5px] text-muted-foreground/75">{t.focusParagraphSub}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono text-muted-foreground/65">⌘⇧F</span>
                          <span className={cn("flex h-4 w-4 items-center justify-center rounded", focusParagraph ? "text-primary" : "opacity-0")}><IconCheck className="h-3.5 w-3.5" /></span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTypewriter((v) => !v)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-accent cursor-pointer"
                      >
                        <div>
                          <div className="font-medium text-foreground">{t.typewriterMode}</div>
                          <div className="text-[10.5px] text-muted-foreground/75">{t.typewriterModeSub}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono text-muted-foreground/65">⌘⇧T</span>
                          <span className={cn("flex h-4 w-4 items-center justify-center rounded", typewriter ? "text-primary" : "opacity-0")}><IconCheck className="h-3.5 w-3.5" /></span>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === "split" ? "live" : "split"))}
                  title={t.splitTip}
                  className={cn(
                    "inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors cursor-pointer",
                    viewMode === "split" ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  <IconSplit className="h-3.5 w-3.5" />
                  <span>{t.split}</span>
                </button>

                {/* Contextual PPT button: shown ONLY on true slide-deck Markdown files */}
                {selectedNote.hasPPT && (
                  <button
                    type="button"
                    onClick={() => setPptOpen(true)}
                    title={t.pptTip}
                    className="inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                  >
                    <IconPlay className="h-3 w-3" />
                    <span>{t.ppt}</span>
                  </button>
                )}

                <div ref={exportMenuRef} className="relative">
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => setExportMenuOpen((v) => !v)}
                    title={t.exportTip}
                    className={cn(
                      "inline-flex h-[27px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50",
                      exportMenuOpen ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    {exportingPdf ? <IconSpinner className="h-3.5 w-3.5 text-primary" /> : <IconExport className="h-3.5 w-3.5" />}
                    <span>{t.export}</span>
                  </button>
                  {exportMenuOpen && (
                    <div className="md-modal-in absolute right-0 top-[31px] z-50 w-44 rounded-lg border border-border/85 bg-popover/95 p-1 text-[12.5px] text-popover-foreground shadow-lg backdrop-blur-md">
                      <button type="button" onClick={handleExportPDF} className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left hover:bg-accent cursor-pointer">
                        <span>{t.exportPdf}</span>
                        <span className="text-[10.5px] text-muted-foreground/70">⌘P</span>
                      </button>
                      <button type="button" onClick={handleExportHTML} className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left hover:bg-accent cursor-pointer">
                        <span>{t.exportHtml}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </header>

          {selectedNote ? (
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              <div className={cn("h-full min-w-0 flex-1 overflow-hidden bg-card", viewMode === "split" && "border-r border-border/45")}>
                <MarkdownEditor
                  ref={editorRef}
                  value={content}
                  onChange={handleContentChange}
                  onUploadBlob={handleUploadBlob}
                  onPickUpload={handlePickUpload}
                  uploading={uploading}
                  onScrollRatio={handleEditorScroll}
                  livePreview={viewMode === "live"}
                  focusParagraph={focusParagraph}
                  typewriter={typewriter}
                  noteDir={noteDir}
                  mediaBaseUrl={workspace.mediaBaseUrl}
                  isDark={isDark}
                  showLineNumbers={(settings?.lineNumbers ?? false) || viewMode === "source"}
                  spellcheck={settings?.spellcheck ?? false}
                  fontSize={activeFontSize}
                  lineHeight={activeLineHeight}
                  maxWidth={activeMaxWidth}
                  editorFont={activeFont}
                  centered={viewMode !== "split"}
                  onTypingActivity={() => { setIsTyping(true); if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current); typingTimerRef.current = window.setTimeout(() => setIsTyping(false), 2200); }}
                />
              </div>

              {viewMode === "split" && (
                <div className="h-full min-w-0 flex-1 overflow-hidden bg-card">
                  <MarkdownPreview
                    markdown={content}
                    noteDir={noteDir}
                    mediaBaseUrl={workspace.mediaBaseUrl}
                    isDark={isDark}
                    fontSize={activeFontSize}
                    lineHeight={activeLineHeight}
                    maxWidth={activeMaxWidth}
                    editorFont={activeFont}
                    onToggleTask={(idx) => { const next = toggleTaskAtIndex(content, idx); if (next !== content) handleContentChange(next); }}
                    scrollRef={previewScrollRef}
                    onScroll={handlePreviewScroll}
                  />
                </div>
              )}

              <FloatingTOC headings={headings} activeId={activeHeadingId} onSelect={jumpToHeading} />

              {/* Typora-style quiet bottom-right footer: word count + Source Code Mode (⌘/) toggle */}
              <div className={cn("absolute bottom-2.5 right-4 z-20 flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] text-muted-foreground/45 hover:bg-secondary/75 hover:text-foreground transition-all", isTyping && "opacity-0 pointer-events-none")}>
                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === "source" ? "live" : "source"))}
                  title={t.sourceModeTip}
                  className={cn(
                    "inline-flex h-5 w-5 items-center justify-center rounded transition-colors cursor-pointer",
                    viewMode === "source" ? "bg-primary/15 text-primary" : "hover:bg-accent hover:text-foreground"
                  )}
                >
                  <IconCode className="h-3.5 w-3.5" />
                </button>
                <span className="tabular-nums select-none">{t.wordCount(selectedNote.wordCount)}</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <MDownLogo size={52} />
              <p className="text-xs text-muted-foreground/75">{t.emptyState}</p>
            </div>
          )}
        </main>

        <PPTMode open={pptOpen} title={selectedNote?.title ?? t.presentation} markdown={content} noteDir={noteDir} mediaBaseUrl={workspace.mediaBaseUrl} isDark={isDark} onClose={() => setPptOpen(false)} />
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
    </I18nContext.Provider>
  );
}
