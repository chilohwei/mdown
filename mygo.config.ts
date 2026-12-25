import { execSync } from "node:child_process";
import { defineConfig } from "mygo-cli";

function detectSigningIdentity(): string {
  if (process.env.MDOWN_SIGN_IDENTITY) return process.env.MDOWN_SIGN_IDENTITY;
  try {
    const out = execSync("security find-identity -v -p codesigning", { encoding: "utf8" });
    const devId = /"(Developer ID Application:[^"]+)"/.exec(out)?.[1];
    if (devId) return devId;
    const appleDev = /"(Apple Development:[^"]+)"/.exec(out)?.[1];
    if (appleDev) return appleDev;
  } catch { /* fallback to ad-hoc */ }
  return "-";
}

export default defineConfig({
  name: "MDown",
  identifier: "com.chiloh.mdown",
  version: "0.1.0",
  devUrl: "http://localhost:5173",
  devCommand: "bun run dev:web",
  buildCommand: "bun run build:web && bash quicklook/build-appex.sh",
  frontendDist: "dist",
  bindings: "src/mygo.ts",
  out: "build",
  fileAssociations: [
    {
      ext: ["md", "markdown", "mdx", "mdown", "mkd"],
      name: "Markdown Document",
      mimeType: "text/markdown",
      role: "Editor",
    },
  ],
  macos: {
    signingIdentity: detectSigningIdentity(),
    ...(process.env.MDOWN_NOTARY_PROFILE
      ? { notarize: { keychainProfile: process.env.MDOWN_NOTARY_PROFILE } }
      : {}),
    extensions: [{ path: "build/MDownQuickLook.appex" }],
    infoPlist: {
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: "Markdown Document",
          CFBundleTypeRole: "Editor",
          LSHandlerRank: "Owner",
          CFBundleTypeIconFile: "MarkdownDoc.icns",
          CFBundleTypeIconSystemGenerated: 0,
          LSItemContentTypes: [
            "net.daringfireball.markdown",
            "public.markdown",
          ],
          CFBundleTypeExtensions: ["md", "markdown", "mdx", "mdown", "mkd"],
        },
      ],
      UTImportedTypeDeclarations: [
        {
          UTTypeIdentifier: "net.daringfireball.markdown",
          UTTypeDescription: "Markdown Document",
          UTTypeIconFile: "MarkdownDoc.icns",
          UTTypeConformsTo: ["public.plain-text"],
          UTTypeTagSpecification: {
            "public.filename-extension": ["md", "markdown", "mdx", "mdown", "mkd"],
            "public.mime-type": ["text/markdown", "text/x-markdown"],
          },
        },
      ],
    },
  },
});
