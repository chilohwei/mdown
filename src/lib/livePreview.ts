import { EditorState, RangeSetBuilder, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import katex from "katex";
import { frontmatterEndLine, mermaidSvgCache, renderMarkdownSync } from "./markdown";

export interface LivePreviewConfig {
  enabled: boolean;
  focusMode: boolean;
  editorFocused: boolean;
  noteDir: string;
  mediaBaseUrl: string;
  isDark: boolean;
  onOpenExternal?: (url: string) => void;
}

export const setLiveConfigEffect = StateEffect.define<LivePreviewConfig>();

let liveMermaidSeq = 0;

function focusPosInView(view: EditorView, pos: number) {
  const safe = Math.max(0, Math.min(view.state.doc.length, pos));
  view.dispatch({ selection: { anchor: safe } });
  view.focus();
}

class HtmlBlockWidget extends WidgetType {
  constructor(
    readonly html: string,
    readonly editPos: number,
    readonly isDark: boolean,
    readonly dimmed = false,
    readonly onOpenExternal?: (url: string) => void
  ) {
    super();
  }
  override eq(other: HtmlBlockWidget): boolean {
    return this.html === other.html && this.editPos === other.editPos && this.isDark === other.isDark && this.dimmed === other.dimmed;
  }
  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = this.dimmed ? "cm-live-block md-prose cm-focus-dim" : "cm-live-block md-prose";
    wrap.innerHTML = this.html;

    const pending = wrap.querySelectorAll<HTMLElement>(".mermaid-block[data-mermaid]");
    if (pending.length > 0) {
      import("mermaid").then(({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          theme: this.isDark ? "dark" : "neutral",
          securityLevel: "loose",
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif',
        });
        pending.forEach((box) => {
          const src = decodeURIComponent(box.getAttribute("data-mermaid") || "");
          if (!src) return;
          const mKey = (this.isDark ? "d:" : "l:") + src;
          const hit = mermaidSvgCache.get(mKey);
          if (hit) { box.removeAttribute("data-mermaid"); box.innerHTML = hit; return; }
          mermaid.render(`mdown-lm-${++liveMermaidSeq}`, src)
            .then(({ svg }) => { mermaidSvgCache.set(mKey, svg); box.removeAttribute("data-mermaid"); box.innerHTML = svg; })
            .catch((err) => { box.innerHTML = `<pre style="color:#e05252;margin:0;font-size:12px;">${String(err)}</pre>`; });
        });
      });
    }

    wrap.addEventListener("mousedown", (e) => {
      const target = e.target as HTMLElement;
      const anchor = target.closest("a[href]") as HTMLAnchorElement | null;
      if (anchor) {
        const href = anchor.getAttribute("href") || "";
        if (href.startsWith("http://") || href.startsWith("https://")) {
          e.preventDefault();
          e.stopPropagation();
          this.onOpenExternal?.(href);
          return;
        }
      }
      if (target.closest("video, audio, input, button")) return;
      e.preventDefault();
      e.stopPropagation();
      focusPosInView(view, this.editPos);
    });
    return wrap;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

class InlineMathWidget extends WidgetType {
  constructor(readonly tex: string, readonly editPos: number) {
    super();
  }
  override eq(other: InlineMathWidget): boolean {
    return this.tex === other.tex && this.editPos === other.editPos;
  }
  override toDOM(view: EditorView): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-live-math cursor-pointer";
    span.innerHTML = katex.renderToString(this.tex.trim(), { displayMode: false, throwOnError: false, strict: false });
    span.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      focusPosInView(view, this.editPos);
    });
    return span;
  }
}

class HrWidget extends WidgetType {
  constructor(readonly editPos: number, readonly dimmed = false) {
    super();
  }
  override eq(other: HrWidget): boolean {
    return this.editPos === other.editPos && this.dimmed === other.dimmed;
  }
  override toDOM(view: EditorView): HTMLElement {
    const div = document.createElement("div");
    div.className = this.dimmed ? "cm-live-hr cm-focus-dim" : "cm-live-hr";
    div.innerHTML = "<hr />";
    div.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusPosInView(view, this.editPos);
    });
    return div;
  }
}

