#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APPEX="$ROOT/build/MDownQuickLook.appex"
rm -rf "$APPEX"
mkdir -p "$APPEX/Contents/MacOS" "$APPEX/Contents/Resources"

# 1. Bundle single-file QuickLook Markdown+KaTeX(MathML)+HighlightJS renderer
bun build "$ROOT/quicklook/entry.ts" --outfile "$APPEX/Contents/Resources/ql-renderer.js" --minify

# 2. Copy Info.plist
cp "$ROOT/quicklook/Info.plist" "$APPEX/Contents/Info.plist"

# 3. Compile Swift QLPreviewProvider App Extension binary
SDK="$(xcrun --sdk macosx --show-sdk-path)"
ARCH="$(uname -m)"
xcrun swiftc -O \
  -sdk "$SDK" \
  -target "${ARCH}-apple-macosx13.0" \
  -parse-as-library \
  -application-extension \
  -module-name MDownQuickLook \
  -Xlinker -e -Xlinker _NSExtensionMain \
  -framework Foundation \
  -framework Quartz \
  -framework QuickLookUI \
  -framework UniformTypeIdentifiers \
  -framework JavaScriptCore \
  "$ROOT/quicklook/PreviewProvider.swift" \
  -o "$APPEX/Contents/MacOS/MDownQuickLook"

# 4. Codesign .appex with App Sandbox entitlements (MyGo re-signs with matching host identity)
SIGN_ID="${MDOWN_SIGN_IDENTITY:-}"
if [ -z "$SIGN_ID" ]; then
  SIGN_ID="$(security find-identity -v -p codesigning 2>/dev/null | sed -n 's/.*"\(Developer ID Application:[^"]*\)".*/\1/p' | head -n 1)"
fi
if [ -z "$SIGN_ID" ]; then
  SIGN_ID="$(security find-identity -v -p codesigning 2>/dev/null | sed -n 's/.*"\(Apple Development:[^"]*\)".*/\1/p' | head -n 1)"
fi
if [ -z "$SIGN_ID" ]; then
  SIGN_ID="-"
fi

codesign --force --sign "$SIGN_ID" --entitlements "$ROOT/quicklook/entitlements.plist" "$APPEX"
echo "✓ Built MDownQuickLook.appex (signed with: $SIGN_ID)"
