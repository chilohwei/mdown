# Contributing to MDown

Thank you for your interest in contributing to **MDown**! Whether you're reporting a bug, suggesting a feature, improving documentation, or submitting code, your help is deeply appreciated.

## Development Setup

### Prerequisites

- macOS 13+
- Go 1.24+
- Bun 1.1+
- Xcode Command Line Tools (`xcode-select --install`) for compiling `quicklook/PreviewProvider.swift`

### Running Locally

```sh
git clone https://github.com/chilohwei/mdown.git
cd mdown
bun install
bun run dev
```

## Verification Before Opening a PR

Please ensure all checks pass locally before submitting your pull request:

```sh
go test -v ./...
bun test
bun run typecheck
```

If you modified the QuickLook extension (`quicklook/`) or packaging config (`mygo.config.ts`), also verify:

```sh
bun run build
```

## Guidelines

- **Keep PRs focused**: One logical feature or bug fix per pull request.
- **Add tests for behavior changes**: Extend `invariants_test.go` (Go) or `src/lib/invariants.test.ts` (TypeScript) whenever you change workspace scanning, sorting, uploaders, or Markdown rendering logic.
- **Respect localization**: When adding user-facing strings, update all 5 locales in `src/lib/i18n.ts` (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`).
- **Commit style**: Prefer [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- **Licensing**: By contributing, you agree that your contributions will be licensed under the project's [MIT License](./LICENSE).
