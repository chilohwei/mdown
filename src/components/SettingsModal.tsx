import React, { useEffect, useState } from "react";
import type { AppSettings, FolderNode, S3Config } from "../mygo";
import { SettingsService, UploadService } from "../mygo";
import { LANGUAGE_OPTIONS, useI18n } from "../lib/i18n";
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

function shortHome(p: string): string {
  return p.replace(/^\/Users\/[^/]+/, "~");
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open, settings, folders, onUpdate, onAddFolder, onRemoveFolder, onRevealFolder, onClose,
}) => {
  const { t } = useI18n();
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

  const navItems: { id: SectionId; label: string; sub: string; Icon: React.FC<{ className?: string }> }[] = [
    { id: "general", label: t.navGeneral, sub: t.navGeneralSub, Icon: IconSliders },
    { id: "appearance", label: t.navAppearance, sub: t.navAppearanceSub, Icon: IconPalette },
    { id: "editor", label: t.navEditor, sub: t.navEditorSub, Icon: IconType },
    { id: "uploads", label: t.navUploads, sub: t.navUploadsSub, Icon: IconUpload },
    { id: "shortcuts", label: t.navShortcuts, sub: t.navShortcutsSub, Icon: IconCommand },
  ];

  const providers = [
    { id: "local", label: "Local", desc: t.provLocalDesc },
    { id: "upic", label: "uPic", desc: t.provUpicDesc },
    { id: "picgo", label: "PicGo", desc: t.provPicgoDesc },
    { id: "bitiful", label: "Bitiful", desc: t.provBitifulDesc },
    { id: "r2", label: "Cloudflare R2", desc: t.provR2Desc },
    { id: "s3", label: "AWS S3", desc: t.provS3Desc },
  ] as const;

  const colorThemes = [
    { id: "tangerine", label: t.themeTangerine, sub: t.themeTangerineSub, accent: "#e56829", rail: "#f1f2f5" },
    { id: "ink", label: t.themeInk, sub: t.themeInkSub, accent: "#272a34", rail: "#f2f0ea" },
    { id: "jade", label: t.themeJade, sub: t.themeJadeSub, accent: "#178265", rail: "#eef4f1" },
    { id: "ocean", label: t.themeOcean, sub: t.themeOceanSub, accent: "#2563eb", rail: "#eef2f8" },
    { id: "amethyst", label: t.themeAmethyst, sub: t.themeAmethystSub, accent: "#743ee4", rail: "#f2eff8" },
    { id: "rose", label: t.themeRose, sub: t.themeRoseSub, accent: "#d93559", rail: "#f7eff1" },
  ] as const;

  const shortcuts: { group: string; items: [string, string][] }[] = [
    {
      group: t.scGroupEdit,
      items: [
        [t.sourceMode, "⌘ /"],
        [t.focusParagraph, "⌘ ⇧ F  (F8)"],
        [t.typewriterMode, "⌘ ⇧ T  (F9)"],
        [t.scToggleSplit, "⌘ 2"],
        [t.scInsertBlock, t.scInsertBlockVal],
        [t.scInlineFmt, "⌘ B · ⌘ I · ⌘ K"],
        [t.scSaveNow, "⌘ S"],
      ],
    },
    {
      group: t.scGroupNav,
      items: [
        [t.scNewNote, "⌘ N"],
        [t.scRenameFile, "F2"],
        [t.scToggleSidebar, "⌘ \\"],
        [t.scPresentPpt, "⌘ ⇧ P"],
        [t.scExportPdf, "⌘ P"],
        [t.scOpenSettings, "⌘ ,"],
      ],
    },
  ];

  const patch = (partial: Partial<AppSettings>) => onUpdate({ ...settings, ...partial });
  const updateS3 = (key: "bitiful" | "r2" | "s3", field: keyof S3Config, value: string | boolean) =>
    onUpdate({ ...settings, upload: { ...settings.upload, [key]: { ...settings.upload[key], [field]: value } } });

  const activeNav = navItems.find((n) => n.id === section) ?? navItems[0]!;
  const activeProvider = providers.find((p) => p.id === settings.upload.provider) ?? providers[0];

  const renderS3 = (key: "bitiful" | "r2" | "s3", domainHint: string) => {
    const cfg = settings.upload[key];
    return (
      <>
        <CardRow label={t.rowEndpoint}><Input value={cfg.endpoint} onChange={(v) => updateS3(key, "endpoint", v)} placeholder="https://..." /></CardRow>
        <CardRow label={t.rowBucketRegion}>
          <div className="flex w-full max-w-[290px] gap-2">
            <Input value={cfg.bucket} onChange={(v) => updateS3(key, "bucket", v)} placeholder="bucket-name" />
            <Input value={cfg.region} onChange={(v) => updateS3(key, "region", v)} placeholder={key === "r2" ? "auto" : "us-east-1"} className="w-24 shrink-0" />
          </div>
        </CardRow>
        <CardRow label={t.rowAccessKey}><Input value={cfg.accessKey} onChange={(v) => updateS3(key, "accessKey", v)} placeholder="AKIA..." /></CardRow>
        <CardRow label={t.rowSecretKey}>
          <div className="relative w-full max-w-[290px]">
            <Input type={showSecret ? "text" : "password"} value={cfg.secretKey} onChange={(v) => updateS3(key, "secretKey", v)} placeholder="••••••••••••" className="pr-7" />
            <button type="button" onClick={() => setShowSecret((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer">
              {showSecret ? <IconEyeOff className="h-3.5 w-3.5" /> : <IconEye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </CardRow>
        <CardRow label={t.rowDomainPrefix} hint={t.rowDomainPrefixHint}>
          <div className="flex w-full max-w-[290px] gap-2">
            <Input value={cfg.customDomain} onChange={(v) => updateS3(key, "customDomain", v)} placeholder={domainHint} />
            <Input value={cfg.pathPrefix} onChange={(v) => updateS3(key, "pathPrefix", v)} placeholder="mdown/" className="w-24 shrink-0" />
          </div>
        </CardRow>
        <CardRow label={t.rowPathStyle} hint={t.rowPathStyleHint}>
          <Switch checked={cfg.forcePathStyle} onChange={(v) => updateS3(key, "forcePathStyle", v)} />
        </CardRow>
      </>
    );
  };

  const previewFont = settings.editorFont === "serif" ? "var(--font-serif)" : settings.editorFont === "mono" ? "var(--font-mono)" : "var(--font-sans)";
  const previewLh = settings.lineHeight === "compact" ? 1.62 : settings.lineHeight === "relaxed" ? 2.02 : 1.82;

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center bg-black/32 dark:bg-black/55 backdrop-blur-xs p-5 select-none">
      <div onClick={(e) => e.stopPropagation()} className="md-modal-in flex h-[550px] max-h-[88vh] w-full max-w-[730px] overflow-hidden rounded-2xl border border-border/85 bg-card shadow-2xl">
        <aside className="flex w-[194px] shrink-0 flex-col justify-between border-r border-sidebar-border/75 bg-sidebar p-2.5">
          <div>
            <div className="flex items-center gap-2.5 px-2.5 pb-3.5 pt-1.5">
              <MDownLogo size={24} className="shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold leading-tight text-foreground">MDown</div>
                <div className="text-[10.5px] text-muted-foreground/70">{t.settingsTitle}</div>
              </div>
            </div>
            <nav className="space-y-0.5">
              {navItems.map(({ id, label, Icon }) => {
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
            <div>{t.versionLabel}</div>
            <div className="font-mono text-[10px] opacity-75">com.chiloh.mdown</div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col bg-card">
          <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border/50 px-6">
            <div>
              <h2 className="text-[14px] font-semibold leading-tight text-foreground">{activeNav.label}</h2>
              <p className="text-[11px] text-muted-foreground/75">{activeNav.sub}</p>
            </div>
            <button type="button" onClick={onClose} title={t.closeTip} className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer">
              <IconClose className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {section === "general" && (
              <>
                <SectionGroup title={t.secLanguage}>
                  <CardRow label={t.rowLanguage} hint={t.rowLanguageHint}>
                    <select
                      value={settings.language || "system"}
                      onChange={(e) => patch({ language: e.target.value })}
                      className="h-[29px] min-w-[148px] rounded-lg border border-border/80 bg-background/80 px-2.5 text-xs font-medium text-foreground focus:border-primary/65 focus:outline-none focus:ring-1 focus:ring-primary/25 cursor-pointer"
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.id === "system" ? t.autoSystem : opt.label}
                        </option>
                      ))}
                    </select>
                  </CardRow>
                </SectionGroup>

                <SectionGroup title={t.secMacOS}>
                  <CardRow label={t.rowQuickLook} hint={t.rowQuickLookHint}>
                    {qlEnabled ? (
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                        <IconCheck className="h-3.5 w-3.5" /><span>{t.statusActive}</span>
                      </span>
                    ) : (
                      <button type="button" disabled={enablingQl} onClick={async () => { setEnablingQl(true); try { setQlEnabled(await SettingsService.enableFinderQuickLook()); } finally { setEnablingQl(false); } }} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50">
                        {enablingQl && <IconSpinner className="h-3 w-3" />}<span>{t.btnEnable}</span>
                      </button>
                    )}
                  </CardRow>
                  <CardRow label={t.rowDefaultApp} hint={t.rowDefaultAppHint}>
                    {isDefaultApp ? (
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                        <IconCheck className="h-3.5 w-3.5" /><span>{t.statusDefault}</span>
                      </span>
                    ) : (
                      <button type="button" disabled={settingDefault} onClick={async () => { setSettingDefault(true); try { setIsDefaultApp(await SettingsService.setDefaultMarkdownApp()); } finally { setSettingDefault(false); } }} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50">
                        {settingDefault && <IconSpinner className="h-3 w-3" />}<span>{t.btnSetDefault}</span>
                      </button>
                    )}
                  </CardRow>
                </SectionGroup>

                <SectionGroup
                  title={t.secFolders}
                  action={
                    <button type="button" onClick={onAddFolder} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-primary hover:bg-primary/10 cursor-pointer">
                      <IconFolderPlus className="h-3.5 w-3.5" /><span>{t.btnAddFolder}</span>
                    </button>
                  }
                >
                  {folders.length === 0 ? (
                    <div className="py-4 text-center text-xs text-muted-foreground/70">{t.noMountedFolders}</div>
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
                          <button type="button" onClick={() => onRevealFolder(f.path)} title={t.revealInFinder} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"><IconExternal className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => onRemoveFolder(f.path)} title={t.removeFromSidebar} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"><IconTrash className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    ))
                  )}
                </SectionGroup>

                <SectionGroup title={t.secSaving}>
                  <CardRow label={t.rowAutosave} hint={t.rowAutosaveHint}>
                    <Switch checked={settings.autoSave} onChange={(v) => patch({ autoSave: v })} />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "appearance" && (
              <>
                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">{t.secMode}</div>
                  <div className="grid grid-cols-3 gap-3">
                    {([
                      { id: "light", label: t.modeLight, Icon: IconSun, previewBg: "bg-[#f4f5f7]", previewCard: "bg-white border-black/10", line: "bg-black/20" },
                      { id: "dark", label: t.modeDark, Icon: IconMoon, previewBg: "bg-[#191b23]", previewCard: "bg-[#232632] border-white/10", line: "bg-white/25" },
                      { id: "system", label: t.modeSystem, Icon: IconMonitor, previewBg: "bg-gradient-to-r from-[#f4f5f7] from-50% to-[#191b23] to-50%", previewCard: "bg-gradient-to-r from-white from-50% to-[#232632] to-50% border-black/15", line: "bg-primary/60" },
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
                            <span className="truncate">{label}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">{t.secColorTheme}</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {colorThemes.map((ct) => {
                      const active = (settings.colorTheme || "tangerine") === ct.id;
                      return (
                        <button
                          key={ct.id}
                          type="button"
                          onClick={() => patch({ colorTheme: ct.id })}
                          className={cn(
                            "flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer",
                            active ? "border-primary bg-primary/7 ring-1 ring-primary/25" : "border-border/70 bg-secondary/25 hover:bg-secondary/55"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-black/10 shadow-2xs" style={{ backgroundColor: ct.rail }}>
                              <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: ct.accent }} />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[12.5px] font-medium text-foreground">{ct.label}</div>
                              <div className="truncate text-[10.5px] text-muted-foreground/75">{ct.sub}</div>
                            </div>
                          </div>
                          {active && <IconCheck className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SectionGroup title={t.secLayout}>
                  <CardRow label={t.rowPageWidth} hint={t.rowPageWidthHint}>
                    <Segmented
                      value={settings.pageWidth || "wide"}
                      onChange={(v) => patch({ pageWidth: v })}
                      options={[
                        { id: "comfortable", label: t.widthBook },
                        { id: "wide", label: t.widthWide },
                        { id: "full", label: t.widthFull },
                      ]}
                    />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "editor" && (
              <>
                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">{t.secTypeface}</div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { id: "sans", label: t.fontSans, sub: "SF Pro · PingFang", font: "var(--font-sans)" },
                      { id: "serif", label: t.fontSerif, sub: "WenKai · Songti", font: "var(--font-serif)" },
                      { id: "mono", label: t.fontMono, sub: "JetBrains Mono", font: "var(--font-mono)" },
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

                <SectionGroup title={t.secSizing}>
                  <CardRow label={t.rowFontSize} hint={t.rowFontSizeHint}>
                    <div className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background/70 p-0.5">
                      <button type="button" onClick={() => patch({ fontSize: Math.max(12, settings.fontSize - 1) })} disabled={settings.fontSize <= 12} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-35 cursor-pointer"><IconMinus className="h-3 w-3" /></button>
                      <span className="w-12 text-center font-mono text-xs font-medium tabular-nums text-foreground">{settings.fontSize} px</span>
                      <button type="button" onClick={() => patch({ fontSize: Math.min(22, settings.fontSize + 1) })} disabled={settings.fontSize >= 22} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-35 cursor-pointer"><IconPlus className="h-3 w-3" /></button>
                    </div>
                  </CardRow>
                  <CardRow label={t.rowLineSpacing} hint={t.rowLineSpacingHint}>
                    <Segmented
                      value={settings.lineHeight || "normal"}
                      onChange={(v) => patch({ lineHeight: v })}
                      options={[
                        { id: "compact", label: t.lhCompact },
                        { id: "normal", label: t.lhNormal },
                        { id: "relaxed", label: t.lhRelaxed },
                      ]}
                    />
                  </CardRow>
                </SectionGroup>

                <div className="rounded-xl border border-border/65 bg-background/50 px-4 py-3">
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/60">{t.livePreviewTitle}</div>
                  <p style={{ fontFamily: previewFont, fontSize: `${settings.fontSize}px`, lineHeight: previewLh }} className="text-foreground">
                    {t.livePreviewSample}
                  </p>
                </div>

                <SectionGroup title={t.secBehavior}>
                  <CardRow label={t.rowDefaultView} hint={t.rowDefaultViewHint}>
                    <Segmented
                      value={settings.defaultView === "edit" ? "source" : (settings.defaultView || "preview")}
                      onChange={(v) => patch({ defaultView: v === "source" ? "edit" : v })}
                      options={[
                        { id: "preview", label: t.liveMode },
                        { id: "source", label: t.viewWrite },
                        { id: "split", label: t.viewSplit },
                      ]}
                    />
                  </CardRow>
                  <CardRow label={t.rowLineNumbers} hint={t.rowLineNumbersHint}>
                    <Switch checked={settings.lineNumbers} onChange={(v) => patch({ lineNumbers: v })} />
                  </CardRow>
                  <CardRow label={t.rowSpellcheck} hint={t.rowSpellcheckHint}>
                    <Switch checked={settings.spellcheck} onChange={(v) => patch({ spellcheck: v })} />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "uploads" && (
              <>
                <div className="space-y-2">
                  <div className="px-0.5 text-[11.5px] font-medium text-muted-foreground">{t.secProvider}</div>
                  <div className="grid grid-cols-6 rounded-xl bg-secondary/70 p-1 border border-border/60">
                    {providers.map((p) => (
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

                <SectionGroup title={t.configTitle(activeProvider.label)}>
                  {settings.upload.provider === "local" && (
                    <CardRow label={t.rowAssetsDir} hint={t.rowAssetsDirHint}>
                      <Input value={settings.upload.assetsDir} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, assetsDir: v } })} placeholder="assets" className="max-w-[180px]" />
                    </CardRow>
                  )}
                  {settings.upload.provider === "picgo" && (
                    <CardRow label={t.rowPicgoUrl} hint={t.rowPicgoUrlHint}>
                      <Input value={settings.upload.picgoUrl} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, picgoUrl: v } })} placeholder="http://127.0.0.1:36677/upload" className="max-w-[260px]" />
                    </CardRow>
                  )}
                  {settings.upload.provider === "upic" && (
                    <CardRow label={t.rowUpicPath} hint={t.rowUpicPathHint}>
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
                    {testing && <IconSpinner className="h-3.5 w-3.5 text-primary" />}<span>{t.btnVerifyConn}</span>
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
                {shortcuts.map((grp) => (
                  <SectionGroup key={grp.group} title={grp.group}>
                    {grp.items.map(([label, keys]) => (
                      <div key={label} className="flex items-center justify-between py-2 text-[12.5px]">
                        <span className="text-foreground/90">{label}</span>
                        <kbd className="rounded-md border border-border/80 bg-background/80 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{keys}</kbd>
                      </div>
                    ))}
                  </SectionGroup>
                ))}

                <SectionGroup title={t.secConfigFile}>
                  <CardRow label={t.rowPrefJson} hint={t.rowPrefJsonHint}>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => SettingsService.revealSettingsFile().catch(() => {})} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-foreground hover:bg-accent cursor-pointer">
                        <IconExternal className="h-3 w-3" /><span>{t.btnRevealFile}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => { const fresh = await SettingsService.resetSettings(); onUpdate(fresh); }}
                        className="inline-flex h-7 items-center rounded-md border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        {t.btnResetDefaults}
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
