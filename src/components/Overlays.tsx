import React, { useEffect, useMemo, useState } from "react";
import { parseSlides, type HeadingItem } from "../lib/markdown";
import { MarkdownPreview } from "./MarkdownPreview";
import { useI18n } from "../lib/i18n";
import { cn } from "../lib/utils";
import {
  IconChevronLeft, IconChevronRight, IconClose, IconDoc, IconExpand, IconGrid,
} from "../icons";

export const MDownLogo: React.FC<{ size?: number; className?: string }> = ({ size = 28, className = "" }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width={size} height={size} className={className} aria-label="MDown">
    <rect x="64" y="64" width="896" height="896" rx="204" fill="#F8F6F2" stroke="#000" strokeOpacity="0.08" strokeWidth="12" />
    <path d="M 290 688 L 290 348 L 484 568 L 678 348 L 678 622" fill="none" stroke="#22252F" strokeWidth="62" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="744" cy="682" r="40" fill="#E56829" />
  </svg>
);

export const FloatingTOC: React.FC<{ headings: HeadingItem[]; activeId?: string; onSelect: (h: HeadingItem) => void }> = ({ headings, activeId, onSelect }) => {
  const { t } = useI18n();
  const [hovered, setHovered] = useState(false);
  if (headings.length < 2) return null;
  return (
    <div onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} className="absolute right-3 top-1/2 z-30 -translate-y-1/2 flex items-center justify-end py-6 pl-4 pr-1">
      <div className={cn("flex flex-col items-end gap-2 transition-opacity duration-150", hovered ? "opacity-0 pointer-events-none" : "opacity-60")}>
        {headings.slice(0, 18).map((h, i) => {
          const active = activeId ? h.id === activeId : i === 0;
          return <span key={`${h.id}-${i}`} className={cn("block h-[1.8px] rounded-full transition-all", h.level === 1 ? "w-4" : h.level === 2 ? "w-3" : "w-2", active ? "bg-primary w-5" : "bg-muted-foreground/35")} />;
        })}
      </div>
      {hovered && (
        <div className="md-modal-in absolute right-2 max-h-[60vh] w-52 overflow-y-auto rounded-xl border border-border/80 bg-popover/95 p-2 shadow-xl backdrop-blur-md">
          <div className="mb-1 px-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/60">{t.tocTitle}</div>
          <nav className="space-y-0.5">
            {headings.map((h, i) => (
              <button key={`${h.id}-${i}`} type="button" onClick={() => onSelect(h)} style={{ paddingLeft: `${8 + (h.level - 1) * 10}px` }} className={cn("block w-full truncate rounded-md py-1 pr-2 text-left text-[12px] cursor-pointer", activeId === h.id ? "bg-primary/12 text-primary font-medium" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>{h.text}</button>
            ))}
          </nav>
        </div>
      )}
    </div>
  );
};

export const PPTMode: React.FC<{
  open: boolean; title: string; markdown: string; noteDir: string; mediaBaseUrl: string; isDark: boolean; onClose: () => void;
}> = ({ open, title, markdown, noteDir, mediaBaseUrl, isDark, onClose }) => {
  const { t } = useI18n();
  const slides = useMemo(() => parseSlides(markdown), [markdown]);
  const [current, setCurrent] = useState(0);
  const [showOverview, setShowOverview] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  useEffect(() => { if (open) { setCurrent(0); setShowOverview(false); } }, [open, markdown]);
  const goTo = (idx: number) => { setCurrent(Math.max(0, Math.min(slides.length - 1, idx))); setShowOverview(false); };
  const toggleFs = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (showOverview) setShowOverview(false); else { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); onClose(); } }
      else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { e.preventDefault(); e.stopPropagation(); if (!showOverview) goTo(current + 1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); e.stopPropagation(); if (!showOverview) goTo(current - 1); }
      else if (e.key === "Home") { e.preventDefault(); goTo(0); }
      else if (e.key === "End") { e.preventDefault(); goTo(slides.length - 1); }
      else if (e.key === "g" || e.key === "G") { e.preventDefault(); setShowOverview((v) => !v); }
      else if (e.key === "s" || e.key === "S") { e.preventDefault(); setShowNotes((v) => !v); }
      else if (e.key === "f" || e.key === "F") { e.preventDefault(); toggleFs(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current, slides.length, showOverview]);

  if (!open) return null;
  const slide = slides[current] ?? slides[0], pct = slides.length > 1 ? ((current + 1) / slides.length) * 100 : 100;
  return (
    <div className="group/ppt fixed inset-0 z-50 flex flex-col bg-card text-foreground">
      <div className="h-[2px] w-full"><div className="h-full bg-primary transition-all duration-200" style={{ width: `${pct}%` }} /></div>
      <div className="flex items-center justify-between px-6 py-3 text-xs text-muted-foreground opacity-0 hover:opacity-100 group-hover/ppt:opacity-100 transition-opacity">
        <span className="font-medium text-muted-foreground/75">{title}</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setShowOverview((v) => !v)} title={t.slideGridTip} className={cn("inline-flex h-7 w-7 items-center justify-center rounded-md cursor-pointer", showOverview ? "bg-accent text-foreground" : "hover:bg-accent")}><IconGrid className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => setShowNotes((v) => !v)} title={t.speakerNotesTip} className={cn("inline-flex h-7 w-7 items-center justify-center rounded-md cursor-pointer", showNotes ? "bg-accent text-foreground" : "hover:bg-accent")}><IconDoc className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={toggleFs} title={t.fullscreenTip} className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent cursor-pointer"><IconExpand className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={onClose} title={t.exitTip} className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent cursor-pointer"><IconClose className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <div className="relative flex-1 overflow-hidden px-10 pb-6 flex items-center justify-center">
        {showOverview ? (
          <div className="h-full w-full max-w-5xl overflow-y-auto py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {slides.map((s, idx) => (
              <button key={idx} type="button" onClick={() => goTo(idx)} className={cn("flex h-44 flex-col overflow-hidden rounded-xl border bg-background/50 p-4 text-left cursor-pointer", idx === current ? "border-primary ring-1 ring-primary/30" : "border-border/70 hover:border-border")}>
                <span className="mb-1.5 text-[11px] font-medium text-muted-foreground">{idx + 1}</span>
                <div className="flex-1 overflow-hidden text-xs text-foreground/80 whitespace-pre-wrap line-clamp-5">{s.markdown}</div>
              </button>
            ))}
          </div>
        ) : slide && (
          <div key={slide.index} className={cn("md-modal-in flex max-h-full w-full max-w-4xl flex-col overflow-y-auto px-6 py-8", slide.layout === "center" && "items-center justify-center text-center")}>
            <MarkdownPreview markdown={slide.markdown} noteDir={noteDir} mediaBaseUrl={mediaBaseUrl} isDark={isDark} fontSize={21} maxWidth="100%" className="p-0 overflow-visible" />
          </div>
        )}
      </div>
      {showNotes && slide && <div className="mx-auto mb-3 w-full max-w-2xl rounded-lg border border-border/70 bg-background/80 px-4 py-2 text-xs text-muted-foreground">{slide.note || t.noSpeakerNotes}</div>}
      <div className="flex items-center justify-center gap-2 pb-4 text-xs text-muted-foreground/60">
        <button type="button" onClick={() => goTo(current - 1)} disabled={current === 0} className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent disabled:opacity-25 cursor-pointer"><IconChevronLeft className="h-3.5 w-3.5" /></button>
        <span className="tabular-nums text-[11.5px]">{current + 1} / {slides.length}</span>
        <button type="button" onClick={() => goTo(current + 1)} disabled={current >= slides.length - 1} className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent disabled:opacity-25 cursor-pointer"><IconChevronRight className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
};
