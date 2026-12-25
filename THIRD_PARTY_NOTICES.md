# Third-Party Notices & Attributions

MDown is licensed under the [MIT License](./LICENSE). This project stands on the shoulders of remarkable open-source software and design inspiration, documented below in accordance with their respective licenses.

---

## Design Inspiration & Tribute

### MiaoYan (`tw93/MiaoYan`)

- **Repository**: <https://github.com/tw93/MiaoYan>
- **License**: MIT License
- **Copyright**: Copyright (c) 2022 Tw93
- **Relationship**: MDown is an independent implementation written in Go ([MyGo](https://github.com/egoist/mygo)), React/TypeScript (CodeMirror 6), and Swift (`QLPreviewProvider`). No Swift/AppKit source code from MiaoYan is copied verbatim into this repository. However, MDown draws strong product and aesthetic inspiration from MiaoYan — including the **Miaoyan Ink (水墨)** color palette, minimalist writing craft, built-in PPT slide presentation workflow, and image uploader ecosystem (`uPic`, `PicGo`, `Bitiful`, `Cloudflare R2`, `AWS S3`). In full respect of MiaoYan's license and authorship, its MIT notice is preserved below:

```text
MIT License

Copyright (c) 2022 Tw93

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## Core Open-Source Dependencies

| Project | Repository | License | Usage in MDown |
| :--- | :--- | :--- | :--- |
| **MyGo** | <https://github.com/egoist/mygo> | MIT | Native macOS desktop shell, windowing, dialogs, and Go-to-JS bindings |
| **React** | <https://github.com/facebook/react> | MIT | User interface rendering |
| **CodeMirror 6** | <https://github.com/codemirror/dev> | MIT | Editor core, syntax highlighting, and Typora-style Live Preview decorations |
| **marked** | <https://github.com/markedjs/marked> | MIT | Fast Markdown-to-HTML parsing for Split View, Export, and Finder QuickLook |
| **KaTeX** | <https://github.com/KaTeX/KaTeX> | MIT | TeX math typesetting (HTML + native MathML for QuickLook) |
| **Mermaid** | <https://github.com/mermaid-js/mermaid> | MIT | Diagram and flowchart rendering |
| **highlight.js** | <https://github.com/highlightjs/highlight.js> | BSD-3-Clause | Code block syntax highlighting |
| **Tailwind CSS** | <https://github.com/tailwindlabs/tailwindcss> | MIT | Utility-first styling and OKLCH color token system |
| **Vite** | <https://github.com/vitejs/vite> | MIT | Frontend bundler and dev server |
| **fast-check** | <https://github.com/dubzzz/fast-check> | MIT | Property-based testing for Markdown & workspace invariants |
| **purego** | <https://github.com/ebitengine/purego> | Apache-2.0 | Pure-Go macOS LaunchServices / CoreFoundation interop |

All trademarks and brand names mentioned in this repository belong to their respective owners.
