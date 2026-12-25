import { Marked } from "marked";
import katex from "katex";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import go from "highlight.js/lib/languages/go";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import bash from "highlight.js/lib/languages/bash";
import json from "highlight.js/lib/languages/json";
import yaml from "highlight.js/lib/languages/yaml";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import sql from "highlight.js/lib/languages/sql";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import java from "highlight.js/lib/languages/java";
import swift from "highlight.js/lib/languages/swift";
import mdLang from "highlight.js/lib/languages/markdown";

const LANGS: Record<string, Parameters<typeof hljs.registerLanguage>[1]> = {
  javascript, js: javascript, jsx: javascript, typescript, ts: typescript, tsx: typescript,
  go, golang: go, python, py: python, rust, rs: rust, bash, sh: bash, zsh: bash, shell: bash,
  json, yaml, yml: yaml, html: xml, xml, svg: xml, css, sql, c, cpp, java, swift, markdown: mdLang, md: mdLang,
};
for (const [k, v] of Object.entries(LANGS)) hljs.registerLanguage(k, v);

export interface HeadingItem { level: number; text: string; id: string; line: number; }
export interface SlideItem { index: number; markdown: string; note: string; layout: "default" | "center" | "two-col"; }

const mathCache = new Map<string, string>();
const hlCache = new Map<string, string>();
const docCache = new Map<string, string>();
export const mermaidSvgCache = new Map<string, string>();

export function clearMarkdownCaches() {
  mathCache.clear(); hlCache.clear(); docCache.clear(); mermaidSvgCache.clear();
}

function cacheSet<V>(m: Map<string, V>, k: string, v: V, max: number) {
  if (m.size >= max) { const f = m.keys().next().value; if (f !== undefined) m.delete(f); }
  m.set(k, v);
}

function renderMath(tex: string, displayMode: boolean, mathmlOnly = false): string {
  const k = (mathmlOnly ? "M:" : "") + (displayMode ? "D:" : "I:") + tex, hit = mathCache.get(k);
  if (hit !== undefined) return hit;
  const out = katex.renderToString(tex.trim(), { displayMode, throwOnError: false, strict: false, output: mathmlOnly ? "mathml" : "htmlAndMathml" });
  cacheSet(mathCache, k, out, 512);
  return out;
}

function highlightCode(code: string, lang: string): string {
  const l = lang.trim().toLowerCase(), k = l + "\0" + code, hit = hlCache.get(k);
  if (hit !== undefined) return hit;
  const out = l && hljs.getLanguage(l)
    ? hljs.highlight(code, { language: l, ignoreIllegals: true }).value
    : code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  cacheSet(hlCache, k, out, 512);
  return out;
}

