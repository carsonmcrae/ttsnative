// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Run the bundled mobile reader with the iPhone speech engine.
 * Scope: Local content, foreground speech or native queues, document selection and sharing.
 * Does NOT belong: Remote navigation, desktop service access or in-app purchase validation.
 */

import UIKit
import WebKit
import AVFoundation
import UniformTypeIdentifiers

@MainActor
public final class Reader: UIViewController, WKScriptMessageHandler, WKNavigationDelegate,
                    AVSpeechSynthesizerDelegate, UIDocumentPickerDelegate {
    private var web: WKWebView!
    private let speech = AVSpeechSynthesizer()
    private var playing: (AVSpeechUtterance, Int)?
    private var narration: BackgroundNarrator?
    private var background = false
    private var pendingTerminal: [String: Any]?
    private let documents = PhoneDocuments()
    private var importId = 0
    private lazy var plans = Plans(reader: self)
    private let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "dist")!

    public override func loadView() {
        let config = WKWebViewConfiguration()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.userContentController.add(self, name: "reader")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        speech.delegate = self
        view = web
        web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    }

    public func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == page ? .allow : .cancel)
    }

    public func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        stop()
        webView.reload()
    }

    func reply(_ payload: [String:Any]) {
        web?.callAsyncJavaScript("window.readerReply?.(payload)", arguments: ["payload":payload],
                                 in: nil, in: .page, completionHandler: nil)
    }

    public func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, web.url == page,
              let raw = message.body as? String, raw.utf8.count < 6000000,
              let data = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String:Any],
              let action = data["action"] as? String else { return }
        switch action {
        case "init":
            let voices = AVSpeechSynthesisVoice.speechVoices().map {
                ["id":$0.identifier, "name":"\($0.name) · \($0.language)"]
            }
            reply(["event":"voices","voices":voices])
            plans.start()
        case "speak": read(data)
        case "queue": enqueue(data)
        case "transport": narration?.transport(data)
        case "timer": narration?.timer(data)
        case "stop": stop()
        case "import":
            guard let id = data["importId"] as? Int else { return }
            importId = id
            let picker = UIDocumentPickerViewController(forOpeningContentTypes:
                [.plainText, .json, .pdf, UTType(filenameExtension:"md") ?? .text], asCopy: false)
            picker.delegate = self
            present(picker, animated: true)
        case "share": share(data["text"] as? String, plainText: data["plainText"] as? Bool == true)
        case "refresh", "restore", "purchase", "manage":
            plans.perform(action, plan: data["plan"] as? String)
        default: break
        }
    }

    private func enqueue(_ data: [String: Any]) {
        guard let id = NarrationQueue.requestId(data) else { return }
        stop()
        guard let queue = NarrationQueue(data) else {
            reply(["event": "error", "id": id, "code": "PLAY"])
            return
        }
        let player = BackgroundNarrator(queue, reader: self)
        narration = player
        player.start()
    }

    // WebKit can be suspended for hours. Keep at most one terminal message, never a
    // backlog of expired positions. A replacement or explicit Stop discards it.
    func publish(_ result: [String: Any], from source: BackgroundNarrator, terminal: Bool) {
        guard narration === source else { return }
        if terminal { narration = nil }
        if !background { reply(result) }
        else if terminal { pendingTerminal = result }
    }

    private func stopForegroundSpeech() {
        playing = nil
        speech.stopSpeaking(at: .immediate)
    }

    func stop() {
        narration?.stop()
        narration = nil
        pendingTerminal = nil
        stopForegroundSpeech()
    }

    public func suspendPlayback() {
        background = true
        stopForegroundSpeech()
        reply(["event": "background"])
    }

    public func refreshAccess() {
        background = false
        reply(["event": "foreground"])
        if let pendingTerminal {
            self.pendingTerminal = nil
            reply(pendingTerminal)
        } else {
            narration?.reconcile()
        }
    }

    public func disconnect() {
        stop()
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "reader")
    }

    private func read(_ data: [String:Any]) {
        guard let id = data["id"] as? Int, let text = data["text"] as? String,
              !text.isEmpty, text.utf16.count <= 650, let rate = data["rate"] as? Double,
              (0.5...2.0).contains(rate) else { return }
        stop()
        let line = AVSpeechUtterance(string: text)
        if let choice = data["voice"] as? String, !choice.isEmpty {
            guard let voice = AVSpeechSynthesisVoice(identifier: choice) else {
                reply(["event":"error","code":"VOICE","id":id])
                return
            }
            line.voice = voice
        }
        line.rate = min(AVSpeechUtteranceMaximumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * Float(rate))
        playing = (line,id)
        speech.speak(line)
    }

    private func signal(_ item: AVSpeechUtterance,_ event: String) {
        guard let (line,id) = playing, line === item else { return }
        if event != "started" { playing = nil }
        reply(["event":event,"id":id])
    }

    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) { signal(u,"started") }
    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { signal(u,"done") }
    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { signal(u,"interrupted") }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { reply(["event":"cancelled"]) }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let id = importId
        guard let file = urls.first else {
            reply(["event":"error", "code":"FILE", "importId":id])
            return
        }
        reply(["event":"importing", "importId":id])
        Task {
            do {
                let result = try await documents.open(file)
                reply(["event":"file", "importId":id, "name":result.name, "text":result.text,
                       "pdf":result.pdf, "pageOffsets":result.pageOffsets])
            } catch {
                let code = (error as? PhoneDocuments.Problem)?.rawValue ?? "FILE"
                reply(["event":"error", "code":code, "importId":id])
            }
        }
    }

    private func share(_ raw: String?, plainText: Bool) {
        guard let raw, raw.utf8.count <= 4000000 else { reply(["event":"error","code":"FILE"]); return }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let copy = folder.appendingPathComponent(plainText ? "TTSNative.txt" : "TTSNative-reader.json")
        do {
            try FileManager.default.createDirectory(at:folder, withIntermediateDirectories:true)
            try Data(raw.utf8).write(to:copy,options:[.atomic,.completeFileProtection])
            let sheet = UIActivityViewController(activityItems:[copy], applicationActivities:nil)
            sheet.popoverPresentationController?.sourceView = view
            sheet.completionWithItemsHandler = { [weak self] _,completed,_,error in
                try? FileManager.default.removeItem(at:folder)
                self?.reply(error == nil ? ["event": completed ? "shared" : "cancelled"] : ["event":"error","code":"FILE"])
            }
            present(sheet,animated:true)
        } catch { reply(["event":"error","code":"FILE"]) }
    }
}
