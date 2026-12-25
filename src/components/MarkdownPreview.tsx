import React, { useEffect, useMemo, useRef, useState } from "react";
import { mermaidSvgCache, renderMarkdownSync } from "../lib/markdown";
import { WorkspaceService } from "../mygo";
import { useI18n } from "../lib/i18n";
import { cn } from "../lib/utils";

interface MarkdownPreviewProps {
  markdown: string;
  noteDir: string;
  mediaBaseUrl: string;
  isDark: boolean;
  fontSize?: number;
  lineHeight?: number;
  maxWidth?: string;
  editorFont?: string;
  className?: string;
  onToggleTask?: (taskIndex: number) => void;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  onClickEdit?: () => void;
}

let mermaidSeq = 0;

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  markdown, noteDir, mediaBaseUrl, isDark, fontSize = 15.5, lineHeight = 1.82, maxWidth = "920px", editorFont = "sans",
  className, onToggleTask, scrollRef, onScroll, onClickEdit,
}) => {
  const { t } = useI18n();
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdownSync(markdown, noteDir, mediaBaseUrl, isDark), [markdown, noteDir, mediaBaseUrl, isDark]);

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " ") { e.preventDefault(); e.stopPropagation(); setLightboxSrc(null); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [lightboxSrc]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const pending = el.querySelectorAll<HTMLElement>(".mermaid-block[data-mermaid]");
    if (pending.length > 0) {
      import("mermaid").then(({ default: mermaid }) => {
        mermaid.initialize({ startOnLoad: false, theme: isDark ? "dark" : "neutral", securityLevel: "loose", fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif' });
        pending.forEach((box) => {
          const source = decodeURIComponent(box.getAttribute("data-mermaid") || "");
          if (!source) return;
          const mKey = (isDark ? "d:" : "l:") + source;
          const cached = mermaidSvgCache.get(mKey);
          if (cached) { box.removeAttribute("data-mermaid"); box.innerHTML = cached; return; }
          mermaid.render(`mdown-m-${++mermaidSeq}`, source)
            .then(({ svg }) => { mermaidSvgCache.set(mKey, svg); box.removeAttribute("data-mermaid"); box.innerHTML = svg; })
            .catch((err) => { box.innerHTML = `<pre style="color:#e05252;margin:0;font-size:12px;">${String(err)}</pre>`; });
        });
      });
    }
    el.querySelectorAll<HTMLInputElement>('li.task-list-item input[type="checkbox"]').forEach((cb, idx) => {
      cb.disabled = !onToggleTask;
      cb.onchange = onToggleTask ? () => onToggleTask(idx) : null;
    });
    el.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
      const href = a.getAttribute("href") || "";
      if (href.startsWith("http://") || href.startsWith("https://")) {
        a.onclick = (e) => { e.preventDefault(); e.stopPropagation(); WorkspaceService.openExternal(href).catch(() => {}); };
      }
    });
    el.querySelectorAll<HTMLImageElement>("img[src]").forEach((img) => {
      img.style.cursor = "zoom-in";
      img.onclick = (e) => { e.stopPropagation(); const s = img.getAttribute("src"); if (s) setLightboxSrc(s); };
    });
    el.querySelectorAll<HTMLPreElement>("pre").forEach((pre) => {
      let btn = pre.querySelector<HTMLButtonElement>(".md-copy-btn");
      if (!btn) {
        pre.classList.add("group");
        btn = document.createElement("button");
        btn.className = "md-copy-btn opacity-0 group-hover:opacity-100 absolute top-2 right-2 px-2 py-0.5 text-[11px] font-medium rounded bg-background/85 border border-border/80 text-muted-foreground hover:text-foreground transition cursor-pointer";
        pre.appendChild(btn);
      }
      btn.textContent = t.copy;
      btn.onclick = (e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(pre.querySelector("code")?.textContent || "");
        if (btn) btn.textContent = t.copied;
        setTimeout(() => { if (btn) btn.textContent = t.copy; }, 1200);
      };
    });
  }, [html, isDark, onToggleTask, t.copy, t.copied]);

  const fontVar = editorFont === "serif" ? "var(--font-serif)" : editorFont === "mono" ? "var(--font-mono)" : "var(--font-sans)";
  return (
    <>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onClick={(e) => {
          if (!onClickEdit) return;
          if ((window.getSelection()?.toString().length ?? 0) > 0) return;
          if ((e.target as HTMLElement).closest("a, button, input, img, video, audio, summary, .md-copy-btn")) return;
          onClickEdit();
        }}
        className={cn("h-full w-full min-w-0 overflow-x-hidden overflow-y-auto px-6 sm:px-10 py-7", onClickEdit && "cursor-text", className)}
        style={{ "--prose-font-size": `${fontSize}px`, "--prose-line-height": String(lineHeight), "--prose-font-family": fontVar } as React.CSSProperties}
      >
        <article ref={containerRef} style={{ maxWidth }} className="md-prose mx-auto w-full min-w-0 pb-16" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
      {lightboxSrc && (
        <div onClick={() => setLightboxSrc(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-8 backdrop-blur-xs cursor-zoom-out">
          <img src={lightboxSrc} alt="" className="md-modal-in max-h-[88vh] max-w-[90vw] rounded-xl object-contain shadow-2xl" />
        </div>
      )}
    </>
  );
};
