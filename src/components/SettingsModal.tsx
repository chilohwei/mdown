import React, { useEffect, useMemo, useState } from "react";
import type { AppSettings, FolderNode, S3Config } from "../mygo";
import { SettingsService, UploadService } from "../mygo";
import { LANGUAGE_OPTIONS, useI18n } from "../lib/i18n";
import { cn } from "../lib/utils";
import { MDownLogo } from "./Overlays";
import {
  CardRow,
  KbdGroup,
  SectionGroup,
  SettingsInput,
  SettingsSegmented,
  SettingsSelect,
  SettingsSwitch,
} from "./settings/SettingsPrimitives";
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

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
const MOD_KEY = IS_MAC ? "⌘" : "Ctrl";
const SHIFT_KEY = IS_MAC ? "⇧" : "Shift";

function shortHome(p: string): string {
  return p
    .replace(/^\/Users\/[^/]+/, "~")
    .replace(/^\/home\/[^/]+/, "~")
    .replace(/^[A-Za-z]:\\Users\\[^\\]+/, "~");
}

const COLOR_THEMES = [
  { id: "tangerine", labelKey: "themeTangerine", subKey: "themeTangerineSub", accent: "#e56829", rail: "#f1f2f5", paper: "#fefefe" },
  { id: "ink", labelKey: "themeInk", subKey: "themeInkSub", accent: "#272a34", rail: "#f2f0ea", paper: "#fdfcf9" },
  { id: "jade", labelKey: "themeJade", subKey: "themeJadeSub", accent: "#178265", rail: "#eef4f1", paper: "#fcfefd" },
  { id: "ocean", labelKey: "themeOcean", subKey: "themeOceanSub", accent: "#2563eb", rail: "#eef2f8", paper: "#fcfdff" },
  { id: "amethyst", labelKey: "themeAmethyst", subKey: "themeAmethystSub", accent: "#743ee4", rail: "#f2eff8", paper: "#fdfcff" },
  { id: "rose", labelKey: "themeRose", subKey: "themeRoseSub", accent: "#d93559", rail: "#f7eff1", paper: "#fffcfd" },
] as const;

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
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTestResult(null);
    setConfirmReset(false);
    if (IS_MAC) {
      SettingsService.isDefaultMarkdownApp().then(setIsDefaultApp).catch(() => {});
      SettingsService.isFinderQuickLookEnabled().then(setQlEnabled).catch(() => {});
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && ["1", "2", "3", "4", "5"].includes(e.key)) {
        const order: SectionId[] = ["general", "appearance", "editor", "uploads", "shortcuts"];
        const target = order[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          e.stopPropagation();
          setSection(target);
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  const navItems = useMemo(
    () => [
      { id: "general" as const, label: t.navGeneral, sub: t.navGeneralSub, Icon: IconSliders },
      { id: "appearance" as const, label: t.navAppearance, sub: t.navAppearanceSub, Icon: IconPalette },
      { id: "editor" as const, label: t.navEditor, sub: t.navEditorSub, Icon: IconType },
      { id: "uploads" as const, label: t.navUploads, sub: t.navUploadsSub, Icon: IconUpload },
      { id: "shortcuts" as const, label: t.navShortcuts, sub: t.navShortcutsSub, Icon: IconCommand },
    ],
    [t]
  );

  const providers = useMemo(
    () => [
      { id: "local", short: "Local", label: "Local", desc: t.provLocalDesc },
      ...(IS_MAC ? [{ id: "upic", short: "uPic", label: "uPic", desc: t.provUpicDesc }] : []),
      { id: "picgo", short: "PicGo", label: "PicGo", desc: t.provPicgoDesc },
      { id: "bitiful", short: "Bitiful", label: "Bitiful", desc: t.provBitifulDesc },
      { id: "r2", short: "R2", label: "Cloudflare R2", desc: t.provR2Desc },
      { id: "s3", short: "S3", label: "AWS S3", desc: t.provS3Desc },
    ],
    [t]
  );

  const shortcutGroups = useMemo(
    (): { group: string; items: { label: string; keys: string[] }[] }[] => [
      {
        group: t.scGroupEdit,
        items: [
          { label: t.sourceMode, keys: [MOD_KEY, "/"] },
          { label: t.focusParagraph, keys: [MOD_KEY, SHIFT_KEY, "F", "·", "F8"] },
          { label: t.typewriterMode, keys: [MOD_KEY, SHIFT_KEY, "T", "·", "F9"] },
          { label: t.scToggleSplit, keys: [MOD_KEY, "2"] },
          { label: t.scInsertBlock, keys: ["/"] },
          { label: t.scInlineFmt, keys: [MOD_KEY, "B", "·", MOD_KEY, "I", "·", MOD_KEY, "K"] },
          { label: t.scSaveNow, keys: [MOD_KEY, "S"] },
        ],
      },
      {
        group: t.scGroupNav,
        items: [
          { label: t.scNewNote, keys: [MOD_KEY, "N"] },
          { label: t.scRenameFile, keys: ["F2"] },
          { label: t.scToggleSidebar, keys: [MOD_KEY, "\\"] },
          { label: t.scPresentPpt, keys: [MOD_KEY, SHIFT_KEY, "P"] },
          { label: t.scExportPdf, keys: [MOD_KEY, "P"] },
          { label: t.scOpenSettings, keys: [MOD_KEY, ","] },
        ],
      },
    ],
    [t]
  );

  if (!open) return null;

  const patch = (partial: Partial<AppSettings>) => onUpdate({ ...settings, ...partial });
  const updateS3 = (key: "bitiful" | "r2" | "s3", field: keyof S3Config, value: string | boolean) =>
    onUpdate({ ...settings, upload: { ...settings.upload, [key]: { ...settings.upload[key], [field]: value } } });

  const activeNav = navItems.find((n) => n.id === section) ?? navItems[0]!;
  const activeProvider = providers.find((p) => p.id === settings.upload.provider) ?? providers[0]!;

  const renderS3 = (key: "bitiful" | "r2" | "s3", domainHint: string) => {
    const cfg = settings.upload[key];
    return (
      <>
        <CardRow label={t.rowEndpoint}>
          <SettingsInput mono value={cfg.endpoint} onChange={(v) => updateS3(key, "endpoint", v)} placeholder="https://..." />
        </CardRow>
        <CardRow label={t.rowBucketRegion}>
          <div className="flex w-[290px] gap-2">
            <SettingsInput mono value={cfg.bucket} onChange={(v) => updateS3(key, "bucket", v)} placeholder="bucket-name" className="max-w-none flex-1" />
            <SettingsInput mono value={cfg.region} onChange={(v) => updateS3(key, "region", v)} placeholder={key === "r2" ? "auto" : "us-east-1"} className="w-24 max-w-none shrink-0" />
          </div>
        </CardRow>
        <CardRow label={t.rowAccessKey}>
          <SettingsInput mono value={cfg.accessKey} onChange={(v) => updateS3(key, "accessKey", v)} placeholder="AKIA..." />
        </CardRow>
        <CardRow label={t.rowSecretKey}>
          <SettingsInput
            mono
            type={showSecret ? "text" : "password"}
            value={cfg.secretKey}
            onChange={(v) => updateS3(key, "secretKey", v)}
            placeholder="••••••••••••"
            suffix={
              <button
                type="button"
                aria-label={showSecret ? "Hide secret" : "Show secret"}
                onClick={() => setShowSecret((s) => !s)}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {showSecret ? <IconEyeOff className="h-3.5 w-3.5" /> : <IconEye className="h-3.5 w-3.5" />}
              </button>
            }
          />
        </CardRow>
        <CardRow label={t.rowDomainPrefix} hint={t.rowDomainPrefixHint}>
          <div className="flex w-[290px] gap-2">
            <SettingsInput mono value={cfg.customDomain} onChange={(v) => updateS3(key, "customDomain", v)} placeholder={domainHint} className="max-w-none flex-1" />
            <SettingsInput mono value={cfg.pathPrefix} onChange={(v) => updateS3(key, "pathPrefix", v)} placeholder="mdown/" className="w-24 max-w-none shrink-0" />
          </div>
        </CardRow>
        <CardRow label={t.rowPathStyle} hint={t.rowPathStyleHint}>
          <SettingsSwitch checked={cfg.forcePathStyle} onChange={(v) => updateS3(key, "forcePathStyle", v)} label={t.rowPathStyle} />
        </CardRow>
      </>
    );
  };

  const previewFont = settings.editorFont === "serif" ? "var(--font-serif)" : settings.editorFont === "mono" ? "var(--font-mono)" : "var(--font-sans)";
  const previewLh = settings.lineHeight === "compact" ? 1.62 : settings.lineHeight === "relaxed" ? 2.02 : 1.82;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.settingsTitle}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/32 dark:bg-black/55 backdrop-blur-xs p-5 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="md-modal-in flex h-[568px] max-h-[88vh] w-full max-w-[760px] overflow-hidden rounded-2xl border border-border/85 bg-card shadow-2xl"
      >
        <aside className="flex w-[200px] shrink-0 flex-col justify-between border-r border-sidebar-border/75 bg-sidebar p-2.5">
          <div>
            <div className="flex items-center gap-2.5 px-2.5 pb-4 pt-1.5">
              <MDownLogo size={26} className="shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold leading-tight text-foreground">MDown</div>
                <div className="text-[10.5px] text-muted-foreground/75">{t.settingsTitle}</div>
              </div>
            </div>
            <nav className="space-y-0.5" aria-label={t.settingsTitle}>
              {navItems.map(({ id, label, Icon }) => {
                const active = section === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => setSection(id)}
                    className={cn(
                      "flex h-[33px] w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-all cursor-pointer",
                      active
                        ? "bg-card text-foreground font-medium shadow-2xs ring-1 ring-black/[0.04] dark:bg-white/[0.09] dark:ring-white/[0.05]"
                        : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                    )}
                  >
                    <Icon className={cn("h-[15px] w-[15px] shrink-0", active ? "text-primary" : "text-muted-foreground/75")} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="rounded-lg bg-sidebar-accent/40 px-2.5 py-2 text-[10.5px] text-muted-foreground/65">
            <div className="font-medium text-foreground/75">{t.versionLabel}</div>
            <div className="font-mono text-[10px] opacity-80">com.chiloh.mdown</div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col bg-card">
          <div className="flex h-[54px] shrink-0 items-center justify-between border-b border-border/50 px-6">
            <div>
              <h2 className="text-[14.5px] font-semibold leading-tight text-foreground">{activeNav.label}</h2>
              <p className="text-[11px] text-muted-foreground/75">{activeNav.sub}</p>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              title={t.closeTip}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
            >
              <IconClose className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {section === "general" && (
              <>
                <SectionGroup title={t.secLanguage}>
                  <CardRow label={t.rowLanguage} hint={t.rowLanguageHint}>
                    <SettingsSelect
                      value={settings.language || "system"}
                      onChange={(v) => patch({ language: v })}
                      options={LANGUAGE_OPTIONS.map((opt) => ({
                        value: opt.id,
                        label: opt.id === "system" ? t.autoSystem : opt.label,
                      }))}
                    />
                  </CardRow>
                </SectionGroup>

                {IS_MAC && (
                  <SectionGroup title={t.secMacOS}>
                    <CardRow label={t.rowQuickLook} hint={t.rowQuickLookHint}>
                      {qlEnabled ? (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                          <IconCheck className="h-3.5 w-3.5" /><span>{t.statusActive}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={enablingQl}
                          onClick={async () => {
                            setEnablingQl(true);
                            try { setQlEnabled(await SettingsService.enableFinderQuickLook()); } finally { setEnablingQl(false); }
                          }}
                          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
                        >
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
                        <button
                          type="button"
                          disabled={settingDefault}
                          onClick={async () => {
                            setSettingDefault(true);
                            try { setIsDefaultApp(await SettingsService.setDefaultMarkdownApp()); } finally { setSettingDefault(false); }
                          }}
                          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer disabled:opacity-50"
                        >
                          {settingDefault && <IconSpinner className="h-3 w-3" />}<span>{t.btnSetDefault}</span>
                        </button>
                      )}
                    </CardRow>
                  </SectionGroup>
                )}

                <SectionGroup
                  title={t.secFolders}
                  action={
                    <button
                      type="button"
                      onClick={onAddFolder}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-primary transition-colors hover:bg-primary/10 cursor-pointer"
                    >
                      <IconFolderPlus className="h-3.5 w-3.5" /><span>{t.btnAddFolder}</span>
                    </button>
                  }
                >
                  {folders.length === 0 ? (
                    <div className="py-5 text-center text-xs text-muted-foreground/70">{t.noMountedFolders}</div>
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
                          <button type="button" onClick={() => onRevealFolder(f.path)} title={t.revealInFinder} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer">
                            <IconExternal className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => onRemoveFolder(f.path)} title={t.removeFromSidebar} className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer">
                            <IconTrash className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </SectionGroup>

                <SectionGroup title={t.secSaving}>
                  <CardRow label={t.rowAutosave} hint={t.rowAutosaveHint}>
                    <SettingsSwitch checked={settings.autoSave} onChange={(v) => patch({ autoSave: v })} label={t.rowAutosave} />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "appearance" && (
              <>
                <div className="space-y-2">
                  <div className="px-1 text-[11.5px] font-semibold text-muted-foreground/90">{t.secMode}</div>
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
                          <div className="flex items-center justify-between px-0.5 text-xs font-medium text-foreground">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                              <span className="truncate">{label}</span>
                            </span>
                            {active && <IconCheck className="h-3.5 w-3.5 shrink-0 text-primary" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="px-1 text-[11.5px] font-semibold text-muted-foreground/90">{t.secColorTheme}</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {COLOR_THEMES.map((ct) => {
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
                            <span
                              className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-black/10 shadow-2xs"
                              style={{ background: `linear-gradient(135deg, ${ct.rail} 50%, ${ct.paper} 50%)` }}
                            >
                              <span className="h-3.5 w-3.5 rounded-full ring-2 ring-white/80 dark:ring-black/20" style={{ backgroundColor: ct.accent }} />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[12.5px] font-medium text-foreground">{t[ct.labelKey]}</div>
                              <div className="truncate text-[10.5px] text-muted-foreground/75">{t[ct.subKey]}</div>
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
                    <SettingsSegmented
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
                  <div className="px-1 text-[11.5px] font-semibold text-muted-foreground/90">{t.secTypeface}</div>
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
                          <div className="flex w-full items-center justify-between">
                            <span style={{ fontFamily: f.font }} className="text-lg font-semibold leading-none text-foreground">Ag 格物</span>
                            {active && <IconCheck className="h-3.5 w-3.5 text-primary" />}
                          </div>
                          <span className="mt-2 text-xs font-medium text-foreground">{f.label}</span>
                          <span className="text-[10.5px] text-muted-foreground/75">{f.sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SectionGroup title={t.secSizing}>
                  <CardRow label={t.rowFontSize} hint={t.rowFontSizeHint}>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="range"
                        min={12}
                        max={22}
                        step={1}
                        value={settings.fontSize}
                        onChange={(e) => patch({ fontSize: Number(e.target.value) })}
                        aria-label={t.rowFontSize}
                        className="h-1.5 w-20 accent-primary cursor-pointer"
                      />
                      <div className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-background/70 p-0.5">
                        <button type="button" onClick={() => patch({ fontSize: Math.max(12, settings.fontSize - 1) })} disabled={settings.fontSize <= 12} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-35 cursor-pointer">
                          <IconMinus className="h-3 w-3" />
                        </button>
                        <span className="w-11 text-center font-mono text-xs font-medium tabular-nums text-foreground">{settings.fontSize}px</span>
                        <button type="button" onClick={() => patch({ fontSize: Math.min(22, settings.fontSize + 1) })} disabled={settings.fontSize >= 22} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground disabled:opacity-35 cursor-pointer">
                          <IconPlus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </CardRow>
                  <CardRow label={t.rowLineSpacing} hint={t.rowLineSpacingHint}>
                    <SettingsSegmented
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

                <div className="rounded-xl border border-border/65 bg-background/55 px-4 py-3.5">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/65">
                    <span>{t.livePreviewTitle}</span>
                    <span className="font-mono normal-case">{settings.fontSize}px · {previewLh}</span>
                  </div>
                  <p style={{ fontFamily: previewFont, fontSize: `${settings.fontSize}px`, lineHeight: previewLh }} className="text-foreground transition-all">
                    {t.livePreviewSample}
                  </p>
                </div>

                <SectionGroup title={t.secBehavior}>
                  <CardRow label={t.rowDefaultView} hint={t.rowDefaultViewHint}>
                    <SettingsSegmented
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
                    <SettingsSwitch checked={settings.lineNumbers} onChange={(v) => patch({ lineNumbers: v })} label={t.rowLineNumbers} />
                  </CardRow>
                  <CardRow label={t.rowSpellcheck} hint={t.rowSpellcheckHint}>
                    <SettingsSwitch checked={settings.spellcheck} onChange={(v) => patch({ spellcheck: v })} label={t.rowSpellcheck} />
                  </CardRow>
                </SectionGroup>
              </>
            )}

            {section === "uploads" && (
              <>
                <div className="space-y-2">
                  <div className="px-1 text-[11.5px] font-semibold text-muted-foreground/90">{t.secProvider}</div>
                  <div
                    className="grid gap-1 rounded-xl border border-border/60 bg-secondary/70 p-1"
                    style={{ gridTemplateColumns: `repeat(${providers.length}, minmax(0, 1fr))` }}
                  >
                    {providers.map((p) => {
                      const active = settings.upload.provider === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onUpdate({ ...settings, upload: { ...settings.upload, provider: p.id } });
                            setTestResult(null);
                          }}
                          className={cn(
                            "h-[29px] rounded-lg text-[11.5px] font-medium transition-all cursor-pointer",
                            active ? "bg-card text-foreground shadow-2xs ring-1 ring-black/[0.04] dark:bg-white/[0.12]" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {p.short}
                        </button>
                      );
                    })}
                  </div>
                  <p className="px-1 text-[11px] leading-relaxed text-muted-foreground/80">{activeProvider.desc}</p>
                </div>

                <SectionGroup title={t.configTitle(activeProvider.label)}>
                  {settings.upload.provider === "local" && (
                    <CardRow label={t.rowAssetsDir} hint={t.rowAssetsDirHint}>
                      <SettingsInput mono value={settings.upload.assetsDir} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, assetsDir: v } })} placeholder="assets" className="max-w-[180px]" />
                    </CardRow>
                  )}
                  {settings.upload.provider === "picgo" && (
                    <CardRow label={t.rowPicgoUrl} hint={t.rowPicgoUrlHint}>
                      <SettingsInput mono value={settings.upload.picgoUrl} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, picgoUrl: v } })} placeholder="http://127.0.0.1:36677/upload" className="max-w-[270px]" />
                    </CardRow>
                  )}
                  {settings.upload.provider === "upic" && (
                    <CardRow label={t.rowUpicPath} hint={t.rowUpicPathHint}>
                      <SettingsInput mono value={settings.upload.upicPath} onChange={(v) => onUpdate({ ...settings, upload: { ...settings.upload, upicPath: v } })} placeholder="/Applications/uPic.app/Contents/MacOS/uPic" className="max-w-[290px]" />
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
                    onClick={async () => {
                      setTesting(true);
                      setTestResult(null);
                      try { setTestResult({ ok: true, msg: await UploadService.testUploadConnection(settings.upload) }); }
                      catch (e) { setTestResult({ ok: false, msg: String(e) }); }
                      finally { setTesting(false); }
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border/85 bg-secondary/45 px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-accent cursor-pointer disabled:opacity-50"
                  >
                    {testing && <IconSpinner className="h-3.5 w-3.5 text-primary" />}<span>{t.btnVerifyConn}</span>
                  </button>
                  {testResult && (
                    <span className={cn("inline-flex min-w-0 items-center gap-1.5 truncate rounded-lg px-2.5 py-1 text-xs font-medium", testResult.ok ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-destructive/10 text-destructive")}>
                      {testResult.ok && <IconCheck className="h-3.5 w-3.5 shrink-0" />}
                      <span className="truncate">{testResult.msg}</span>
                    </span>
                  )}
                </div>
              </>
            )}

            {section === "shortcuts" && (
              <>
                {shortcutGroups.map((grp) => (
                  <SectionGroup key={grp.group} title={grp.group}>
                    {grp.items.map(({ label, keys }) => (
                      <div key={label} className="flex items-center justify-between py-2.5 text-[12.5px]">
                        <span className="text-foreground/90">{label}</span>
                        <KbdGroup keys={keys} />
                      </div>
                    ))}
                  </SectionGroup>
                ))}

                <SectionGroup title={t.secConfigFile}>
                  <CardRow label={t.rowPrefJson} hint={t.rowPrefJsonHint}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => SettingsService.revealSettingsFile().catch(() => {})}
                        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent cursor-pointer"
                      >
                        <IconExternal className="h-3 w-3" /><span>{t.btnRevealFile}</span>
                      </button>
                      {confirmReset ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const fresh = await SettingsService.resetSettings();
                              onUpdate(fresh);
                              setConfirmReset(false);
                            }}
                            className="inline-flex h-7 items-center rounded-md bg-destructive px-2.5 text-xs font-medium text-destructive-foreground hover:opacity-90 cursor-pointer"
                          >
                            {t.btnResetDefaults}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReset(false)}
                            className="inline-flex h-7 items-center rounded-md border border-border/80 bg-background/70 px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmReset(true)}
                          className="inline-flex h-7 items-center rounded-md border border-border/80 bg-background/70 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                        >
                          {t.btnResetDefaults}
                        </button>
                      )}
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
