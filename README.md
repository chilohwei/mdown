# MDown

MDown is a macOS Markdown reader, editor, Finder QuickLook extension, and slide presenter built with [MyGo](https://mygo.egoist.dev/) and React (`com.chiloh.mdown`).

## Features

- **Read-first workflow**: Opens Markdown files in clean reading mode by default; click anywhere on the page to enter `Write` mode, and press `Esc` (or `Command+E`) to return to reading. Top-right actions stay minimal: `Split`, `PPT`, and `Export` (`PDF` / `HTML`).
- **Finder Spacebar QuickLook & document icon**: Embeds a native macOS `QLPreviewProvider` App Extension (`com.chiloh.mdown.quicklook` in `Contents/PlugIns/MDownQuickLook.appex`) and custom `.md` document icon (`MarkdownDoc.icns`). Select any `.md`, `.markdown`, `.mdx`, `.mdown`, or `.mkd` file in Finder and press `Space` to preview rendered Markdown, tables, task lists, callouts, highlighted code, and MathML formulas.
- **File explorer with drag-and-drop sorting**: Unified left sidebar tree (`X = 16px` icon axis) supporting multi-folder mounting, natural numeric filename ordering, pointer drag-and-drop sorting (root folders, subfolders, and notes, plus cross-folder positioned drops), inline create/rename (`F2`), duplicate, and Trash deletion.
- **6 color themes & responsive typography**: Light, Dark, and System modes paired with 6 OKLCH palettes (`Tangerine`, `Miaoyan Ink`, `Celadon Jade`, `Nordic Ocean`, `Amethyst`, `Camellia`), configurable page width (`Book` / `Wide` / `Full`), line spacing, and responsive auto-wrapping tables with zero horizontal overflow.
- **Synchronous cached Markdown engine**: Memoized `marked` + `KaTeX` + 16-language `highlight.js` + lazy `Mermaid` diagrams + local HTTP range media streaming.
- **Media uploaders & PPT slides**: Local `./assets/`, `uPic`, `PicGo`, `Bitiful`, `Cloudflare R2`, and `AWS S3` (AWS Signature v4); `Command+Shift+P` presents `---`-delimited slide decks (`G` grid, `S` speaker notes, `F` fullscreen).

## Development & Verification

```sh
go test -v ./...                   # Go property-based invariant tests
go test -bench=. ./...             # Go workspace metadata cache benchmark (>100x)
bun test                           # fast-check property tests & Markdown engine benchmark (>100x)
bun run dev                        # live-reload development window
bun run build                      # package build/darwin-arm64/MDown.app and .dmg
```
