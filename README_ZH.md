<div align="center">

<img src="resources/logo.svg" alt="MDown Logo" width="88" height="88" />

# MDown

**轻量、原生的 macOS Markdown 写作与阅读工作室 —— 内置 Typora 风格实时预览、Finder 空格 QuickLook 与智能 PPT 演示。**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Platform: macOS](https://img.shields.io/badge/Platform-macOS-000000.svg?logo=apple)](https://github.com/chilohwei/mdown)
[![Built with MyGo](https://img.shields.io/badge/Built%20with-MyGo%20%2B%20React-orange.svg)](https://mygo.egoist.dev/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

[English](./README.md) | **简体中文**

<br />

<img src="docs/assets/demo.gif" alt="MDown 演示动画" width="100%" />

</div>

---

## 为什么选择 MDown？

MDown 将极简 Markdown 编辑器的沉浸式写作体验与 macOS 原生系统能力融为一体，基于 **Go ([MyGo](https://mygo.egoist.dev/))**、**React + CodeMirror 6** 与 **Swift (`QLPreviewProvider`)** 从零构建。

- **Typora 风格无感实时预览**：点击任意句子即可直接定位光标编辑，仅在当前行/块展开 Markdown 语法，按 `Esc` 一键回归纯净阅读。
- **原生 Finder 空格 QuickLook**：内置原生 macOS `QLPreviewProvider` 扩展与自定义 `.md` 文档图标。在 Finder 选中任意 `.md` / `.markdown` / `.mdx` / `.mdown` / `.mkd` 文件按下空格即可直接预览渲染后的排版、表格、Callout、代码高亮、本地图片与原生 MathML 公式。
- **场景化智能 PPT 演示**：普通笔记保持极简清爽的顶栏；当检测到幻灯片文档（`slides: true` / `marp: true` frontmatter、`<!-- slide / note -->` 指令或标题分段结构）时自动浮现 **PPT** 按钮，支持网格总览（`G`）、演讲者备注（`S`）与全屏播放（`F`）。
- **6 套 OKLCH 配色 & 5 种语言**：浅色 / 深色 / 跟随系统模式搭配 6 套感知均匀的 OKLCH 主题色（`Tangerine`、`水墨 · Miaoyan Ink`、`青瓷 · Celadon Jade`、`沧海 · Nordic Ocean`、`紫檀 · Amethyst`、`山茶 · Camellia`），完整支持 `简体中文`、`繁體中文`、`English`、`日本語`、`한국어` 界面与系统原生弹窗。

---

## 界面预览

### 实时预览与图表公式

原生支持标题、GitHub 风格提示块、交互式待办列表、KaTeX 数学公式（`$...$` / `$$...$$`）、Mermaid 流程图、代码高亮以及零横向溢出的自适应表格。

| 浅色模式（`Tangerine`） | 深色模式（`Nordic Ocean` + Mermaid） |
| :---: | :---: |
| ![MDown 浅色实时预览](docs/assets/hero-live-preview.png) | ![MDown 深色实时预览](docs/assets/dark-live-preview.png) |

### 分屏编辑、PPT 演示与外观主题

随时切换双栏分屏（`⌘2`）、源码模式（`⌘/`）、段落专注（`⌘⇧F`）、打字机居中（`⌘⇧T`）或全屏 PPT 演示（`⌘⇧P`）。

| 双栏分屏视图（`⌘2`） | 场景化 PPT 演示（`⌘⇧P`） |
| :---: | :---: |
| ![MDown 双栏分屏](docs/assets/dark-split-view.png) | ![MDown PPT 演示](docs/assets/ppt-presenter.png) |

<p align="center">
  <img src="docs/assets/settings-themes.png" alt="MDown 外观设置与 6 套 OKLCH 配色" width="88%" />
</p>

---

## 核心特性

- **多目录文件树与拖拽排序**：支持挂载多个本地文件夹、自然数字排序、指针拖拽排序（根目录、子目录、笔记及跨目录定位移动）、行内新建/重命名（`F2`）、复制副本以及移入废纸篓。
- **Finder QuickLook 扩展**：内嵌 `Contents/PlugIns/MDownQuickLook.appex`（`com.chiloh.mdown.quicklook`）与 `MarkdownDoc.icns`，开箱即用。
- **多图床与本地附件**：支持粘贴、拖拽或选择图片/视频，内置本地 `./assets/`、`uPic`、`PicGo`、`Bitiful`、`Cloudflare R2`、`AWS S3`（AWS Signature v4）以及本地 HTTP Range 媒体流播放。
- **一键导出**：支持直接导出排版精良的 **PDF**（`⌘P`）与独立 **HTML** 文件。
- **高性能缓存引擎**：缓存化 `marked` + `KaTeX` + 16 语言 `highlight.js` + 懒加载 `Mermaid`，配合 Go 工作区元数据缓存，热读取提速超 100 倍。

---

## 常用快捷键

| 功能 | 快捷键 |
| :--- | :--- |
| 实时预览模式 | `⌘ 1` |
| 双栏分屏（源码 + 预览） | `⌘ 2` |
| 源码模式 | `⌘ /` 或 `⌘ E` |
| 段落专注模式 | `⌘ ⇧ F` 或 `F8` |
| 打字机滚动模式 | `⌘ ⇧ T` 或 `F9` |
| PPT 演示模式 | `⌘ ⇧ P` |
| 显示 / 隐藏侧边栏 | `⌘ \` |
| 新建笔记 | `⌘ N` |
| 保存笔记 | `⌘ S` |
| 导出 PDF | `⌘ P` |
| 打开设置 | `⌘ ,` |
| 退出编辑回到阅读 | `Esc` |

> PPT 演示模式下：`←` / `→` 翻页，`G` 打开缩略图网格，`S` 显示演讲者备注，`F` 全屏，`Esc` 退出演示。

---

## 本地开发与构建

### 环境要求

- **macOS 13+**（Apple Silicon / Intel）
- **Go 1.24+**
- **Bun 1.1+**
- **Xcode Command Line Tools**（用于编译 Swift QuickLook 扩展）

### 快速启动

```sh
# 1. 克隆仓库
git clone https://github.com/chilohwei/mdown.git
cd mdown

# 2. 安装前端依赖
bun install

# 3. 启动热更新开发窗口
bun run dev
```

### 打包 `.app` 与 `.dmg`

```sh
bun run build
```

该命令会自动构建前端产物（`dist/`）、编译原生 Swift QuickLook 扩展（`build/MDownQuickLook.appex`），并生成 `build/darwin-arm64/MDown.app` 与 `mdown-0.1.0-arm64.dmg`。

> 可通过环境变量 `MDOWN_SIGN_IDENTITY` 指定苹果开发者签名证书；未指定时自动检测本机证书或回退至 ad-hoc 签名（`-`）。

### 测试与基准测试

```sh
go test -v ./...       # Go 属性测试与工作区不变量测试
go test -bench=. ./... # Go 工作区元数据缓存基准测试
bun test               # fast-check 属性测试与 Markdown 引擎基准测试
bun run typecheck      # TypeScript 类型检查
```

---

## 致谢与协议合规说明

MDown 是一个独立构建的开源项目，衷心感谢以下优秀项目与社区的启发与支持：

- **[妙言 MiaoYan](https://github.com/tw93/MiaoYan)**（作者 [Tw93](https://github.com/tw93)，MIT 协议）—— MDown 未直接拷贝 MiaoYan 的 Swift/AppKit 源码，但在极简写作美学、**水墨 · Miaoyan Ink** 主题配色、内置 PPT 演示工作流及图床生态（uPic / PicGo / Bitiful / R2 / S3）上深受其启发。我们已按 MIT 协议规范在 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 中完整保留其版权与许可声明。
- **[Typora](https://typora.io/)** —— 启发了无感实时预览、段落专注与打字机滚动等写作体验。
- **[MyGo](https://mygo.egoist.dev/)**、**[CodeMirror 6](https://codemirror.net/)**、**[React](https://react.dev/)**、**[marked](https://marked.js.org/)**、**[KaTeX](https://katex.org/)**、**[Mermaid](https://mermaid.js.org/)**、**[highlight.js](https://highlightjs.org/)** 等核心开源项目。

完整第三方开源许可声明请查阅 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

---

## 参与贡献与开源协议

欢迎提交 Issue 与 Pull Request！参与前请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)。

本项目基于 [MIT License](./LICENSE) 开源 © 2026 Chiloh Wei。