export function slugifyHeading(raw: string, counts: Map<string, number>): string {
  const base = raw.replace(/<[^>]+>/g, "").replace(/[`*_~[\]]/g, "").trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-") || "section";
  const n = counts.get(base) ?? 0;
  counts.set(base, n + 1);
  return n === 0 ? base : `${base}-${n}`;
}

interface Fence { char: string; len: number; }
function stepFence(line: string, f: Fence | null): { next: Fence | null; border: boolean } {
  const m = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!m?.[1]) return { next: f, border: false };
  const run = m[1], rest = m[2] ?? "", ch = run[0]!;
  if (!f) return ch === "`" && rest.includes("`") ? { next: null, border: false } : { next: { char: ch, len: run.length }, border: true };
  return ch === f.char && run.length >= f.len && rest.trim() === "" ? { next: null, border: true } : { next: f, border: false };
}

const YAML_KEY_RE = /^[A-Za-z0-9_-]+\s*:/;

export function frontmatterEndLine(lines: string[]): number {
  if (lines.length < 3 || (lines[0] ?? "").replace(/[ \t]+$/, "") !== "---") return 0;
  let hasKey = false;
  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i] ?? "", tr = raw.replace(/[ \t]+$/, "");
    if (tr === "---" || tr === "...") return hasKey ? i + 1 : 0;
    const t = raw.trim();
    if (t === "" || (hasKey && t.startsWith("#"))) continue;
    if (YAML_KEY_RE.test(t)) { hasKey = true; continue; }
    if (hasKey && (raw.startsWith(" ") || raw.startsWith("\t") || t.startsWith("- "))) continue;
    return 0;
  }
  return 0;
}

export function stripFrontmatter(markdown: string): string {
  const lines = markdown.split(/\r?\n/), end = frontmatterEndLine(lines);
  return end === 0 ? markdown : lines.slice(end).join("\n").replace(/^[\r\n]+/, "");
}

function walkBodyLines(markdown: string, visit: (line: string, lineIdx: number, inCodeFence: boolean) => void) {
  const lines = markdown.split(/\r?\n/);
  let start = frontmatterEndLine(lines);
  while (start < lines.length && (lines[start] ?? "").trim() === "") start++;
  let fence: Fence | null = null;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? "", step = stepFence(line, fence);
    fence = step.next;
    visit(line, i, Boolean(fence) || step.border);
  }
}

export function resolveRelativePath(baseDir: string, rawSrc: string): string | null {
  const s = rawSrc.trim();
  if (!s || s.startsWith("//") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return null;
  const part = (s.split(/[?#]/)[0] ?? "").trim();
  if (!part) return null;
  let decoded = part;
  try { decoded = decodeURIComponent(part); } catch { /* keep raw */ }
  if (decoded.includes("\0")) return null;
  const abs = baseDir.startsWith("/") || decoded.startsWith("/");
  const stack = decoded.startsWith("/") ? [] : baseDir.replace(/\/+$/, "").split("/").filter(Boolean);
  for (const seg of decoded.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") stack.pop(); else stack.push(seg);
  }
  return (abs ? "/" : "") + stack.join("/");
}

export function renderMarkdownSync(markdown: string, noteDir: string, mediaBaseUrl: string, isDark = false, staticQL = false): string {
  const docKey = `${staticQL ? 2 : isDark ? 1 : 0}\0${noteDir}\0${mediaBaseUrl}\0${markdown}`, hit = docCache.get(docKey);
  if (hit !== undefined) return hit;

  const mathTokens: string[] = [], outLines: string[] = [];
  let inMath = false, mathBuf: string[] = [];
  walkBodyLines(markdown, (line, _idx, inFence) => {
    if (inFence) { outLines.push(line); return; }
    const t = line.trim();
    if (!inMath && t.startsWith("$$")) {
      if (t.endsWith("$$") && t.length > 4) outLines.push(`@@MDMATH${mathTokens.push(`<div class="my-3 overflow-x-auto">${renderMath(t.slice(2, -2), true, staticQL)}</div>`) - 1}@@`);
      else { inMath = true; mathBuf = t.slice(2).trim() ? [t.slice(2).trim()] : []; }
      return;
    }
    if (inMath) {
      if (t.endsWith("$$")) {
        if (t.slice(0, -2).trim()) mathBuf.push(t.slice(0, -2).trim());
        outLines.push(`@@MDMATH${mathTokens.push(`<div class="my-3 overflow-x-auto">${renderMath(mathBuf.join("\n"), true, staticQL)}</div>`) - 1}@@`);
        inMath = false; mathBuf = [];
      } else mathBuf.push(line);
      return;
    }
    const codes: string[] = [];
    let safe = line.replace(/`+[^`]*`+/g, (m) => `@@MDCODE${codes.push(m) - 1}@@`);
    safe = safe.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (_m, pre: string, tex: string) => `${pre}@@MDMATH${mathTokens.push(renderMath(tex, false, staticQL)) - 1}@@`);
    outLines.push(safe.replace(/@@MDCODE(\d+)@@/g, (_m, i: string) => codes[Number(i)] ?? ""));
  });
  if (inMath && mathBuf.length) outLines.push(`@@MDMATH${mathTokens.push(`<div class="my-3 overflow-x-auto">${renderMath(mathBuf.join("\n"), true, staticQL)}</div>`) - 1}@@`);

  const slugs = new Map<string, number>();
  const instance = new Marked({
    gfm: true, breaks: true,
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        return `<h${depth} id="${slugifyHeading(inner, slugs)}">${inner}</h${depth}>\n`;
      },
      code({ text, lang }) {
        const l = (lang ?? "").trim().toLowerCase();
        if (l === "mermaid") {
          if (staticQL) return `<pre class="ql-mermaid"><span class="ql-badge">Mermaid</span><code>${highlightCode(text.trim(), "")}</code></pre>\n`;
          const svg = mermaidSvgCache.get((isDark ? "d:" : "l:") + text.trim());
          return svg ? `<div class="mermaid-block">${svg}</div>\n` : `<div class="mermaid-block" data-mermaid="${encodeURIComponent(text.trim())}"></div>\n`;
        }
        return `<pre><code class="hljs">${highlightCode(text, l)}</code></pre>\n`;
      },
    },
  });

  let html = (instance.parse(outLines.join("\n"), { async: false }) as string)
    .replace(/<p>@@MDMATH(\d+)@@<\/p>|@@MDMATH(\d+)@@/g, (_m, p?: string, i?: string) => mathTokens[Number(p ?? i ?? 0)] ?? "")
    .replace(/<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br\s*\/?>|\s)*([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
      (_m, rt: string, b1: string, rest: string) => `<div class="md-callout md-callout-${rt.toLowerCase()}"><div class="md-callout-title">${rt.toUpperCase()}</div><p>${b1}</p>${rest}</div>`)
    .replace(/<li>(\s*<input\b[^>]*type=["']checkbox["'][^>]*>)/gi, '<li class="task-list-item">$1');

  if (noteDir && mediaBaseUrl) {
    html = html.replace(/(<(?:img|video|audio|source)\b[^>]*?\bsrc=["'])([^"']+)(["'])/gi, (full, pre: string, src: string, post: string) => {
      const r = resolveRelativePath(noteDir, src);
      return r ? `${pre}${mediaBaseUrl}&path=${encodeURIComponent(r)}${post}` : full;
    });
  }
  cacheSet(docCache, docKey, html, 64);
  return html;
}

export const TASK_LINE_RE = /^(\s*(?:[-*+]|\d+\.)\s+\[)([ xX])(\](?:[ \t]+.*|$))/;

export function toggleTaskAtIndex(markdown: string, targetIdx: number): string {
  const lines = markdown.split(/\r?\n/);
  let seen = 0, hitLine = -1;
  walkBodyLines(markdown, (line, idx, inFence) => {
    if (inFence || hitLine >= 0) return;
    if (TASK_LINE_RE.test(line) && seen++ === targetIdx) hitLine = idx;
  });
  if (hitLine < 0) return markdown;
  lines[hitLine] = (lines[hitLine] ?? "").replace(TASK_LINE_RE, (_m, a: string, mark: string, b: string) => `${a}${mark === " " ? "x" : " "}${b}`);
  return lines.join("\n");
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const headings: HeadingItem[] = [], slugs = new Map<string, number>();
  walkBodyLines(markdown, (line, idx, inFence) => {
    if (inFence) return;
    const m = /^(#{1,4})\s+(.+?)\s*#*$/.exec(line);
    if (m?.[1] && m[2]) {
      const text = m[2].replace(/[`*_~[\]]/g, "").trim();
      headings.push({ level: m[1].length, text, id: slugifyHeading(text, slugs), line: idx + 1 });
    }
  });
  return headings;
}

export function parseSlides(markdown: string): SlideItem[] {
  const chunks: string[] = [];
  let cur: string[] = [];
  walkBodyLines(markdown, (line, _idx, inFence) => {
    if (!inFence && /^[ \t]{0,3}---[ \t]*$/.test(line)) {
      if (cur.join("\n").trim()) chunks.push(cur.join("\n").trim());
      cur = [];
    } else cur.push(line);
  });
  if (cur.join("\n").trim()) chunks.push(cur.join("\n").trim());
  if (!chunks.length) return [{ index: 0, markdown: "# Empty deck", note: "", layout: "center" }];
  return chunks.map((chunk, index) => ({
    index,
    markdown: chunk.replace(/<!--\s*(?:note|layout):[\s\S]*?-->/gi, "").trim(),
    note: /<!--\s*note:\s*([\s\S]*?)-->/i.exec(chunk)?.[1]?.trim() ?? "",
    layout: (/<!--\s*layout:\s*(center|two-col|default)\s*-->/i.exec(chunk)?.[1]?.toLowerCase() as SlideItem["layout"]) ?? (index === 0 ? "center" : "default"),
  }));
}

export function renderQuickLookHTML(markdown: string, fileName = ""): string {
  const body = renderMarkdownSync(markdown, "", "", false, true);
  const safeTitle = fileName.replace(/[&<>"]/g, "");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title><style>
:root{color-scheme:light dark;--bg:#fcfcfd;--fg:#22252f;--muted:#6d7385;--primary:#e56829;--border:#e6e8ee;--code-bg:#f4f5f8;--code-fg:#272b38;--kw:#c9511b;--str:#2f7d4a;--num:#2563eb;--cmt:#8b93a6;--fn:#7c3aed;--var:#9a5b13}
@media(prefers-color-scheme:dark){:root{--bg:#1c1e27;--fg:#e8eaf0;--muted:#949ab0;--primary:#eb7438;--border:#2f3342;--code-bg:#161820;--code-fg:#e2e5ef;--kw:#f38ba8;--str:#a6e3a1;--num:#89b4fa;--cmt:#6c738a;--fn:#cba6f7;--var:#fab387}}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--bg);color:var(--fg);font:15.5px/1.78 -apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:860px;width:100%;margin:0 auto;padding:34px 36px 56px;overflow-wrap:anywhere;word-break:break-word}
h1,h2,h3,h4{font-weight:650;letter-spacing:-.02em;line-height:1.34;margin:1.6em 0 .5em}h1:first-child,h2:first-child{margin-top:0}h1{font-size:1.8em;font-weight:700}h2{font-size:1.38em}h3{font-size:1.15em}
p{margin:.78em 0}a{color:var(--primary);text-decoration:none;border-bottom:1px solid rgba(229,104,41,.35)}
blockquote{margin:1em 0;padding:.25em 1em;border-left:2.5px solid var(--primary);color:var(--muted)}
.md-callout{margin:1.05em 0;padding:.7em 1em;border-radius:10px;border:1px solid var(--border);background:var(--code-bg)}.md-callout-title{font-weight:600;font-size:.78em;letter-spacing:.03em;color:var(--primary);margin-bottom:.2em}
ul,ol{margin:.75em 0;padding-left:1.45em}li{margin:.26em 0}li.task-list-item{list-style:none;margin-left:-1.3em;display:flex;align-items:baseline;gap:.5em}
input[type=checkbox]{accent-color:var(--primary);width:14px;height:14px;transform:translateY(1.5px)}
code{font:0.86em/1.6 "JetBrains Mono","SF Mono",ui-monospace,Menlo,monospace;padding:.13em .36em;border-radius:5px;background:var(--code-bg);border:1px solid var(--border);color:var(--primary);white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
pre{position:relative;margin:1.1em 0;padding:.9em 1.1em;border-radius:10px;background:var(--code-bg);color:var(--code-fg);max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--border)}
pre code{background:none;border:0;color:inherit;padding:0;font-size:.85em;white-space:pre-wrap;overflow-wrap:anywhere}.ql-badge{position:absolute;top:8px;right:10px;font-size:10px;font-weight:600;text-transform:uppercase;color:var(--muted)}
table{width:100%;max-width:100%;table-layout:auto;border-collapse:collapse;margin:1.1em 0;font-size:.91em}th,td{padding:.5em .7em;border-bottom:1px solid var(--border);text-align:left;vertical-align:top;min-width:0;overflow-wrap:anywhere;word-break:break-word;white-space:normal}th{font-weight:600;color:var(--muted)}th code,td code{word-break:break-all}
hr{border:0;height:1px;background:var(--border);margin:1.8em 0}img,video{max-width:100%;border-radius:10px;margin:.9em 0}
.my-3{margin:.9em 0}.overflow-x-auto{overflow-x:auto}math{font-size:1.06em}
.hljs-keyword,.hljs-selector-tag,.hljs-built_in{color:var(--kw)}.hljs-string,.hljs-attr{color:var(--str)}.hljs-number,.hljs-literal,.hljs-type{color:var(--num)}.hljs-comment,.hljs-quote{color:var(--cmt);font-style:italic}.hljs-variable,.hljs-params{color:var(--var)}.hljs-title,.hljs-section{color:var(--fn)}
</style></head><body><main>${body}</main></body></html>`;
}
