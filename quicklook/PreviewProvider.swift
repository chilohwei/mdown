import Darwin
import Foundation
import JavaScriptCore
import Quartz
import QuickLookUI
import UniformTypeIdentifiers

private final class MarkdownEngine {
    static let shared = MarkdownEngine()
    private let lock = NSLock()
    private let context: JSContext?

    private init() {
        setenv("JSC_useJIT", "0", 1)
        let ctx = JSContext()
        if let url = Bundle(for: PreviewProvider.self).url(forResource: "ql-renderer", withExtension: "js"),
           let script = try? String(contentsOf: url, encoding: .utf8) {
            ctx?.evaluateScript(script)
        }
        self.context = ctx
    }

    func render(markdown: String, fileName: String) -> String {
        lock.lock()
        defer { lock.unlock() }
        if let fn = context?.objectForKeyedSubscript("renderQuickLookHTML"),
           !fn.isUndefined,
           let res = fn.call(withArguments: [markdown, fileName])?.toString(),
           !res.isEmpty {
            return res
        }
        let esc = markdown
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
        return "<!doctype html><html><meta charset=\"utf-8\"><body style=\"font:14px -apple-system,sans-serif;padding:32px;white-space:pre-wrap;\">\(esc)</body></html>"
    }
}

@objc(PreviewProvider)
public final class PreviewProvider: QLPreviewProvider, QLPreviewingController {
    public func providePreview(for request: QLFilePreviewRequest) async throws -> QLPreviewReply {
        let fileURL = request.fileURL
        let rawData = try Data(contentsOf: fileURL)
        let markdown = String(data: rawData, encoding: .utf8)
            ?? String(data: rawData, encoding: .isoLatin1)
            ?? ""
        let capped = markdown.count > 400_000 ? String(markdown.prefix(400_000)) + "\n\n---\n*(Preview truncated)*" : markdown
        var html = MarkdownEngine.shared.render(markdown: capped, fileName: fileURL.lastPathComponent)
        var attachments: [String: QLPreviewReplyAttachment] = [:]

        // Embed readable local relative images via cid: attachments
        let baseDir = fileURL.deletingLastPathComponent()
        if let regex = try? NSRegularExpression(pattern: #"(<img\b[^>]*?\bsrc=["'])([^"']+)(["'])"#, options: [.caseInsensitive]) {
            let matches = regex.matches(in: html, range: NSRange(html.startIndex..., in: html)).reversed()
            var idx = 0
            for m in matches {
                guard let rPre = Range(m.range(at: 1), in: html),
                      let rSrc = Range(m.range(at: 2), in: html),
                      let rPost = Range(m.range(at: 3), in: html) else { continue }
                let src = String(html[rSrc]).trimmingCharacters(in: .whitespacesAndNewlines)
                if src.contains("://") || src.hasPrefix("data:") || src.hasPrefix("cid:") || src.hasPrefix("//") { continue }
                let cleanRel = (src.components(separatedBy: CharacterSet(charactersIn: "?#")).first ?? src).removingPercentEncoding ?? src
                let imgURL = URL(fileURLWithPath: cleanRel, relativeTo: baseDir).standardizedFileURL
                if let imgData = try? Data(contentsOf: imgURL),
                   imgData.count <= 15_000_000 {
                    let uti = UTType(filenameExtension: imgURL.pathExtension) ?? .image
                    let cid = "mdimg\(idx)"
                    idx += 1
                    attachments[cid] = QLPreviewReplyAttachment(data: imgData, contentType: uti)
                    html.replaceSubrange(rPre.lowerBound..<rPost.upperBound, with: "\(html[rPre])cid:\(cid)\(html[rPost])")
                }
            }
        }

        let utf8 = Data(html.utf8)
        let reply = QLPreviewReply(dataOfContentType: .html, contentSize: CGSize(width: 880, height: 700)) { replyToUpdate in
            replyToUpdate.stringEncoding = .utf8
            for (k, v) in attachments { replyToUpdate.attachments[k] = v }
            return utf8
        }
        reply.title = fileURL.deletingPathExtension().lastPathComponent
        return reply
    }
}
