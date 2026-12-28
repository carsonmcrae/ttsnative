// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the iPhone import actor with real locally generated PDFs on the Mac runner.
 * Scope: Text ordering, mixed and image-only scans, malformed input, size rejection and ordinary text.
 * Does NOT belong: Testing a device file picker or third-party document providers.
 */

import CoreGraphics
import CoreText
import Foundation

@main
struct PhoneDocumentsTest {
    static func makePDF(_ url: URL, pages: [String?]) {
        var box = CGRect(x: 0, y: 0, width: 400, height: 300)
        guard let drawing = CGContext(url as CFURL, mediaBox: &box, nil) else { fatalError("PDF creation failed") }
        for page in pages {
            drawing.beginPDFPage(nil)
            if let page, !page.isEmpty {
                let font = CTFontCreateWithName("Helvetica" as CFString, 16, nil)
                let key = NSAttributedString.Key(kCTFontAttributeName as String)
                let text = NSAttributedString(string: page, attributes: [key: font])
                drawing.textPosition = CGPoint(x: 30, y: 200)
                CTLineDraw(CTLineCreateWithAttributedString(text), drawing)
            } else if page == nil {
                // A bitmap only. Leave empty strings as completely blank pages.
                let bitmap = CGContext(data: nil, width: 32, height: 32, bitsPerComponent: 8, bytesPerRow: 32,
                                       space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
                bitmap.fill(CGRect(x: 4, y: 4, width: 10, height: 10))
                drawing.draw(bitmap.makeImage()!, in: box)
            }
            drawing.endPDFPage()
        }
        drawing.closePDF()
    }

    static func rejects(_ reader: PhoneDocuments, _ url: URL, _ expected: PhoneDocuments.Problem) async throws {
        do {
            _ = try await reader.open(url)
            fatalError("Accepted an invalid reading copy")
        } catch let failure as PhoneDocuments.Problem {
            precondition(failure == expected)
        }
    }

    static func main() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: folder) }
        let reader = PhoneDocuments()
        let pdf = folder.appendingPathComponent("local.pdf")
        makePDF(pdf, pages: ["First page", "Last page"])
        let copy = try await reader.open(pdf)
        precondition(copy.pdf && copy.text == "First page\n\nLast page")
        let mixed = folder.appendingPathComponent("scan.pdf")
        makePDF(mixed, pages: [nil, "First page", "", "Last page", nil])
        let selected = try await reader.open(mixed)
        precondition(selected.text == copy.text && selected.pageOffsets == [-1, 0, -1, 12, -1])
        let scans = folder.appendingPathComponent("images.pdf")
        makePDF(scans, pages: [nil, nil])
        try await rejects(reader, scans, .noText)
        try Data("%PDF-1.7".utf8).write(to: pdf)
        try await rejects(reader, pdf, .invalid)
        try Data(count: 4_000_001).write(to: pdf)
        try await rejects(reader, pdf, .tooLarge)
        let plain = folder.appendingPathComponent("note.txt")
        try Data("A note".utf8).write(to: plain)
        let note = try await reader.open(plain)
        precondition(!note.pdf && note.text == "A note" && note.name == "note.txt")
    }
}
