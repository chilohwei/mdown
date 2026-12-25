import React, { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { HighlightStyle, syntaxHighlighting, bracketMatching } from "@codemirror/language";
import { searchKeymap } from "@codemirror/search";
import { tags } from "@lezer/highlight";
import { WorkspaceService } from "../mygo";
import { createLivePreviewExtension, setLiveConfigEffect, type LivePreviewConfig } from "../lib/livePreview";
import { useI18n } from "../lib/i18n";
import { cn } from "../lib/utils";
import { IconImage, IconPlus, IconSpinner } from "../icons";

export interface MarkdownEditorHandle {
  insertText: (text: string) => void;
  wrapSelection: (before: string, after?: string) => void;
  scrollToRatio: (ratio: number) => void;
  scrollToLine: (lineNumber: number) => void;
  focus: () => void;
  blur: () => void;
}

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  onUploadBlob?: (file: File) => void;
  onPickUpload?: () => void;
  onEscapeBlur?: () => void;
  uploading?: boolean;
  onScrollRatio?: (ratio: number) => void;
  onTypingActivity?: () => void;
  livePreview?: boolean;
  focusParagraph?: boolean;
  typewriter?: boolean;
  noteDir?: string;
  mediaBaseUrl?: string;
  isDark?: boolean;
  showLineNumbers?: boolean;
  spellcheck?: boolean;
  fontSize?: number;
  lineHeight?: number;
  maxWidth?: string;
  editorFont?: string;
  centered?: boolean;
}

interface BlockAction {
  id: string;
  labelKey: "blockMedia" | "blockHeading" | "blockTodo" | "blockCode" | "blockTable" | "blockMath" | "blockMermaid" | "blockSlide";
  glyph: string;
  keywords: string;
  snippet?: string;
  isUpload?: boolean;
}

const BLOCK_ACTIONS: BlockAction[] = [
  { id: "media", labelKey: "blockMedia", glyph: "+", keywords: "image photo video upload media 图片 视频", isUpload: true },
  { id: "h2", labelKey: "blockHeading", glyph: "H2", keywords: "heading h1 h2 title 标题", snippet: "## " },
  { id: "todo", labelKey: "blockTodo", glyph: "[]", keywords: "todo task checkbox 待办", snippet: "- [ ] " },
  { id: "code", labelKey: "blockCode", glyph: "</>", keywords: "code snippet 代码", snippet: "```\n\n```" },
  { id: "table", labelKey: "blockTable", glyph: "⊞", keywords: "table grid 表格", snippet: "| Column A | Column B |\n| :--- | :--- |\n|  |  |" },
  { id: "math", labelKey: "blockMath", glyph: "∑", keywords: "math latex katex formula 公式", snippet: "$$\n\n$$" },
  { id: "mermaid", labelKey: "blockMermaid", glyph: "◇", keywords: "mermaid flowchart diagram 流程图", snippet: "```mermaid\nflowchart LR\n    A[Start] --> B[End]\n```" },
  { id: "slide", labelKey: "blockSlide", glyph: "---", keywords: "slide ppt divider hr 幻灯片", snippet: "---\n\n" },
];

const WRAP_PAIRS: Record<string, [string, string]> = {
  "*": ["*", "*"],
  "_": ["_", "_"],
  "`": ["`", "`"],
  "~": ["~~", "~~"],
  "$": ["$", "$"],
  "(": ["(", ")"],
  "[": ["[", "]"],
  '"': ['"', '"'],
};

