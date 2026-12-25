import React, { useEffect, useState } from "react";
import type { AppSettings, FolderNode, S3Config } from "../mygo";
import { SettingsService, UploadService } from "../mygo";
import { cn } from "../lib/utils";
import { MDownLogo } from "./Overlays";
import {
  IconCheck, IconClose, IconCommand, IconExternal, IconEye, IconEyeOff, IconFolder, IconFolderPlus,
  IconMinus, IconMonitor, IconMoon, IconPalette, IconPlus, IconSliders, IconSpinner, IconSun,
  IconTrash, IconType, IconUpload,
} from "../icons";

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  folders: FolderNode[];
  onUpdate: (next: AppSettings) => void;
  onAddFolder: () => void;
  onRemoveFolder: (path: string) => void;
  onRevealFolder: (path: string) => void;
  onClose: () => void;
}

type SectionId = "general" | "appearance" | "editor" | "uploads" | "shortcuts";

const NAV_ITEMS: { id: SectionId; label: string; sub: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: "general", label: "General", sub: "Workspace, Finder QuickLook, and file associations", Icon: IconSliders },
  { id: "appearance", label: "Appearance", sub: "Mode, color palette, and reading canvas width", Icon: IconPalette },
  { id: "editor", label: "Editor & Reading", sub: "Typography, reading behavior, and writing aids", Icon: IconType },
  { id: "uploads", label: "Media & Cloud", sub: "Local assets folder and cloud image/video hosts", Icon: IconUpload },
  { id: "shortcuts", label: "Shortcuts", sub: "Keyboard navigation and configuration management", Icon: IconCommand },
];

const PROVIDERS = [
  { id: "local", label: "Local", desc: "Saves attachments into a relative folder next to the active Markdown file." },
  { id: "upic", label: "uPic", desc: "Uploads through the macOS uPic command-line binary." },
  { id: "picgo", label: "PicGo", desc: "Uploads through PicGo's local HTTP server endpoint." },
  { id: "bitiful", label: "Bitiful", desc: "Uploads directly to Bitiful S3-compatible object storage." },
  { id: "r2", label: "Cloudflare R2", desc: "Uploads directly to Cloudflare R2 via AWS Signature v4." },
  { id: "s3", label: "AWS S3", desc: "Uploads to Amazon S3 or any S3-compatible bucket (MinIO, OSS, COS)." },
] as const;

const COLOR_THEMES = [
  { id: "tangerine", label: "Tangerine", sub: "Warm vermilion", accent: "#e56829", paper: "#fcfcfd", rail: "#f1f2f5" },
  { id: "ink", label: "Miaoyan Ink", sub: "Monochrome paper", accent: "#272a34", paper: "#fdfcf9", rail: "#f2f0ea" },
  { id: "jade", label: "Celadon Jade", sub: "Calm sage green", accent: "#178265", paper: "#fbfdfc", rail: "#eef4f1" },
  { id: "ocean", label: "Nordic Ocean", sub: "Crisp cobalt blue", accent: "#2563eb", paper: "#fbfcfe", rail: "#eef2f8" },
  { id: "amethyst", label: "Amethyst", sub: "Soft iris violet", accent: "#743ee4", paper: "#fcfbfe", rail: "#f2eff8" },
  { id: "rose", label: "Camellia", sub: "Warm crimson rose", accent: "#d93559", paper: "#fefbfc", rail: "#f7eff1" },
] as const;

const SHORTCUTS: { group: string; items: [string, string][] }[] = [
  {
    group: "Reading & Writing",
    items: [
      ["Click text in Read mode", "Switch to Write mode"],
      ["Return to Read mode", "Esc  or  ⌘ E"],
      ["Toggle Split view", "⌘ 2"],
      ["Insert media or block", "/  on empty line"],
      ["Bold / Italic / Link", "⌘ B  ·  ⌘ I  ·  ⌘ K"],
      ["Save immediately", "⌘ S"],
    ],
  },
  {
    group: "Navigation & Presentation",
    items: [
      ["New note", "⌘ N"],
      ["Rename selected file", "F2"],
      ["Toggle sidebar (Focus)", "⌘ \\"],
      ["Present PPT slides", "⌘ ⇧ P"],
      ["Export as PDF", "⌘ P"],
      ["Open Settings", "⌘ ,"],
    ],
  },
];

