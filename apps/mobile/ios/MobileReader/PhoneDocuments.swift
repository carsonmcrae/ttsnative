// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read a single selected document into a temporary phone reading copy.
 * Scope: Security-scoped access, bounded file reads and all-or-nothing PDFKit text extraction.
 * Does NOT belong: OCR, loading links, rendering PDF pages, or writing the library.
 */

import Foundation
import PDFKit

actor PhoneDocuments {
    struct ReadingCopy: Sendable {
        let name: String
        let text: String
        let pageOffsets: [Int]
        var pdf: Bool { !pageOffsets.isEmpty }
    }

    enum Problem: String, Error {
        case invalid = "PDF_INVALID"
        case protected = "PDF_PROTECTED"
        case noText = "PDF_NO_TEXT"
        case tooLarge = "FILE_LIMIT"
        case timeout = "PDF_TIMEOUT"
    }

    private let maxBytes = 4_000_000
    private let maxPages = 500
    private let maxText = 500_000

    func open(_ file: URL) throws -> ReadingCopy {
        guard file.isFileURL else { throw CocoaError(.fileReadUnsupportedScheme) }
        let deadline = ProcessInfo.processInfo.systemUptime + 25
        let bytes = try selectedBytes(file, deadline: deadline)
        let header = bytes.starts(with: "%PDF-".utf8)
        if header || file.pathExtension.lowercased() == "pdf" {
            guard header else { throw Problem.invalid }
            return try extract(bytes, deadline: deadline)
        }
        guard let text = String(data: bytes, encoding: .utf8) else { throw CocoaError(.fileReadCorruptFile) }
        return ReadingCopy(name: file.lastPathComponent, text: text, pageOffsets: [])
    }

    private func selectedBytes(_ file: URL, deadline: TimeInterval) throws -> Data {
        let scoped = file.startAccessingSecurityScopedResource()
        defer { if scoped { file.stopAccessingSecurityScopedResource() } }
        let limit = maxBytes
        var result: Result<Data, Error>?
        var problem: NSError?
        NSFileCoordinator().coordinate(readingItemAt: file, options: .withoutChanges, error: &problem) { url in
            result = Result {
                let info = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
                guard info.isRegularFile == true, info.isSymbolicLink != true else { throw CocoaError(.fileReadUnknown) }
                if let size = info.fileSize, size > limit { throw Problem.tooLarge }
                let handle = try FileHandle(forReadingFrom: url)
                defer { try? handle.close() }
                var bytes = Data()
                while let part = try handle.read(upToCount: min(65536, limit + 1 - bytes.count)), !part.isEmpty {
                    guard bytes.count + part.count <= limit else { throw Problem.tooLarge }
                    guard ProcessInfo.processInfo.systemUptime < deadline else { throw Problem.timeout }
                    bytes.append(part)
                }
                return bytes
            }
        }
        if let problem { throw problem }
        guard let result else { throw CocoaError(.fileReadUnknown) }
        return try result.get()
    }

    private func extract(_ bytes: Data, deadline: TimeInterval) throws -> ReadingCopy {
        // PDFKit may repair a truncated file and return just the readable prefix.
        let end = bytes.lastIndex { ![0, 9, 10, 12, 13, 32].contains($0) }
        guard let end, bytes[...end].suffix(5).elementsEqual("%%EOF".utf8),
              let document = PDFDocument(data: bytes) else { throw Problem.invalid }
        guard !document.isEncrypted, !document.isLocked, document.allowsCopying else { throw Problem.protected }
        let count = document.pageCount
        guard count > 0 else { throw Problem.invalid }
        guard count <= maxPages else { throw Problem.tooLarge }
        var result = ""
        var offsets: [Int] = []
        var written = 0
        var remaining = maxText
        for index in 0..<count {
            let part: String = try autoreleasepool {
                guard ProcessInfo.processInfo.systemUptime < deadline else { throw Problem.timeout }
                guard let page = document.page(at: index) else { throw Problem.invalid }
                guard page.numberOfCharacters <= remaining else { throw Problem.tooLarge }
                let extracted = page.string
                guard extracted != nil || page.numberOfCharacters == 0 else { throw Problem.invalid }
                let source = extracted ?? ""
                guard !source.utf8.contains(0) else { throw Problem.invalid }
                let text = source.trimmingCharacters(in: CharacterSet.whitespacesAndNewlines.union(.controlCharacters))
                remaining -= source.utf16.count
                guard remaining >= 0 else { throw Problem.tooLarge }
                return text
            }
            // Page positions must match the UTF-16 offsets used by the phone reader.
            if part.isEmpty {
                offsets.append(-1)
                continue
            }
            if written > 0 {
                remaining -= 2
                guard remaining >= 0 else { throw Problem.tooLarge }
                result.append("\n\n")
                written += 2
            }
            offsets.append(written)
            result.append(part)
            written += part.utf16.count
        }
        guard written > 0 else { throw Problem.noText }
        return ReadingCopy(name: "", text: result, pageOffsets: offsets)
    }
}