class BulletWidget extends WidgetType {
  override eq(): boolean { return true; }
  override toDOM(): HTMLElement {
    const s = document.createElement("span");
    s.className = "cm-live-bullet";
    s.textContent = "•";
    return s;
  }
}

class TaskCheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly markPos: number) {
    super();
  }
  override eq(other: TaskCheckboxWidget): boolean {
    return this.checked === other.checked && this.markPos === other.markPos;
  }
  override toDOM(view: EditorView): HTMLElement {
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = this.checked;
    cb.className = "cm-live-checkbox";
    cb.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.markPos >= 0 && this.markPos < view.state.doc.length) {
        const cur = view.state.sliceDoc(this.markPos, this.markPos + 1);
        const next = cur === " " ? "x" : " ";
        view.dispatch({ changes: { from: this.markPos, to: this.markPos + 1, insert: next } });
      }
    });
    return cb;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

class FrontmatterPillWidget extends WidgetType {
  constructor(readonly summary: string, readonly editPos: number) {
    super();
  }
  override eq(other: FrontmatterPillWidget): boolean {
    return this.summary === other.summary && this.editPos === other.editPos;
  }
  override toDOM(view: EditorView): HTMLElement {
    const el = document.createElement("div");
    el.className = "cm-live-fm";
    el.textContent = this.summary || "YAML Frontmatter";
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      focusPosInView(view, this.editPos);
    });
    return el;
  }
}