const miaoyanHighlight = HighlightStyle.define([
  { tag: tags.heading1, fontWeight: "700", color: "var(--foreground)" },
  { tag: tags.heading2, fontWeight: "650", color: "var(--foreground)" },
  { tag: tags.heading3, fontWeight: "600", color: "var(--foreground)" },
  { tag: tags.heading, fontWeight: "600", color: "var(--foreground)" },
  { tag: tags.processingInstruction, color: "color-mix(in oklch, var(--primary) 65%, var(--muted-foreground))" },
  { tag: tags.strong, fontWeight: "650", color: "var(--foreground)" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through", opacity: "0.65" },
  { tag: tags.link, color: "var(--primary)" },
  { tag: tags.url, color: "var(--muted-foreground)" },
  { tag: tags.monospace, class: "cm-monospace", color: "color-mix(in oklch, var(--primary) 72%, var(--foreground))" },
  { tag: tags.quote, color: "var(--muted-foreground)" },
  { tag: [tags.meta, tags.contentSeparator, tags.comment], color: "color-mix(in oklch, var(--muted-foreground) 65%, transparent)" },
  { tag: tags.keyword, class: "cm-monospace", color: "var(--hl-kw)" },
  { tag: tags.string, class: "cm-monospace", color: "var(--hl-str)" },
  { tag: tags.number, class: "cm-monospace", color: "var(--hl-num)" },
]);

function wrapSel(view: EditorView, before: string, after = before) {
  const { from, to } = view.state.selection.main;
  const sel = view.state.sliceDoc(from, to) || "text";
  view.dispatch({
    changes: { from, to, insert: `${before}${sel}${after}` },
    selection: { anchor: from + before.length, head: from + before.length + sel.length },
  });
  view.focus();
  return true;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  (
    {
      value, onChange, onUploadBlob, onPickUpload, onEscapeBlur, uploading = false,
      onScrollRatio, onTypingActivity, livePreview = true, focusParagraph = false, typewriter = false,
      noteDir = "", mediaBaseUrl = "", isDark = false, showLineNumbers = false, spellcheck = false,
      fontSize = 15.5, lineHeight = 1.82, maxWidth = "920px", editorFont = "sans", centered = true,
    },
    ref
  ) => {
    const { t } = useI18n();
    const wrapperRef = useRef<HTMLDivElement>(null);
    const hostRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const lineNumComp = useRef(new Compartment());
    const spellComp = useRef(new Compartment());
    const placeholderComp = useRef(new Compartment());
    const suppressSync = useRef(false);
    const typewriterRef = useRef(typewriter);
    typewriterRef.current = typewriter;

    const livePropsRef = useRef({ livePreview, focusParagraph, noteDir, mediaBaseUrl, isDark });
    livePropsRef.current = { livePreview, focusParagraph, noteDir, mediaBaseUrl, isDark };

    const cbRef = useRef({ onChange, onUploadBlob, onPickUpload, onEscapeBlur, onScrollRatio, onTypingActivity });
    cbRef.current = { onChange, onUploadBlob, onPickUpload, onEscapeBlur, onScrollRatio, onTypingActivity };

    const [bubblePos, setBubblePos] = useState<{ x: number; y: number } | null>(null);
    const [emptyBtn, setEmptyBtn] = useState<{ x: number; y: number; pos: number } | null>(null);
    const [menu, setMenu] = useState<{ x: number; y: number; from: number; to: number; query: string; idx: number } | null>(null);
    const menuRef = useRef(menu);
    menuRef.current = menu;

    const actions = useMemo(() => {
      const q = menu?.query.trim().toLowerCase() ?? "";
      return q ? BLOCK_ACTIONS.filter((a) => t[a.labelKey].toLowerCase().includes(q) || a.keywords.includes(q)) : BLOCK_ACTIONS;
    }, [menu?.query, t]);
    const actionsRef = useRef(actions);
    actionsRef.current = actions;

    const openExternal = (u: string) => { WorkspaceService.openExternal(u).catch(() => {}); };

    const buildCfg = (focused: boolean): LivePreviewConfig => ({
      enabled: livePropsRef.current.livePreview,
      focusMode: livePropsRef.current.focusParagraph,
      editorFocused: focused,
      noteDir: livePropsRef.current.noteDir,
      mediaBaseUrl: livePropsRef.current.mediaBaseUrl,
      isDark: livePropsRef.current.isDark,
      onOpenExternal: openExternal,
    });

    const runAction = (act: BlockAction) => {
      const m = menuRef.current, view = viewRef.current;
      setMenu(null);
      if (!view) return;
      const from = m ? m.from : view.state.selection.main.from, to = m ? m.to : view.state.selection.main.to;
      if (act.isUpload) {
        if (from !== to) view.dispatch({ changes: { from, to, insert: "" }, selection: { anchor: from } });
        cbRef.current.onPickUpload?.();
        return;
      }
      const s = act.snippet ?? "";
      const offset = s.includes("\n\n") && !s.startsWith("---") ? s.indexOf("\n") + 1 : s.length;
      view.dispatch({ changes: { from, to, insert: s }, selection: { anchor: from + offset } });
      view.focus();
    };
    const runActionRef = useRef(runAction);
    runActionRef.current = runAction;

    useEffect(() => {
      if (!hostRef.current) return;
      const navKeys = keymap.of([
        { key: "ArrowDown", run: () => { const m = menuRef.current, l = actionsRef.current; if (!m || !l.length) return false; setMenu({ ...m, idx: (m.idx + 1) % l.length }); return true; } },
        { key: "ArrowUp", run: () => { const m = menuRef.current, l = actionsRef.current; if (!m || !l.length) return false; setMenu({ ...m, idx: (m.idx - 1 + l.length) % l.length }); return true; } },
        { key: "Enter", run: () => { const m = menuRef.current, l = actionsRef.current; if (!m || !l.length) return false; const c = l[m.idx] ?? l[0]; if (c) runActionRef.current(c); return true; } },
        {
          key: "Escape",
          run: (v) => {
            if (menuRef.current) { setMenu(null); return true; }
            setBubblePos(null);
            setEmptyBtn(null);
            v.contentDOM.blur();
            cbRef.current.onEscapeBlur?.();
            return true;
          },
        },
        { key: "Mod-b", run: (v) => wrapSel(v, "**") },
        { key: "Mod-i", run: (v) => wrapSel(v, "*") },
        { key: "Mod-k", run: (v) => wrapSel(v, "[", "](https://)") },
        { key: "Mod-Shift-c", run: (v) => wrapSel(v, "\n```\n", "\n```\n") },
      ]);

      // Smart Typora selection auto-wrapping (*, `, ~, $, (, [, ")
      const smartWrapHandler = EditorView.inputHandler.of((v, from, to, insert) => {
        if (from === to) return false;
        const pair = WRAP_PAIRS[insert];
        if (!pair) return false;
        const selected = v.state.sliceDoc(from, to);
        v.dispatch({
          changes: { from, to, insert: `${pair[0]}${selected}${pair[1]}` },
          selection: { anchor: from + pair[0].length, head: from + pair[0].length + selected.length },
        });
        return true;
      });

      const view = new EditorView({
        parent: hostRef.current,
        state: EditorState.create({
          doc: value,
          extensions: [
            navKeys,
            smartWrapHandler,
            history(),
            bracketMatching(),
            EditorView.lineWrapping,
            lineNumComp.current.of(showLineNumbers ? lineNumbers() : []),
            spellComp.current.of(EditorView.contentAttributes.of({ spellcheck: spellcheck ? "true" : "false" })),
            placeholderComp.current.of(placeholder(t.editorPlaceholder)),
            markdown({ base: markdownLanguage, codeLanguages: languages }),
            syntaxHighlighting(miaoyanHighlight),
            createLivePreviewExtension(buildCfg(false)),
            keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
            EditorView.updateListener.of((u) => {
              if (u.focusChanged) {
                queueMicrotask(() => {
                  u.view.dispatch({ effects: setLiveConfigEffect.of(buildCfg(u.view.hasFocus)) });
                });
              }
              if (u.docChanged) {
                suppressSync.current = true;
                cbRef.current.onChange(u.state.doc.toString());
                cbRef.current.onTypingActivity?.();
                queueMicrotask(() => { suppressSync.current = false; });
              }
              if ((u.docChanged || u.selectionSet) && typewriterRef.current && u.view.hasFocus) {
                requestAnimationFrame(() => {
                  const sc = u.view.scrollDOM;
                  const coords = u.view.coordsAtPos(u.state.selection.main.head);
                  const scRect = sc.getBoundingClientRect();
                  if (coords && scRect.height > 0) {
                    const delta = coords.top - (scRect.top + scRect.height * 0.44);
                    if (Math.abs(delta) > 26) sc.scrollBy({ top: delta, behavior: "smooth" });
                  }
                });
              }
              if (u.selectionSet || u.docChanged || u.focusChanged) {
                const sel = u.state.selection.main, rect = wrapperRef.current?.getBoundingClientRect();
                if (!u.view.hasFocus || !rect) { setBubblePos(null); if (!menuRef.current) setEmptyBtn(null); return; }
                if (!sel.empty && sel.to - sel.from >= 2) {
                  setEmptyBtn(null); setMenu(null);
                  const c = u.view.coordsAtPos(sel.from);
                  if (c) setBubblePos({ x: Math.max(80, Math.min(rect.width - 80, c.left - rect.left + 40)), y: Math.max(8, c.top - rect.top - 36) });
                  return;
                }
                setBubblePos(null);
                const line = u.state.doc.lineAt(sel.head);
                if (line.text === "") {
                  const c = u.view.coordsAtPos(line.from);
                  if (c) setEmptyBtn({ x: Math.max(8, c.left - rect.left - 26), y: c.top - rect.top + 2, pos: line.from });
                  if (menuRef.current && menuRef.current.query !== "") setMenu(null);
                } else {
                  setEmptyBtn(null);
                  const sm = /^\/([a-zA-Z0-9]*)$/.exec(line.text);
                  if (sm && sel.head === line.to) {
                    const c = u.view.coordsAtPos(line.from);
                    if (c) setMenu({ x: Math.min(rect.width - 210, Math.max(16, c.left - rect.left)), y: Math.min(rect.height - 250, c.bottom - rect.top + 6), from: line.from, to: line.to, query: sm[1] ?? "", idx: 0 });
                  } else if (menuRef.current) setMenu(null);
                }
              }
            }),
            EditorView.domEventHandlers({
              mousedown(e, v) {
                // Cmd+Click on live-rendered link opens external URL directly
                const linkEl = (e.target as HTMLElement).closest(".cm-live-link");
                if (linkEl && (e.metaKey || e.ctrlKey || !v.hasFocus)) {
                  const pos = v.posAtDOM(linkEl);
                  const line = v.state.doc.lineAt(pos);
                  const m = /\[[^\]\n]+\]\((https?:\/\/[^)\s]+)\)/.exec(line.text);
                  if (m?.[1]) {
                    e.preventDefault();
                    openExternal(m[1]);
                    return true;
                  }
                }
                return false;
              },
              paste(e, v) {
                for (const it of e.clipboardData?.items ?? []) {
                  const f = it.kind === "file" ? it.getAsFile() : null;
                  if (f && (f.type.startsWith("image/") || f.type.startsWith("video/"))) {
                    e.preventDefault(); cbRef.current.onUploadBlob?.(f); return true;
                  }
                }
                // Typora smart URL paste over selected text -> [text](url)
                const pasted = e.clipboardData?.getData("text/plain")?.trim() ?? "";
                const sel = v.state.selection.main;
                if (!sel.empty && /^https?:\/\/\S+$/.test(pasted)) {
                  const selected = v.state.sliceDoc(sel.from, sel.to);
                  if (!/^https?:\/\//.test(selected)) {
                    e.preventDefault();
                    const insert = `[${selected}](${pasted})`;
                    v.dispatch({ changes: { from: sel.from, to: sel.to, insert }, selection: { anchor: sel.from + insert.length } });
                    return true;
                  }
                }
                return false;
              },
              drop(e) {
                let ok = false;
                for (const f of e.dataTransfer?.files ?? []) if (f.type.startsWith("image/") || f.type.startsWith("video/")) { cbRef.current.onUploadBlob?.(f); ok = true; }
                if (ok) e.preventDefault();
                return ok;
              },
            }),
          ],
        }),
      });
      viewRef.current = view;
      const sc = view.scrollDOM;
      const onSc = () => {
        setBubblePos(null); setEmptyBtn(null); setMenu(null);
        const max = sc.scrollHeight - sc.clientHeight;
        if (max > 0) cbRef.current.onScrollRatio?.(sc.scrollTop / max);
      };
      sc.addEventListener("scroll", onSc, { passive: true });
      return () => { sc.removeEventListener("scroll", onSc); view.destroy(); viewRef.current = null; };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync live preview / paragraph focus / note media context immediately without resetting scroll or selection
    useEffect(() => {
      const v = viewRef.current;
      if (!v) return;
      v.dispatch({ effects: setLiveConfigEffect.of(buildCfg(v.hasFocus)) });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [livePreview, focusParagraph, noteDir, mediaBaseUrl, isDark]);

    useEffect(() => {
      const v = viewRef.current;
      if (!v || suppressSync.current) return;
      const cur = v.state.doc.toString();
      if (cur !== value) {
        v.dispatch({ changes: { from: 0, to: cur.length, insert: value } });
      }
    }, [value]);

    useEffect(() => { viewRef.current?.dispatch({ effects: lineNumComp.current.reconfigure(showLineNumbers ? lineNumbers() : []) }); }, [showLineNumbers]);
    useEffect(() => { viewRef.current?.dispatch({ effects: spellComp.current.reconfigure(EditorView.contentAttributes.of({ spellcheck: spellcheck ? "true" : "false" })) }); }, [spellcheck]);
    useEffect(() => { viewRef.current?.dispatch({ effects: placeholderComp.current.reconfigure(placeholder(t.editorPlaceholder)) }); }, [t.editorPlaceholder]);

    useImperativeHandle(ref, () => ({
      insertText(txt: string) { const v = viewRef.current; if (!v) return; const { from, to } = v.state.selection.main; v.dispatch({ changes: { from, to, insert: txt }, selection: { anchor: from + txt.length } }); v.focus(); },
      wrapSelection(b: string, a = b) { if (viewRef.current) wrapSel(viewRef.current, b, a); },
      scrollToRatio(r: number) { const sc = viewRef.current?.scrollDOM; if (sc && sc.scrollHeight > sc.clientHeight) sc.scrollTop = r * (sc.scrollHeight - sc.clientHeight); },
      scrollToLine(ln: number) { const v = viewRef.current; if (!v) return; const l = v.state.doc.line(Math.max(1, Math.min(v.state.doc.lines, ln))); v.dispatch({ selection: { anchor: l.from }, effects: EditorView.scrollIntoView(l.from, { y: "start", yMargin: 24 }) }); },
      focus() { viewRef.current?.focus(); },
      blur() { viewRef.current?.contentDOM.blur(); },
    }));

    const fontVar = editorFont === "serif" ? "var(--font-serif)" : editorFont === "mono" ? "var(--font-mono)" : "var(--font-sans)";
    return (
      <div ref={wrapperRef} onMouseDown={(e) => { if (menu && !(e.target as HTMLElement).closest(".mdown-menu")) setMenu(null); }} className="relative h-full w-full overflow-hidden">
        {emptyBtn && !menu && (
          <button
            type="button" style={{ left: emptyBtn.x, top: emptyBtn.y }} title={t.insertBlockTip}
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: emptyBtn.x + 26, y: Math.min((wrapperRef.current?.getBoundingClientRect().height ?? 600) - 250, emptyBtn.y + 24), from: emptyBtn.pos, to: emptyBtn.pos, query: "", idx: 0 }); }}
            className="absolute z-20 inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground/45 hover:bg-accent hover:text-foreground transition cursor-pointer"
          ><IconPlus className="h-3.5 w-3.5" /></button>
        )}
        {menu && actions.length > 0 && (
          <div style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.preventDefault()} className="mdown-menu md-modal-in absolute z-30 w-48 rounded-xl border border-border/85 bg-popover/95 p-1 shadow-xl backdrop-blur-md">
            {actions.map((act, idx) => (
              <button key={act.id} type="button" onMouseEnter={() => setMenu((p) => (p ? { ...p, idx } : null))} onClick={() => runAction(act)} className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] cursor-pointer", idx === menu.idx ? "bg-accent text-foreground font-medium" : "text-popover-foreground/85 hover:bg-accent/60")}>
                {act.isUpload ? <IconImage className="h-3.5 w-3.5 shrink-0 text-primary" /> : <span className="w-4 shrink-0 text-center font-mono text-[11px] text-muted-foreground">{act.glyph}</span>}
                <span className="truncate">{t[act.labelKey]}</span>
              </button>
            ))}
          </div>
        )}
        {bubblePos && (
          <div style={{ left: bubblePos.x, top: bubblePos.y }} onMouseDown={(e) => e.preventDefault()} className="md-modal-in absolute z-20 -translate-x-1/2 flex items-center gap-0.5 rounded-lg border border-border bg-popover/95 px-1 py-0.5 text-xs shadow-md backdrop-blur-md">
            {([{ l: "B", c: "font-bold", b: "**", a: "**" }, { l: "I", c: "italic font-serif", b: "*", a: "*" }, { l: "`", c: "font-mono", b: "`", a: "`" }, { l: "↗", c: "", b: "[", a: "](https://)" }] as const).map((it) => (
              <button key={it.l} type="button" onClick={() => viewRef.current && wrapSel(viewRef.current, it.b, it.a)} className={cn("inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer", it.c)}>{it.l}</button>
            ))}
          </div>
        )}
        {uploading && <div className="pointer-events-none absolute right-5 top-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-border bg-popover/90 px-3 py-1 text-[11.5px] text-muted-foreground shadow-sm"><IconSpinner className="h-3 w-3 text-primary" /><span>{t.uploading}</span></div>}
        <div
          ref={hostRef}
          className={cn("h-full w-full overflow-hidden", centered && "mdown-single-editor")}
          style={{ "--editor-font-size": `${fontSize}px`, "--editor-line-height": String(lineHeight), "--editor-max-width": maxWidth, "--editor-font-family": fontVar } as React.CSSProperties}
        />
      </div>
    );
  }
);
MarkdownEditor.displayName = "MarkdownEditor";