function shortHome(p: string): string {
  return p.replace(/^\/Users\/[^/]+/, "~");
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open, settings, folders, onUpdate, onAddFolder, onRemoveFolder, onRevealFolder, onClose,
}) => {
  const [section, setSection] = useState<SectionId>("general");
  const [isDefaultApp, setIsDefaultApp] = useState(false);
  const [settingDefault, setSettingDefault] = useState(false);
  const [qlEnabled, setQlEnabled] = useState(false);
  const [enablingQl, setEnablingQl] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showSecret, setShowSecret] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTestResult(null);
    SettingsService.isDefaultMarkdownApp().then(setIsDefaultApp).catch(() => {});
    SettingsService.isFinderQuickLookEnabled().then(setQlEnabled).catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const patch = (partial: Partial<AppSettings>) => onUpdate({ ...settings, ...partial });
  const updateS3 = (key: "bitiful" | "r2" | "s3", field: keyof S3Config, value: string | boolean) =>
    onUpdate({ ...settings, upload: { ...settings.upload, [key]: { ...settings.upload[key], [field]: value } } });

  const activeNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0]!;
  const activeProvider = PROVIDERS.find((p) => p.id === settings.upload.provider) ?? PROVIDERS[0];

  const renderS3 = (key: "bitiful" | "r2" | "s3", domainHint: string) => {
    const cfg = settings.upload[key];
    return (
      <>
        <CardRow label="Endpoint URL"><Input value={cfg.endpoint} onChange={(v) => updateS3(key, "endpoint", v)} placeholder="https://..." /></CardRow>
        <CardRow label="Bucket & Region">
          <div className="flex w-full max-w-[290px] gap-2">
            <Input value={cfg.bucket} onChange={(v) => updateS3(key, "bucket", v)} placeholder="bucket-name" />
            <Input value={cfg.region} onChange={(v) => updateS3(key, "region", v)} placeholder={key === "r2" ? "auto" : "us-east-1"} className="w-24 shrink-0" />
          </div>
        </CardRow>
        <CardRow label="Access Key"><Input value={cfg.accessKey} onChange={(v) => updateS3(key, "accessKey", v)} placeholder="AKIA..." /></CardRow>
        <CardRow label="Secret Key">
          <div className="relative w-full max-w-[290px]">
            <Input type={showSecret ? "text" : "password"} value={cfg.secretKey} onChange={(v) => updateS3(key, "secretKey", v)} placeholder="••••••••••••" className="pr-7" />
            <button type="button" onClick={() => setShowSecret((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer">
              {showSecret ? <IconEyeOff className="h-3.5 w-3.5" /> : <IconEye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </CardRow>
        <CardRow label="CDN Domain & Prefix" hint="Optional public domain and key folder.">
          <div className="flex w-full max-w-[290px] gap-2">
            <Input value={cfg.customDomain} onChange={(v) => updateS3(key, "customDomain", v)} placeholder={domainHint} />
            <Input value={cfg.pathPrefix} onChange={(v) => updateS3(key, "pathPrefix", v)} placeholder="mdown/" className="w-24 shrink-0" />
          </div>
        </CardRow>
        <CardRow label="Path-style addressing" hint="Required by Cloudflare R2 and MinIO.">
          <Switch checked={cfg.forcePathStyle} onChange={(v) => updateS3(key, "forcePathStyle", v)} />
        </CardRow>
      </>
    );
  };

  const previewFont = settings.editorFont === "serif" ? "var(--font-serif)" : settings.editorFont === "mono" ? "var(--font-mono)" : "var(--font-sans)";
  const previewLh = settings.lineHeight === "compact" ? 1.62 : settings.lineHeight === "relaxed" ? 2.02 : 1.82;

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-black/32 dark:bg-black/55 backdrop-blur-xs p-5 select-none">
      <div onClick={(e) => e.stopPropagation()} className="md-modal-in flex h-[540px] max-h-[88vh] w-full max-w-[720px] overflow-hidden rounded-2xl border border-border/85 bg-card shadow-2xl">
        {/* Left Navigation Rail */}
        <aside className="flex w-[192px] shrink-0 flex-col justify-between border-r border-sidebar-border/75 bg-sidebar p-2.5">
          <div>
            <div className="flex items-center gap-2.5 px-2.5 pb-3.5 pt-1.5">
              <MDownLogo size={24} className="shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold leading-tight text-foreground">MDown</div>
                <div className="text-[10.5px] text-muted-foreground/70">Settings</div>
              </div>
            </div>
            <nav className="space-y-0.5">
              {NAV_ITEMS.map(({ id, label, Icon }) => {
                const active = section === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSection(id)}
                    className={cn(
                      "flex h-[32px] w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors cursor-pointer",
                      active ? "bg-card text-foreground font-medium shadow-2xs dark:bg-white/[0.09]" : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                    )}
                  >
                    <Icon className={cn("h-[15px] w-[15px] shrink-0", active ? "text-primary" : "text-muted-foreground/75")} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="px-2.5 pb-1 text-[10.5px] text-muted-foreground/55">
            <div>Version 0.1.0</div>
            <div className="font-mono text-[10px] opacity-75">com.chiloh.mdown</div>
          </div>
        </aside>

        {/* Right Detail Pane */}
        <div className="flex min-w-0 flex-1 flex-col bg-card">
          <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border/50 px-6">
            <div>
              <h2 className="text-[14px] font-semibold leading-tight text-foreground">{activeNav.label}</h2>
              <p className="text-[11px] text-muted-foreground/75">{activeNav.sub}</p>
            </div>
            <button type="button" onClick={onClose} title="Close (Esc)" className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer">
              <IconClose className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {section === "general" && (
              <>
                <SectionGroup title="macOS Integration">
                  <CardRow label="Finder QuickLook" hint="Press Spacebar on any .md file in Finder to preview rendered Markdown.">
                    {qlEnabled ? (
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                        <IconCheck className="h-3.5 w-3.5" /><span>Active</span>
                      </span>
                    ) : (
                      <button type="button" disabled={enablingQl} onClick={async () => { setEnablingQl(true); try { setQlEnabled(await SettingsService.enableFinderQuickLook()); } finally { setEnablingQl(false); } }} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50">
                        {enablingQl && <IconSpinner className="h-3 w-3" />}<span>Enable</span>
                      </button>
                    )}
                  </CardRow>
                  <CardRow label="Default Markdown app" hint="Use MDown icon and open .md, .markdown, and .mdx files from Finder.">
                    {isDefaultApp ? (
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                        <IconCheck className="h-3.5 w-3.5" /><span>Default</span>
                      </span>
                    ) : (
                      <button type="button" disabled={settingDefault} onClick={async () => { setSettingDefault(true); try { setIsDefaultApp(await SettingsService.setDefaultMarkdownApp()); } finally { setSettingDefault(false); } }} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50">
                        {settingDefault && <IconSpinner className="h-3 w-3" />}<span>Set as default</span>
                      </button>
                    )}
                  </CardRow>
                </SectionGroup>

                <SectionGroup
                  title="Workspace Folders"
                  action={
                    <button type="button" onClick={onAddFolder} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-primary hover:bg-primary/10 cursor-pointer">
                      <IconFolderPlus className="h-3.5 w-3.5" /><span>Add folder…</span>
                    </button>
                  }
                >
                  {folders.length === 0 ? (
                    <div className="py-4 text-center text-xs text-muted-foreground/70">No local folders mounted yet.</div>
                  ) : (
                    folders.map((f) => (
                      <div key={f.path} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <IconFolder className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[12.5px] font-medium text-foreground">{f.name}</span>
                              <span className="rounded-full bg-secondary px-1.5 py-0.2 text-[10.5px] tabular-nums text-muted-foreground">{f.noteCount}</span>
                            </div>
                            <div className="truncate font-mono text-[11px] text-muted-foreground/65">{shortHome(f.path)}</div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button type="button" onClick={() => onRevealFolder(f.path)} title="Reveal in Finder" className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"><IconExternal className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => onRemoveFolder(f.path)} title="Remove from workspace" className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"><IconTrash className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    ))
                  )}
                </SectionGroup>

                <SectionGroup title="Saving">
                  <CardRow label="Autosave" hint="Automatically write edits to disk 700 ms after typing pauses.">
                    <Switch checked={settings.autoSave} onChange={(v) => patch({ autoSave: v })} />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "appearance" && (
              <>
                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">Appearance Mode</div>
                  <div className="grid grid-cols-3 gap-3">
                    {([
                      { id: "light", label: "Light", Icon: IconSun, previewBg: "bg-[#f4f5f7]", previewCard: "bg-white border-black/10", line: "bg-black/20" },
                      { id: "dark", label: "Dark", Icon: IconMoon, previewBg: "bg-[#191b23]", previewCard: "bg-[#232632] border-white/10", line: "bg-white/25" },
                      { id: "system", label: "Auto (System)", Icon: IconMonitor, previewBg: "bg-gradient-to-r from-[#f4f5f7] from-50% to-[#191b23] to-50%", previewCard: "bg-gradient-to-r from-white from-50% to-[#232632] to-50% border-black/15", line: "bg-primary/60" },
                    ] as const).map(({ id, label, Icon, previewBg, previewCard, line }) => {
                      const active = settings.theme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => patch({ theme: id })}
                          className={cn(
                            "flex flex-col overflow-hidden rounded-xl border p-2 text-left transition-all cursor-pointer",
                            active ? "border-primary bg-primary/6 ring-1 ring-primary/25" : "border-border/75 bg-secondary/25 hover:bg-secondary/55"
                          )}
                        >
                          <div className={cn("mb-2 flex h-12 w-full items-end justify-center overflow-hidden rounded-lg p-2", previewBg)}>
                            <div className={cn("h-9 w-4/5 rounded-t-md border p-1.5 space-y-1", previewCard)}>
                              <div className={cn("h-1 w-1/2 rounded-full", line)} />
                              <div className={cn("h-1 w-3/4 rounded-full opacity-60", line)} />
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 px-0.5 text-xs font-medium text-foreground">
                            <Icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "text-muted-foreground")} />
                            <span>{label}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">Color Theme</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {COLOR_THEMES.map((t) => {
                      const active = (settings.colorTheme || "tangerine") === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => patch({ colorTheme: t.id })}
                          className={cn(
                            "flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer",
                            active ? "border-primary bg-primary/7 ring-1 ring-primary/25" : "border-border/70 bg-secondary/25 hover:bg-secondary/55"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-black/10 shadow-2xs" style={{ backgroundColor: t.rail }}>
                              <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: t.accent }} />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[12.5px] font-medium text-foreground">{t.label}</div>
                              <div className="truncate text-[10.5px] text-muted-foreground/75">{t.sub}</div>
                            </div>
                          </div>
                          {active && <IconCheck className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SectionGroup title="Layout">
                  <CardRow label="Page width" hint="Controls reading & writing column measure (tables always fit inside).">
                    <Segmented
                      value={settings.pageWidth || "wide"}
                      onChange={(v) => patch({ pageWidth: v })}
                      options={[
                        { id: "comfortable", label: "Book" },
                        { id: "wide", label: "Wide" },
                        { id: "full", label: "Full" },
                      ]}
                    />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "editor" && (
              <>
                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">Typeface</div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { id: "sans", label: "Sans", sub: "SF Pro · PingFang", font: "var(--font-sans)" },
                      { id: "serif", label: "Serif", sub: "WenKai · Songti", font: "var(--font-serif)" },
                      { id: "mono", label: "Mono", sub: "JetBrains Mono", font: "var(--font-mono)" },
                    ].map((f) => {
                      const active = settings.editorFont === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => patch({ editorFont: f.id })}
                          className={cn(
                            "flex flex-col items-start rounded-xl border p-3 text-left transition-all cursor-pointer",
                            active ? "border-primary bg-primary/7 ring-1 ring-primary/25" : "border-border/75 bg-secondary/25 hover:bg-secondary/55"
                          )}
                        >
                          <span style={{ fontFamily: f.font }} className="text-lg font-semibold leading-none text-foreground">Ag 格物</span>
                          <span className="mt-2 text-xs font-medium text-foreground">{f.label}</span>
                          <span className="text-[10.5px] text-muted-foreground/75">{f.sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SectionGroup title="Sizing & Rhythm">
                  <CardRow label="Font size" hint="Base font size for both reading and writing.">
                    <div className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background/70 p-0.5">
                      <button type="button" onClick={() => patch({ fontSize: Math.max(12, settings.fontSize - 1) })} disabled={settings.fontSize <= 12} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-35 cursor-pointer"><IconMinus className="h-3 w-3" /></button>
                      <span className="w-12 text-center font-mono text-xs font-medium tabular-nums text-foreground">{settings.fontSize} px</span>
                      <button type="button" onClick={() => patch({ fontSize: Math.min(22, settings.fontSize + 1) })} disabled={settings.fontSize >= 22} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-35 cursor-pointer"><IconPlus className="h-3 w-3" /></button>
                    </div>
                  </CardRow>
                  <CardRow label="Line spacing" hint="Vertical breathing room between lines of text.">
                    <Segmented
                      value={settings.lineHeight || "normal"}
                      onChange={(v) => patch({ lineHeight: v })}
                      options={[
                        { id: "compact", label: "Compact" },
                        { id: "normal", label: "Balanced" },
                        { id: "relaxed", label: "Relaxed" },
                      ]}
                    />
                  </CardRow>
                </SectionGroup>

                <div className="rounded-xl border border-border/65 bg-background/50 px-4 py-3">
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/60">Live Preview</div>
                  <p style={{ fontFamily: previewFont, fontSize: `${settings.fontSize}px`, lineHeight: previewLh }} className="text-foreground">
                    Plain Markdown files on disk. Click to write, press <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[0.86em] text-primary">Esc</code> to read. 春水碧于天，画船听雨眠。
                  </p>
                </div>

                <SectionGroup title="Behavior">
                  <CardRow label="When opening a note" hint="Read mode switches to Write mode when you click the text.">
                    <Segmented
                      value={settings.defaultView || "preview"}
                      onChange={(v) => patch({ defaultView: v })}
                      options={[
                        { id: "preview", label: "Read" },
                        { id: "edit", label: "Write" },
                        { id: "split", label: "Split" },
                      ]}
                    />
                  </CardRow>
                  <CardRow label="Line numbers" hint="Display line numbers in the editor gutter.">
                    <Switch checked={settings.lineNumbers} onChange={(v) => patch({ lineNumbers: v })} />
                  </CardRow>
                  <CardRow label="Spellcheck" hint="Highlight spelling mistakes while editing.">
                    <Switch checked={settings.spellcheck} onChange={(v) => patch({ spellcheck: v })} />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "uploads" && (
              <>
                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">Storage Provider</div>
                  <div className="grid grid-cols-6 rounded-xl bg-secondary/70 p-1 border border-border/60">
                    {PROVIDERS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => { onUpdate({ ...settings, upload: { ...settings.upload, provider: p.id } }); setTestResult(null); }}
                        className={cn(
                          "h-[28px] rounded-lg text-[11.5px] font-medium transition-all cursor-pointer",
                          settings.upload.provider === p.id ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {p.label.replace("Cloudflare ", "").replace("AWS ", "")}
                      </button>
                    ))}
                  </div>
                  <p className="px-1 text-[11px] text-muted-foreground/80">{activeProvider.desc}</p>
                </div>

                <SectionGroup title={`${activeProvider.label} Configuration`}>
                  {settings.upload.provider === "local" && (
                    <CardRow label="Assets directory" hint="Relative folder created beside the active Markdown file.">
                      <Input value={settings.upload.assetsDir} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, assetsDir: v } })} placeholder="assets" className="max-w-[180px]" />
                    </CardRow>
                  )}
                  {settings.upload.provider === "picgo" && (
                    <CardRow label="Upload endpoint" hint="Default PicGo Server endpoint is port 36677.">
                      <Input value={settings.upload.picgoUrl} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, picgoUrl: v } })} placeholder="http://127.0.0.1:36677/upload" className="max-w-[260px]" />
                    </CardRow>
                  )}
                  {settings.upload.provider === "upic" && (
                    <CardRow label="Executable path" hint="Path to the uPic CLI inside uPic.app.">
                      <Input value={settings.upload.upicPath} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, upicPath: v } })} placeholder="/Applications/uPic.app/Contents/MacOS/uPic" className="max-w-[290px]" />
                    </CardRow>
                  )}
                  {settings.upload.provider === "bitiful" && renderS3("bitiful", "https://bucket.bitiful.net")}
                  {settings.upload.provider === "r2" && renderS3("r2", "https://pub-xxxx.r2.dev")}
                  {settings.upload.provider === "s3" && renderS3("s3", "https://cdn.example.com")}
                </SectionGroup>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={testing}
                    onClick={async () => { setTesting(true); setTestResult(null); try { setTestResult({ ok: true, msg: await UploadService.testUploadConnection(settings.upload) }); } catch (e) { setTestResult({ ok: false, msg: String(e) }); } finally { setTesting(false); } }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/85 bg-secondary/45 px-3.5 text-xs font-medium text-foreground hover:bg-accent cursor-pointer disabled:opacity-50"
                  >
                    {testing && <IconSpinner className="h-3.5 w-3.5 text-primary" />}<span>Verify connection</span>
                  </button>
                  {testResult && (
                    <span className={cn("truncate rounded-md px-2.5 py-1 text-xs font-medium", testResult.ok ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-destructive/10 text-destructive")}>
                      {testResult.msg}
                    </span>
                  )}
                </div>
              </>
            )}

            {section === "shortcuts" && (
              <>
                {SHORTCUTS.map((grp) => (
                  <SectionGroup key={grp.group} title={grp.group}>
                    {grp.items.map(([label, keys]) => (
                      <div key={label} className="flex items-center justify-between py-2 text-[12.5px]">
                        <span className="text-foreground/90">{label}</span>
                        <kbd className="rounded-md border border-border/80 bg-background/80 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{keys}</kbd>
                      </div>
                    ))}
                  </SectionGroup>
                ))}

                <SectionGroup title="Configuration File">
                  <CardRow label="Preferences JSON" hint="Stored locally in Application Support.">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => SettingsService.revealSettingsFile().catch(() => {})} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-foreground hover:bg-accent cursor-pointer">
                        <IconExternal className="h-3 w-3" /><span>Reveal file</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => { const fresh = await SettingsService.resetSettings(); onUpdate(fresh); }}
                        className="inline-flex h-7 items-center rounded-md border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        Reset defaults
                      </button>
                    </div>
                  </CardRow>
                </SectionGroup>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const SectionGroup: React.FC<{ title: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, action, children }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between px-0.5">
      <span className="text-[11.5px] font-medium text-muted-foreground">{title}</span>
      {action}
    </div>
    <div className="divide-y divide-border/45 rounded-xl border border-border/65 bg-secondary/25 dark:bg-white/[0.025] px-3.5">
      {children}
    </div>
  </div>
);

