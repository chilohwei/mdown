<div align="center">

<img src="resources/logo.svg" alt="MDown Logo" width="88" height="88" />

# MDown

**A lightweight, native macOS Markdown studio with Typora-style Live Preview, Finder Spacebar QuickLook, and contextual PPT slide presentation.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Platform: macOS](https://img.shields.io/badge/Platform-macOS-000000.svg?logo=apple)](https://github.com/chilohwei/mdown)
[![Built with MyGo](https://img.shields.io/badge/Built%20with-MyGo%20%2B%20React-orange.svg)](https://mygo.egoist.dev/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

**English** | [简体中文](./README_ZH.md)

<br />

<img src="docs/assets/demo.gif" alt="MDown Demo Walkthrough" width="100%" />

</div>

---

## Why MDown?

MDown combines the calm, distraction-free writing craft of minimalist Markdown editors with deep macOS system integration — built from scratch in **Go ([MyGo](https://mygo.egoist.dev/))**, **React + CodeMirror 6**, and **Swift (`QLPreviewProvider`)**.

- **Zero-friction Live Preview**: Click any sentence to place the caret directly on that word and reveal Markdown syntax only on the active line or block. Press `Esc` to return to pure reading.
- **Native Finder QuickLook**: Press `Space` on any `.md`, `.markdown`, `.mdx`, `.mdown`, or `.mkd` file in Finder to preview rendered Markdown, tables, callouts, highlighted code, local images, and native MathML formulas — complete with a custom macOS `.md` document icon.
- **Contextual PPT Presenter**: Ordinary notes stay clean and uncluttered; slide decks (via `slides: true` / `marp: true` frontmatter, `<!-- slide / note -->` directives, or heading-led slides) automatically surface a one-click **PPT** button with Grid (`G`), Speaker Notes (`S`), and Fullscreen (`F`).
- **6 OKLCH Color Palettes & 5 Languages**: Light, Dark, and System modes paired with 6 perceptually uniform OKLCH palettes (`Tangerine`, `Miaoyan Ink`, `Celadon Jade`, `Nordic Ocean`, `Amethyst`, `Camellia`) and native localization for `English`, `简体中文`, `繁體中文`, `日本語`, and `한국어`.

---

## Visual Tour

### Typora-Style Live Preview & Diagrams

Render headings, GitHub-style callouts, interactive task lists, KaTeX math (`$...$` & `$$...$$`), Mermaid diagrams, code blocks, and responsive auto-wrapping tables cleanly in place.

| Light Mode (`Tangerine`) | Dark Mode (`Nordic Ocean` + Mermaid) |
| :---: | :---: |
| ![MDown Light Live Preview](docs/assets/hero-live-preview.png) | ![MDown Dark Live Preview](docs/assets/dark-live-preview.png) |

### Split View, Contextual PPT & Appearance

Switch instantly to side-by-side Split View (`⌘2`), Source Code Mode (`⌘/`), Paragraph Focus (`⌘⇧F`), Typewriter Scroll (`⌘⇧T`), or full-screen PPT Presentation (`⌘⇧P`).

| Side-by-Side Split View (`⌘2`) | Contextual PPT Presenter (`⌘⇧P`) |
| :---: | :---: |
| ![MDown Split View](docs/assets/dark-split-view.png) | ![MDown PPT Presenter](docs/assets/ppt-presenter.png) |

<p align="center">
  <img src="docs/assets/settings-themes.png" alt="MDown Appearance & 6 OKLCH Themes" width="88%" />
</p>

---

## Key Features

- **Unified Local Workspace Explorer**: Mount multiple local folders with natural numeric filename sorting, pointer drag-and-drop reordering (root folders, subfolders, notes, and cross-folder moves), inline create/rename (`F2`), duplicate, and macOS Trash deletion.
- **Native Finder QuickLook Extension**: Bundles `Contents/PlugIns/MDownQuickLook.appex` (`com.chiloh.mdown.quicklook`) using `QLPreviewProvider` + `JavaScriptCore` and a custom `MarkdownDoc.icns` document icon.
- **Flexible Media & Cloud Uploaders**: Paste, drop, or pick images and videos with built-in support for local `./assets/`, `uPic`, `PicGo`, `Bitiful`, `Cloudflare R2`, and `AWS S3` (AWS Signature v4), plus local HTTP range media streaming.
- **One-Click Export**: Export notes directly to clean **PDF** (`⌘P`) or standalone **HTML**.
- **High-Performance Cached Engine**: Memoized `marked` + `KaTeX` + 16-language `highlight.js` + lazy `Mermaid` rendering and cached Go workspace metadata scanning (>100x speedup on warm reads).

---

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Live Preview Mode | `⌘ 1` |
| Split View (Source + Preview) | `⌘ 2` |
| Source Code Mode | `⌘ /` or `⌘ E` |
| Paragraph Focus Mode | `⌘ ⇧ F` or `F8` |
| Typewriter Scroll Mode | `⌘ ⇧ T` or `F9` |
| PPT Presentation Mode | `⌘ ⇧ P` |
| Toggle Sidebar | `⌘ \` |
| New Note | `⌘ N` |
| Save Note | `⌘ S` |
| Export PDF | `⌘ P` |
| Open Settings | `⌘ ,` |
| Return to Reading (Blur Editor) | `Esc` |

> In PPT Mode: `←` / `→` navigate slides, `G` toggles Grid Overview, `S` toggles Speaker Notes, `F` toggles Fullscreen, and `Esc` exits.

---

## Build & Development

### Prerequisites

- **macOS 13+** (Apple Silicon or Intel)
- **Go 1.24+**
- **Bun 1.1+**
- **Xcode Command Line Tools** (`swiftc` for compiling `MDownQuickLook.appex`)

### Quick Start

```sh
# 1. Clone the repository
git clone https://github.com/chilohwei/mdown.git
cd mdown

# 2. Install frontend dependencies
bun install

# 3. Start the live-reload development app
bun run dev
```

### Build `.app` & `.dmg`

```sh
bun run build
```

This compiles the frontend (`dist/`), builds the native Swift QuickLook extension (`build/MDownQuickLook.appex`), and packages `build/darwin-arm64/MDown.app` and `mdown-0.1.0-arm64.dmg`.

> Set `MDOWN_SIGN_IDENTITY="Developer ID Application: ..."` to sign with a specific Apple certificate; otherwise `mygo.config.ts` auto-detects a local signing identity or falls back to ad-hoc signing (`-`).

### Tests & Benchmarks

```sh
go test -v ./...       # Go property-based workspace & invariant tests
go test -bench=. ./... # Go workspace metadata cache benchmark
bun test               # fast-check property tests & Markdown engine benchmark
bun run typecheck      # TypeScript strict type check
```

---

## Project Structure

```text
mdown/
├── main.go                 # MyGo macOS app entry, windowing, settings, media HTTP server
├── workspace.go            # Multi-folder workspace scanner, natural sort, Trash & file ops
├── uploader.go             # Local ./assets, uPic, PicGo, Bitiful, Cloudflare R2, AWS S3
├── invariants_test.go      # Go property-based tests & cache benchmarks
├── mygo.config.ts          # MyGo bundle, file associations, QuickLook appex & signing config
├── quicklook/              # Native macOS Finder QLPreviewProvider extension (Swift + JS)
├── resources/              # App icon, SVG logo, and MarkdownDoc.icns document icon
└── src/
    ├── App.tsx             # Main shell, view modes, shortcuts, export & toast orchestration
    ├── components/         # CodeMirror Live Preview editor, Split Preview, Sidebar, PPT, Settings
    └── lib/                # Live Preview decorations, Markdown/KaTeX/Mermaid engine, 5-lang i18n
```

---

## Credits & Acknowledgments

MDown is an independent open-source project, deeply inspired by the following communities and projects:

- **[MiaoYan](https://github.com/tw93/MiaoYan)** by [Tw93](https://github.com/tw93) (MIT License) — Inspiration for minimalist writing craft, the **Miaoyan Ink (水墨)** color palette, integrated PPT presentation workflow, and image uploader ecosystem. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for the full preserved MIT notice.
- **[Typora](https://typora.io/)** — Inspiration for seamless in-place Live Preview, Paragraph Focus, and Typewriter Scroll interactions.
- **[MyGo](https://mygo.egoist.dev/)**, **[CodeMirror 6](https://codemirror.net/)**, **[React](https://react.dev/)**, **[marked](https://marked.js.org/)**, **[KaTeX](https://katex.org/)**, **[Mermaid](https://mermaid.js.org/)**, and **[highlight.js](https://highlightjs.org/)**.

Full license attributions are maintained in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

---

## Contributing & License

Contributions, bug reports, and feature ideas are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before submitting a pull request.

Released under the [MIT License](./LICENSE) © 2026 Chiloh Wei.
