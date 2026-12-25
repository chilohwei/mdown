# MDown

MDown is a macOS Markdown reader, editor, Finder QuickLook extension, and slide presenter built with [MyGo](https://mygo.egoist.dev/) and React (`com.chiloh.mdown`).

## Features

- **Typora-style seamless Live Preview & Focus modes**: Renders headings, tables, KaTeX math (`$...$` & `$$...$$`), Mermaid diagrams, callouts, images, tasks, and inline formatting cleanly in place. Click any sentence to place the caret directly on that word and reveal Markdown syntax only on the active line/block (`Esc` returns to pure reading). Includes **Paragraph Focus (`⌘⇧F`)**, **Typewriter Scroll (`⌘⇧T`)**, **Source Code Mode (`⌘/`)**, and **Split View (`⌘2`)**.
- **Contextual PPT slide presenter**: Automatically detects genuine slide decks (frontmatter `slides: true` / `marp: true`, `<!-- slide / note -->` directives, or concise heading-led slide structures) so ordinary Markdown notes keep a distraction-free header while slide decks surface one-click `PPT` presentation (`G` grid, `S` speaker notes, `F` fullscreen).
- **5-language localization**: Supports `Follow System`, `简体中文`, `繁體中文`, `English`, `日本語`, and `한국어` across both the app interface and native macOS dialogs.
- **Finder Spacebar QuickLook & document icon**: Embeds a native macOS `QLPreviewProvider` App Extension (`com.chiloh.mdown.quicklook` in `Contents/PlugIns/MDownQuickLook.appex`) and custom `.md` document icon (`MarkdownDoc.icns`). Select any `.md`, `.markdown`, `.mdx`, `.mdown`, or `.mkd` file in Finder and press `Space` to preview rendered Markdown, tables, task lists, callouts, highlighted code, and MathML formulas.
- **File explorer with drag-and-drop sorting**: Unified left sidebar tree (`X = 16px` icon axis) supporting multi-folder mounting, natural numeric filename ordering, pointer drag-and-drop sorting (root folders, subfolders, and notes, plus cross-folder positioned drops), inline create/rename (`F2`), duplicate, and Trash deletion.
- **6 color themes & responsive typography**: Light, Dark, and System modes paired with 6 OKLCH palettes (`Tangerine`, `Miaoyan Ink`, `Celadon Jade`, `Nordic Ocean`, `Amethyst`, `Camellia`), configurable page width (`Book` / `Wide` / `Full`), line spacing, PDF/HTML export, and responsive auto-wrapping tables with zero horizontal overflow.
- **Synchronous cached Markdown engine & uploaders**: Memoized `marked` + `KaTeX` + 16-language `highlight.js` + lazy `Mermaid` diagrams + local HTTP range media streaming, plus attachments via local `./assets/`, `uPic`, `PicGo`, `Bitiful`, `Cloudflare R2`, and `AWS S3` (AWS Signature v4).

## Development & Verification

```sh
go test -v ./...                   # Go property-based invariant tests
go test -bench=. ./...             # Go workspace metadata cache benchmark (>100x)
bun test                           # fast-check property tests & Markdown engine benchmark (>100x)
bun run dev                        # live-reload development window
bun run build                      # package build/darwin-arm64/MDown.app and .dmg
```