const CardRow: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <div className="flex items-center justify-between gap-4 py-2.5">
    <div className="min-w-0 max-w-[235px]">
      <div className="text-[12.5px] font-medium text-foreground">{label}</div>
      {hint && <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground/75">{hint}</div>}
    </div>
    <div className="flex min-w-0 flex-1 justify-end">{children}</div>
  </div>
);

const Input: React.FC<{ value: string; onChange: (v: string) => void; placeholder?: string; type?: string; className?: string }> = ({ value, onChange, placeholder, type = "text", className }) => (
  <input
    type={type}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    className={cn("h-[28px] w-full max-w-[290px] rounded-md border border-border/80 bg-background/75 px-2.5 text-xs text-foreground placeholder:text-muted-foreground/55 focus:border-primary/65 focus:bg-card focus:outline-none focus:ring-1 focus:ring-primary/25 select-text", className)}
  />
);

const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({ checked, onChange }) => (
  <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={cn("relative inline-flex h-[20px] w-[34px] shrink-0 items-center rounded-full transition-colors cursor-pointer", checked ? "bg-primary" : "bg-border")}>
    <span className={cn("inline-block h-[16px] w-[16px] rounded-full bg-white shadow-xs transition-transform duration-150", checked ? "translate-x-[16px]" : "translate-x-[2px]")} />
  </button>
);

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-lg border border-border/75 bg-background/70 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn(
            "h-6 rounded-md px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer",
            value === o.id ? "bg-card text-foreground shadow-2xs dark:bg-white/[0.12]" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
