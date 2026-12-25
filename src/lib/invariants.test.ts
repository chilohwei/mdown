import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import {
  clearMarkdownCaches,
  extractHeadings,
  parseSlides,
  renderMarkdownSync,
  renderQuickLookHTML,
  resolveRelativePath,
  stripFrontmatter,
  toggleTaskAtIndex,
} from "./markdown";
import { compareNaturalNames, isSubPath, noteStem, reorderList, sortByCustomOrder } from "./utils";

const safeWord = fc.stringMatching(/^[A-Za-z0-9_-]{1,16}$/);
const safeLine = fc.stringMatching(/^[A-Za-z0-9 .,!?+*/=()]{1,40}$/);

describe("MDown formal invariants & historical bug property tests", () => {
  test("Prop 1: Slide decks starting with --- are never stripped as YAML frontmatter, while valid frontmatter strips idempotently", () => {
    fc.assert(
      fc.property(safeLine, safeLine, safeLine, (s1, s2, s3) => {
        const deck = `---\n# ${s1}\n\n${s2}\n---\n## ${s3}`;
        expect(stripFrontmatter(deck)).toBe(deck);
        expect(parseSlides(deck).length).toBe(2);
      }),
      { numRuns: 500 }
    );

    fc.assert(
      fc.property(safeWord, safeLine, safeLine, (key, val, body) => {
        const doc = `---\n${key}: ${val}\n---\n# Heading\n${body}`;
        const once = stripFrontmatter(doc);
        expect(once).toBe(`# Heading\n${body}`);
        expect(stripFrontmatter(once)).toBe(once);
      }),
      { numRuns: 500 }
    );

    // Counterexample 1B: mid-line `\n---bar` never terminates frontmatter prematurely
    const midLine = "---\nnote: |\n  ---bar\ntitle: Safe\n---\n# Body";
    expect(stripFrontmatter(midLine)).toBe("# Body");
  });

  test("Prop 2: toggleTaskAtIndex is an involution on real tasks and leaves fenced code blocks byte-for-byte untouched", () => {
    const blockArb = fc.oneof(
      fc.tuple(fc.constantFrom("-", "*", "+", "1."), fc.boolean(), safeLine).map(([b, done, txt]) => ({
        isTask: true,
        text: `${b} [${done ? "x" : " "}] ${txt}`,
      })),
      fc.tuple(fc.constantFrom("```", "~~~~"), safeLine).map(([fence, txt]) => ({
        isTask: false,
        text: `${fence}markdown\n- [ ] fenced task ${txt}\n- [x] second fenced\n${fence}`,
      })),
      safeLine.map((txt) => ({ isTask: false, text: `Paragraph ${txt}` }))
    );

    fc.assert(
      fc.property(fc.array(blockArb, { minLength: 1, maxLength: 18 }), fc.nat(30), (blocks, pick) => {
        const doc = blocks.map((b) => b.text).join("\n\n");
        const taskCount = blocks.filter((b) => b.isTask).length;
        if (taskCount === 0) {
          expect(toggleTaskAtIndex(doc, 0)).toBe(doc);
          return;
        }
        const idx = pick % taskCount;
        const toggledOnce = toggleTaskAtIndex(doc, idx);
        expect(toggledOnce).not.toBe(doc);

        // Involution: toggle(toggle(doc, i), i) === doc
        const toggledTwice = toggleTaskAtIndex(toggledOnce, idx);
        expect(toggledTwice).toBe(doc);

        // Every fenced block must survive unchanged in toggledOnce
        for (const b of blocks) {
          if (!b.isTask) expect(toggledOnce.includes(b.text)).toBe(true);
        }
      }),
      { numRuns: 500 }
    );
  });

  test("Prop 3: CommonMark §4.5 nested 4-backtick / 4-tilde code fences never leak inner --- slide dividers or # headings", () => {
    fc.assert(
      fc.property(safeLine, safeLine, fc.constantFrom("````", "~~~~~"), (innerTitle, codeLine, outer) => {
        const inner = outer.startsWith("`") ? "```" : "~~~";
        const md = [
          "# Real Heading",
          `${outer}markdown`,
          `# Fake Heading ${innerTitle}`,
          "---",
          `${inner}ts`,
          `const x = "${codeLine}";`,
          "---",
          inner,
          "---",
          outer,
          "---",
          "## Second Slide Heading",
        ].join("\n");

        const slides = parseSlides(md);
        expect(slides.length).toBe(2);
        const headings = extractHeadings(md);
        expect(headings.map((h) => h.text)).toEqual(["Real Heading", "Second Slide Heading"]);
      }),
      { numRuns: 500 }
    );
  });

  test("Prop 4: extractHeadings produces strictly unique slug IDs and exact 1-based line numbers even under duplicate titles", () => {
    const headingBlock = fc.oneof(
      fc.tuple(fc.integer({ min: 1, max: 4 }), safeWord).map(([lvl, txt]) => `${"#".repeat(lvl)} ${txt}`),
      safeLine
    );

    fc.assert(
      fc.property(fc.array(headingBlock, { minLength: 1, maxLength: 25 }), (lines) => {
        const doc = lines.join("\n");
        const hs = extractHeadings(doc);
        const ids = hs.map((h) => h.id);
        expect(new Set(ids).size).toBe(ids.length);
        const rawLines = doc.split("\n");
        for (const h of hs) {
          expect(h.id.length).toBeGreaterThan(0);
          expect((rawLines[h.line - 1] ?? "").startsWith("#".repeat(h.level) + " ")).toBe(true);
        }
      }),
      { numRuns: 500 }
    );
  });

  test("Prop 5: resolveRelativePath isolates external schemes, decodes %XX, strips ?query/#hash, and preserves root slash", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("http://", "https://", "data:image/png;base64,", "blob:http://localhost/", "mailto:", "//cdn.example.com/"),
        safeWord,
        (prefix, tail) => {
          expect(resolveRelativePath("/Users/chiloh/Notes", `${prefix}${tail}`)).toBeNull();
        }
      ),
      { numRuns: 300 }
    );

    fc.assert(
      fc.property(
        fc.array(fc.oneof(safeWord, fc.constant(".."), fc.constant(".")), { minLength: 1, maxLength: 8 }),
        safeWord,
        (segs, name) => {
          const rel = `${segs.join("/")}/${name}%20(1).png?width=800#hero`;
          const out = resolveRelativePath("/Users/chiloh/Notes", rel);
          expect(out).not.toBeNull();
          expect(out!.startsWith("/")).toBe(true);
          expect(out!.endsWith(`${name} (1).png`)).toBe(true);
          expect(out!.includes("?")).toBe(false);
          expect(out!.includes("#")).toBe(false);
          expect(out!.includes("/../")).toBe(false);
          expect(out!.includes("//")).toBe(false);
        }
      ),
      { numRuns: 500 }
    );

    // Sibling prefix anti-collision in TypeScript isSubPath
    fc.assert(
      fc.property(safeWord, safeWord, (base, extra) => {
        expect(isSubPath(`/notes/${base}${extra}`, `/notes/${base}`)).toBe(false);
        expect(isSubPath(`/notes/${base}/${extra}`, `/notes/${base}`)).toBe(true);
      }),
      { numRuns: 500 }
    );
  });

  test("Prop 6: renderMarkdownSync isolates Mermaid DSL from highlight.js spans and protects multi-formula LaTeX underscores from emphasis", () => {
    const alnumWord = fc.stringMatching(/^[A-Za-z0-9]{1,12}$/);
    fc.assert(
      fc.property(alnumWord, alnumWord, alnumWord, (a, b, c) => {
        const md = [
          `Multiple inline formulas $x_{${a}} + y_{${b}}$ and $z_{${c}} = x_{${a}}$ in one paragraph.`,
          "",
          "```mermaid",
          "flowchart LR",
          `  ${a}[Start] --> ${b}[End]`,
          "```",
        ].join("\n");
        const html = renderMarkdownSync(md, "/notes", "http://127.0.0.1:9999/media?token=t", false);
        expect(html.includes('class="katex"')).toBe(true);
        expect(html.includes("@@MDMATH")).toBe(false);
        expect(html.includes("<em>")).toBe(false);
        expect(html.includes('class="mermaid-block"')).toBe(true);
        expect(html.includes("hljs-")).toBe(false);
      }),
      { numRuns: 300 }
    );
  });

  test("Prop 7: noteStem strips all Markdown extensions cleanly and compareNaturalNames orders numbered files monotonically (01_ < 02_ < 10_)", () => {
    fc.assert(
      fc.property(
        safeWord,
        fc.constantFrom(".md", ".MD", ".markdown", ".mdx", ".mdown", ".mkd"),
        (stem, ext) => {
          expect(noteStem(`${stem}${ext}`)).toBe(stem);
        }
      ),
      { numRuns: 500 }
    );

    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1, max: 999 }), { minLength: 2, maxLength: 30 }),
        safeWord,
        (nums, suffix) => {
          const expected = [...nums].sort((a, b) => a - b).map((n) => `${String(n).padStart(2, "0")}_${suffix}.md`);
          const shuffled = [...expected].reverse();
          shuffled.sort(compareNaturalNames);
          expect(shuffled).toEqual(expected);
        }
      ),
      { numRuns: 500 }
    );
  });

  test("Benchmark: renderMarkdownSync achieves >100x speedup on live/repeat renders of rich KaTeX + highlighted code documents", () => {
    const sections: string[] = ["---\ntitle: Architecture Benchmark\n---\n"];
    for (let i = 0; i < 16; i++) {
      sections.push(
        `## Section ${i}: Formal Engine Analysis`,
        `Inline conservation law $\\nabla \\cdot \\mathbf{E}_${i} = \\frac{\\rho_${i}}{\\varepsilon_0}$ and display integral:`,
        `$$\\int_{-\\infty}^{\\infty} e^{-${i + 1}x^2}\\,dx = \\sqrt{\\frac{\\pi}{${i + 1}}}$$`,
        "- [ ] Verify invariant proof",
        "- [x] Eliminate redundant AST passes",
        "```ts",
        `export function computeKernel${i}(xs: Float64Array): number {`,
        `  let acc = 0;`,
        `  for (let k = 0; k < xs.length; k++) acc += xs[k]! * ${i + 1};`,
        `  return acc;`,
        `}`,
        "```",
        `![Diagram ${i}](./assets/diagram%20${i}.png)`
      );
    }
    const bigDoc = sections.join("\n\n");

    // Warm JIT once
    clearMarkdownCaches();
    renderMarkdownSync(bigDoc, "/Users/chiloh/Notes", "http://127.0.0.1:9000/media?token=abc", false);

    const coldRuns = 15;
    const t0 = performance.now();
    for (let i = 0; i < coldRuns; i++) {
      clearMarkdownCaches();
      renderMarkdownSync(bigDoc, "/Users/chiloh/Notes", "http://127.0.0.1:9000/media?token=abc", false);
    }
    const coldAvgUs = ((performance.now() - t0) * 1000) / coldRuns;

    const warmRuns = 5000;
    const t1 = performance.now();
    for (let i = 0; i < warmRuns; i++) {
      renderMarkdownSync(bigDoc, "/Users/chiloh/Notes", "http://127.0.0.1:9000/media?token=abc", false);
    }
    const warmAvgUs = ((performance.now() - t1) * 1000) / warmRuns;
    const speedup = coldAvgUs / Math.max(warmAvgUs, 0.001);

    console.log(
      `[Markdown Benchmark] 450-line doc (32 KaTeX + 16 TS code blocks): cold=${coldAvgUs.toFixed(1)} µs/op, warm=${warmAvgUs.toFixed(3)} µs/op, speedup=${speedup.toFixed(0)}x`
    );
    expect(speedup).toBeGreaterThan(100);
  });

  test("Prop 8: renderQuickLookHTML emits standalone Finder HTML with native MathML, escaped title, and non-empty Mermaid blocks", () => {
    const alnum = fc.stringMatching(/^[A-Za-z0-9]{1,10}$/);
    fc.assert(
      fc.property(alnum, alnum, (a, b) => {
        const md = `# ${a}\n\nFormula $x_{${a}} + y_{${b}}$\n\n\`\`\`mermaid\ngraph LR\n  ${a}-->${b}\n\`\`\``;
        const html = renderQuickLookHTML(md, `<script>${a}</script>.md`);
        expect(html.startsWith("<!doctype html>")).toBe(true);
        expect(html.includes("<title>script" + a + "/script.md</title>")).toBe(true);
        expect(html.includes("<math")).toBe(true);
        expect(html.includes("@@MDMATH")).toBe(false);
        expect(html.includes('class="ql-mermaid"')).toBe(true);
      }),
      { numRuns: 200 }
    );
  });

  test("Prop 9: reorderList preserves permutation/stability and sortByCustomOrder honors partial user drag order", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(safeWord, { minLength: 2, maxLength: 25 }),
        fc.nat(50),
        fc.nat(50),
        fc.constantFrom("before" as const, "after" as const),
        (list, iRaw, jRaw, pos) => {
          const i = iRaw % list.length;
          let j = jRaw % list.length;
          if (i === j) j = (j + 1) % list.length;
          const dragged = list[i]!;
          const target = list[j]!;
          const out = reorderList(list, dragged, target, pos);

          // Permutation invariance
          expect(out.length).toBe(list.length);
          expect(new Set(out).size).toBe(list.length);

          // Exact adjacency invariant
          const di = out.indexOf(dragged);
          const ti = out.indexOf(target);
          expect(pos === "before" ? di + 1 === ti : ti + 1 === di).toBe(true);

          // Relative order stability of all non-dragged items
          const origRest = list.filter((x) => x !== dragged);
          const outRest = out.filter((x) => x !== dragged);
          expect(outRest).toEqual(origRest);
        }
      ),
      { numRuns: 500 }
    );

    fc.assert(
      fc.property(
        fc.uniqueArray(safeWord, { minLength: 3, maxLength: 20 }),
        (items) => {
          const customPrefix = items.slice(0, Math.ceil(items.length / 2)).reverse();
          const sorted = sortByCustomOrder(items, (s) => s, customPrefix);
          expect(sorted.slice(0, customPrefix.length)).toEqual(customPrefix);
          expect(new Set(sorted).size).toBe(items.length);
        }
      ),
      { numRuns: 500 }
    );
  });
});