const TABLE_DELIM_RE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/;
const INLINE_TOKEN_RE = /(`+[^`\n]+`+)|(\$(?!\s)[^$\n]+?(?<!\s)\$)|(!?\[[^\]\n]+\]\([^)\n]+\))|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(~~[^~\n]+~~)|((?<!\*)\*[^*\s][^*\n]*?\*(?!\*))/g;

function activeParagraphRange(state: EditorState, headPos: number): [number, number] {
  const curLine = state.doc.lineAt(headPos).number;
  if (state.doc.line(curLine).text.trim() === "") return [curLine, curLine];
  let start = curLine, end = curLine;
  while (start > 1 && state.doc.line(start - 1).text.trim() !== "") start--;
  while (end < state.doc.lines && state.doc.line(end + 1).text.trim() !== "") end++;
  return [start, end];
}

export function buildLiveDecorations(state: EditorState, cfg: LivePreviewConfig): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  if (!cfg.enabled && !cfg.focusMode) return builder.finish();

  const totalLines = state.doc.lines;
  const sel = state.selection.main;
  const focused = cfg.editorFocused;
  const [focusStart, focusEnd] = cfg.focusMode && focused ? activeParagraphRange(state, sel.head) : [1, totalLines];

  const touches = (from: number, to: number): boolean => focused && sel.from <= to && sel.to >= from;
  const touchesLines = (l1: number, l2: number): boolean =>
    focused && sel.from <= state.doc.line(l2).to && sel.to >= state.doc.line(l1).from;

  const rawLines: string[] = [];
  for (let i = 1; i <= totalLines; i++) rawLines.push(state.doc.line(i).text);

  let lineNo = 1;

  // 1. YAML Frontmatter
  if (cfg.enabled) {
    const fmEnd = frontmatterEndLine(rawLines);
    if (fmEnd > 0 && !touchesLines(1, fmEnd)) {
      const firstLine = state.doc.line(1);
      const lastLine = state.doc.line(fmEnd);
      const titleLine = rawLines.slice(1, fmEnd - 1).find((l) => /^title\s*:/i.test(l.trim()));
      const label = titleLine ? `Frontmatter · ${titleLine.replace(/^title\s*:\s*/i, "").replace(/^["']|["']$/g, "")}` : "Frontmatter";
      builder.add(
        firstLine.from,
        lastLine.to,
        Decoration.replace({ widget: new FrontmatterPillWidget(label, firstLine.from), block: true })
      );
      lineNo = fmEnd + 1;
    }
  }

  while (lineNo <= totalLines) {
    const lineObj = state.doc.line(lineNo);
    const text = lineObj.text;
    const trimmed = text.trim();
    const isDimmed = cfg.focusMode && focused && (lineNo < focusStart || lineNo > focusEnd);

    if (!cfg.enabled) {
      if (isDimmed) builder.add(lineObj.from, lineObj.from, Decoration.line({ class: "cm-focus-dim" }));
      lineNo++;
      continue;
    }

    // 2A. Fenced Code Blocks (including Mermaid diagrams)
    const fenceOpen = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (fenceOpen?.[1] && !(fenceOpen[1][0] === "`" && (fenceOpen[2] ?? "").includes("`"))) {
      const fChar = fenceOpen[1][0]!;
      const fLen = fenceOpen[1].length;
      const lang = (fenceOpen[2] ?? "").trim().toLowerCase();
      let endLine = lineNo + 1;
      while (endLine <= totalLines) {
        const cl = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(rawLines[endLine - 1] ?? "");
        if (cl?.[1] && cl[1][0] === fChar && cl[1].length >= fLen && (cl[2] ?? "").trim() === "") break;
        endLine++;
      }
      const clampedEnd = Math.min(endLine, totalLines);
      const blockFocused = touchesLines(lineNo, clampedEnd);

      if (lang === "mermaid" && !blockFocused && endLine <= totalLines) {
        const blockMd = rawLines.slice(lineNo - 1, clampedEnd).join("\n");
        const html = renderMarkdownSync(blockMd, cfg.noteDir, cfg.mediaBaseUrl, cfg.isDark);
        builder.add(
          lineObj.from,
          state.doc.line(clampedEnd).to,
          Decoration.replace({ widget: new HtmlBlockWidget(html, lineObj.to, cfg.isDark, isDimmed, cfg.onOpenExternal), block: true })
        );
        lineNo = clampedEnd + 1;
        continue;
      }

      const blockDim = cfg.focusMode && focused && !blockFocused;
      for (let k = lineNo; k <= clampedEnd; k++) {
        const kl = state.doc.line(k);
        const cls = ["cm-live-codeblock"];
        if (k === lineNo) cls.push("cm-live-codeblock-start");
        if (k === clampedEnd) cls.push("cm-live-codeblock-end");
        if (blockDim) cls.push("cm-focus-dim");
        builder.add(kl.from, kl.from, Decoration.line({ class: cls.join(" ") }));
        if (!blockFocused && (k === lineNo || (k === clampedEnd && endLine <= totalLines)) && kl.to > kl.from) {
          builder.add(kl.from, kl.to, Decoration.mark({ class: "cm-live-fence-muted" }));
        }
      }
      lineNo = clampedEnd + 1;
      continue;
    }

    // 2B. Display Math Block ($$ ... $$)
    if (trimmed.startsWith("$$")) {
      let endLine = lineNo;
      if (!(trimmed.endsWith("$$") && trimmed.length > 4)) {
        endLine = lineNo + 1;
        while (endLine <= totalLines && !(rawLines[endLine - 1] ?? "").trim().endsWith("$$")) endLine++;
      }
      if (endLine <= totalLines && !touchesLines(lineNo, endLine)) {
        const mathMd = rawLines.slice(lineNo - 1, endLine).join("\n");
        const html = renderMarkdownSync(mathMd, cfg.noteDir, cfg.mediaBaseUrl, cfg.isDark);
        builder.add(
          lineObj.from,
          state.doc.line(endLine).to,
          Decoration.replace({ widget: new HtmlBlockWidget(html, lineObj.from, cfg.isDark, isDimmed, cfg.onOpenExternal), block: true })
        );
        lineNo = endLine + 1;
        continue;
      }
    }

    // 2C. GFM Table Block
    if (text.includes("|") && lineNo < totalLines && TABLE_DELIM_RE.test(rawLines[lineNo] ?? "")) {
      let endLine = lineNo + 1;
      while (endLine < totalLines && (rawLines[endLine] ?? "").includes("|") && (rawLines[endLine] ?? "").trim() !== "") {
        endLine++;
      }
      if (!touchesLines(lineNo, endLine)) {
        const tableMd = rawLines.slice(lineNo - 1, endLine).join("\n");
        const html = renderMarkdownSync(tableMd, cfg.noteDir, cfg.mediaBaseUrl, cfg.isDark);
        builder.add(
          lineObj.from,
          state.doc.line(endLine).to,
          Decoration.replace({ widget: new HtmlBlockWidget(html, lineObj.from, cfg.isDark, isDimmed, cfg.onOpenExternal), block: true })
        );
        lineNo = endLine + 1;
        continue;
      }
    }

    // 2D. GitHub Callout Block (> [!NOTE] ...)
    if (/^\s*>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.test(text)) {
      let endLine = lineNo;
      while (endLine < totalLines && /^\s*>/.test(rawLines[endLine] ?? "")) endLine++;
      if (!touchesLines(lineNo, endLine)) {
        const calloutMd = rawLines.slice(lineNo - 1, endLine).join("\n");
        const html = renderMarkdownSync(calloutMd, cfg.noteDir, cfg.mediaBaseUrl, cfg.isDark);
        builder.add(
          lineObj.from,
          state.doc.line(endLine).to,
          Decoration.replace({ widget: new HtmlBlockWidget(html, lineObj.from, cfg.isDark, isDimmed, cfg.onOpenExternal), block: true })
        );
        lineNo = endLine + 1;
        continue;
      }
    }

    // 3. Single-Line Blocks (Horizontal Rule & Standalone Media)
    const lineActive = touches(lineObj.from, lineObj.to);

    if (!lineActive && /^[ \t]{0,3}(?:---+|\*\*\*+|___+)[ \t]*$/.test(text)) {
      builder.add(lineObj.from, lineObj.to, Decoration.replace({ widget: new HrWidget(lineObj.from, isDimmed), block: true }));
      lineNo++;
      continue;
    }

    if (!lineActive && /^!\[([^\]]*)\]\(([^)]+)\)\s*$/.test(trimmed)) {
      const html = renderMarkdownSync(trimmed, cfg.noteDir, cfg.mediaBaseUrl, cfg.isDark);
      builder.add(
        lineObj.from,
        lineObj.to,
        Decoration.replace({ widget: new HtmlBlockWidget(html, lineObj.from, cfg.isDark, isDimmed, cfg.onOpenExternal), block: true })
      );
      lineNo++;
      continue;
    }

    // 4. Line-level Decorations & Prefix Syntax Folding
    const lineClasses: string[] = [];
    if (isDimmed) lineClasses.push("cm-focus-dim");

    let inlineStart = lineObj.from;
    let prefixDeco: { from: number; to: number; deco: Decoration } | null = null;

    const hMatch = /^(#{1,6})(\s+)/.exec(text);
    const qMatch = !hMatch ? /^(\s*>\s?)/.exec(text) : null;
    const taskMatch = !hMatch && !qMatch ? /^(\s*(?:[-*+]|\d+\.)\s+\[)([ xX])(\]\s+)/.exec(text) : null;
    const bulletMatch = !hMatch && !qMatch && !taskMatch ? /^(\s*)([-*+])(\s+)/.exec(text) : null;

    if (hMatch?.[1]) {
      lineClasses.push(`cm-live-h${Math.min(4, hMatch[1].length)}`);
      const pEnd = lineObj.from + hMatch[0].length;
      if (!lineActive) {
        prefixDeco = { from: lineObj.from, to: pEnd, deco: Decoration.replace({}) };
        inlineStart = pEnd;
      }
    } else if (qMatch?.[1]) {
      lineClasses.push("cm-live-quote");
      const pEnd = lineObj.from + qMatch[1].length;
      if (!lineActive) {
        prefixDeco = { from: lineObj.from, to: pEnd, deco: Decoration.replace({}) };
        inlineStart = pEnd;
      }
    } else if (taskMatch?.[1] && taskMatch[2] && taskMatch[3]) {
      const markOffset = taskMatch[1].length;
      const pEnd = lineObj.from + taskMatch[0].length;
      const indentLen = /^\s*/.exec(taskMatch[1])?.[0].length ?? 0;
      const replaceFrom = lineObj.from + indentLen;
      if (!touches(replaceFrom, pEnd)) {
        prefixDeco = {
          from: replaceFrom,
          to: pEnd,
          deco: Decoration.replace({ widget: new TaskCheckboxWidget(taskMatch[2].toLowerCase() === "x", lineObj.from + markOffset) }),
        };
        inlineStart = pEnd;
      }
    } else if (bulletMatch?.[1] !== undefined && bulletMatch[2] && bulletMatch[3]) {
      const bFrom = lineObj.from + bulletMatch[1].length;
      const bTo = bFrom + bulletMatch[2].length;
      if (!touches(bFrom, bTo + 1)) {
        prefixDeco = { from: bFrom, to: bTo, deco: Decoration.replace({ widget: new BulletWidget() }) };
        inlineStart = bTo + bulletMatch[3].length;
      }
    }

    if (lineClasses.length > 0) {
      builder.add(lineObj.from, lineObj.from, Decoration.line({ class: lineClasses.join(" ") }));
    }
    if (prefixDeco && prefixDeco.to > prefixDeco.from) {
      builder.add(prefixDeco.from, prefixDeco.to, prefixDeco.deco);
    }

    // 5. Non-overlapping Inline Syntax Folding
    const slice = text.slice(inlineStart - lineObj.from);
    INLINE_TOKEN_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = INLINE_TOKEN_RE.exec(slice)) !== null) {
      const raw = m[0];
      const absFrom = inlineStart + m.index;
      const absTo = absFrom + raw.length;
      if (touches(absFrom, absTo)) continue;

      if (m[1]) {
        // Inline code `code`
        let ticks = 0;
        while (ticks < raw.length && raw[ticks] === "`") ticks++;
        if (absTo - ticks > absFrom + ticks) {
          builder.add(absFrom, absFrom + ticks, Decoration.replace({}));
          builder.add(absFrom + ticks, absTo - ticks, Decoration.mark({ class: "cm-live-inline-code" }));
          builder.add(absTo - ticks, absTo, Decoration.replace({}));
        }
      } else if (m[2]) {
        // Inline math $tex$
        const tex = raw.slice(1, -1);
        builder.add(absFrom, absTo, Decoration.replace({ widget: new InlineMathWidget(tex, absFrom + 1) }));
      } else if (m[3]) {
        // Link [label](url) or inline image ![alt](url)
        if (raw.startsWith("!")) {
          const html = renderMarkdownSync(raw, cfg.noteDir, cfg.mediaBaseUrl, cfg.isDark);
          builder.add(absFrom, absTo, Decoration.replace({ widget: new HtmlBlockWidget(html, absFrom, cfg.isDark, false, cfg.onOpenExternal) }));
        } else {
          const closeBracket = raw.indexOf("](");
          if (closeBracket > 1) {
            const labelFrom = absFrom + 1;
            const labelTo = absFrom + closeBracket;
            builder.add(absFrom, labelFrom, Decoration.replace({}));
            builder.add(labelFrom, labelTo, Decoration.mark({ class: "cm-live-link" }));
            builder.add(labelTo, absTo, Decoration.replace({}));
          }
        }
      } else if (m[4] || m[5]) {
        // **bold** / __bold__ / ~~strike~~
        if (absTo - 2 > absFrom + 2) {
          builder.add(absFrom, absFrom + 2, Decoration.replace({}));
          builder.add(absTo - 2, absTo, Decoration.replace({}));
        }
      } else if (m[6]) {
        // *italic*
        if (absTo - 1 > absFrom + 1) {
          builder.add(absFrom, absFrom + 1, Decoration.replace({}));
          builder.add(absTo - 1, absTo, Decoration.replace({}));
        }
      }
    }

    lineNo++;
  }

  return builder.finish();
}

export function createLivePreviewExtension(initial: LivePreviewConfig): Extension {
  const cfgField = StateField.define<LivePreviewConfig>({
    create: () => initial,
    update(val, tr) {
      for (const e of tr.effects) if (e.is(setLiveConfigEffect)) return e.value;
      return val;
    },
  });

  const decoField = StateField.define<DecorationSet>({
    create(state) {
      return buildLiveDecorations(state, state.field(cfgField));
    },
    update(deco, tr) {
      const prevCfg = tr.startState.field(cfgField);
      const nextCfg = tr.state.field(cfgField);
      if (tr.docChanged || tr.selection || prevCfg !== nextCfg) {
        return buildLiveDecorations(tr.state, nextCfg);
      }
      return deco;
    },
    provide: (f) => EditorView.decorations.from(f),
  });

  return [cfgField, decoField];
}
